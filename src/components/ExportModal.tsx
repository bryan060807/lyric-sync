import React, { useState, useEffect } from 'react';
import { Download, Youtube, Loader2, CheckCircle2, Share2, AlertTriangle } from 'lucide-react';
import {
  ExportEncoderMode,
  ExportFps,
  ExportOptions,
  ExportProjectPayload,
  ExportQuality,
  ExportWatermarkPosition,
  Lyric,
  ProjectSettings,
  RenderTimeline,
} from '../types';

interface ExportHealth {
  ok: boolean;
  ffmpeg: 'available' | 'missing';
  encoders: {
    libx264: 'available' | 'missing';
    libopenh264: 'available' | 'missing';
    h264_nvenc: 'available' | 'missing';
    h264_vaapi: 'available' | 'missing';
    mpeg4: 'available' | 'missing';
  };
  selectedEncoders: Record<ExportEncoderMode, string | null>;
  warning: string | null;
  watermark?: {
    path: string;
    available: boolean;
  };
}

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ProjectSettings;
  lyrics: Lyric[];
  mediaFiles: File[];
  mediaType: 'video' | 'image' | null;
  audioFile: File | null;
  timeline: RenderTimeline | null;
}

export function ExportModal({
  isOpen,
  onClose,
  settings,
  lyrics,
  mediaFiles,
  mediaType,
  audioFile,
  timeline,
}: ExportModalProps) {
  const [statusText, setStatusText] = useState('Ready');
  const [isExporting, setIsExporting] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<ExportHealth | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [actualEncoder, setActualEncoder] = useState<string | null>(null);
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    quality: 'draft',
    fps: 24,
    filenamePrefix: 'lyricsync',
    encoderMode: 'auto',
    watermark: {
      enabled: false,
      position: 'top-left',
      sizePx: 250,
      marginPx: 50,
      opacity: 0.5,
    },
  });

  useEffect(() => {
    if (!isOpen) {
      setStatusText('Ready');
      setIsExporting(false);
      setIsDone(false);
      setError(null);
      setActualEncoder(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    setHealthError(null);
    fetch('/api/export/health', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Export API health check failed with HTTP ${response.status}.`);
        }
        return response.json() as Promise<ExportHealth>;
      })
      .then(setHealth)
      .catch((healthCheckError: unknown) => {
        if (healthCheckError instanceof DOMException && healthCheckError.name === 'AbortError') return;
        setHealth(null);
        setHealthError(healthCheckError instanceof Error
          ? healthCheckError.message
          : 'Could not reach the local export API.');
      });

    return () => controller.abort();
  }, [isOpen]);

  if (!isOpen) return null;

  const canExport = mediaFiles.length > 0
    && mediaType !== null
    && timeline !== null
    && timeline.renderDuration > 0
    && (!timeline.audioPresent || Boolean(timeline.audioDuration));
  const selectedEncoder = actualEncoder
    || health?.selectedEncoders[exportOptions.encoderMode]
    || 'checking...';

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExport = async () => {
    if (!canExport || !mediaType) {
      setError('Upload background media before exporting.');
      return;
    }

    setIsExporting(true);
    setIsDone(false);
    setError(null);
    setActualEncoder(null);
    setStatusText('Uploading media...');

    const renderingTimer = window.setTimeout(() => {
      setStatusText('Rendering lyric overlays...');
    }, 800);
    const encodingTimer = window.setTimeout(() => {
      setStatusText('Encoding H.264...');
    }, 2500);

    try {
      const body = new FormData();
      const project: ExportProjectPayload = {
        lyrics,
        settings,
        timeline,
        exportOptions,
      };
      body.append('project', JSON.stringify(project));

      mediaFiles.forEach((file) => body.append('media', file, file.name));
      if (audioFile) {
        body.append('audio', audioFile, audioFile.name);
      }

      const response = await fetch('/api/export', {
        method: 'POST',
        body,
      });

      if (!response.ok) {
        let message = `Export failed with HTTP ${response.status}.`;
        const responseText = await response.text().catch(() => '');
        try {
          const payload = JSON.parse(responseText);
          if (payload?.error) {
            message = payload.details
              ? `${payload.error}\n${payload.details}`
              : payload.error;
          }
        } catch {
          if (responseText) message = responseText;
        }
        throw new Error(message);
      }

      setActualEncoder(response.headers.get('X-LyricSync-Encoder'));
      setStatusText('Finalizing MP4 / preparing download...');
      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') || '';
      const filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
      const filename = filenameMatch?.[1] || `lyricsync-${Date.now()}.mp4`;
      downloadBlob(blob, filename);
      setStatusText('Download complete.');
      setIsDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
      setStatusText('Export failed.');
    } finally {
      window.clearTimeout(renderingTimer);
      window.clearTimeout(encodingTimer);
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'My Lyric Video Project',
          text: 'Check out my lyric video project created with LyricSync Pro!',
          url: window.location.href,
        });
      } else {
        alert('Sharing is not supported on this browser. Your project can still be shared manually.');
      }
    } catch (error) {
      console.log('Error sharing:', error);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg border border-white/10 bg-[#0A0A0C] p-6 shadow-2xl custom-scrollbar">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-display font-bold text-white flex items-center gap-2">
            <Youtube className="w-5 h-5 text-red-500" />
            Server Export
          </h2>
          {!isExporting && (
            <button onClick={onClose} className="text-white/40 hover:text-white transition">
              &times;
            </button>
          )}
        </div>

        <div className="mb-6 flex gap-3 rounded border border-indigo-500/30 bg-indigo-500/10 p-3 text-sm text-indigo-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-indigo-300" />
          <p>
            Export uses the local LyricSync API and FFmpeg. Max-quality renders can pause near the end while FFmpeg finalizes the MP4.
          </p>
        </div>

        {error && (
          <div className="mb-6 rounded border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-100">
            {error}
          </div>
        )}

        {healthError && (
          <div className="mb-6 rounded border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-100">
            {healthError}
          </div>
        )}

        {health?.warning && (
          <div className="mb-6 flex gap-3 rounded border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
            <p>{health.warning}</p>
          </div>
        )}

        <div className="space-y-4 mb-8 text-sm text-white/60">
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Resolution</span>
            <span className="font-mono text-white">{settings.resolution}</span>
          </div>
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Aspect Ratio</span>
            <span className="font-mono text-white">{settings.aspectRatio}</span>
          </div>
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Format</span>
            <span className="font-mono text-white">MP4 / H.264</span>
          </div>
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Render timeline</span>
            <span className="font-mono text-white">
              {timeline ? `${timeline.renderDuration.toFixed(2)}s / ${timeline.master} master` : 'incomplete'}
            </span>
          </div>
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Selected encoder</span>
            <span className="font-mono text-white">{selectedEncoder}</span>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-white/70">Encoder mode</span>
            <select
              value={exportOptions.encoderMode}
              disabled={isExporting}
              onChange={(event) => setExportOptions((current) => ({
                ...current,
                encoderMode: event.target.value as ExportEncoderMode,
              }))}
              className="w-full rounded border border-white/10 bg-white/5 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
            >
              <option value="auto" className="bg-[#0A0A0C]">Auto (x264 preferred)</option>
              <option value="x264" className="bg-[#0A0A0C]">Best quality CPU / x264 preferred</option>
              <option value="gpu" className="bg-[#0A0A0C]">GPU fallback if x264 is unavailable</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-white/70">Quality preset</span>
            <select
              value={exportOptions.quality}
              disabled={isExporting}
              onChange={(event) => setExportOptions((current) => ({
                ...current,
                quality: event.target.value as ExportQuality,
              }))}
              className="w-full rounded border border-white/10 bg-white/5 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
            >
              <option value="draft" className="bg-[#0A0A0C]">Draft preview (fastest)</option>
              <option value="fast" className="bg-[#0A0A0C]">Fast test</option>
              <option value="balanced" className="bg-[#0A0A0C]">Balanced</option>
              <option value="max" className="bg-[#0A0A0C]">Max quality</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-white/70">Frames per second</span>
            <select
              value={exportOptions.fps}
              disabled={isExporting}
              onChange={(event) => setExportOptions((current) => ({
                ...current,
                fps: Number(event.target.value) as ExportFps,
              }))}
              className="w-full rounded border border-white/10 bg-white/5 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
            >
              <option value={24} className="bg-[#0A0A0C]">24 FPS</option>
              <option value={30} className="bg-[#0A0A0C]">30 FPS</option>
              <option value={60} className="bg-[#0A0A0C]">60 FPS</option>
            </select>
          </label>
          <div className="rounded border border-white/10 bg-white/5 p-3">
            <label className="flex items-center justify-between gap-3 text-white/80">
              <span>
                <span className="block text-xs font-medium text-white/70">Burn watermark</span>
                <span className="block text-[11px] text-white/35">
                  Uses public/watermark.png {health?.watermark ? (health.watermark.available ? '(found)' : '(missing)') : ''}
                </span>
              </span>
              <input
                type="checkbox"
                checked={Boolean(exportOptions.watermark?.enabled)}
                disabled={isExporting}
                onChange={(event) => setExportOptions((current) => ({
                  ...current,
                  watermark: {
                    enabled: event.target.checked,
                    position: current.watermark?.position || 'top-left',
                    sizePx: current.watermark?.sizePx || 250,
                    marginPx: current.watermark?.marginPx || 50,
                    opacity: current.watermark?.opacity ?? 0.5,
                  },
                }))}
                className="h-4 w-4 accent-indigo-500 disabled:opacity-50"
              />
            </label>
            {exportOptions.watermark?.enabled && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-white/50">Position</span>
                  <select
                    value={exportOptions.watermark.position}
                    disabled={isExporting}
                    onChange={(event) => setExportOptions((current) => ({
                      ...current,
                      watermark: {
                        enabled: current.watermark?.enabled ?? true,
                        position: event.target.value as ExportWatermarkPosition,
                        sizePx: current.watermark?.sizePx || 250,
                        marginPx: current.watermark?.marginPx || 50,
                        opacity: current.watermark?.opacity ?? 0.5,
                      },
                    }))}
                    className="w-full rounded border border-white/10 bg-black/20 px-2 py-1.5 text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                  >
                    <option value="top-left" className="bg-[#0A0A0C]">Top left</option>
                    <option value="top-right" className="bg-[#0A0A0C]">Top right</option>
                    <option value="bottom-left" className="bg-[#0A0A0C]">Bottom left</option>
                    <option value="bottom-right" className="bg-[#0A0A0C]">Bottom right</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-white/50">Size px</span>
                  <input
                    type="number"
                    min={16}
                    max={2048}
                    value={exportOptions.watermark.sizePx}
                    disabled={isExporting}
                    onChange={(event) => setExportOptions((current) => ({
                      ...current,
                      watermark: {
                        enabled: current.watermark?.enabled ?? true,
                        position: current.watermark?.position || 'top-left',
                        sizePx: Number(event.target.value),
                        marginPx: current.watermark?.marginPx || 50,
                        opacity: current.watermark?.opacity ?? 0.5,
                      },
                    }))}
                    className="w-full rounded border border-white/10 bg-black/20 px-2 py-1.5 font-mono text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-white/50">Margin px</span>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={exportOptions.watermark.marginPx}
                    disabled={isExporting}
                    onChange={(event) => setExportOptions((current) => ({
                      ...current,
                      watermark: {
                        enabled: current.watermark?.enabled ?? true,
                        position: current.watermark?.position || 'top-left',
                        sizePx: current.watermark?.sizePx || 250,
                        marginPx: Number(event.target.value),
                        opacity: current.watermark?.opacity ?? 0.5,
                      },
                    }))}
                    className="w-full rounded border border-white/10 bg-black/20 px-2 py-1.5 font-mono text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-white/50">Opacity</span>
                  <input
                    type="number"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={exportOptions.watermark.opacity}
                    disabled={isExporting}
                    onChange={(event) => setExportOptions((current) => ({
                      ...current,
                      watermark: {
                        enabled: current.watermark?.enabled ?? true,
                        position: current.watermark?.position || 'top-left',
                        sizePx: current.watermark?.sizePx || 250,
                        marginPx: current.watermark?.marginPx || 50,
                        opacity: Number(event.target.value),
                      },
                    }))}
                    className="w-full rounded border border-white/10 bg-black/20 px-2 py-1.5 font-mono text-white focus:border-indigo-500 focus:outline-none disabled:opacity-50"
                  />
                </label>
              </div>
            )}
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-white/70">Output name prefix</span>
            <input
              type="text"
              value={exportOptions.filenamePrefix}
              disabled={isExporting}
              maxLength={80}
              placeholder="lyricsync"
              onChange={(event) => setExportOptions((current) => ({
                ...current,
                filenamePrefix: event.target.value,
              }))}
              className="w-full rounded border border-white/10 bg-white/5 px-3 py-2 font-mono text-white placeholder:text-white/25 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
            />
            <span className="mt-1 block text-[11px] text-white/35">The server removes unsafe filename characters and adds .mp4.</span>
          </label>
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Media</span>
            <span className="font-mono text-white">{mediaFiles.length > 0 ? `${mediaFiles.length} file${mediaFiles.length === 1 ? '' : 's'}` : 'missing'}</span>
          </div>
        </div>

        {isExporting ? (
          <div className="space-y-3">
            <div className="text-xs text-white/60 font-mono">
              <span className="flex items-center gap-2"><Loader2 className="h-3 w-3 animate-spin" /> {statusText}</span>
            </div>
            <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
              <div className="h-full w-1/3 animate-pulse rounded-full bg-indigo-500" />
            </div>
            <p className="text-xs text-white/40">
              4K, 60 FPS, and max-quality exports can take a while. Keep this tab open.
            </p>
          </div>
        ) : isDone ? (
          <div className="space-y-4">
            <div className="flex flex-col items-center justify-center py-4 text-green-400 gap-2">
              <CheckCircle2 className="w-12 h-12" />
              <span className="font-medium text-white">MP4 Export Downloaded</span>
              <span className="text-xs text-white/40 text-center">
                The rendered video was downloaded by your browser.
              </span>
            </div>
            <button
              onClick={handleShare}
              className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-white rounded flex items-center justify-center gap-2 text-sm font-medium border border-white/10 transition"
            >
              <Share2 className="w-4 h-4" /> Share Project Link
            </button>
          </div>
        ) : (
          <button 
            onClick={handleExport}
            disabled={!canExport}
            className={`w-full py-3 rounded flex items-center justify-center gap-2 font-medium transition shadow-lg shadow-indigo-600/20 ${canExport ? 'bg-indigo-600 hover:bg-indigo-500 text-white' : 'bg-white/5 text-white/30 cursor-not-allowed'}`}
          >
            <Download className="w-4 h-4" /> Render MP4
          </button>
        )}
      </div>
    </div>
  );
}
