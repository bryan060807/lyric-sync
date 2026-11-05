export interface Lyric {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  animation: 'fade' | 'slide' | 'bounce';
  appearance?: LyricAppearance;
}

export type Resolution = '1080p' | '4K';
export type AspectRatio = '16:9' | '9:16' | '1:1';

export type LyricFontFamily = 'Montserrat' | 'Arial' | 'Impact' | 'Georgia' | 'Trebuchet MS' | 'Courier New';
export type TextStylePreset = 'clean' | 'neon' | 'cinematic' | 'karaoke' | 'dreamy' | 'trap';
export type TextAnimation = 'fade-up' | 'slide-up' | 'pop' | 'scale-punch' | 'glow-pulse';
export type TextTransform = 'none' | 'uppercase';
export type TextWeight = 'normal' | 'bold' | 'extrabold';

export interface ProjectSettings {
  resolution: Resolution;
  aspectRatio: AspectRatio;
  fontColor: string;
  fontFamily: LyricFontFamily;
  fontSize: number;
  textStylePreset: TextStylePreset;
  textAnimation: TextAnimation;
  textTransform: TextTransform;
  textWeight: TextWeight;
  outlineColor: string;
  outlineWidth: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
  glowColor: string;
  glowIntensity: number;
  backgroundEnabled: boolean;
  backgroundColor: string;
  backgroundOpacity: number;
  backgroundRadius: number;
  letterSpacing: number;
  lineHeight: number;
  verticalPosition: number;
}

export interface LyricAppearance {
  textStylePreset?: TextStylePreset;
  fontFamily?: LyricFontFamily;
  fontSize?: number;
  fontColor?: string;
  textWeight?: TextWeight;
  textAnimation?: TextAnimation;
  x?: number;
  y?: number;
  orientation?: 'horizontal' | 'vertical-down' | 'vertical-up';
}

export type ExportQuality = 'draft' | 'fast' | 'balanced' | 'max';
export type ExportFps = 24 | 30 | 60;
export type ExportEncoderMode = 'auto' | 'x264' | 'gpu';
export type ExportWatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface ExportWatermarkOptions {
  enabled: boolean;
  position: ExportWatermarkPosition;
  sizePx: number;
  marginPx: number;
  opacity: number;
}

export interface ExportOptions {
  quality: ExportQuality;
  fps: ExportFps;
  filenamePrefix: string;
  encoderMode: ExportEncoderMode;
  watermark?: ExportWatermarkOptions;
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
