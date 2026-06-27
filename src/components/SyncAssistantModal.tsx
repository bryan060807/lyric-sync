import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Play, Square, MousePointerClick, AlignJustify, Check } from 'lucide-react';
import { Lyric } from '../types';

interface SyncAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  lyrics: Lyric[];
  duration: number;
  onUpdate: (lyrics: Lyric[]) => void;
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
  onUpdate, 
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
      lastTapAtRef.current = 0;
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

  const commitSyncedLyrics = useCallback((nextLyrics: Lyric[]) => {
    const adjusted = applyTimingOffset(nextLyrics, timingOffset, duration);
    onUpdate(adjusted);
    onClose();
  }, [duration, onClose, onUpdate, timingOffset]);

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
      <div className="bg-[#0A0A0C] border border-white/10 rounded-lg p-6 w-full max-w-xl shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-display font-bold text-white">Sync Assistant</h2>
          <button onClick={() => { onPause(); onClose(); }} className="text-white/40 hover:text-white transition">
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
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-medium text-white">Review this take</h3>
              <p className="mt-1 text-sm text-white/50">
                Apply a global correction before saving, or redo the take if the timing is inconsistent.
              </p>
            </div>

            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-white/10 bg-black/20 p-3 custom-scrollbar">
              {liveLyrics.map((lyric, index) => (
                <button
                  key={lyric.id}
                  onClick={() => onSeek(clampTime(lyric.startTime + timingOffset, duration))}
                  className="flex w-full items-center gap-3 rounded px-2 py-1.5 text-left text-xs hover:bg-white/5"
                >
                  <span className="w-12 flex-shrink-0 font-mono text-indigo-300">
                    {Math.max(0, lyric.startTime + timingOffset).toFixed(2)}s
                  </span>
                  <span className="truncate text-white/70">{index + 1}. {lyric.text}</span>
                </button>
              ))}
            </div>

            <div className="rounded-lg border border-white/10 bg-white/5 p-4">
              <label className="block text-sm font-medium text-white mb-2">
                Global timing correction
              </label>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setTimingOffset((value) => Number((value - 0.5).toFixed(2)))}
                  className="rounded border border-white/10 bg-white/5 px-2 py-2 text-xs text-white hover:bg-white/10"
                >
                  −0.5
                </button>
                <button
                  onClick={() => setTimingOffset((value) => Number((value - 0.1).toFixed(2)))}
                  className="rounded border border-white/10 bg-white/5 px-3 py-2 text-white hover:bg-white/10"
                >
                  −0.1
                </button>
                <input
                  type="number"
                  step="0.05"
                  value={timingOffset}
                  onChange={(event) => setTimingOffset(Number(event.target.value) || 0)}
                  className="min-w-0 flex-1 rounded bg-black/30 border border-white/10 px-3 py-2 text-center text-sm text-white font-mono focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={() => setTimingOffset((value) => Number((value + 0.1).toFixed(2)))}
                  className="rounded border border-white/10 bg-white/5 px-3 py-2 text-white hover:bg-white/10"
                >
                  +0.1
                </button>
                <button
                  onClick={() => setTimingOffset((value) => Number((value + 0.5).toFixed(2)))}
                  className="rounded border border-white/10 bg-white/5 px-2 py-2 text-xs text-white hover:bg-white/10"
                >
                  +0.5
                </button>
              </div>
              <p className="mt-2 text-xs text-white/40">Negative values move every lyric earlier.</p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={startLiveSync}
                className="flex-1 rounded border border-white/10 bg-white/5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
              >
                Redo Take
              </button>
              <button
                onClick={() => commitSyncedLyrics(liveLyricsRef.current)}
                className="flex flex-1 items-center justify-center gap-2 rounded bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
              >
                <Check className="h-4 w-4" /> Apply Timing
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
