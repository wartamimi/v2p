import {config} from './config.js';
import {LANGUAGES, MOTIONS, SFX, StoryboardSchema, type JobInput, type Storyboard} from './types.js';

const DEFAULT_STYLE =
  '3D animated cartoon style, cute stylized characters with big expressive eyes, soft cinematic lighting, vibrant colors, detailed background, vertical 9:16 composition';

function systemPrompt(input: JobInput): string {
  const lang = LANGUAGES[input.language];
  const words = Math.round(input.durationSec * 2.4);
  const scenes = Math.max(4, Math.min(14, Math.round(input.durationSec / 5.5)));
  return `You write viral short-form story videos (YouTube Shorts / TikTok) that are narrated by one voice over animated 3D cartoon scenes.

Story pattern that performs well:
1. Opening line is a hook: a surprising claim, a question, or an odd situation that makes people stop scrolling.
2. Short, concrete, visual events that escalate. One main character with a name.
3. A twist, reveal, or lesson at the end, then a punchy closing line.
Write like a storyteller talking to a friend. No greetings, no "in this video", no calls to subscribe.

Rules:
- Narration language: ${lang.writeIn}.
- Total narration about ${words} words (~${input.durationSec} seconds), split into ${scenes} scenes. Each scene's narration is 1-3 short sentences.
- Write numbers as words when they are spoken.
- imagePrompt is ALWAYS in English and describes one still frame: who, doing what, where, camera angle, mood. Start every imagePrompt with the character description so the character looks the same in every scene. No text, letters, logos or captions in the image.
- emphasis: optional 1-4 word on-screen label for that scene (same language as narration), or "" for none. Use it for key numbers, names, or the twist.
- sfx: one of ${SFX.join(', ')}. Use sparingly: whoosh for scene jumps, pop for small reveals, ding for ideas, boom for the twist, tick for time pressure.
- motion: one of ${MOTIONS.join(', ')}; vary it between scenes.
- hook: 2-6 word title shown on screen during the first seconds (same language as narration).
- character: one English sentence describing the main character's fixed look (age, hair, clothes, colours).

Reply with JSON only, matching:
{"title": string, "hook": string, "character": string, "scenes": [{"narration": string, "imagePrompt": string, "emphasis": string, "sfx": string, "motion": string}], "hashtags": string[]}`;
}

function userPrompt(input: JobInput): string {
  if (input.script) {
    return `Turn this script into the storyboard. Keep the wording of the narration as close to the original as possible, only splitting it into scenes and fixing obvious typos:\n\n${input.script}`;
  }
  return `Topic / idea: ${input.topic}`;
}

async function chat(p: (typeof config.llm)[number], system: string, user: string): Promise<string> {
  // A bare host (https://api.deepseek.com) gets /v1; a base with a path is used as given.
  const base = p.baseUrl.replace(/\/+$/, '');
  const url = base + (new URL(base).pathname.length > 1 ? '' : '/v1') + '/chat/completions';
  const res = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${p.apiKey}`},
    body: JSON.stringify({
      model: p.model,
      messages: [
        {role: 'system', content: system},
        {role: 'user', content: user},
      ],
      temperature: 0.9,
      response_format: {type: 'json_object'},
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`LLM ${p.model} HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {choices?: {message?: {content?: string}}[]};
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error(`LLM ${p.model} returned no content`);
  return content;
}

function parseJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function writeStoryboard(input: JobInput): Promise<Storyboard> {
  if (config.llm.length === 0) throw new Error('Belum ada LLM_BASE_URL / LLM_API_KEY / LLM_MODEL di .env');
  const system = systemPrompt(input);
  const user = userPrompt(input);
  const errors: string[] = [];
  for (const provider of config.llm) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const board = StoryboardSchema.parse(parseJson(await chat(provider, system, user)));
        return withStyle(board, input.style);
      } catch (e) {
        errors.push(String(e instanceof Error ? e.message : e));
      }
    }
  }
  throw new Error('Gagal menulis cerita: ' + errors.join(' | '));
}

export function withStyle(board: Storyboard, style?: string): Storyboard {
  const s = style?.trim() || DEFAULT_STYLE;
  return {
    ...board,
    scenes: board.scenes.map((sc) => ({...sc, imagePrompt: `${sc.imagePrompt}. ${s}`})),
  };
}
