import {execFile} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {config, ROOT} from './config.js';
import {LANGUAGES, type JobInput, type Word} from './types.js';

const run = promisify(execFile);

export async function ffmpeg(args: string[]) {
  await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], {maxBuffer: 1 << 24});
}

export async function durationMs(file: string): Promise<number> {
  const {stdout} = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file,
  ]);
  return Math.round(parseFloat(stdout.trim()) * 1000);
}

export function pickVoice(input: JobInput): string {
  const voices: readonly string[] = LANGUAGES[input.language].voices;
  return input.voice && input.voice.length > 0 ? input.voice : voices[0];
}

/** Narrate one scene. Returns its word timings (relative to the scene audio). */
export async function synthesize(
  text: string,
  voice: string,
  rate: string,
  audio: string,
  wordsFile: string,
): Promise<Word[]> {
  if (config.tts === 'mock') return mockSpeech(text, audio, wordsFile);
  const req = audio.replace(/\.mp3$/, '.tts.json');
  await fs.writeFile(req, JSON.stringify({text, voice, rate, audio, words: wordsFile}));
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await run(config.python, [path.join(ROOT, 'scripts', 'tts.py'), req], {timeout: 120_000});
      const words = JSON.parse(await fs.readFile(wordsFile, 'utf8')) as Word[];
      if (words.length === 0) throw new Error('TTS tidak mengembalikan timing kata');
      return words;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw new Error(`Suara gagal dibuat (${voice}): ${String(lastErr)}`);
}

/** Offline stand-in for TTS: a quiet tone sized to the text, with evenly spaced word timings. */
async function mockSpeech(text: string, audio: string, wordsFile: string): Promise<Word[]> {
  const tokens = text.split(/\s+/).filter(Boolean);
  let t = 0;
  const words: Word[] = tokens.map((w) => {
    const len = 180 + w.length * 45;
    const word = {text: w.replace(/[.,!?;:]+$/, ''), startMs: t, endMs: t + len};
    t += len + 40;
    return word;
  });
  await ffmpeg([
    '-f', 'lavfi', '-i', `sine=frequency=220:duration=${(t + 200) / 1000}`,
    '-af', 'volume=0.05', '-ar', '24000', '-ac', '1', audio,
  ]);
  await fs.writeFile(wordsFile, JSON.stringify(words));
  return words;
}
