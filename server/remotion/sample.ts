import type {VideoProps} from '../src/types';

/** Used only by `npm run studio` when no job props are given. */
export const sampleProps: VideoProps = {
  title: 'Contoh',
  hook: 'Kenapa lauk di balik kaca?',
  durationMs: 6000,
  scenes: [
    {image: '', audio: '', startMs: 0, endMs: 3000, motion: 'zoomIn', sfx: 'whoosh', emphasis: ''},
    {image: '', audio: '', startMs: 3000, endMs: 6000, motion: 'panLeft', sfx: 'pop', emphasis: '40 potong'},
  ],
  words: 'Dia menyendok nasi segunung di warteg lalu menyelipkan tiga potong ayam'
    .split(' ')
    .map((text, i) => ({text, startMs: 300 + i * 420, endMs: 300 + i * 420 + 380})),
  music: null,
  sfx: {},
};
