import React, {useMemo} from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  Easing,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {VideoProps, Word} from '../src/types';

const FADE = 10; // frames of cross-fade between scenes
const FONT = '"Montserrat", "Poppins", "Arial Black", "Noto Sans", Arial, sans-serif';
const ACCENT = '#FFE14D';

const ms2f = (ms: number, fps: number) => Math.round((ms / 1000) * fps);

export const StoryVideo: React.FC<VideoProps> = (props) => {
  const {fps, durationInFrames} = useVideoConfig();
  return (
    <AbsoluteFill style={{backgroundColor: '#0b0b12', fontFamily: FONT}}>
      {props.scenes.map((scene, i) => {
        const from = ms2f(scene.startMs, fps);
        const isLast = i === props.scenes.length - 1;
        const dur = (isLast ? durationInFrames : ms2f(scene.endMs, fps)) - from + (isLast ? 0 : FADE);
        return (
          <Sequence key={i} from={from} durationInFrames={Math.max(1, dur)} name={`Scene ${i + 1}`}>
            <SceneVisual image={scene.image} motion={scene.motion} index={i} />
            {scene.emphasis ? <Emphasis text={scene.emphasis} /> : null}
          </Sequence>
        );
      })}

      <Vignette />
      <ProgressBar />
      <Sequence durationInFrames={Math.round(fps * 2.8)} name="Hook">
        <Hook text={props.hook} />
      </Sequence>
      <Captions words={props.words} />

      {/* Audio */}
      {props.scenes.map((scene, i) =>
        scene.audio ? (
          <Sequence key={`a${i}`} from={ms2f(scene.startMs, fps)} name={`Voice ${i + 1}`}>
            <Audio src={scene.audio} />
          </Sequence>
        ) : null,
      )}
      {props.scenes.map((scene, i) =>
        scene.sfx !== 'none' && props.sfx[scene.sfx] ? (
          <Sequence key={`s${i}`} from={Math.max(0, ms2f(scene.startMs, fps) - 4)} name={`SFX ${scene.sfx}`}>
            <Audio src={props.sfx[scene.sfx]} volume={0.55} />
          </Sequence>
        ) : null,
      )}
      {props.music ? (
        <Audio
          src={props.music}
          loop
          volume={(f) =>
            interpolate(f, [0, fps, durationInFrames - fps * 1.5, durationInFrames], [0, 0.13, 0.13, 0], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            })
          }
        />
      ) : null}
    </AbsoluteFill>
  );
};

const SceneVisual: React.FC<{image: string; motion: VideoProps['scenes'][number]['motion']; index: number}> = ({
  image,
  motion,
  index,
}) => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const t = interpolate(frame, [0, durationInFrames], [0, 1], {
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.quad),
  });
  const opacity = interpolate(frame, [0, FADE], [index === 0 ? 1 : 0, 1], {extrapolateRight: 'clamp'});

  let scale = 1.12;
  let x = 0;
  let y = 0;
  switch (motion) {
    case 'zoomIn':
      scale = 1.05 + 0.18 * t;
      break;
    case 'zoomOut':
      scale = 1.23 - 0.18 * t;
      break;
    case 'panLeft':
      x = 50 - 100 * t;
      break;
    case 'panRight':
      x = -50 + 100 * t;
      break;
    case 'panUp':
      y = 60 - 120 * t;
      break;
  }
  // Gentle "breathing" so still images never look frozen.
  const sway = Math.sin(frame / 22) * 4;

  return (
    <AbsoluteFill style={{opacity, overflow: 'hidden'}}>
      {image ? (
        <Img
          src={image}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `translate(${x}px, ${y + sway}px) scale(${scale})`,
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background: `linear-gradient(${140 + index * 40}deg, #1e3a8a, #db2777)`,
            transform: `scale(${scale})`,
          }}
        />
      )}
    </AbsoluteFill>
  );
};

const Vignette: React.FC = () => (
  <AbsoluteFill
    style={{
      background:
        'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.65) 100%)',
    }}
  />
);

const ProgressBar: React.FC = () => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        height: 10,
        width: `${(frame / durationInFrames) * 100}%`,
        background: ACCENT,
        boxShadow: '0 0 18px rgba(255,225,77,0.8)',
      }}
    />
  );
};

const Hook: React.FC<{text: string}> = ({text}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const enter = spring({frame, fps, config: {damping: 12, stiffness: 140}});
  const exit = interpolate(frame, [durationInFrames - 8, durationInFrames], [1, 0], {
    extrapolateLeft: 'clamp',
  });
  return (
    <AbsoluteFill style={{alignItems: 'center', top: 230, opacity: exit}}>
      <div
        style={{
          transform: `scale(${0.6 + 0.4 * enter}) rotate(${(1 - enter) * -6}deg)`,
          background: ACCENT,
          color: '#111',
          fontSize: 78,
          fontWeight: 900,
          lineHeight: 1.08,
          padding: '26px 40px',
          borderRadius: 28,
          maxWidth: 900,
          textAlign: 'center',
          boxShadow: '0 18px 50px rgba(0,0,0,0.45)',
          textTransform: 'uppercase',
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

const Emphasis: React.FC<{text: string}> = ({text}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const delay = 8;
  const s = spring({frame: frame - delay, fps, config: {damping: 9, stiffness: 160}});
  if (frame < delay) return null;
  return (
    <AbsoluteFill style={{alignItems: 'center', top: 560}}>
      <div
        style={{
          transform: `scale(${s}) rotate(-3deg)`,
          color: '#fff',
          background: 'rgba(17,17,17,0.82)',
          border: `6px solid ${ACCENT}`,
          fontSize: 64,
          fontWeight: 900,
          padding: '14px 34px',
          borderRadius: 20,
          textTransform: 'uppercase',
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

type Group = {words: Word[]; startMs: number; endMs: number};

function groupWords(words: Word[]): Group[] {
  const groups: Group[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length === 0) return;
    groups.push({words: cur, startMs: cur[0].startMs, endMs: cur[cur.length - 1].endMs});
    cur = [];
  };
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (prev && (w.startMs - prev.endMs > 400 || cur.length >= 3)) flush();
    cur.push(w);
    if (/[.!?,;:]$/.test(w.text)) flush();
  });
  flush();
  // Keep each group on screen until the next one starts (no flicker in short gaps).
  return groups.map((g, i) => ({
    ...g,
    endMs: groups[i + 1] ? Math.min(groups[i + 1].startMs, g.endMs + 600) : g.endMs + 500,
  }));
}

const Captions: React.FC<{words: Word[]}> = ({words}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const groups = useMemo(() => groupWords(words), [words]);
  const nowMs = (frame / fps) * 1000;
  const group = groups.find((g) => nowMs >= g.startMs && nowMs < g.endMs);
  if (!group) return null;
  const local = frame - ms2f(group.startMs, fps);
  const pop = spring({frame: local, fps, config: {damping: 14, stiffness: 220}, durationInFrames: 8});

  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 470}}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '6px 30px',
          maxWidth: 940,
          transform: `scale(${0.85 + 0.15 * pop})`,
        }}
      >
        {group.words.map((w, i) => {
          const active = nowMs >= w.startMs && nowMs < (group.words[i + 1]?.startMs ?? group.endMs);
          return (
            <span
              key={i}
              style={{
                fontSize: 88,
                fontWeight: 900,
                lineHeight: 1.1,
                color: active ? ACCENT : '#fff',
                WebkitTextStroke: '14px #000',
                paintOrder: 'stroke fill',
                textShadow: '0 8px 24px rgba(0,0,0,0.6)',
                textTransform: 'uppercase',
                transform: active ? 'scale(1.05)' : 'none',
                display: 'inline-block',
              }}
            >
              {w.text.replace(/[.,;:]$/, '')}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
