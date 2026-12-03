import fs from 'node:fs';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {config, ROOT} from './config.js';
import type {VideoProps} from './types.js';

let bundlePromise: Promise<string> | null = null;

function getBundle() {
  bundlePromise ??= bundle({
    entryPoint: path.join(ROOT, 'remotion', 'index.ts'),
    onProgress: () => undefined,
  });
  return bundlePromise;
}

const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
};

/**
 * Tiny local file server so the headless browser can load job images and audio
 * over http (Remotion cannot read arbitrary local paths). Only serves the jobs and
 * assets folders, only on 127.0.0.1, only while a render is running.
 */
export async function startFileServer(): Promise<{url: (file: string) => string; close: () => void}> {
  const roots = [config.jobsDir, config.assetsDir].map((r) => path.resolve(r));
  const server = http.createServer((req, res) => {
    const file = path.resolve('/' + decodeURIComponent((req.url ?? '/').split('?')[0]).slice(1));
    if (!roots.some((r) => file.startsWith(r + path.sep)) || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    const size = fs.statSync(file).size;
    const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Number(range[2]) : size - 1;
      res.writeHead(206, {
        'Content-Type': type,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
      });
      fs.createReadStream(file, {start, end}).pipe(res);
      return;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': size,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
    });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const {port} = server.address() as AddressInfo;
  return {
    url: (file) => `http://127.0.0.1:${port}${path.resolve(file).split(path.sep).map(encodeURIComponent).join('/')}`,
    close: () => server.close(),
  };
}

export async function renderVideo(
  props: VideoProps,
  outFile: string,
  onProgress: (p: number) => void,
): Promise<void> {
  const serveUrl = await getBundle();
  const common = {
    serveUrl,
    inputProps: props,
    browserExecutable: config.render.browser,
    chromiumOptions: {gl: 'swangle' as const},
  };
  const composition = await selectComposition({...common, id: 'Story'});
  await renderMedia({
    ...common,
    composition,
    codec: 'h264',
    crf: 20,
    audioBitrate: '192k',
    outputLocation: outFile,
    concurrency: config.render.concurrency,
    disallowParallelEncoding: config.render.lowMemory,
    offthreadVideoCacheSizeInBytes: 128 * 1024 * 1024,
    onProgress: ({progress}) => onProgress(progress),
  });
}
