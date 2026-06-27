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

export type ExportQuality = 'fast' | 'balanced' | 'max';
export type ExportFps = 24 | 30 | 60;
export type ExportEncoderMode = 'auto' | 'x264' | 'gpu';

export interface ExportOptions {
  quality: ExportQuality;
  fps: ExportFps;
  filenamePrefix: string;
  encoderMode: ExportEncoderMode;
}

export type MediaType = 'video' | 'image';
export type TimelineMaster = 'audio' | 'video' | 'project';

export interface RenderTimeline {
  mediaType: MediaType;
  master: TimelineMaster;
  projectDuration: number;
  renderDuration: number;
  audioPresent: boolean;
  audioDuration?: number;
  videoDuration?: number;
  imageCount: number;
  slideDurations?: number[];
}

export interface ExportProjectPayload {
  timeline: RenderTimeline;
  lyrics: Lyric[];
  settings: ProjectSettings;
  exportOptions: ExportOptions;
}
