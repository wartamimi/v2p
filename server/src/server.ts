/**
 * HTTP API used by the Android app.
 *
 *   POST /api/jobs            {topic | script, language, voice?, durationSec?, music?}  -> {id}
 *   GET  /api/jobs            latest jobs
 *   GET  /api/jobs/:id        status + progress
 *   GET  /api/jobs/:id/video  the MP4 (supports Range for preview streaming)
 *   GET  /api/options         languages and voices
 *   GET  /health
 *
 * Every /api route needs "Authorization: Bearer <API_TOKEN>".
 * Jobs run one at a time, which is what a 2 GB VPS can handle.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import {config} from './config.js';
import {runPipeline} from './pipeline.js';
import {JobInputSchema, LANGUAGES, type JobStatus} from './types.js';

if (!config.apiToken || config.apiToken === 'change-me') {
  console.error('Isi API_TOKEN di .env dengan string acak yang panjang dulu.');
  process.exit(1);
}

const app = Fastify({logger: {level: 'info'}});
const jobs = new Map<string, JobStatus>();
const queue: string[] = [];
let busy = false;

fs.mkdirSync(config.jobsDir, {recursive: true});
// Reload finished jobs after a restart; anything mid-way is marked failed.
for (const id of fs.readdirSync(config.jobsDir)) {
  const f = path.join(config.jobsDir, id, 'status.json');
  if (!fs.existsSync(f)) continue;
  const s = JSON.parse(fs.readFileSync(f, 'utf8')) as JobStatus;
  if (s.state === 'queued' || s.state === 'running') Object.assign(s, {state: 'failed', error: 'Server restart'});
  jobs.set(id, s);
}

function save(s: JobStatus) {
  fs.writeFileSync(path.join(config.jobsDir, s.id, 'status.json'), JSON.stringify(s, null, 2));
}

async function work() {
  if (busy) return;
  const id = queue.shift();
  if (!id) return;
  busy = true;
  const s = jobs.get(id)!;
  s.state = 'running';
  let lastSave = 0;
  try {
    const {storyboard} = await runPipeline(path.join(config.jobsDir, id), s.input, (step, p) => {
      s.step = step;
      s.progress = p;
      if (Date.now() - lastSave > 1000) {
        lastSave = Date.now();
        save(s);
      }
    });
    Object.assign(s, {state: 'done', title: storyboard.title, progress: 1, step: 'Selesai'});
  } catch (e) {
    Object.assign(s, {state: 'failed', error: e instanceof Error ? e.message : String(e)});
    app.log.error(e);
  } finally {
    s.finishedAt = new Date().toISOString();
    save(s);
    busy = false;
    void work();
  }
}

app.addHook('onRequest', async (req, reply) => {
  if (!req.url.startsWith('/api/')) return;
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(token);
  const b = Buffer.from(config.apiToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return reply.code(401).send({error: 'Token salah'});
  }
});

app.get('/health', async () => ({ok: true}));

app.get('/api/options', async () => ({
  languages: Object.entries(LANGUAGES).map(([code, l]) => ({code, label: l.label, voices: l.voices})),
}));

app.post('/api/jobs', async (req, reply) => {
  const parsed = JobInputSchema.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({error: parsed.error.issues.map((i) => i.message).join(', ')});
  const id = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const status: JobStatus = {
    id,
    state: 'queued',
    step: queue.length || busy ? `Antre (${queue.length + 1})` : 'Mulai',
    progress: 0,
    input: parsed.data,
    createdAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.join(config.jobsDir, id), {recursive: true});
  jobs.set(id, status);
  save(status);
  queue.push(id);
  void work();
  return reply.code(201).send({id});
});

app.get('/api/jobs', async () =>
  [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50),
);

app.get<{Params: {id: string}}>('/api/jobs/:id', async (req, reply) => {
  const s = jobs.get(req.params.id);
  return s ?? reply.code(404).send({error: 'Tidak ditemukan'});
});

app.get<{Params: {id: string}}>('/api/jobs/:id/video', async (req, reply) => {
  const s = jobs.get(req.params.id);
  const file = s && path.join(config.jobsDir, s.id, 'video.mp4');
  if (!s || s.state !== 'done' || !file || !fs.existsSync(file)) return reply.code(404).send({error: 'Belum ada video'});
  const size = fs.statSync(file).size;
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  reply.header('Accept-Ranges', 'bytes').header('Content-Type', 'video/mp4');
  reply.header('Content-Disposition', `attachment; filename="v2p-${s.id}.mp4"`);
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Number(range[2]) : size - 1;
    reply.code(206).header('Content-Range', `bytes ${start}-${end}/${size}`).header('Content-Length', end - start + 1);
    return reply.send(fs.createReadStream(file, {start, end}));
  }
  reply.header('Content-Length', size);
  return reply.send(fs.createReadStream(file));
});

app.listen({port: config.port, host: config.host}).then(() => {
  app.log.info(`V2P server siap di port ${config.port}`);
});
