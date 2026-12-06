import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Minimal .env loader so the server needs no extra dependency. */
function loadDotEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const value = m[2].replace(/^['"]|['"]$/g, '');
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}
loadDotEnv();

const env = (k: string, d = '') => process.env[k]?.trim() || d;

export const config = {
  port: Number(env('PORT', '8080')),
  // 127.0.0.1 = only reachable through the SSH tunnel of the Android app (port stays closed to the internet).
  host: env('HOST', '0.0.0.0'),
  apiToken: env('API_TOKEN'),
  jobsDir: path.resolve(ROOT, env('JOBS_DIR', './jobs')),
  assetsDir: path.join(ROOT, 'assets'),
  python: env('PYTHON', 'python3'),
  llm: [
    {baseUrl: env('LLM_BASE_URL'), apiKey: env('LLM_API_KEY'), model: env('LLM_MODEL')},
    {baseUrl: env('LLM2_BASE_URL'), apiKey: env('LLM2_API_KEY'), model: env('LLM2_MODEL')},
  ].filter((p) => p.baseUrl && p.apiKey && p.model),
  tts: env('TTS_PROVIDER', 'edge') as 'edge' | 'mock',
  image: {
    provider: env('IMAGE_PROVIDER', 'pollinations') as 'pollinations' | 'openai' | 'placeholder',
    baseUrl: env('IMAGE_BASE_URL'),
    apiKey: env('IMAGE_API_KEY'),
    model: env('IMAGE_MODEL'),
    pollinationsModel: env('POLLINATIONS_MODEL', 'flux'),
    pollinationsToken: env('POLLINATIONS_TOKEN'),
  },
  render: {
    concurrency: Number(env('RENDER_CONCURRENCY', '1')),
    lowMemory: env('RENDER_LOW_MEMORY', '1') === '1',
    browser: env('REMOTION_BROWSER') || null,
  },
  width: 1080,
  height: 1920,
  fps: 30,
};
