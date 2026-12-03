import {z} from 'zod';

export const LANGUAGES = {
  id: {
    label: 'Bahasa Indonesia',
    writeIn: 'Bahasa Indonesia sehari-hari yang santai dan mudah dipahami',
    voices: ['id-ID-ArdiNeural', 'id-ID-GadisNeural'],
  },
  ms: {
    label: 'Bahasa Melayu (Malaysia)',
    writeIn: 'Bahasa Melayu Malaysia yang santai',
    voices: ['ms-MY-OsmanNeural', 'ms-MY-YasminNeural'],
  },
  bn: {
    label: 'Bahasa Melayu Brunei',
    writeIn:
      'Bahasa Melayu Brunei sehari-hari (gunakan kosa kata dan ungkapan khas Brunei, tetapi tetap mudah dibaca oleh suara Melayu standard)',
    voices: ['ms-MY-OsmanNeural', 'ms-MY-YasminNeural'],
  },
  en: {
    label: 'English',
    writeIn: 'simple, conversational English',
    voices: [
      'en-US-AndrewMultilingualNeural',
      'en-US-AvaMultilingualNeural',
      'en-GB-RyanNeural',
    ],
  },
} as const;

export type LanguageCode = keyof typeof LANGUAGES;

export const SFX = ['none', 'whoosh', 'pop', 'ding', 'boom', 'tick'] as const;
export const MOTIONS = ['zoomIn', 'zoomOut', 'panLeft', 'panRight', 'panUp'] as const;

export const JobInputSchema = z
  .object({
    topic: z.string().trim().min(3).max(500).optional(),
    script: z.string().trim().min(20).max(6000).optional(),
    language: z.enum(['id', 'ms', 'bn', 'en']).default('id'),
    voice: z.string().optional(),
    /** Target length in seconds. */
    durationSec: z.number().int().min(20).max(180).default(60),
    /** Speaking rate offset, e.g. "+8%". */
    rate: z.string().regex(/^[+-]\d{1,2}%$/).default('+8%'),
    music: z.boolean().default(true),
    /** Visual style hint added to every image prompt. */
    style: z.string().max(200).optional(),
  })
  .refine((v) => v.topic || v.script, {message: 'Isi topic atau script'});

export type JobInput = z.infer<typeof JobInputSchema>;

export const StoryboardSchema = z.object({
  title: z.string().min(1),
  hook: z.string().min(1),
  character: z.string().default(''),
  scenes: z
    .array(
      z.object({
        narration: z.string().min(1),
        imagePrompt: z.string().min(1),
        emphasis: z.string().optional().default(''),
        sfx: z.enum(SFX).catch('none').default('none'),
        motion: z.enum(MOTIONS).catch('zoomIn').default('zoomIn'),
      }),
    )
    .min(3)
    .max(20),
  hashtags: z.array(z.string()).optional().default([]),
});

export type Storyboard = z.infer<typeof StoryboardSchema>;

export type Word = {text: string; startMs: number; endMs: number};

/** Props passed to the Remotion composition. All media are http(s) URLs. */
export type VideoProps = {
  title: string;
  hook: string;
  durationMs: number;
  scenes: {
    image: string;
    audio: string;
    startMs: number;
    endMs: number;
    motion: (typeof MOTIONS)[number];
    sfx: (typeof SFX)[number];
    emphasis: string;
  }[];
  words: Word[];
  music: string | null;
  sfx: Record<string, string>;
};

export type JobStatus = {
  id: string;
  state: 'queued' | 'running' | 'done' | 'failed';
  step: string;
  progress: number;
  error?: string;
  input: JobInput;
  title?: string;
  createdAt: string;
  finishedAt?: string;
};
