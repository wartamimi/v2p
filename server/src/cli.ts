/**
 * Make one video from the command line.
 *
 *   npm run generate -- --topic "Kenapa lauk warteg di balik kaca" --lang id
 *   npm run generate -- --script naskah.txt --lang bn --duration 90
 *   npm run generate -- --storyboard examples/warteg.json   (skips the AI writer)
 */
import fs from 'node:fs';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {config} from './config.js';
import {runPipeline} from './pipeline.js';
import {JobInputSchema, type Storyboard} from './types.js';

const {values} = parseArgs({
  options: {
    topic: {type: 'string'},
    script: {type: 'string'},
    storyboard: {type: 'string'},
    lang: {type: 'string', default: 'id'},
    voice: {type: 'string'},
    duration: {type: 'string', default: '60'},
    'no-music': {type: 'boolean', default: false},
    out: {type: 'string'},
  },
});

const storyboard = values.storyboard
  ? (JSON.parse(fs.readFileSync(values.storyboard, 'utf8')) as Storyboard)
  : undefined;

const input = JobInputSchema.parse({
  topic: values.topic ?? (storyboard ? storyboard.title : undefined),
  script: values.script ? fs.readFileSync(values.script, 'utf8') : undefined,
  language: values.lang,
  voice: values.voice,
  durationSec: Number(values.duration),
  music: !values['no-music'],
});

const id = new Date().toISOString().replace(/[:.]/g, '-');
const jobDir = path.join(config.jobsDir, `cli-${id}`);
const started = Date.now();

runPipeline(
  jobDir,
  input,
  (step, p) => process.stdout.write(`\r[${Math.round(p * 100).toString().padStart(3)}%] ${step}`.padEnd(60)),
  storyboard,
)
  .then(({video}) => {
    let final = video;
    if (values.out) {
      fs.mkdirSync(path.dirname(path.resolve(values.out)), {recursive: true});
      fs.copyFileSync(video, values.out);
      final = values.out;
    }
    console.log(`\nVideo siap: ${final} (${((Date.now() - started) / 1000).toFixed(0)} detik)`);
  })
  .catch((e) => {
    console.error('\nGagal:', e);
    process.exit(1);
  });
