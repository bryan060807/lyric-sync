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
  MediaType,
  ProjectSettings,
  RenderTimeline,
  TimelineMaster,
} from '../src/types';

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
const EXPORT_PRESET = process.env.LYRICSYNC_EXPORT_PRESET || 'fast';
const BITRATE_1080P = process.env.LYRICSYNC_BITRATE_1080P;
const BITRATE_4K = process.env.LYRICSYNC_BITRATE_4K;
const OUTPUT_FPS = process.env.LYRICSYNC_OUTPUT_FPS || '24';
const TMP_ROOT = path.join(os.tmpdir(), 'lyricsync-export');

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

function escapeAssColor(hex: string) {
  const fallback = 'FFFFFF';
  const normalized = /^#[0-9a-f]{6}$/i.test(hex || '') ? hex.slice(1) : fallback;
  const rr = normalized.slice(0, 2);
  const gg = normalized.slice(2, 4);
  const bb = normalized.slice(4, 6);
  // ASS color format is &HAABBGGRR.
  return `&H00${bb}${gg}${rr}`;
}

async function writeAssFile(project: ExportProjectPayload, plan: RenderPlan, filePath: string) {
  // LyricSync JSON remains the editable project format. ASS is a temporary,
  // generated render intermediate used only to burn lyric overlays into export.
  const { width, height } = resolutionFor(project.settings);
  const fontSize = Math.round(height * 0.065);
  const marginV = Math.round(height * 0.09);
  const primaryColor = escapeAssColor(project.settings.fontColor);

  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'ScaledBorderAndShadow: yes',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Montserrat,${fontSize},${primaryColor},&H000000FF,&HAA000000,&HAA000000,-1,0,0,0,100,100,0,0,1,4,2,2,80,80,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const sortedLyrics = [...project.lyrics].sort((a, b) => a.startTime - b.startTime);
  for (const lyric of sortedLyrics) {
    if (!lyric.text?.trim()) continue;
    const start = Math.max(0, lyric.startTime);
    if (start >= plan.renderDuration) continue;
    const end = Math.min(plan.renderDuration, Math.max(start + 0.1, lyric.endTime));
    lines.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${escapeAssText(lyric.text)}`);
  }

  await fs.writeFile(filePath, `${lines.join('\n')}\n`, 'utf-8');
}

function subtitlesFilter(assPath: string) {
  return `subtitles=${assPath.replace(/:/g, '\\:')}`;
}

function baseVideoFilter(width: number, height: number) {
  return `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},format=yuv420p,setsar=1`;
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
  assPath: string,
  outputPath: string,
  videoEncoder: VideoEncoder,
) {
  const { width, height } = resolutionFor(project.settings);
  const outputFps = String(project.exportOptions.fps);
  const args = ['-y'];

  if (plan.loopVideo) {
    args.push('-stream_loop', '-1');
  }
  args.push('-i', mediaFile.path);

  if (audioFile) {
    args.push('-i', audioFile.path);
  }

  args.push('-map', '0:v:0');
  if (audioFile) {
    args.push('-map', '1:a:0');
  } else {
    args.push('-map', '0:a?');
  }

  args.push(
    '-vf', `${baseVideoFilter(width, height)},fps=${outputFps},trim=duration=${plan.renderDuration.toFixed(3)},setpts=PTS-STARTPTS,${subtitlesFilter(assPath)}`,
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
  assPath: string,
  outputPath: string,
  videoEncoder: VideoEncoder,
) {
  const { width, height } = resolutionFor(project.settings);
  const outputFps = String(project.exportOptions.fps);
  const args = ['-y'];

  for (const [index, file] of mediaFiles.entries()) {
    args.push(
      '-loop', '1',
      '-framerate', outputFps,
      '-t', plan.slideDurations[index].toFixed(3),
      '-i', file.path,
    );
  }

  if (audioFile) {
    args.push('-i', audioFile.path);
  }

  const imageFilters = mediaFiles.map((_, index) => {
    const slideDuration = plan.slideDurations[index].toFixed(3);
    return `[${index}:v]${baseVideoFilter(width, height)},fps=${outputFps},trim=duration=${slideDuration},setpts=PTS-STARTPTS[v${index}]`;
  });
  const concatInputs = mediaFiles.map((_, index) => `[v${index}]`).join('');
  const filterGraph = [
    ...imageFilters,
    `${concatInputs}concat=n=${mediaFiles.length}:v=1:a=0[slides]`,
    `[slides]trim=duration=${plan.renderDuration.toFixed(3)},setpts=PTS-STARTPTS,${subtitlesFilter(assPath)}[vout]`,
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
      args: buildVideoExportArgs(project, plan, mediaFiles[0], audioFile, assPath, outputPath, videoEncoder),
      videoEncoder,
    };
  }

  return {
    args: buildImageExportArgs(project, plan, mediaFiles, audioFile, assPath, outputPath, videoEncoder),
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
  const fallbackQuality: ExportQuality = ['fast', 'balanced', 'max'].includes(EXPORT_PRESET)
    ? EXPORT_PRESET as ExportQuality
    : 'fast';
  const requestedQuality = parsed.exportOptions?.quality;
  if (requestedQuality !== undefined && !['fast', 'balanced', 'max'].includes(requestedQuality)) {
    throw new Error('Export quality must be fast, balanced, or max.');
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
  const fps = requestedFps === undefined
    ? ([24, 30, 60].includes(fallbackFps) ? fallbackFps : 24)
    : Number(requestedFps);
  return {
    ...parsed,
    exportOptions: {
      quality: requestedQuality || fallbackQuality,
      fps: fps as ExportFps,
      filenamePrefix: filenamePrefix || 'lyricsync',
      encoderMode: requestedEncoderMode || 'auto',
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
    host: HOST,
    port: PORT,
  });
});

app.post('/api/export', upload.fields([
  { name: 'media', maxCount: 32 },
  { name: 'audio', maxCount: 1 },
]), async (req, res) => {
  const uploadedFiles = Object.values(req.files || {}).flat() as Express.Multer.File[];
  let workDir: string | undefined;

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
    const outputFilename = `${sanitizeOutputName(project.exportOptions.filenamePrefix)}-${Date.now()}.mp4`;
    const outputPath = path.join(workDir, outputFilename);

    await writeAssFile(project, plan, assPath);

    const { args, videoEncoder } = buildFfmpegArgs(project, plan, mediaFiles, audioFile, assPath, outputPath);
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
    });
    await runFfmpeg(args);

    res.setHeader('X-LyricSync-Encoder', videoEncoder);
    res.setHeader('X-LyricSync-Render-Duration', plan.renderDuration.toFixed(3));
    res.setHeader('X-LyricSync-Timeline-Master', plan.master);
    res.download(outputPath, path.basename(outputPath), async (err) => {
      if (err) {
        console.error('Download failed:', err);
      }
      await cleanupFiles(uploadedFiles, workDir);
    });
  } catch (error) {
    await cleanupFiles(uploadedFiles, workDir);
    const message = error instanceof Error ? error.message : 'Export failed.';
    const details = error instanceof FfmpegRenderError ? error.details : undefined;
    console.error(message, details || '');
    res.status(500).json({ ok: false, error: message, details });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`LyricSync export API listening on http://${HOST}:${PORT}`);
});
