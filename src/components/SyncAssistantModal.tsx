import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Play, Square, MousePointerClick, AlignJustify, Check, RotateCcw, Clock } from 'lucide-react';
import { Lyric } from '../types';
import { formatTime } from '../utils';

interface SyncAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  lyrics: Lyric[];
  duration: number;
  mediaFiles: File[];
  mediaType: 'video' | 'image' | null;
  audioFile: File | null;
  onUpdate: (lyrics: Lyric[]) => void;
  onPreviewChange?: (lyrics: Lyric[] | null) => void;
  onSeek: (time: number) => void;
  onPlay: () => void;
  onPause: () => void;
  currentTime: number;
  isPlaying: boolean;
  getPlaybackTime: () => number;
}

function clampTime(value: number, max: number) {
  return Math.min(Math.max(0, value), Math.max(0, max));
}

function applyTimingOffset(lyrics: Lyric[], offsetSeconds: number, duration: number) {
  const adjusted = lyrics.map((lyric) => {
    const upperBound = duration > 0 ? Math.max(0.1, duration) : Number.POSITIVE_INFINITY;
    const startTime = Math.min(Math.max(0, lyric.startTime + offsetSeconds), upperBound - 0.1);
    const endTime = Math.min(upperBound, Math.max(startTime + 0.1, lyric.endTime + offsetSeconds));
    return {
      ...lyric,
      startTime,
      endTime,
    };
  }).sort((a, b) => a.startTime - b.startTime);

  for (let index = 0; index < adjusted.length - 1; index += 1) {
    const current = adjusted[index];
    const next = adjusted[index + 1];
    if (current.endTime > next.startTime) {
      current.endTime = Math.max(current.startTime + 0.1, next.startTime);
      if (current.endTime > next.startTime) {
        next.startTime = current.endTime;
        next.endTime = Math.max(next.startTime + 0.1, next.endTime);
      }
    }
  }

  return adjusted.map((lyric) => ({
    ...lyric,
    startTime: Math.max(0, lyric.startTime),
    endTime: Math.max(Math.max(0, lyric.startTime) + 0.1, lyric.endTime),
  }));
}

export function SyncAssistantModal({ 
  isOpen, 
  onClose, 
  lyrics, 
  duration,
  mediaFiles,
  mediaType,
  audioFile,
  onUpdate, 
  onPreviewChange,
  onSeek,
  onPlay,
  onPause,
  currentTime,
  isPlaying,
  getPlaybackTime,
}: SyncAssistantModalProps) {
  const [mode, setMode] = useState<'select' | 'live' | 'review'>('select');
  const [liveIndex, setLiveIndex] = useState(0);
  const [liveLyrics, setLiveLyrics] = useState<Lyric[]>([]);
  const [timingOffset, setTimingOffset] = useState(0);
  const [tapLead, setTapLead] = useState(-0.2);
  const [isAligning, setIsAligning] = useState(false);
  const [alignmentError, setAlignmentError] = useState<string | null>(null);
  const [alignmentSummary, setAlignmentSummary] = useState<string | null>(null);
  const currentTimeRef = useRef(currentTime);
  const isPlayingRef = useRef(isPlaying);
  const liveIndexRef = useRef(0);
  const liveLyricsRef = useRef<Lyric[]>([]);
  const lastTapAtRef = useRef(0);
  const playFrameRef = useRef<number | null>(null);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    if (isOpen) {
      setMode('select');
      setLiveIndex(0);
      liveIndexRef.current = 0;
      const clonedLyrics = lyrics.map((lyric) => ({ ...lyric }));
      setLiveLyrics(clonedLyrics);
      liveLyricsRef.current = clonedLyrics;
      setTimingOffset(0);
      setAlignmentError(null);
      setAlignmentSummary(null);
      lastTapAtRef.current = 0;
      onPreviewChange?.(null);
      onPause();
      onSeek(0);
    }
    return () => {
      if (playFrameRef.current !== null) {
        cancelAnimationFrame(playFrameRef.current);
        playFrameRef.current = null;
      }
    };
  }, [isOpen]);

  const closeWithoutApplying = useCallback(() => {
    onPause();
    onPreviewChange?.(null);
    onClose();
  }, [onClose, onPause, onPreviewChange]);

  const adjustReviewTiming = useCallback((nextLyrics: Lyric[]) =>
    alignmentSummary && timingOffset === 0
      ? nextLyrics
      : applyTimingOffset(nextLyrics, timingOffset, duration),
  [alignmentSummary, duration, timingOffset]);

  const commitSyncedLyrics = useCallback((nextLyrics: Lyric[]) => {
    const adjusted = adjustReviewTiming(nextLyrics);
    onUpdate(adjusted);
    onPreviewChange?.(null);
    onClose();
  }, [adjustReviewTiming, onClose, onPreviewChange, onUpdate]);

  const handleAIAlign = async () => {
    if (lyrics.length === 0) {
      setAlignmentError('Add lyrics before running AI alignment.');
      return;
    }
    const sourceFile = audioFile || (mediaType === 'video' ? mediaFiles[0] : null);
    if (!sourceFile) {
      setAlignmentError('AI alignment needs an uploaded audio track or a video file with audio.');
      return;
    }

    setIsAligning(true);
    setAlignmentError(null);
    setAlignmentSummary(null);
    try {
      const body = new FormData();
      body.append('lyrics', JSON.stringify(lyrics));
      body.append('duration', String(duration || 0));
      if (audioFile) {
        body.append('audio', audioFile, audioFile.name);
      } else if (sourceFile) {
        body.append('media', sourceFile, sourceFile.name);
      }

      const response = await fetch('/api/align', { method: 'POST', body });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok || !Array.isArray(payload.lyrics)) {
        throw new Error(payload?.error || `AI alignment failed with HTTP ${response.status}.`);
      }

      const alignedLyrics = payload.lyrics as Lyric[];
      setLiveLyrics(alignedLyrics);
      liveLyricsRef.current = alignedLyrics;
      setTimingOffset(0);
      onPreviewChange?.(alignedLyrics);
      const isolationNote = payload.isolationUsed
        ? ' Vocal isolation used.'
        : payload.isolationError
          ? ' Vocal isolation failed; used original audio.'
          : '';
      const cleanupNote = Number.isFinite(Number(payload.cleanupAdjustedLines)) && Number(payload.cleanupAdjustedLines) > 0
        ? ` Polished ${payload.cleanupAdjustedLines} line${Number(payload.cleanupAdjustedLines) === 1 ? '' : 's'}.`
        : '';
      setAlignmentSummary(
        `Matched ${payload.matchedTokens ?? '?'} of ${payload.totalTokens ?? '?'} lyric words with ${payload.method || 'alignment'} (${Math.round((payload.confidence || 0) * 100)}%).${isolationNote}${cleanupNote}${payload.debugId ? ` Debug: ${payload.debugId}.` : ''}${payload.warning ? ` ${payload.warning}` : ''} Review before applying.`
      );
      setMode('review');
    } catch (error) {
      setAlignmentError(error instanceof Error ? error.message : 'AI alignment failed.');
    } finally {
      setIsAligning(false);
    }
  };

  const handleAutoDistribute = () => {
    if (lyrics.length === 0 || duration === 0) return;
    const timePerLine = duration / lyrics.length;
    const newLyrics = lyrics.map((l, i) => ({
      ...l,
      startTime: i * timePerLine,
      endTime: (i + 1) * timePerLine
    }));
    setLiveLyrics(newLyrics);
    liveLyricsRef.current = newLyrics;
    setTimingOffset(0);
    setMode('review');
  };

  const startLiveSync = () => {
    if (lyrics.length === 0 || duration <= 0) return;
    const initializedLyrics = lyrics.map(l => ({ ...l, startTime: 0, endTime: duration || l.endTime }));
    setMode('live');
    setLiveIndex(0);
    liveIndexRef.current = 0;
    setLiveLyrics(initializedLyrics);
    liveLyricsRef.current = initializedLyrics;
    lastTapAtRef.current = 0;
    onSeek(0);
    playFrameRef.current = requestAnimationFrame(() => {
      playFrameRef.current = null;
      onPlay();
    });
  };

  const handleTap = useCallback(() => {
    if (mode !== 'live' || !isPlayingRef.current) return;

    const tappedAt = performance.now();
    if (tappedAt - lastTapAtRef.current < 120) return;
    lastTapAtRef.current = tappedAt;

    const mediaTime = getPlaybackTime();
    const clockTime = Number.isFinite(mediaTime) ? mediaTime : currentTimeRef.current;
    const tapTime = clampTime(clockTime + tapLead, duration);
    const index = liveIndexRef.current;
    const nextLyrics = liveLyricsRef.current.map((lyric) => ({ ...lyric }));

    if (index > 0) {
      nextLyrics[index - 1].endTime = Math.max(nextLyrics[index - 1].startTime + 0.1, tapTime);
    }

    if (index < nextLyrics.length) {
      nextLyrics[index].startTime = tapTime;
      nextLyrics[index].endTime = Math.max(tapTime + 2, nextLyrics[index].endTime);
    }

    setLiveLyrics(nextLyrics);
    liveLyricsRef.current = nextLyrics;

    if (index < lyrics.length - 1) {
      const nextIndex = index + 1;
      setLiveIndex(nextIndex);
      liveIndexRef.current = nextIndex;
    } else {
      onPause();
      const finalizedLyrics = nextLyrics.map((lyric, lyricIndex) => {
        if (lyricIndex === nextLyrics.length - 1) {
          const naturalEnd = Math.max(lyric.startTime + 0.1, tapTime + 2);
          return {
            ...lyric,
            endTime: duration > 0 ? Math.min(duration, naturalEnd) : naturalEnd,
          };
        }
        return lyric;
      });
      setLiveLyrics(finalizedLyrics);
      liveLyricsRef.current = finalizedLyrics;
      setMode('review');
    }
  }, [duration, getPlaybackTime, lyrics.length, mode, onPause, tapLead]);

  useEffect(() => {
    onPreviewChange?.(
      isOpen && mode === 'review'
        ? adjustReviewTiming(liveLyrics)
        : null
    );
  }, [adjustReviewTiming, isOpen, liveLyrics, mode, onPreviewChange]);

  const adjustedPreviewLyrics = mode === 'review'
    ? adjustReviewTiming(liveLyrics)
    : liveLyrics;
  const activePreviewLyric = adjustedPreviewLyrics.find(
    lyric => currentTime >= lyric.startTime && currentTime <= lyric.endTime
  );

  const updateReviewLyric = (id: string, updates: Partial<Lyric>) => {
    const updated = liveLyrics.map((lyric) => lyric.id === id ? { ...lyric, ...updates } : lyric);
    setLiveLyrics(updated);
    liveLyricsRef.current = updated;
  };

  const resetReview = () => {
    const clonedLyrics = lyrics.map((lyric) => ({ ...lyric }));
    setLiveLyrics(clonedLyrics);
    liveLyricsRef.current = clonedLyrics;
    setTimingOffset(0);
    onSeek(0);
  };

  // Spacebar support for live sync
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && mode === 'live') {
        e.preventDefault();
        if (!e.repeat && isPlayingRef.current) {
          handleTap();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, handleTap]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className={`bg-[#0A0A0C] border border-white/10 rounded-lg p-6 w-full max-h-[92vh] overflow-hidden shadow-2xl ${
        mode === 'review' ? 'max-w-6xl' : 'max-w-xl'
      }`}>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-display font-bold text-white">Sync Assistant</h2>
          <button onClick={closeWithoutApplying} className="text-white/40 hover:text-white transition">
            &times;
          </button>
        </div>

        {mode === 'select' ? (
          <div className="space-y-4">
            <p className="text-sm text-white/60 mb-6">
              Choose a method to quickly synchronize your lyrics without manual edits.
            </p>

            <div className="rounded-lg border border-white/10 bg-white/5 p-4">
              <label className="block text-sm font-medium text-white mb-2">
                Tap lead compensation
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min="-1"
                  max="1"
                  step="0.05"
                  value={tapLead}
                  onChange={(event) => setTapLead(Math.min(1, Math.max(-1, Number(event.target.value) || 0)))}
                  className="w-28 rounded bg-black/30 border border-white/10 px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-indigo-500"
                />
                <span className="text-xs text-white/50">
                  seconds. Negative values place each line before your physical tap.
                </span>
              </div>
            </div>

            {alignmentError && (
              <div className="rounded border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-100">
                {alignmentError}
              </div>
            )}

            <button
              onClick={handleAIAlign}
              disabled={isAligning || lyrics.length === 0 || (!audioFile && mediaType !== 'video')}
              className="w-full flex items-center gap-4 p-4 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/30 transition text-left disabled:cursor-not-allowed disabled:opacity-40"
            >
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center flex-shrink-0">
                <Check className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h3 className="text-white font-medium mb-1">AI Forced Align</h3>
                <p className="text-xs text-white/50">
                  Uses the current lyrics as the transcript and aligns them to the uploaded audio/video vocals.
                  {isAligning ? ' This can take several minutes the first time.' : ''}
                </p>
              </div>
            </button>
            
            <button 
              onClick={handleAutoDistribute}
              className="w-full flex items-center gap-4 p-4 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition text-left"
            >
              <div className="w-10 h-10 rounded-full bg-indigo-500/20 flex items-center justify-center flex-shrink-0">
                <AlignJustify className="w-5 h-5 text-indigo-400" />
              </div>
              <div>
                <h3 className="text-white font-medium mb-1">Auto-Distribute Evenly</h3>
                <p className="text-xs text-white/50">Splits the total duration evenly across all lyric lines. Good for steady-paced text.</p>
              </div>
            </button>

            <button 
              onClick={startLiveSync}
              disabled={lyrics.length === 0 || duration <= 0}
              className="w-full flex items-center gap-4 p-4 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition text-left disabled:cursor-not-allowed disabled:opacity-40"
            >
              <div className="w-10 h-10 rounded-full bg-pink-500/20 flex items-center justify-center flex-shrink-0">
                <MousePointerClick className="w-5 h-5 text-pink-400" />
              </div>
              <div>
                <h3 className="text-white font-medium mb-1">Live Tap Sync</h3>
                <p className="text-xs text-white/50">Play the track and tap the spacebar (or click) to drop each line exactly on the beat.</p>
              </div>
            </button>
          </div>
        ) : mode === 'live' ? (
          <div className="flex flex-col items-center py-6">
            <div className="mb-8 text-center space-y-2 w-full">
              {liveIndex > 0 && (
                <div className="text-sm text-white/30 truncate px-4">
                  {lyrics[liveIndex - 1]?.text}
                </div>
              )}
              <div className="text-2xl font-bold text-indigo-400 py-2 px-4 bg-indigo-500/10 rounded-lg border border-indigo-500/20 shadow-[0_0_15px_rgba(99,102,241,0.2)]">
                {lyrics[liveIndex]?.text || "Finished!"}
              </div>
              {liveIndex < lyrics.length - 1 && (
                <div className="text-sm text-white/50 truncate px-4">
                  Next: {lyrics[liveIndex + 1]?.text}
                </div>
              )}
            </div>

            <button
              onClick={handleTap}
              disabled={!isPlaying}
              className={`w-40 h-40 rounded-full flex flex-col items-center justify-center gap-2 transition-all transform active:scale-95 ${
                isPlaying 
                  ? 'bg-indigo-600 hover:bg-indigo-500 shadow-[0_0_30px_rgba(99,102,241,0.4)] border border-indigo-400' 
                  : 'bg-white/5 text-white/30 border border-white/10'
              }`}
            >
              <MousePointerClick className={`w-10 h-10 ${isPlaying ? 'text-white' : 'text-white/30'}`} />
              <span className="font-bold text-lg">{isPlaying ? 'TAP' : 'Waiting...'}</span>
              {isPlaying && <span className="text-[10px] text-white/60">or press Space</span>}
            </button>

            <div className="mt-8 flex gap-4 w-full">
              <button 
                onClick={() => { onPause(); setMode('select'); }}
                className="flex-1 py-2 bg-white/5 hover:bg-white/10 text-white rounded text-sm font-medium border border-white/10 transition"
              >
                Cancel
              </button>
              {!isPlaying ? (
                <button 
                  onClick={() => onPlay()}
                  className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-sm font-medium transition flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" /> Start Track
                </button>
              ) : (
                <button 
                  onClick={() => onPause()}
                  className="flex-1 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 rounded text-sm font-medium transition flex items-center justify-center gap-2"
                >
                  <Square className="w-4 h-4 fill-current" /> Stop
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid min-h-0 grid-cols-1 gap-5 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
              <div className="border-b border-white/10 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-medium text-white">Review synced lyrics</h3>
                    <p className="mt-1 text-xs text-white/50">
                      Bump the whole set first, then fine-tune individual lines before applying.
                    </p>
                    {alignmentSummary && (
                      <p className="mt-2 text-xs text-emerald-300">{alignmentSummary}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[-1, -0.5, -0.1, 0.1, 0.5, 1].map((delta) => (
                      <button
                        key={delta}
                        onClick={() => setTimingOffset((value) => Number((value + delta).toFixed(2)))}
                        className="rounded border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-1.5 font-mono text-xs text-indigo-200 hover:bg-indigo-500/25"
                        title={`Move every lyric ${delta > 0 ? 'later' : 'earlier'} by ${Math.abs(delta)} seconds`}
                      >
                        {delta > 0 ? '+' : ''}{delta}s
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="text-xs text-white/40">Offset</span>
                  <input
                    type="number"
                    step="0.05"
                    value={timingOffset}
                    onChange={(event) => setTimingOffset(Number(event.target.value) || 0)}
                    className="w-24 rounded border border-white/10 bg-black/30 px-3 py-1.5 text-center font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="text-xs text-white/40">seconds. Negative moves lyrics earlier.</span>
                </div>
              </div>

              <div className="custom-scrollbar max-h-[48vh] flex-1 space-y-2 overflow-y-auto p-3">
                {liveLyrics.map((lyric, index) => {
                  const adjusted = adjustedPreviewLyrics.find((item) => item.id === lyric.id) ?? lyric;
                  const isActive = currentTime >= adjusted.startTime && currentTime <= adjusted.endTime;
                  return (
                    <div
                      key={lyric.id}
                      className={`rounded border p-3 transition ${isActive ? 'border-indigo-500/40 bg-indigo-500/10' : 'border-white/10 bg-black/20'}`}
                    >
                      <textarea
                        value={lyric.text}
                        onChange={(event) => updateReviewLyric(lyric.id, { text: event.target.value })}
                        className="min-h-9 w-full resize-none border-none bg-transparent p-0 text-sm font-medium text-white focus:outline-none focus:ring-0"
                      />
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                        <Clock className="h-3.5 w-3.5 text-white/35" />
                        <span className="w-7 text-white/35">{index + 1}</span>
                        <input
                          type="number"
                          step="0.05"
                          value={Number(lyric.startTime).toString()}
                          onChange={(event) => updateReviewLyric(lyric.id, { startTime: parseFloat(event.target.value) || 0 })}
                          className="w-20 rounded border border-white/10 bg-[#0D0D10] px-2 py-1 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                        />
                        <span className="text-white/40">→</span>
                        <input
                          type="number"
                          step="0.05"
                          value={Number(lyric.endTime).toString()}
                          onChange={(event) => updateReviewLyric(lyric.id, { endTime: parseFloat(event.target.value) || 0 })}
                          className="w-20 rounded border border-white/10 bg-[#0D0D10] px-2 py-1 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                        />
                        <button
                          onClick={() => onSeek(adjusted.startTime)}
                          className="ml-auto font-medium text-indigo-300 transition hover:text-indigo-200"
                        >
                          Preview line
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex min-h-0 flex-col gap-4">
              <div className="flex min-h-56 flex-col justify-center rounded-lg border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-5 text-center">
                <div className="mb-4 font-mono text-xs text-white/40">Preview at {formatTime(currentTime)}</div>
                <div className="flex min-h-24 items-center justify-center px-4 font-display text-3xl font-bold uppercase text-white drop-shadow-lg">
                  {activePreviewLyric?.text || <span className="text-white/25">No lyric at this time</span>}
                </div>
                <p className="mt-4 text-xs text-white/40">
                  The main player and timeline are previewing this timing until you apply or close.
                </p>
              </div>

              <div className="space-y-3 rounded-lg border border-white/10 bg-white/[0.03] p-4">
                <h3 className="text-sm font-semibold text-white">Playback check</h3>
                <div className="flex gap-2">
                  <button
                    onClick={isPlaying ? onPause : onPlay}
                    className="flex flex-1 items-center justify-center gap-2 rounded bg-white py-2 text-sm font-semibold text-black transition hover:bg-white/90"
                  >
                    {isPlaying ? <Square className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
                    {isPlaying ? 'Pause Preview' : 'Play Preview'}
                  </button>
                  <button
                    onClick={() => onSeek(0)}
                    className="rounded border border-white/10 bg-white/5 px-3 py-2 text-sm text-white transition hover:bg-white/10"
                  >
                    Start
                  </button>
                </div>
                <p className="text-xs text-white/45">If everything is late, use a negative bump. If lyrics appear too early, use a positive bump.</p>
              </div>

              <div className="mt-auto flex gap-3">
                <button
                  onClick={resetReview}
                  className="flex flex-1 items-center justify-center gap-2 rounded border border-white/10 bg-white/5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
                >
                  <RotateCcw className="h-4 w-4" /> Reset
                </button>
                <button
                  onClick={startLiveSync}
                  className="flex-1 rounded border border-white/10 bg-white/5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
                >
                  Redo Take
                </button>
                <button
                  onClick={() => commitSyncedLyrics(liveLyricsRef.current)}
                  className="flex flex-[1.2] items-center justify-center gap-2 rounded bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
                >
                  <Check className="h-4 w-4" /> Apply Timing
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
