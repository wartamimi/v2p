/**
 * Builds the default sound effects and a fallback music bed with FFmpeg, so the
 * engine works without downloading anything. Drop your own royalty-free .mp3
 * files into assets/music (and replace files in assets/sfx) for better sound.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {config} from './config.js';
import {ffmpeg} from './media.js';

const SFX_RECIPES: Record<string, string[]> = {
  whoosh: [
    '-f', 'lavfi', '-i', 'anoisesrc=color=pink:duration=0.7:amplitude=0.9',
    '-af', 'highpass=f=400,lowpass=f=5000,afade=t=in:d=0.35,afade=t=out:st=0.35:d=0.35,volume=0.8',
  ],
  pop: [
    '-f', 'lavfi', '-i', "aevalsrc='sin(2*PI*(600+900*exp(-t*40))*t)*exp(-t*18)':d=0.25",
  ],
  ding: [
    '-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*1320*t)*exp(-t*4)+0.3*sin(2*PI*2640*t)*exp(-t*6)':d=1.2",
  ],
  boom: [
    '-f', 'lavfi', '-i', "aevalsrc='sin(2*PI*(45+80*exp(-t*8))*t)*exp(-t*3)':d=1.6",
    '-af', 'volume=1.6',
  ],
  tick: [
    '-f', 'lavfi', '-i', "aevalsrc='lt(mod(t,0.5),0.02)*sin(2*PI*2000*t)':d=2",
  ],
};

export async function ensureAudioAssets() {
  const sfxDir = path.join(config.assetsDir, 'sfx');
  const musicDir = path.join(config.assetsDir, 'music');
  fs.mkdirSync(sfxDir, {recursive: true});
  fs.mkdirSync(musicDir, {recursive: true});

  for (const [name, args] of Object.entries(SFX_RECIPES)) {
    const out = path.join(sfxDir, `${name}.mp3`);
    if (!fs.existsSync(out)) await ffmpeg([...args, '-ar', '44100', '-ac', '2', out]);
  }

  const bed = path.join(musicDir, '_generated-ambient.mp3');
  if (!fs.existsSync(bed)) {
    // Soft evolving chord pad, 64 s, loops smoothly enough under narration.
    const chord = [220, 277.18, 329.63, 440]
      .map((f, i) => `0.18*sin(2*PI*${f}*t)*(0.6+0.4*sin(2*PI*${0.05 + i * 0.03}*t))`)
      .join('+');
    await ffmpeg([
      '-f', 'lavfi', '-i', `aevalsrc='${chord}':d=64`,
      '-af', 'lowpass=f=1800,aecho=0.8:0.7:120|240:0.3|0.2,afade=t=in:d=2,afade=t=out:st=61:d=3',
      '-ar', '44100', '-ac', '2', bed,
    ]);
  }
}

/** A random user track if any, otherwise the generated bed. */
export function pickMusic(seed: number): string {
  const dir = path.join(config.assetsDir, 'music');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.mp3'));
  const own = files.filter((f) => !f.startsWith('_generated-'));
  const pool = own.length > 0 ? own : files;
  return path.join(dir, pool[seed % pool.length]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  ensureAudioAssets().then(() => console.log('Audio assets ready in', config.assetsDir));
}
