import fs from 'node:fs/promises';
import path from 'node:path';
import {pickMusic, ensureAudioAssets} from './audio-assets.js';
import {config} from './config.js';
import {generateImage} from './images.js';
import {writeStoryboard} from './llm.js';
import {durationMs, pickVoice, synthesize} from './media.js';
import {renderVideo, startFileServer} from './render.js';
import {SFX, StoryboardSchema, type JobInput, type Storyboard, type VideoProps, type Word} from './types.js';

const GAP_MS = 220; // pause between scenes
const TAIL_MS = 900; // breathing room after the last line

export type Progress = (step: string, progress: number) => void;

/** Runs the full chain and returns the path of the finished MP4. */
export async function runPipeline(
  jobDir: string,
  input: JobInput,
  onProgress: Progress,
  presetStoryboard?: Storyboard,
): Promise<{video: string; storyboard: Storyboard}> {
  await fs.mkdir(jobDir, {recursive: true});
  await ensureAudioAssets();
  const seed = Math.floor(Math.random() * 1_000_000);

  // 1. Story
  onProgress('Menulis cerita', 0.02);
  const storyboard = presetStoryboard ? StoryboardSchema.parse(presetStoryboard) : await writeStoryboard(input);
  await fs.writeFile(path.join(jobDir, 'storyboard.json'), JSON.stringify(storyboard, null, 2));

  // 2. Voice, one clip per scene so scene cuts land exactly between sentences
  const voice = pickVoice(input);
  const clips: {audio: string; words: Word[]; ms: number}[] = [];
  for (const [i, scene] of storyboard.scenes.entries()) {
    onProgress(`Merekam suara ${i + 1}/${storyboard.scenes.length}`, 0.08 + (0.22 * i) / storyboard.scenes.length);
    const audio = path.join(jobDir, `voice-${i}.mp3`);
    const words = await synthesize(scene.narration, voice, input.rate, audio, audio.replace('.mp3', '.words.json'));
    clips.push({audio, words, ms: await durationMs(audio)});
  }

  // 3. Images (sequential: polite to free APIs and light on a small VPS)
  const images: string[] = [];
  for (const [i, scene] of storyboard.scenes.entries()) {
    onProgress(`Membuat gambar ${i + 1}/${storyboard.scenes.length}`, 0.3 + (0.3 * i) / storyboard.scenes.length);
    const out = path.join(jobDir, `scene-${i}.jpg`);
    await generateImage(scene.imagePrompt, out, i, seed);
    images.push(out);
  }

  // 4. Timeline + render
  onProgress('Menyusun video', 0.6);
  const files = await startFileServer();
  try {
    let t = 0;
    const words: Word[] = [];
    const scenes: VideoProps['scenes'] = storyboard.scenes.map((scene, i) => {
      const startMs = t;
      const endMs = t + clips[i].ms + GAP_MS;
      for (const w of clips[i].words) words.push({...w, startMs: w.startMs + startMs, endMs: w.endMs + startMs});
      t = endMs;
      return {
        image: files.url(images[i]),
        audio: files.url(clips[i].audio),
        startMs,
        endMs,
        motion: scene.motion,
        sfx: scene.sfx,
        emphasis: scene.emphasis ?? '',
      };
    });
    const sfx = Object.fromEntries(
      SFX.filter((s) => s !== 'none').map((s) => [s, files.url(path.join(config.assetsDir, 'sfx', `${s}.mp3`))]),
    );
    const props: VideoProps = {
      title: storyboard.title,
      hook: storyboard.hook,
      durationMs: t + TAIL_MS,
      scenes,
      words,
      music: input.music ? files.url(pickMusic(seed)) : null,
      sfx,
    };
    await fs.writeFile(path.join(jobDir, 'props.json'), JSON.stringify(props, null, 2));

    const video = path.join(jobDir, 'video.mp4');
    await renderVideo(props, video, (p) => onProgress('Merender video', 0.6 + 0.4 * p));
    onProgress('Selesai', 1);
    return {video, storyboard};
  } finally {
    files.close();
  }
}
