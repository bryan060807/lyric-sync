import React from 'react';
import { Lyric } from '../types';
import { formatTime } from '../utils';

interface TimelineProps {
  lyrics: Lyric[];
  duration: number;
  currentTime: number;
  onSeek: (time: number) => void;
  onLyricSelect: (id: string) => void;
}

export function Timeline({ lyrics, duration, currentTime, onSeek, onLyricSelect }: TimelineProps) {
  const trackRef = React.useRef<HTMLDivElement>(null);

  const handleTrackClick = (e: React.MouseEvent) => {
    if (!trackRef.current || duration === 0) return;
    const rect = trackRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(1, x / rect.width));
    onSeek(percentage * duration);
  };

  return (
    <div className="bg-[#0A0A0C] border border-white/5 rounded-lg p-4 mt-4 shadow-xl">
      <div className="text-[10px] font-medium text-white/40 mb-2 uppercase tracking-widest">Drag & Drop Timeline Sync</div>
      
      <div 
        ref={trackRef}
        className="relative h-16 bg-[#121218] rounded-md overflow-hidden cursor-crosshair border border-white/5"
        onClick={handleTrackClick}
      >
        {/* Playhead */}
        <div 
          className="absolute top-0 bottom-0 w-0.5 bg-indigo-400 z-20 pointer-events-none"
          style={{ 
            left: `${duration > 0 ? (currentTime / duration) * 100 : 0}%`,
            boxShadow: '0 0 10px rgba(129,140,248,0.5)'
          }}
        >
          <div className="absolute -top-1 -translate-x-1/2 border-x-4 border-x-transparent border-t-4 border-t-indigo-400" />
        </div>

        {/* Lyric Blocks */}
        {lyrics.map(lyric => {
          if (duration === 0) return null;
          const left = (lyric.startTime / duration) * 100;
          const width = ((lyric.endTime - lyric.startTime) / duration) * 100;
          
          const isActive = currentTime >= lyric.startTime && currentTime <= lyric.endTime;

          return (
            <div
              key={lyric.id}
              onClick={(e) => {
                e.stopPropagation();
                onLyricSelect(lyric.id);
                onSeek(lyric.startTime);
              }}
              className={`absolute top-2 bottom-2 rounded border text-[9px] px-2 overflow-hidden whitespace-nowrap flex items-center transition-colors cursor-pointer ${
                isActive 
                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-[0_0_10px_rgba(99,102,241,0.3)] z-10' 
                  : 'bg-indigo-600/20 border-indigo-500/30 text-white/60 hover:bg-indigo-600/40 hover:border-indigo-500/50'
              }`}
              style={{
                left: `${left}%`,
                width: `${width}%`,
                minWidth: '20px'
              }}
              title={`${formatTime(lyric.startTime)} - ${lyric.endTime > lyric.startTime ? lyric.text : 'Invalid time'}`}
            >
              <span className="truncate">{lyric.text}</span>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between mt-2 text-[10px] text-white/40 font-mono">
        <span>00:00.0</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  );
}
