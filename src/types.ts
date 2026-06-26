export interface Lyric {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  animation: 'fade' | 'slide' | 'bounce';
}

export type Resolution = '1080p' | '4K';
export type AspectRatio = '16:9' | '9:16' | '1:1';

export interface ProjectSettings {
  resolution: Resolution;
  aspectRatio: AspectRatio;
  fontColor: string;
}
