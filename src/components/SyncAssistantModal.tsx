import React, { useState, useEffect, useCallback } from 'react';
import { Play, Square, MousePointerClick, AlignJustify } from 'lucide-react';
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
  isPlaying
}: SyncAssistantModalProps) {
  const [mode, setMode] = useState<'select' | 'live'>('select');
  const [liveIndex, setLiveIndex] = useState(0);
  const [liveLyrics, setLiveLyrics] = useState<Lyric[]>([]);

  useEffect(() => {
    if (isOpen) {
      setMode('select');
      setLiveIndex(0);
      setLiveLyrics([...lyrics]);
      onPause();
      onSeek(0);
    }
  }, [isOpen]);

  const handleAutoDistribute = () => {
    if (lyrics.length === 0 || duration === 0) return;
    const timePerLine = duration / lyrics.length;
    const newLyrics = lyrics.map((l, i) => ({
      ...l,
      startTime: i * timePerLine,
      endTime: (i + 1) * timePerLine
    }));
    onUpdate(newLyrics);
    onClose();
  };

  const startLiveSync = () => {
    setMode('live');
    setLiveIndex(0);
    setLiveLyrics(lyrics.map(l => ({ ...l, startTime: 0, endTime: duration })));
    onSeek(0);
    setTimeout(() => {
      onPlay();
    }, 300);
  };

  const handleTap = useCallback(() => {
    if (mode !== 'live' || !isPlaying) return;

    setLiveLyrics(prev => {
      const newLyrics = [...prev];
      
      // If there's a previous lyric, its end time is now
      if (liveIndex > 0) {
        newLyrics[liveIndex - 1].endTime = currentTime;
      }

      // The current lyric starts now
      if (liveIndex < newLyrics.length) {
        newLyrics[liveIndex].startTime = currentTime;
      }

      return newLyrics;
    });

    if (liveIndex < lyrics.length - 1) {
      setLiveIndex(prev => prev + 1);
    } else {
      // Finished
      onPause();
      // Ensure the last lyric ends at the current time or end of song
      setLiveLyrics(prev => {
        const newLyrics = [...prev];
        if (newLyrics.length > 0) {
           newLyrics[newLyrics.length - 1].endTime = currentTime > newLyrics[newLyrics.length - 1].startTime ? currentTime + 2 : duration;
        }
        return newLyrics;
      });
      setTimeout(() => {
        onUpdate(liveLyrics);
        onClose();
      }, 500);
    }
  }, [mode, isPlaying, currentTime, liveIndex, lyrics.length, onPause, onUpdate, onClose, duration, liveLyrics]);

  // Spacebar support for live sync
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && mode === 'live') {
        e.preventDefault();
        if (isPlaying) {
          handleTap();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, isPlaying, handleTap]);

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
              className="w-full flex items-center gap-4 p-4 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition text-left"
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
        ) : (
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
        )}
      </div>
    </div>
  );
}
