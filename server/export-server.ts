import express from 'express';
import multer from 'multer';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import type {
  ExportEncoderMode,
  ExportFps,
  ExportOptions,
  ExportProjectPayload,
  ExportQuality,
  Lyric,
  MediaType,
  ProjectSettings,
  RenderTimeline,
  TimelineMaster,
} from '../src/types';
import { normalizeProjectSettings, resolveLyricAppearance } from '../src/stylePresets';

interface RenderPlan {
  mediaType: MediaType;
  master: TimelineMaster;
  renderDuration: number;
  imageCount: number;
  slideDurations: number[];
  audioPresent: boolean;
  videoDuration?: number;
  loopVideo: boolean;
}

const HOST = '127.0.0.1';
const PORT = Number(process.env.LYRICSYNC_API_PORT || '3212');
const MAX_UPLOAD_MB = Number(process.env.LYRICSYNC_MAX_UPLOAD_MB || '1024');
const FFMPEG_BIN = process.env.FFMPEG_BIN || 'ffmpeg';
const EXPORT_PRESET = process.env.LYRICSYNC_EXPORT_PRESET || 'draft';
const BITRATE_1080P = process.env.LYRICSYNC_BITRATE_1080P;
const BITRATE_4K = process.env.LYRICSYNC_BITRATE_4K;
const OUTPUT_FPS = process.env.LYRICSYNC_OUTPUT_FPS || '24';
const WATERMARK_PATH = process.env.LYRICSYNC_WATERMARK_PATH || path.join(process.cwd(), 'public', 'watermark.png');
const ALIGNER_BIN = process.env.LYRICSYNC_ALIGNER_BIN || 'npx';
const ALIGNER_TIMEOUT_MS = Number(process.env.LYRICSYNC_ALIGNER_TIMEOUT_MS || '900000');
const ALIGN_DEBUG_DIR = process.env.LYRICSYNC_ALIGN_DEBUG_DIR || path.join(process.cwd(), '.lyricsync-align-debug');
const ALIGN_DEBUG_ENABLED = process.env.LYRICSYNC_ALIGN_DEBUG_ENABLED !== 'false';
const ALIGN_DEBUG_MAX_RUNS = Number(process.env.LYRICSYNC_ALIGN_DEBUG_MAX_RUNS || '12');
const ALIGN_ISOLATE_VOCALS = process.env.LYRICSYNC_ALIGN_ISOLATE_VOCALS !== 'false';
const ALIGN_CLEANUP_ENABLED = process.env.LYRICSYNC_ALIGN_CLEANUP_ENABLED !== 'false';
const ALIGN_LINE_LEAD_SECONDS = Number(process.env.LYRICSYNC_ALIGN_LINE_LEAD_SECONDS || '0.06');
const ALIGN_LINE_END_GAP_SECONDS = Number(process.env.LYRICSYNC_ALIGN_LINE_END_GAP_SECONDS || '0.04');
const ALIGN_MIN_LINE_DURATION_SECONDS = Number(process.env.LYRICSYNC_ALIGN_MIN_LINE_DURATION_SECONDS || '0.35');
const ALIGN_MAX_SHORT_GAP_FILL_SECONDS = Number(process.env.LYRICSYNC_ALIGN_MAX_SHORT_GAP_FILL_SECONDS || '1.25');
const WATERMARK_REMOVE_BACKGROUND = process.env.LYRICSYNC_WATERMARK_REMOVE_BACKGROUND !== 'false';
const WATERMARK_KEY_COLOR = process.env.LYRICSYNC_WATERMARK_KEY_COLOR || '0x000000';
const WATERMARK_KEY_SIMILARITY = Number(process.env.LYRICSYNC_WATERMARK_KEY_SIMILARITY || '0.18');
const WATERMARK_KEY_BLEND = Number(process.env.LYRICSYNC_WATERMARK_KEY_BLEND || '0.08');
const TMP_ROOT = path.join(os.tmpdir(), 'lyricsync-export');

// Multer writes uploads before the route handler runs, so its destination must
// already exist. The OS may remove this temporary directory between restarts.
await fs.mkdir(TMP_ROOT, { recursive: true });

const upload = multer({
  dest: TMP_ROOT,
  limits: {
    fileSize: MAX_UPLOAD_MB * 1024 * 1024,
    files: 64,
  },
});

const app = express();

function ffmpegAvailable() {
  const result = spawnSync(FFMPEG_BIN, ['-version'], { encoding: 'utf-8' });
  return result.status === 0;
}

function availableFfmpegEncoders() {
  const result = spawnSync(FFMPEG_BIN, ['-hide_banner', '-encoders'], { encoding: 'utf-8' });
  if (result.status !== 0) return '';
  return `${result.stdout || ''}\n${result.stderr || ''}`;
}

function hasEncoder(encoders: string, encoderName: string) {
  return encoders.split(/\s+/).includes(encoderName);
}

type VideoEncoder = 'libx264' | 'h264_nvenc' | 'libopenh264' | 'mpeg4';
type Availability = 'available' | 'missing';

interface FfmpegCapabilities {
  ffmpeg: Availability;
  encoders: Record<'libx264' | 'libopenh264' | 'h264_nvenc' | 'h264_vaapi' | 'mpeg4', Availability>;
  nvencDeviceDetected: boolean;
  vaapiRenderNodes: string[];
}

function detectRenderNodes() {
  const driPath = '/dev/dri';
  if (!existsSync(driPath)) return [];

  try {
    return readdirSync(driPath)
      .filter((name) => /^renderD\d+$/.test(name))
      .map((name) => path.join(driPath, name));
  } catch {
    return [];
  }
}

function detectFfmpegCapabilities(): FfmpegCapabilities {
  if (!ffmpegAvailable()) {
    return {
      ffmpeg: 'missing',
      encoders: {
        libx264: 'missing',
        libopenh264: 'missing',
        h264_nvenc: 'missing',
        h264_vaapi: 'missing',
        mpeg4: 'missing',
      },
      nvencDeviceDetected: false,
      vaapiRenderNodes: [],
    };
  }

  const encoders = availableFfmpegEncoders();
  return {
    ffmpeg: 'available',
    encoders: {
      libx264: hasEncoder(encoders, 'libx264') ? 'available' : 'missing',
      libopenh264: hasEncoder(encoders, 'libopenh264') ? 'available' : 'missing',
      h264_nvenc: hasEncoder(encoders, 'h264_nvenc') ? 'available' : 'missing',
      h264_vaapi: hasEncoder(encoders, 'h264_vaapi') ? 'available' : 'missing',
      mpeg4: hasEncoder(encoders, 'mpeg4') ? 'available' : 'missing',
    },
    nvencDeviceDetected: existsSync('/dev/nvidia0') || existsSync('/dev/nvidiactl'),
    vaapiRenderNodes: detectRenderNodes(),
  };
}

function selectVideoEncoder(capabilities: FfmpegCapabilities, mode: ExportEncoderMode): VideoEncoder | null {
  const available = (encoder: keyof FfmpegCapabilities['encoders']) => (
    capabilities.encoders[encoder] === 'available'
  );
  const nvencUsable = available('h264_nvenc') && capabilities.nvencDeviceDetected;

  // libx264 remains first even when GPU use is allowed. GPU mode controls
  // whether NVENC may be used as the next fallback, never whether x264 is skipped.
  if (available('libx264')) return 'libx264';
  if (mode !== 'x264' && nvencUsable) return 'h264_nvenc';
  if (available('libopenh264')) return 'libopenh264';
  if (available('mpeg4')) return 'mpeg4';
  return null;
}

function resolutionFor(settings: ProjectSettings) {
  const longEdge = settings.resolution === '4K' ? 3840 : 1920;
  const shortEdge = settings.resolution === '4K' ? 2160 : 1080;

  if (settings.aspectRatio === '9:16') {
    return { width: shortEdge, height: longEdge };
  }
  if (settings.aspectRatio === '1:1') {
    return { width: shortEdge, height: shortEdge };
  }
  return { width: longEdge, height: shortEdge };
}

function renderResolutionFor(settings: ProjectSettings, quality: ExportQuality) {
  if (quality !== 'draft') {
    return resolutionFor(settings);
  }

  if (settings.aspectRatio === '9:16') {
    return { width: 720, height: 1280 };
  }
  if (settings.aspectRatio === '1:1') {
    return { width: 720, height: 720 };
  }
  return { width: 1280, height: 720 };
}

function assTime(seconds: number) {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe % 1) * 100);
  return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${centis.toString().padStart(2, '0')}`;
}

function escapeAssText(value: string) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N');
}

function escapeAssColor(hex: string, alpha = 0) {
  const fallback = 'FFFFFF';
  const normalized = /^#[0-9a-f]{6}$/i.test(hex || '') ? hex.slice(1) : fallback;
  const rr = normalized.slice(0, 2);
  const gg = normalized.slice(2, 4);
  const bb = normalized.slice(4, 6);
  const aa = Math.round(Math.min(1, Math.max(0, alpha)) * 255).toString(16).padStart(2, '0').toUpperCase();
  // ASS color format is &HAABBGGRR where AA is transparency.
  return `&H${aa}${bb}${gg}${rr}`;
}

function assWeight(weight: ProjectSettings['textWeight']) {
  return weight === 'normal' ? 0 : -1;
}

function transformLyricText(value: string, settings: ProjectSettings) {
  const next = settings.textTransform === 'uppercase' ? String(value || '').toUpperCase() : String(value || '');
  return escapeAssText(next);
}

function assAnimationTags(settings: ProjectSettings, x: number, y: number, durationSeconds: number) {
  const enterMs = Math.max(100, Math.min(420, Math.round(durationSeconds * 250)));
  const finalScaleY = Math.max(75, Math.min(150, Math.round(settings.lineHeight * 100)));
  switch (settings.textAnimation) {
    case 'slide-up':
      return `\\move(${x},${y + 42},${x},${y},0,${enterMs})\\fad(120,180)`;
    case 'pop':
      return `\\pos(${x},${y})\\fscx78\\fscy${Math.round(finalScaleY * 0.78)}\\t(0,${enterMs},\\fscx100\\fscy${finalScaleY})\\fad(90,160)`;
    case 'scale-punch':
      return `\\pos(${x},${y})\\fscx120\\fscy${Math.round(finalScaleY * 1.2)}\\t(0,${enterMs},\\fscx100\\fscy${finalScaleY})\\fad(80,150)`;
    case 'glow-pulse':
      return `\\pos(${x},${y})\\fad(180,180)`;
    case 'fade-up':
    default:
      return `\\move(${x},${y + 24},${x},${y},0,${enterMs})\\fad(220,180)`;
  }
}

async function writeAssFile(project: ExportProjectPayload, plan: RenderPlan, filePath: string) {
  // LyricSync JSON remains the editable project format. ASS is a temporary,
  // generated render intermediate used only to burn lyric overlays into export.
  const { width, height } = renderResolutionFor(project.settings, project.exportOptions.quality);
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'ScaledBorderAndShadow: yes',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  ];
  const events = [
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const styleIds = new Map<string, number>();
  const sortedLyrics = [...project.lyrics].sort((a, b) => a.startTime - b.startTime);
  for (const lyric of sortedLyrics) {
    if (!lyric.text?.trim()) continue;
    const start = Math.max(0, lyric.startTime);
    if (start >= plan.renderDuration) continue;
    const end = Math.min(plan.renderDuration, Math.max(start + 0.1, lyric.endTime));
    const duration = end - start;
    const { settings, x, y, rotation } = resolveLyricAppearance(project.settings, lyric.appearance);
    const fontSize = Math.round(settings.fontSize * (height / 1080));
    const positionX = Math.round(width * x / 100);
    const desiredY = Math.round(height * y / 100);
    const positionY = lyric.appearance
      ? desiredY
      : Math.max(Math.round(fontSize / 2), Math.min(height - Math.round(fontSize / 2), desiredY));
    const styleKey = JSON.stringify(settings);
    let styleId = styleIds.get(styleKey);
    if (styleId === undefined) {
      styleId = styleIds.size;
      styleIds.set(styleKey, styleId);
      const primaryColor = escapeAssColor(settings.fontColor);
      const outlineColor = escapeAssColor(settings.outlineColor || '#000000');
      const shadowColor = escapeAssColor(settings.shadowColor || '#000000', 0.12);
      const backgroundColor = escapeAssColor(
        settings.backgroundColor || '#000000',
        1 - settings.backgroundOpacity,
      );
      const glowAlpha = 1 - Math.min(0.82, settings.glowIntensity * 0.55);
      const glowColor = escapeAssColor(settings.glowColor || '#ffffff', glowAlpha);
      const fontFamily = String(settings.fontFamily || 'Montserrat').replace(/,/g, ' ').trim() || 'Montserrat';
      const outlineWidth = Math.max(0, Math.min(8, Number(settings.outlineWidth) || 0));
      const spacing = Math.max(-4, Math.min(12, Number(settings.letterSpacing) || 0));
      const lineHeightScale = Math.max(75, Math.min(150, Math.round(settings.lineHeight * 100)));
      const backgroundPadding = Math.max(4, Math.min(16, Math.round(4 + settings.backgroundRadius / 8)));
      const glowOutline = Math.max(1, Math.min(10, outlineWidth + settings.glowIntensity * 4));

      lines.push(
        `Style: Default${styleId},${fontFamily},${fontSize},${primaryColor},&H000000FF,${outlineColor},&HFF000000,${assWeight(settings.textWeight)},0,0,0,100,${lineHeightScale},${spacing},0,1,${outlineWidth},0,5,80,80,0,1`,
        `Style: Shadow${styleId},${fontFamily},${fontSize},${shadowColor},&H000000FF,${shadowColor},&HFF000000,${assWeight(settings.textWeight)},0,0,0,100,${lineHeightScale},${spacing},0,1,0,0,5,80,80,0,1`,
        `Style: Glow${styleId},${fontFamily},${fontSize},${glowColor},&H000000FF,${glowColor},&HFF000000,${assWeight(settings.textWeight)},0,0,0,100,${lineHeightScale},${spacing},0,1,${glowOutline},0,5,80,80,0,1`,
        `Style: Box${styleId},${fontFamily},${fontSize},&HFF000000,&HFF000000,${backgroundColor},${backgroundColor},${assWeight(settings.textWeight)},0,0,0,100,${lineHeightScale},${spacing},0,3,${backgroundPadding},0,5,80,80,0,1`,
      );
    }
    const text = transformLyricText(lyric.text, settings);
    const rotationTag = rotation ? `\\frz${-rotation}` : '';
    const animationTags = assAnimationTags(settings, positionX, positionY, duration) + rotationTag;
    if (settings.backgroundEnabled) {
      events.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Box${styleId},,0,0,0,,{${animationTags}}${text}`);
    }
    if (settings.shadowBlur > 0 || settings.shadowOffsetY !== 0) {
      const shadowY = positionY + Math.round(settings.shadowOffsetY);
      const shadowTags = `\\pos(${positionX},${shadowY})\\blur${Math.max(0, settings.shadowBlur / 4).toFixed(1)}\\fad(180,160)`;
      events.push(`Dialogue: 1,${assTime(start)},${assTime(end)},Shadow${styleId},,0,0,0,,{${shadowTags}${rotationTag}}${text}`);
    }
    if (settings.glowIntensity > 0) {
      const glowTags = `${animationTags}\\blur${(1.5 + settings.glowIntensity * 5).toFixed(1)}`;
      events.push(`Dialogue: 2,${assTime(start)},${assTime(end)},Glow${styleId},,0,0,0,,{${glowTags}}${text}`);
    }
    events.push(`Dialogue: 3,${assTime(start)},${assTime(end)},Default${styleId},,0,0,0,,{${animationTags}}${text}`);
  }

  await fs.writeFile(filePath, `${[...lines, ...events].join('\n')}\n`, 'utf-8');
}

function subtitlesFilter(assPath: string) {
  return `subtitles=${assPath.replace(/:/g, '\\:')}`;
}

function baseVideoFilter(width: number, height: number) {
  return `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},format=yuv420p,setsar=1`;
}

function watermarkOverlayExpression(position: string, marginPx: number) {
  const margin = Math.max(0, Math.round(marginPx));
  switch (position) {
    case 'top-left':
      return `${margin}:${margin}`;
    case 'top-right':
      return `W-w-${margin}:${margin}`;
    case 'bottom-left':
      return `${margin}:H-h-${margin}`;
    case 'bottom-right':
    default:
      return `W-w-${margin}:H-h-${margin}`;
  }
}

function watermarkFilter(inputLabel: string, outputLabel: string, sizePx: number, opacity: number) {
  const size = Math.max(16, Math.min(2048, Math.round(sizePx)));
  const alpha = Math.max(0.05, Math.min(1, opacity));
  const keySimilarity = Math.max(0.01, Math.min(1, WATERMARK_KEY_SIMILARITY));
  const keyBlend = Math.max(0, Math.min(1, WATERMARK_KEY_BLEND));
  const transparentBackground = WATERMARK_REMOVE_BACKGROUND
    ? `,colorkey=${WATERMARK_KEY_COLOR}:${keySimilarity.toFixed(2)}:${keyBlend.toFixed(2)}`
    : '';
  return `${inputLabel}scale=${size}:${size}:force_original_aspect_ratio=decrease,format=rgba${transparentBackground},colorchannelmixer=aa=${alpha.toFixed(2)}${outputLabel}`;
}

const ENCODING_PROFILES: Record<ExportQuality, {
  bitrate1080p: string;
  bitrate4K: string;
  maxRate1080p: string;
  maxRate4K: string;
  buffer1080p: string;
  buffer4K: string;
  x264Preset: string;
  x264Crf: string;
  nvencPreset: string;
  nvencCq: string;
  mpeg4Quality: string;
}> = {
  draft: {
    bitrate1080p: '2M',
    bitrate4K: '4M',
    maxRate1080p: '3M',
    maxRate4K: '6M',
    buffer1080p: '4M',
    buffer4K: '8M',
    x264Preset: 'ultrafast',
    x264Crf: '30',
    nvencPreset: 'p3',
    nvencCq: '30',
    mpeg4Quality: '7',
  },
  fast: {
    bitrate1080p: '6M',
    bitrate4K: '24M',
    maxRate1080p: '8M',
    maxRate4K: '30M',
    buffer1080p: '12M',
    buffer4K: '48M',
    x264Preset: 'veryfast',
    x264Crf: '23',
    nvencPreset: 'p4',
    nvencCq: '24',
    mpeg4Quality: '5',
  },
  balanced: {
    bitrate1080p: '12M',
    bitrate4K: '45M',
    maxRate1080p: '15M',
    maxRate4K: '55M',
    buffer1080p: '24M',
    buffer4K: '90M',
    x264Preset: 'medium',
    x264Crf: '18',
    nvencPreset: 'p5',
    nvencCq: '20',
    mpeg4Quality: '3',
  },
  max: {
    bitrate1080p: '30M',
    bitrate4K: '120M',
    maxRate1080p: '40M',
    maxRate4K: '150M',
    buffer1080p: '60M',
    buffer4K: '240M',
    x264Preset: 'slow',
    x264Crf: '16',
    nvencPreset: 'p6',
    nvencCq: '18',
    mpeg4Quality: '2',
  },
};

function appendEncoderOptions(
  args: string[],
  videoEncoder: VideoEncoder,
  settings: ProjectSettings,
  quality: ExportQuality,
  mediaType: MediaType,
) {
  const profile = ENCODING_PROFILES[quality];
  const is4K = settings.resolution === '4K';
  const targetBitrate = (is4K ? BITRATE_4K : BITRATE_1080P)
    || (is4K ? profile.bitrate4K : profile.bitrate1080p);
  const maxRate = is4K ? profile.maxRate4K : profile.maxRate1080p;
  const bufferSize = is4K ? profile.buffer4K : profile.buffer1080p;

  args.push('-c:v', videoEncoder);

  if (videoEncoder === 'libx264') {
    args.push(
      '-preset', profile.x264Preset,
      '-crf', profile.x264Crf,
    );
    if (mediaType === 'image') {
      args.push('-tune', 'stillimage');
    }
  } else if (videoEncoder === 'h264_nvenc') {
    args.push(
      '-preset', profile.nvencPreset,
      '-rc', 'vbr',
      '-cq', profile.nvencCq,
      '-b:v', targetBitrate,
      '-maxrate', maxRate,
      '-bufsize', bufferSize,
    );
  } else if (videoEncoder === 'libopenh264') {
    args.push('-b:v', targetBitrate, '-maxrate', maxRate, '-bufsize', bufferSize);
  } else if (videoEncoder === 'mpeg4') {
    args.push('-q:v', profile.mpeg4Quality);
  } else {
    args.push('-b:v', targetBitrate, '-maxrate', maxRate, '-bufsize', bufferSize);
  }

  args.push('-pix_fmt', 'yuv420p');
}

function buildVideoExportArgs(
  project: ExportProjectPayload,
  plan: RenderPlan,
  mediaFile: Express.Multer.File,
  audioFile: Express.Multer.File | undefined,
  watermarkPath: string | null,
  assPath: string,
  outputPath: string,
  videoEncoder: VideoEncoder,
) {
  const { width, height } = renderResolutionFor(project.settings, project.exportOptions.quality);
  const outputFps = String(project.exportOptions.fps);
  const args = ['-y'];

  if (plan.loopVideo) {
    args.push('-stream_loop', '-1');
  }
  args.push('-i', mediaFile.path);

  if (audioFile) {
    args.push('-i', audioFile.path);
  }
  if (watermarkPath) {
    args.push('-i', watermarkPath);
  }

  const baseFilter = `[0:v]${baseVideoFilter(width, height)},fps=${outputFps},trim=duration=${plan.renderDuration.toFixed(3)},setpts=PTS-STARTPTS,${subtitlesFilter(assPath)}[lyrics]`;
  const watermark = project.exportOptions.watermark;
  if (watermarkPath && watermark?.enabled) {
    const watermarkInputIndex = audioFile ? 2 : 1;
    const overlay = watermarkOverlayExpression(watermark.position, watermark.marginPx);
    const filterGraph = [
      baseFilter,
      watermarkFilter(`[${watermarkInputIndex}:v]`, '[logo]', watermark.sizePx, watermark.opacity),
      `[lyrics][logo]overlay=${overlay}:format=auto,format=yuv420p[vout]`,
    ].join(';');
    args.push('-filter_complex', filterGraph, '-map', '[vout]');
  } else {
    args.push('-filter_complex', `${baseFilter};[lyrics]format=yuv420p[vout]`, '-map', '[vout]');
  }

  if (audioFile) {
    args.push('-map', '1:a:0');
  } else {
    args.push('-map', '0:a?');
  }

  args.push(
    '-r', outputFps,
    '-t', plan.renderDuration.toFixed(3),
  );

  appendEncoderOptions(
    args,
    videoEncoder,
    project.settings,
    project.exportOptions.quality,
    plan.mediaType,
  );

  args.push('-c:a', 'aac', '-b:a', '192k');

  args.push('-movflags', '+faststart', outputPath);
  return args;
}

function buildImageExportArgs(
  project: ExportProjectPayload,
  plan: RenderPlan,
  mediaFiles: Express.Multer.File[],
  audioFile: Express.Multer.File | undefined,
  watermarkPath: string | null,
  assPath: string,
  outputPath: string,
  videoEncoder: VideoEncoder,
) {
  const { width, height } = renderResolutionFor(project.settings, project.exportOptions.quality);
  const fps = project.exportOptions.fps;
  const outputFps = String(fps);
  // Quantize cumulative cut times so rounding each slide cannot shift later cuts.
  let elapsed = 0;
  let previousFrame = 0;
  const frameCounts = plan.slideDurations.map((seconds) => {
    elapsed += seconds;
    const endFrame = Math.max(previousFrame + 1, Math.ceil(elapsed * fps - 1e-8));
    const count = endFrame - previousFrame;
    previousFrame = endFrame;
    return count;
  });
  const args = ['-y'];

  for (const [index, file] of mediaFiles.entries()) {
    args.push(
      '-loop', '1',
      '-framerate', outputFps,
      '-t', (frameCounts[index] / fps).toFixed(6),
      '-i', file.path,
    );
  }

  if (audioFile) {
    args.push('-i', audioFile.path);
  }
  if (watermarkPath) {
    args.push('-i', watermarkPath);
  }

  const imageFilters = mediaFiles.map((_, index) => {
    return `[${index}:v]${baseVideoFilter(width, height)},fps=${outputFps},trim=end_frame=${frameCounts[index]},setpts=PTS-STARTPTS[v${index}]`;
  });
  const concatInputs = mediaFiles.map((_, index) => `[v${index}]`).join('');
  const watermark = project.exportOptions.watermark;
  const baseFilters = [
    ...imageFilters,
    `${concatInputs}concat=n=${mediaFiles.length}:v=1:a=0[slides]`,
    `[slides]trim=duration=${plan.renderDuration.toFixed(3)},setpts=PTS-STARTPTS,${subtitlesFilter(assPath)}[lyrics]`,
  ];

  const filterGraph = watermarkPath && watermark?.enabled
    ? [
      ...baseFilters,
      watermarkFilter(`[${mediaFiles.length + (audioFile ? 1 : 0)}:v]`, '[logo]', watermark.sizePx, watermark.opacity),
      `[lyrics][logo]overlay=${watermarkOverlayExpression(watermark.position, watermark.marginPx)}:format=auto,format=yuv420p[vout]`,
    ].join(';')
    : [
      ...baseFilters,
      '[lyrics]format=yuv420p[vout]',
    ].join(';');

  args.push('-filter_complex', filterGraph, '-map', '[vout]');

  if (audioFile) {
    args.push('-map', `${mediaFiles.length}:a:0`);
  }

  args.push('-r', outputFps, '-t', plan.renderDuration.toFixed(3));
  appendEncoderOptions(
    args,
    videoEncoder,
    project.settings,
    project.exportOptions.quality,
    plan.mediaType,
  );

  if (audioFile) {
    args.push('-c:a', 'aac', '-b:a', '192k');
  }

  args.push('-movflags', '+faststart', outputPath);
  return args;
}

function buildFfmpegArgs(
  project: ExportProjectPayload,
  plan: RenderPlan,
  mediaFiles: Express.Multer.File[],
  audioFile: Express.Multer.File | undefined,
  watermarkPath: string | null,
  assPath: string,
  outputPath: string,
) {
  const capabilities = detectFfmpegCapabilities();
  const videoEncoder = selectVideoEncoder(capabilities, project.exportOptions.encoderMode);
  if (!videoEncoder) {
    throw new Error('No usable FFmpeg video encoder found. Install an FFmpeg build with libx264 or libopenh264, enable detected NVENC hardware, or provide an FFmpeg build with MPEG-4 encoding.');
  }

  if (plan.mediaType === 'video') {
    return {
      args: buildVideoExportArgs(project, plan, mediaFiles[0], audioFile, watermarkPath, assPath, outputPath, videoEncoder),
      videoEncoder,
    };
  }

  return {
    args: buildImageExportArgs(project, plan, mediaFiles, audioFile, watermarkPath, assPath, outputPath, videoEncoder),
    videoEncoder,
  };
}

class FfmpegRenderError extends Error {
  details: string;

  constructor(code: number | null, stderr: string) {
    super(`FFmpeg render failed with exit code ${code ?? 'unknown'}.`);
    this.name = 'FfmpegRenderError';
    this.details = stderr
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-12)
      .join('\n')
      .slice(-2500);
  }
}

function runFfmpeg(args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 12000) {
        stderr = stderr.slice(-12000);
      }
    });

    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new FfmpegRenderError(code, stderr));
      }
    });
  });
}

async function cleanupFiles(files: Express.Multer.File[], workDir?: string) {
  await Promise.allSettled(files.map((file) => fs.rm(file.path, { force: true })));
  if (workDir) {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function cleanupExportFiles(files: Express.Multer.File[], workDir?: string, outputPath?: string) {
  await Promise.allSettled(files.map((file) => fs.rm(file.path, { force: true })));
  if (outputPath) {
    await fs.rm(outputPath, { force: true }).catch(() => undefined);
  }
  if (workDir) {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function parseProject(raw: unknown): ExportProjectPayload {
  if (typeof raw !== 'string') {
    throw new Error('Missing project payload.');
  }
  const parsed = JSON.parse(raw) as Omit<ExportProjectPayload, 'exportOptions'> & {
    exportOptions?: Partial<ExportOptions>;
  };
  if (!Array.isArray(parsed.lyrics)) {
    throw new Error('Project lyrics must be an array.');
  }
  if (!parsed.settings || !['1080p', '4K'].includes(parsed.settings.resolution)) {
    throw new Error('Project settings are invalid.');
  }
  if (!['16:9', '9:16', '1:1'].includes(parsed.settings.aspectRatio)) {
    throw new Error('Project aspect ratio is invalid.');
  }
  if (typeof parsed.settings.fontColor !== 'string') {
    throw new Error('Project font color is invalid.');
  }
  const allowedFontFamilies = ['Montserrat', 'Arial', 'Impact', 'Georgia', 'Trebuchet MS', 'Courier New'];
  if (parsed.settings.fontFamily !== undefined && !allowedFontFamilies.includes(String(parsed.settings.fontFamily))) {
    throw new Error('Project font family is invalid.');
  }
  if (parsed.settings.fontSize !== undefined && (!Number.isFinite(Number(parsed.settings.fontSize)) || Number(parsed.settings.fontSize) < 24 || Number(parsed.settings.fontSize) > 120)) {
    throw new Error('Project font size must be between 24 and 120.');
  }
  if (!parsed.timeline || !['video', 'image'].includes(parsed.timeline.mediaType)) {
    throw new Error('Project render timeline is missing or has an invalid media type.');
  }
  if (!['audio', 'video', 'project'].includes(parsed.timeline.master)) {
    throw new Error('Project timeline master is invalid.');
  }
  const timelineNumbers: Array<[string, number | undefined]> = [
    ['projectDuration', parsed.timeline.projectDuration],
    ['renderDuration', parsed.timeline.renderDuration],
    ['audioDuration', parsed.timeline.audioDuration],
    ['videoDuration', parsed.timeline.videoDuration],
  ];
  for (const [name, value] of timelineNumbers) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new Error(`Timeline ${name} must be a finite non-negative number.`);
    }
  }
  if (!Number.isFinite(parsed.timeline.projectDuration) || !Number.isFinite(parsed.timeline.renderDuration)) {
    throw new Error('Timeline projectDuration and renderDuration are required.');
  }
  if (typeof parsed.timeline.audioPresent !== 'boolean') {
    throw new Error('Timeline audioPresent must be a boolean.');
  }
  if (!Number.isInteger(parsed.timeline.imageCount) || parsed.timeline.imageCount < 0) {
    throw new Error('Timeline imageCount must be a non-negative integer.');
  }
  if (parsed.timeline.slideDurations !== undefined && (
    !Array.isArray(parsed.timeline.slideDurations)
    || parsed.timeline.slideDurations.some((duration) => !Number.isFinite(duration) || duration <= 0)
  )) {
    throw new Error('Timeline slideDurations must contain positive finite durations.');
  }
  for (const lyric of parsed.lyrics) {
    if (
      !lyric
      || typeof lyric.text !== 'string'
      || !Number.isFinite(lyric.startTime)
      || !Number.isFinite(lyric.endTime)
    ) {
      throw new Error('Each lyric must have text and finite start/end times.');
    }
  }
  const fallbackQuality: ExportQuality = ['draft', 'fast', 'balanced', 'max'].includes(EXPORT_PRESET)
    ? EXPORT_PRESET as ExportQuality
    : 'draft';
  const requestedQuality = parsed.exportOptions?.quality;
  if (requestedQuality !== undefined && !['draft', 'fast', 'balanced', 'max'].includes(requestedQuality)) {
    throw new Error('Export quality must be draft, fast, balanced, or max.');
  }
  const fallbackFps = Number(OUTPUT_FPS);
  const requestedFps = parsed.exportOptions?.fps;
  if (requestedFps !== undefined && ![24, 30, 60].includes(Number(requestedFps))) {
    throw new Error('Export FPS must be 24, 30, or 60.');
  }
  const requestedEncoderMode = parsed.exportOptions?.encoderMode;
  if (requestedEncoderMode !== undefined && !['auto', 'x264', 'gpu'].includes(requestedEncoderMode)) {
    throw new Error('Encoder mode must be auto, x264, or gpu.');
  }
  const filenamePrefix = parsed.exportOptions?.filenamePrefix;
  if (filenamePrefix !== undefined && typeof filenamePrefix !== 'string') {
    throw new Error('Filename prefix must be a string.');
  }
  if (typeof filenamePrefix === 'string' && filenamePrefix.length > 200) {
    throw new Error('Filename prefix must be 200 characters or fewer.');
  }
  const requestedWatermark = parsed.exportOptions?.watermark;
  if (requestedWatermark !== undefined) {
    if (typeof requestedWatermark.enabled !== 'boolean') {
      throw new Error('Watermark enabled must be a boolean.');
    }
    if (!['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(requestedWatermark.position)) {
      throw new Error('Watermark position is invalid.');
    }
    if (!Number.isFinite(requestedWatermark.sizePx) || requestedWatermark.sizePx < 16 || requestedWatermark.sizePx > 2048) {
      throw new Error('Watermark size must be between 16 and 2048 pixels.');
    }
    if (!Number.isFinite(requestedWatermark.marginPx) || requestedWatermark.marginPx < 0 || requestedWatermark.marginPx > 1000) {
      throw new Error('Watermark margin must be between 0 and 1000 pixels.');
    }
    if (!Number.isFinite(requestedWatermark.opacity) || requestedWatermark.opacity < 0.05 || requestedWatermark.opacity > 1) {
      throw new Error('Watermark opacity must be between 0.05 and 1.');
    }
  }
  const fps = requestedFps === undefined
    ? ([24, 30, 60].includes(fallbackFps) ? fallbackFps : 24)
    : Number(requestedFps);
  return {
    ...parsed,
    settings: normalizeProjectSettings(parsed.settings),
    exportOptions: {
      quality: requestedQuality || fallbackQuality,
      fps: fps as ExportFps,
      filenamePrefix: filenamePrefix || 'lyricsync',
      encoderMode: requestedEncoderMode || 'auto',
      watermark: requestedWatermark || {
        enabled: false,
        position: 'top-left',
        sizePx: 250,
        marginPx: 50,
        opacity: 0.5,
      },
    },
  };
}

function createRenderPlan(
  timeline: RenderTimeline,
  uploadedImageCount: number,
  uploadedAudioPresent: boolean,
): RenderPlan {
  if (timeline.audioPresent !== uploadedAudioPresent) {
    throw new Error('Timeline audioPresent does not match the uploaded audio file.');
  }
  if (timeline.mediaType === 'image' && timeline.imageCount !== uploadedImageCount) {
    throw new Error('Timeline imageCount does not match the uploaded image count.');
  }
  if (timeline.mediaType === 'video' && timeline.imageCount !== 0) {
    throw new Error('Video timelines must use imageCount 0.');
  }

  let master: TimelineMaster;
  let renderDuration: number;
  if (timeline.audioPresent) {
    master = 'audio';
    renderDuration = Number(timeline.audioDuration);
  } else if (timeline.mediaType === 'video') {
    master = 'video';
    renderDuration = Number(timeline.videoDuration);
  } else {
    master = 'project';
    renderDuration = Number(timeline.projectDuration);
  }

  if (!Number.isFinite(renderDuration) || renderDuration <= 0) {
    throw new Error(`The ${master} master duration must be greater than zero.`);
  }
  if (timeline.master !== master) {
    throw new Error(`Timeline master must be ${master} for the uploaded media.`);
  }
  if (Math.abs(timeline.renderDuration - renderDuration) > 0.05) {
    throw new Error('Timeline renderDuration does not match its master duration.');
  }
  if (
    timeline.mediaType === 'video'
    && (!Number.isFinite(timeline.videoDuration) || Number(timeline.videoDuration) <= 0)
  ) {
    throw new Error('Video timelines require a positive videoDuration.');
  }

  let slideDurations: number[] = [];
  if (timeline.mediaType === 'image') {
    if (timeline.imageCount <= 0) {
      throw new Error('Image timelines require at least one image.');
    }
    const requested = timeline.slideDurations?.length === timeline.imageCount
      ? timeline.slideDurations
      : Array.from({ length: timeline.imageCount }, () => 1);
    const requestedTotal = requested.reduce((sum, duration) => sum + duration, 0);
    slideDurations = requested.map((duration) => (duration / requestedTotal) * renderDuration);
    const precedingTotal = slideDurations
      .slice(0, -1)
      .reduce((sum, duration) => sum + duration, 0);
    slideDurations[slideDurations.length - 1] = renderDuration - precedingTotal;
  }

  return {
    mediaType: timeline.mediaType,
    master,
    renderDuration,
    imageCount: timeline.imageCount,
    slideDurations,
    audioPresent: timeline.audioPresent,
    videoDuration: timeline.videoDuration,
    loopVideo: timeline.mediaType === 'video'
      && timeline.audioPresent
      && renderDuration > Number(timeline.videoDuration) + 0.001,
  };
}

function sanitizeOutputName(value: string) {
  const withoutExtension = value.replace(/\.mp4$/i, '');
  const safe = withoutExtension
    .normalize('NFKD')
    .replace(/[^\w -]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return safe || 'lyricsync';
}

function resolveWatermarkPath(project: ExportProjectPayload) {
  if (!project.exportOptions.watermark?.enabled) return null;
  if (!existsSync(WATERMARK_PATH)) {
    throw new Error(`Watermark is enabled, but no watermark image was found at ${WATERMARK_PATH}. Add public/watermark.png or set LYRICSYNC_WATERMARK_PATH.`);
  }
  return WATERMARK_PATH;
}

interface AlignmentWord {
  text: string;
  startTime: number;
  endTime: number;
}

function normalizeAlignmentToken(value: string) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9']/g, '')
    .replace(/^'+|'+$/g, '');
}

function lyricTokens(text: string) {
  return String(text || '')
    .split(/\s+/)
    .map(normalizeAlignmentToken)
    .filter(Boolean);
}

function timedValue(node: Record<string, unknown>, names: string[]) {
  for (const name of names) {
    const value = node[name];
    if (Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

function textValue(node: Record<string, unknown>) {
  for (const name of ['text', 'word', 'value', 'content', 'label']) {
    const value = node[name];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

function collectTimedWords(value: unknown, words: AlignmentWord[] = [], seen = new Set<string>()) {
  if (!value || typeof value !== 'object') return words;
  if (Array.isArray(value)) {
    for (const item of value) collectTimedWords(item, words, seen);
    return words;
  }

  const node = value as Record<string, unknown>;
  const text = textValue(node);
  const startTime = timedValue(node, ['startTime', 'start', 'begin', 'startSeconds', 'start_time']);
  const endTime = timedValue(node, ['endTime', 'end', 'stop', 'endSeconds', 'end_time']);
  if (text && startTime !== null && endTime !== null && endTime > startTime) {
    const normalized = normalizeAlignmentToken(text);
    const looksLikeWord = normalized && !String(text).trim().includes('\n') && String(text).trim().split(/\s+/).length === 1;
    const key = `${normalized}:${startTime.toFixed(3)}:${endTime.toFixed(3)}`;
    if (looksLikeWord && !seen.has(key)) {
      seen.add(key);
      words.push({ text, startTime, endTime });
    }
  }

  for (const child of Object.values(node)) collectTimedWords(child, words, seen);
  return words;
}

interface AlignmentCue {
  text: string;
  startTime: number;
  endTime: number;
}

interface AlignmentResult {
  lyrics: Lyric[];
  confidence: number;
  matchedTokens: number;
  totalTokens: number;
  lineCount?: number;
}

function srtTimeToSeconds(value: string) {
  const match = value.trim().match(/^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/);
  if (!match) return null;
  const [, hours, minutes, seconds, millis] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(millis) / 1000;
}

function parseSrtCues(content: string) {
  return String(content || '')
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((block): AlignmentCue | null => {
      const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
      const timingLineIndex = lines.findIndex((line) => line.includes('-->'));
      if (timingLineIndex < 0) return null;
      const [rawStart, rawEnd] = lines[timingLineIndex].split('-->').map((part) => part.trim());
      const startTime = srtTimeToSeconds(rawStart || '');
      const endTime = srtTimeToSeconds((rawEnd || '').split(/\s+/)[0] || '');
      if (startTime === null || endTime === null || endTime <= startTime) return null;
      return {
        startTime,
        endTime,
        text: lines.slice(timingLineIndex + 1).join(' ').trim(),
      };
    })
    .filter((cue): cue is AlignmentCue => Boolean(cue));
}

function buildAlignedLyricsFromCues(lyrics: Lyric[], cues: AlignmentCue[], duration: number) {
  if (cues.length === 0) {
    return null;
  }

  const alignedLyrics = lyrics.map((lyric, index) => {
    const cue = cues[index];
    if (!cue) return lyric;
    const startTime = Math.max(0, cue.startTime);
    const naturalEnd = Math.max(startTime + 0.1, cue.endTime);
    return {
      ...lyric,
      startTime,
      endTime: duration > 0 ? Math.min(duration, naturalEnd) : naturalEnd,
    };
  });

  const matchedLines = Math.min(lyrics.length, cues.length);
  return {
    lyrics: alignedLyrics.sort((a, b) => a.startTime - b.startTime),
    confidence: lyrics.length > 0 ? matchedLines / lyrics.length : 0,
    matchedTokens: matchedLines,
    totalTokens: lyrics.length,
    lineCount: cues.length,
  };
}

function clampSeconds(value: number, min: number, max: number) {
  const safe = Number.isFinite(value) ? value : min;
  return Math.min(max, Math.max(min, safe));
}

function polishAlignedLyrics(lyrics: Lyric[], duration: number) {
  if (!ALIGN_CLEANUP_ENABLED || lyrics.length === 0) {
    return { lyrics, adjustedLines: 0 };
  }

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  const lineLead = clampSeconds(ALIGN_LINE_LEAD_SECONDS, 0, 0.5);
  const endGap = clampSeconds(ALIGN_LINE_END_GAP_SECONDS, 0, 0.25);
  const minLineDuration = clampSeconds(ALIGN_MIN_LINE_DURATION_SECONDS, 0.1, 2);
  const maxShortGapFill = clampSeconds(ALIGN_MAX_SHORT_GAP_FILL_SECONDS, 0, 5);
  const sorted = [...lyrics].sort((a, b) => a.startTime - b.startTime);
  const adjustedStarts = sorted.map((lyric) => clampSeconds(lyric.startTime - lineLead, 0, safeDuration));
  let adjustedLines = 0;

  const polished = sorted.map((lyric, index) => {
    const originalStart = lyric.startTime;
    const originalEnd = lyric.endTime;
    const startTime = adjustedStarts[index];
    const wordCount = Math.max(1, lyricTokens(lyric.text).length);
    const naturalMinimum = Math.min(1.4, Math.max(minLineDuration, 0.16 + wordCount * 0.08));
    let endTime = Math.max(startTime + naturalMinimum, Number.isFinite(lyric.endTime) ? lyric.endTime : startTime + naturalMinimum);

    const nextStart = adjustedStarts[index + 1];
    if (Number.isFinite(nextStart)) {
      const latestEndBeforeNext = Math.max(startTime + 0.1, nextStart - endGap);
      if (endTime > latestEndBeforeNext) {
        endTime = latestEndBeforeNext;
      } else if (latestEndBeforeNext - endTime <= maxShortGapFill) {
        endTime = latestEndBeforeNext;
      }
    } else if (Number.isFinite(safeDuration)) {
      endTime = Math.min(safeDuration, endTime);
    }

    if (endTime <= startTime) {
      endTime = Number.isFinite(nextStart)
        ? Math.max(startTime + 0.1, nextStart - endGap)
        : startTime + 0.1;
    }

    endTime = Math.min(safeDuration, endTime);
    const nextLyricStart = adjustedStarts[index + 1];
    if (Number.isFinite(nextLyricStart)) {
      endTime = Math.min(endTime, Math.max(startTime + 0.1, nextLyricStart - endGap));
    }

    const changed = Math.abs(startTime - originalStart) > 0.01 || Math.abs(endTime - originalEnd) > 0.01;
    if (changed) adjustedLines += 1;
    return {
      ...lyric,
      startTime: Number(startTime.toFixed(3)),
      endTime: Number(endTime.toFixed(3)),
    };
  });

  return { lyrics: polished, adjustedLines };
}

function buildAlignedLyricsFromWords(lyrics: Lyric[], words: AlignmentWord[], duration: number) {
  const sortedWords = words
    .map((word) => ({ ...word, token: normalizeAlignmentToken(word.text) }))
    .filter((word) => word.token && Number.isFinite(word.startTime) && Number.isFinite(word.endTime))
    .sort((a, b) => a.startTime - b.startTime);

  let wordCursor = 0;
  let totalTokens = 0;
  let matchedTokens = 0;

  const alignedLyrics = lyrics.map((lyric) => {
    const tokens = lyricTokens(lyric.text);
    totalTokens += tokens.length;
    if (tokens.length === 0 || sortedWords.length === 0) return lyric;

    let firstMatch: typeof sortedWords[number] | null = null;
    let lastMatch: typeof sortedWords[number] | null = null;
    let localMatches = 0;
    let searchFrom = wordCursor;

    for (const token of tokens) {
      let matchIndex = -1;
      const searchLimit = Math.min(sortedWords.length, searchFrom + 18);
      for (let index = searchFrom; index < searchLimit; index += 1) {
        if (sortedWords[index].token === token) {
          matchIndex = index;
          break;
        }
      }
      if (matchIndex === -1) continue;
      const match = sortedWords[matchIndex];
      firstMatch ||= match;
      lastMatch = match;
      localMatches += 1;
      searchFrom = matchIndex + 1;
    }

    matchedTokens += localMatches;
    const lineConfidence = localMatches / tokens.length;
    if (!firstMatch || !lastMatch || lineConfidence < 0.35) {
      return lyric;
    }

    wordCursor = Math.max(wordCursor, searchFrom);
    const startTime = Math.max(0, firstMatch.startTime);
    const naturalEnd = Math.max(startTime + 0.1, lastMatch.endTime);
    const endTime = duration > 0 ? Math.min(duration, naturalEnd) : naturalEnd;
    return {
      ...lyric,
      startTime,
      endTime,
    };
  });

  return {
    lyrics: alignedLyrics.sort((a, b) => a.startTime - b.startTime),
    confidence: totalTokens > 0 ? matchedTokens / totalTokens : 0,
    matchedTokens,
    totalTokens,
  };
}

function runAlignmentCommand(audioPath: string, transcriptPath: string, jsonPath: string, srtPath: string) {
  const alignerArgs = ALIGNER_BIN === 'npx'
    ? ['echogarden', 'align', audioPath, transcriptPath, srtPath, jsonPath, '--overwrite', '--no-play']
    : ['align', audioPath, transcriptPath, srtPath, jsonPath, '--overwrite', '--no-play'];

  return runEchogardenCommand(alignerArgs, 'Alignment');
}

function runIsolationCommand(sourcePath: string, isolatedPath: string) {
  const isolateArgs = ALIGNER_BIN === 'npx'
    ? ['echogarden', 'isolate', sourcePath, isolatedPath, '--overwrite', '--no-play']
    : ['isolate', sourcePath, isolatedPath, '--overwrite', '--no-play'];

  return runEchogardenCommand(isolateArgs, 'Vocal isolation');
}

function runEchogardenCommand(args: string[], label: string) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(ALIGNER_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = globalThis.setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`${label} timed out after ${Math.round(ALIGNER_TIMEOUT_MS / 1000)} seconds.`));
    }, ALIGNER_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      stdout = `${stdout}${chunk.toString()}`.slice(-12000);
    });
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-12000);
    });
    child.on('error', (error) => {
      globalThis.clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      globalThis.clearTimeout(timer);
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      const detail = stderr || stdout || `exit code ${code}`;
      reject(new Error(`${label} failed: ${detail.slice(-2500)}`));
    });
  });
}

function safeExtension(file: Express.Multer.File) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  return /^[.][a-z0-9]{1,8}$/.test(ext) ? ext : '.wav';
}

function safeDebugFileName(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[^\w.-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'alignment';
}

async function pruneAlignmentDebugRuns() {
  if (!ALIGN_DEBUG_ENABLED) return;
  const maxRuns = Math.max(1, Math.min(50, Math.round(ALIGN_DEBUG_MAX_RUNS)));
  const entries = await fs.readdir(ALIGN_DEBUG_DIR, { withFileTypes: true }).catch(() => []);
  const dirs = await Promise.all(entries
    .filter((entry) => entry.isDirectory())
    .map(async (entry) => {
      const fullPath = path.join(ALIGN_DEBUG_DIR, entry.name);
      const stat = await fs.stat(fullPath).catch(() => null);
      return stat ? { name: entry.name, fullPath, mtimeMs: stat.mtimeMs } : null;
    }));

  const sorted = dirs
    .filter((entry): entry is { name: string; fullPath: string; mtimeMs: number } => Boolean(entry))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  await Promise.allSettled(sorted.slice(maxRuns).map((entry) => fs.rm(entry.fullPath, { recursive: true, force: true })));
}

async function copyDebugFile(sourcePath: string, targetPath: string) {
  if (!existsSync(sourcePath)) return false;
  const stat = await fs.stat(sourcePath).catch(() => null);
  if (!stat || stat.size > 5 * 1024 * 1024) return false;
  await fs.copyFile(sourcePath, targetPath);
  return true;
}

async function saveAlignmentDebugRun(params: {
  status: 'success' | 'error';
  workDir?: string;
  transcriptPath?: string;
  srtPath?: string;
  jsonPath?: string;
  metadata: Record<string, unknown>;
}) {
  if (!ALIGN_DEBUG_ENABLED || !params.workDir) return null;
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const baseName = safeDebugFileName(String(params.metadata.sourceName || 'alignment'));
  const debugId = `${timestamp}-${baseName}-${randomUUID().slice(0, 8)}`;
  const runDir = path.join(ALIGN_DEBUG_DIR, debugId);
  await fs.mkdir(runDir, { recursive: true });

  const files: Record<string, boolean> = {};
  if (params.transcriptPath) files.transcript = await copyDebugFile(params.transcriptPath, path.join(runDir, 'lyrics.txt'));
  if (params.srtPath) files.srt = await copyDebugFile(params.srtPath, path.join(runDir, 'aligned.srt'));
  if (params.jsonPath) files.json = await copyDebugFile(params.jsonPath, path.join(runDir, 'aligned.json'));

  await fs.writeFile(path.join(runDir, 'summary.json'), JSON.stringify({
    debugId,
    status: params.status,
    createdAt: new Date().toISOString(),
    files,
    ...params.metadata,
  }, null, 2), 'utf-8');
  await pruneAlignmentDebugRuns();
  return debugId;
}

app.get('/api/export/health', (_req, res) => {
  const capabilities = detectFfmpegCapabilities();
  const selectedEncoders: Record<ExportEncoderMode, VideoEncoder | null> = {
    auto: selectVideoEncoder(capabilities, 'auto'),
    x264: selectVideoEncoder(capabilities, 'x264'),
    gpu: selectVideoEncoder(capabilities, 'gpu'),
  };
  const x264Warning = capabilities.encoders.libx264 === 'missing'
    ? 'Best-quality x264 encoding is not available. Current export will use fallback encoder.'
    : null;

  res.json({
    ok: capabilities.ffmpeg === 'available',
    ffmpeg: capabilities.ffmpeg,
    ffmpegBin: FFMPEG_BIN,
    encoders: capabilities.encoders,
    selectedEncoders,
    hardware: {
      nvencDeviceDetected: capabilities.nvencDeviceDetected,
      vaapiRenderNodes: capabilities.vaapiRenderNodes,
      vaapiSelection: 'disabled',
      vaapiReason: 'VAAPI is detected for status only; the export filter graph does not yet implement a verified hwupload flow.',
    },
    warning: x264Warning,
    watermark: {
      path: WATERMARK_PATH,
      available: existsSync(WATERMARK_PATH),
    },
    host: HOST,
    port: PORT,
  });
});

app.post('/api/align', upload.fields([
  { name: 'media', maxCount: 1 },
  { name: 'audio', maxCount: 1 },
]), async (req, res) => {
  const uploadedFiles = Object.values(req.files || {}).flat() as Express.Multer.File[];
  let workDir: string | undefined;
  let transcriptPath: string | undefined;
  let srtPath: string | undefined;
  let jsonPath: string | undefined;
  let sourceName = 'unknown';
  let sourceKind: 'audio' | 'video' | 'unknown' = 'unknown';

  try {
    const rawLyrics = req.body.lyrics;
    const lyrics = JSON.parse(rawLyrics || '[]') as Lyric[];
    if (!Array.isArray(lyrics) || lyrics.length === 0) {
      throw new Error('Add lyrics before running AI alignment.');
    }

    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const sourceFile = files?.audio?.[0] || files?.media?.[0];
    sourceName = sourceFile?.originalname || 'unknown';
    sourceKind = files?.audio?.[0] ? 'audio' : files?.media?.[0] ? 'video' : 'unknown';
    if (!sourceFile) {
      throw new Error('AI alignment needs an uploaded audio track or a video file with audio.');
    }

    workDir = path.join(TMP_ROOT, randomUUID());
    await fs.mkdir(workDir, { recursive: true });

    const audioPath = path.join(workDir, `source${safeExtension(sourceFile)}`);
    const isolatedPath = path.join(workDir, 'vocals-isolated.mp3');
    transcriptPath = path.join(workDir, 'lyrics.txt');
    srtPath = path.join(workDir, 'aligned.srt');
    jsonPath = path.join(workDir, 'aligned.json');

    await fs.copyFile(sourceFile.path, audioPath);
    await fs.writeFile(transcriptPath, `${lyrics.map((lyric) => lyric.text || '').join('\n')}\n`, 'utf-8');

    let alignmentInputPath = audioPath;
    let isolationUsed = false;
    let isolationError: string | null = null;
    let isolationProcess: { stdout: string; stderr: string } | null = null;
    if (ALIGN_ISOLATE_VOCALS) {
      try {
        isolationProcess = await runIsolationCommand(audioPath, isolatedPath);
        if (existsSync(isolatedPath)) {
          alignmentInputPath = isolatedPath;
          isolationUsed = true;
        }
      } catch (error) {
        isolationError = error instanceof Error ? error.message : 'Vocal isolation failed.';
        console.warn(isolationError);
      }
    }

    const alignmentProcess = await runAlignmentCommand(alignmentInputPath, transcriptPath, jsonPath, srtPath);
    const duration = Number(req.body.duration || '0');
    const safeDuration = Number.isFinite(duration) ? duration : 0;
    const srtContent = await fs.readFile(srtPath, 'utf-8').catch(() => '');
    const cues = parseSrtCues(srtContent);
    let aligned: AlignmentResult | null = buildAlignedLyricsFromCues(lyrics, cues, safeDuration);
    let method = 'srt-lines';
    let wordCount = 0;

    if (!aligned || aligned.confidence < 0.5) {
      const timeline = JSON.parse(await fs.readFile(jsonPath, 'utf-8'));
      const words = collectTimedWords(timeline);
      wordCount = words.length;
      if (words.length === 0) {
        throw new Error('AI alignment completed but did not return usable line or word timings.');
      }
      aligned = buildAlignedLyricsFromWords(lyrics, words, safeDuration);
      method = 'json-words-fallback';
    }

    const cleanup = polishAlignedLyrics(aligned.lyrics, safeDuration);
    aligned = {
      ...aligned,
      lyrics: cleanup.lyrics,
    };

    const debugId = await saveAlignmentDebugRun({
      status: 'success',
      workDir,
      transcriptPath,
      srtPath,
      jsonPath,
      metadata: {
        engine: 'echogarden',
        method,
        sourceName,
        sourceKind,
        lyricCount: lyrics.length,
        duration: safeDuration,
        isolationEnabled: ALIGN_ISOLATE_VOCALS,
        isolationUsed,
        isolationError,
        isolationStdoutTail: isolationProcess?.stdout.slice(-2500) || null,
        isolationStderrTail: isolationProcess?.stderr.slice(-2500) || null,
        cleanupEnabled: ALIGN_CLEANUP_ENABLED,
        cleanupAdjustedLines: cleanup.adjustedLines,
        cleanupLineLeadSeconds: clampSeconds(ALIGN_LINE_LEAD_SECONDS, 0, 0.5),
        cleanupLineEndGapSeconds: clampSeconds(ALIGN_LINE_END_GAP_SECONDS, 0, 0.25),
        confidence: Number(aligned.confidence.toFixed(3)),
        matchedTokens: aligned.matchedTokens,
        totalTokens: aligned.totalTokens,
        lineCount: 'lineCount' in aligned ? aligned.lineCount : cues.length,
        wordCount,
        stdoutTail: alignmentProcess.stdout.slice(-2500),
        stderrTail: alignmentProcess.stderr.slice(-2500),
      },
    });

    res.json({
      ok: true,
      engine: 'echogarden',
      method,
      debugId,
      isolationUsed,
      isolationError,
      cleanupAdjustedLines: cleanup.adjustedLines,
      lyrics: aligned.lyrics,
      confidence: Number(aligned.confidence.toFixed(3)),
      matchedTokens: aligned.matchedTokens,
      totalTokens: aligned.totalTokens,
      lineCount: 'lineCount' in aligned ? aligned.lineCount : cues.length,
      wordCount,
      warning: aligned.confidence < 0.7
        ? 'Low or mixed alignment confidence. Review the timing before applying.'
        : null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI alignment failed.';
    const debugId = await saveAlignmentDebugRun({
      status: 'error',
      workDir,
      transcriptPath,
      srtPath,
      jsonPath,
      metadata: {
        engine: 'echogarden',
        sourceName,
        sourceKind,
        error: message,
      },
    }).catch(() => null);
    console.error(message, debugId ? `debugId=${debugId}` : '');
    res.status(500).json({ ok: false, error: message, debugId });
  } finally {
    await cleanupFiles(uploadedFiles, workDir);
  }
});

app.post('/api/export', upload.fields([
  { name: 'media', maxCount: 32 },
  { name: 'audio', maxCount: 1 },
]), async (req, res) => {
  const uploadedFiles = Object.values(req.files || {}).flat() as Express.Multer.File[];
  let workDir: string | undefined;
  let outputPath: string | undefined;

  try {
    if (!ffmpegAvailable()) {
      res.status(500).json({ ok: false, error: `FFmpeg is not available. Install ffmpeg or set FFMPEG_BIN.` });
      return;
    }

    const project = parseProject(req.body.project);
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const mediaFiles = files?.media || [];
    const audioFile = files?.audio?.[0];

    if (mediaFiles.length === 0) {
      throw new Error('Upload at least one background video or image.');
    }
    if (project.timeline.mediaType === 'video' && mediaFiles.length !== 1) {
      throw new Error('Video export expects exactly one background video.');
    }
    const plan = createRenderPlan(
      project.timeline,
      project.timeline.mediaType === 'image' ? mediaFiles.length : 0,
      Boolean(audioFile),
    );

    workDir = path.join(TMP_ROOT, randomUUID());
    await fs.mkdir(workDir, { recursive: true });

    const assPath = path.join(workDir, 'lyrics.ass');
    const outputFilename = `${sanitizeOutputName(project.exportOptions.filenamePrefix)}-${Date.now()}-${randomUUID().slice(0, 8)}.mp4`;
    outputPath = path.join(TMP_ROOT, outputFilename);

    await writeAssFile(project, plan, assPath);

    const watermarkPath = resolveWatermarkPath(project);
    const { args, videoEncoder } = buildFfmpegArgs(project, plan, mediaFiles, audioFile, watermarkPath, assPath, outputPath);
    console.info('LyricSync render plan', {
      mediaType: plan.mediaType,
      master: plan.master,
      renderDuration: Number(plan.renderDuration.toFixed(3)),
      fps: project.exportOptions.fps,
      encoder: videoEncoder,
      quality: project.exportOptions.quality,
      imageCount: plan.imageCount,
      audioPresent: plan.audioPresent,
      loopVideo: plan.loopVideo,
      watermark: Boolean(watermarkPath),
      workDir,
      outputPath,
    });
    await runFfmpeg(args);
    const outputStat = await fs.stat(outputPath).catch(() => null);
    if (!outputStat?.isFile()) {
      throw new Error(`FFmpeg completed but the expected output file was not found at ${outputPath}.`);
    }

    res.setHeader('X-LyricSync-Encoder', videoEncoder);
    res.setHeader('X-LyricSync-Render-Duration', plan.renderDuration.toFixed(3));
    res.setHeader('X-LyricSync-Timeline-Master', plan.master);
    res.download(outputPath, path.basename(outputPath), async (err) => {
      if (err) {
        console.error('Download failed:', err);
      }
      await cleanupExportFiles(uploadedFiles, workDir, outputPath);
    });
  } catch (error) {
    await cleanupExportFiles(uploadedFiles, workDir, outputPath);
    const message = error instanceof Error ? error.message : 'Export failed.';
    const details = error instanceof FfmpegRenderError ? error.details : undefined;
    console.error(message, details || '');
    res.status(500).json({ ok: false, error: message, details });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`LyricSync export API listening on http://${HOST}:${PORT}`);
});
