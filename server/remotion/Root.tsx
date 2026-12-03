import {Composition} from 'remotion';
import type {VideoProps} from '../src/types';
import {StoryVideo} from './StoryVideo';
import {sampleProps} from './sample';

export const FPS = 30;

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Story"
    component={StoryVideo}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={FPS * 10}
    defaultProps={sampleProps as VideoProps}
    calculateMetadata={({props}) => ({
      durationInFrames: Math.max(FPS, Math.ceil((props.durationMs / 1000) * FPS)),
    })}
  />
);
