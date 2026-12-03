import fs from 'node:fs/promises';
import {config} from './config.js';
import {ffmpeg} from './media.js';

const PALETTES = [
  ['0x1e3a8a', '0xf472b6'],
  ['0x064e3b', '0xfacc15'],
  ['0x7c2d12', '0x38bdf8'],
  ['0x312e81', '0x34d399'],
  ['0x831843', '0xfde68a'],
  ['0x0f172a', '0xf97316'],
];

/** Generate one 1080x1920 scene image at `out` (.png or .jpg). Falls back to a gradient on failure. */
export async function generateImage(prompt: string, out: string, index: number, seed: number) {
  const provider = config.image.provider;
  try {
    if (provider === 'pollinations') return await pollinations(prompt, out, seed + index);
    if (provider === 'openai') return await openaiCompatible(prompt, out);
  } catch (e) {
    console.warn(`[image] scene ${index + 1} failed, using placeholder: ${String(e)}`);
  }
  await placeholder(out, index);
}

async function save(res: Response, out: string) {
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const type = res.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) throw new Error(`bukan gambar (${type})`);
  const raw = out + '.raw';
  await fs.writeFile(raw, Buffer.from(await res.arrayBuffer()));
  await normalize(raw, out);
}

/** Crop/scale anything to exactly 1080x1920 so every scene lines up. */
async function normalize(input: string, out: string) {
  await ffmpeg([
    '-i', input,
    '-vf', `scale=${config.width}:${config.height}:force_original_aspect_ratio=increase,crop=${config.width}:${config.height}`,
    '-frames:v', '1', '-q:v', '3', out,
  ]);
  await fs.rm(input, {force: true});
}

async function pollinations(prompt: string, out: string, seed: number) {
  const params = new URLSearchParams({
    width: '1080',
    height: '1920',
    model: config.image.pollinationsModel,
    seed: String(seed),
    nologo: 'true',
    private: 'true',
  });
  const headers: Record<string, string> = {};
  if (config.image.pollinationsToken) headers.Authorization = `Bearer ${config.image.pollinationsToken}`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 1500))}?${params}`;
  // Without a token the free tier allows about one image per 45 s per IP and answers
  // 402/429 "Retry after Ns" otherwise, so we wait exactly as long as it asks.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await save(await fetch(url, {headers, signal: AbortSignal.timeout(150_000)}), out);
    } catch (e) {
      lastErr = e;
      const asked = String(e).match(/Retry after (\d+)\s*s/i);
      const waitMs = asked ? (Number(asked[1]) + 2) * 1000 : 5000 * (attempt + 1);
      console.warn(`[image] pollinations busy, retrying in ${Math.round(waitMs / 1000)}s`);
      await new Promise((r) => setTimeout(r, Math.min(waitMs, 90_000)));
    }
  }
  throw lastErr;
}

async function openaiCompatible(prompt: string, out: string) {
  const {baseUrl, apiKey, model} = config.image;
  if (!baseUrl || !apiKey) throw new Error('IMAGE_BASE_URL / IMAGE_API_KEY belum diisi');
  const res = await fetch(baseUrl.replace(/\/+$/, '') + '/images/generations', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`},
    body: JSON.stringify({model, prompt, size: '1024x1792', n: 1}),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as {data?: {b64_json?: string; url?: string}[]};
  const item = data.data?.[0];
  if (item?.b64_json) {
    await fs.writeFile(out + '.raw', Buffer.from(item.b64_json, 'base64'));
    return normalize(out + '.raw', out);
  }
  if (item?.url) return save(await fetch(item.url), out);
  throw new Error('respons gambar kosong');
}

async function placeholder(out: string, index: number) {
  const [a, b] = PALETTES[index % PALETTES.length];
  await ffmpeg([
    '-f', 'lavfi',
    '-i', `gradients=s=${config.width}x${config.height}:c0=${a}:c1=${b}:x0=0:y0=0:x1=${config.width}:y1=${config.height}:d=1`,
    '-frames:v', '1', '-q:v', '3', out,
  ]);
}
