import React, { useState } from 'react';
import { Plus, Trash2, AlignLeft, Type, Clock } from 'lucide-react';
import { LyricAppearanceEditor } from './LyricAppearanceEditor';
import { Lyric, ProjectSettings } from '../types';
import { generateId } from '../utils';

interface LyricEditorProps {
  lyrics: Lyric[];
  settings: ProjectSettings;
  currentTime: number;
  onUpdate: (lyrics: Lyric[]) => void;
  onSeek: (time: number) => void;
  onOpenBulk: () => void;
  onOpenSync: () => void;
}

const clampTime = (time: number) => Math.max(0, Number(time.toFixed(2)));

export function LyricEditor({ lyrics, settings, currentTime, onUpdate, onSeek, onOpenBulk, onOpenSync }: LyricEditorProps) {
  const [customShift, setCustomShift] = useState('0.25');
  
  const handleAdd = () => {
    const newLyric: Lyric = {
      id: generateId(),
      text: 'New lyric line...',
      startTime: currentTime,
      endTime: currentTime + 3,
      animation: 'slide'
    };
    onUpdate([...lyrics, newLyric].sort((a, b) => a.startTime - b.startTime));
  };

  const updateLyric = (id: string, updates: Partial<Lyric>) => {
    onUpdate(lyrics.map(l => l.id === id ? { ...l, ...updates } : l));
  };

  const removeLyric = (id: string) => {
    onUpdate(lyrics.filter(l => l.id !== id));
  };

  const shiftAllLyrics = (delta: number) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    onUpdate(
      lyrics
        .map((lyric) => {
          const lyricDuration = Math.max(0.1, lyric.endTime - lyric.startTime);
          const startTime = clampTime(lyric.startTime + delta);
          return {
            ...lyric,
            startTime,
            endTime: clampTime(startTime + lyricDuration)
          };
        })
        .sort((a, b) => a.startTime - b.startTime)
    );
  };

  const handleCustomShift = (direction: -1 | 1) => {
    const amount = Math.abs(parseFloat(customShift));
    if (!Number.isFinite(amount) || amount === 0) return;
    shiftAllLyrics(direction * amount);
  };

  return (
    <div className="flex flex-col h-full bg-[#0D0D10] overflow-hidden">
      <div className="p-4 border-b border-white/10 bg-[#0D0D10] z-10 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-2 text-white/40 uppercase tracking-widest">
            <AlignLeft className="w-4 h-4 text-indigo-400" /> Track Lyrics
          </h2>
          <div className="flex gap-2">
            <button
              onClick={onOpenSync}
              className="px-2 py-1.5 bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/50 text-indigo-300 rounded transition flex items-center gap-1 text-[10px] font-medium uppercase tracking-widest"
              title="Auto/Live Sync Tools"
            >
              Sync
            </button>
            <button
              onClick={onOpenBulk}
              className="px-2 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white/80 rounded transition flex items-center gap-1 text-[10px] font-medium uppercase tracking-widest"
              title="Bulk Import Lyrics"
            >
              Bulk
            </button>
            <button
              onClick={handleAdd}
              className="p-1.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white rounded transition flex items-center gap-1 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Add Block
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-white/35 mb-2">
            <Clock className="w-3.5 h-3.5 text-indigo-400" /> Bump all timing
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[-1, -0.5, -0.1, 0.1, 0.5, 1].map((delta) => (
              <button
                key={delta}
                onClick={() => shiftAllLyrics(delta)}
                disabled={lyrics.length === 0}
                className="px-2 py-1 bg-white/5 hover:bg-white/10 disabled:opacity-30 disabled:hover:bg-white/5 border border-white/10 rounded text-[10px] text-white/70 font-mono transition"
                title={`Move every lyric ${delta > 0 ? 'later' : 'earlier'} by ${Math.abs(delta)} seconds`}
              >
                {delta > 0 ? '+' : ''}{delta}s
              </button>
            ))}
            <div className="ml-auto flex items-center gap-1">
              <button
                onClick={() => handleCustomShift(-1)}
                disabled={lyrics.length === 0}
                className="px-2 py-1 bg-indigo-500/15 hover:bg-indigo-500/25 disabled:opacity-30 border border-indigo-500/30 rounded text-[10px] text-indigo-200 font-mono transition"
              >
                -
              </button>
              <input
                type="number"
                min="0"
                step="0.05"
                value={customShift}
                onChange={(e) => setCustomShift(e.target.value)}
                className="w-14 bg-[#0D0D10] border border-white/10 rounded px-1.5 py-1 text-[10px] text-white font-mono focus:border-indigo-500 focus:outline-none"
                title="Custom bump amount in seconds"
              />
              <button
                onClick={() => handleCustomShift(1)}
                disabled={lyrics.length === 0}
                className="px-2 py-1 bg-indigo-500/15 hover:bg-indigo-500/25 disabled:opacity-30 border border-indigo-500/30 rounded text-[10px] text-indigo-200 font-mono transition"
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
        {lyrics.length === 0 ? (
          <div className="text-center py-12 text-white/40 flex flex-col items-center">
            <Type className="w-12 h-12 mb-3 text-white/20" />
            <p className="text-sm">No lyrics added yet.</p>
            <p className="text-xs mt-1 text-white/30">Add blocks to sync with your video.</p>
          </div>
        ) : (
          lyrics.map((lyric) => {
            const isActive = currentTime >= lyric.startTime && currentTime <= lyric.endTime;
            
            return (
              <div 
                key={lyric.id} 
                className={`p-3 rounded border transition-colors ${
                  isActive ? 'bg-indigo-500/10 border-indigo-500/30 shadow-lg' : 'bg-white/5 border-white/10 hover:border-white/20'
                }`}
              >
                <div className="flex justify-between items-start mb-2 gap-2">
                  <textarea
                    value={lyric.text}
                    onChange={(e) => updateLyric(lyric.id, { text: e.target.value })}
                    className="flex-1 bg-transparent border-none text-sm text-white resize-none focus:outline-none focus:ring-0 p-0 h-10 font-medium"
                    placeholder="Enter lyric text..."
                  />
                  <button 
                    onClick={() => removeLyric(lyric.id)}
                    className="text-white/40 hover:text-red-400 transition p-1"
                    title="Delete block"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                
                <div className="flex flex-col gap-2 mt-3 pt-3 border-t border-white/5">
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => updateLyric(lyric.id, { startTime: currentTime })}
                      className="text-[10px] px-2 py-1 bg-white/5 hover:bg-white/10 text-white/60 border border-white/10 rounded transition font-mono whitespace-nowrap"
                      title="Set to current playhead time"
                    >
                      <Clock className="w-3 h-3 inline mr-1" />
                      Set Start
                    </button>
                    <input 
                      type="number"
                      step="0.1"
                      value={Number(lyric.startTime).toString()}
                      onChange={(e) => updateLyric(lyric.id, { startTime: parseFloat(e.target.value) || 0 })}
                      className="w-16 bg-[#0D0D10] border border-white/10 rounded px-1.5 py-1 text-xs text-white font-mono focus:border-indigo-500 focus:outline-none"
                    />
                    <span className="text-white/40 text-xs">→</span>
                    <input 
                      type="number"
                      step="0.1"
                      value={Number(lyric.endTime).toString()}
                      onChange={(e) => updateLyric(lyric.id, { endTime: parseFloat(e.target.value) || 0 })}
                      className="w-16 bg-[#0D0D10] border border-white/10 rounded px-1.5 py-1 text-xs text-white font-mono focus:border-indigo-500 focus:outline-none"
                    />
                    <button 
                      onClick={() => updateLyric(lyric.id, { endTime: currentTime })}
                      className="text-[10px] px-2 py-1 bg-white/5 hover:bg-white/10 text-white/60 border border-white/10 rounded transition font-mono whitespace-nowrap"
                      title="Set to current playhead time"
                    >
                      <Clock className="w-3 h-3 inline mr-1" />
                      Set End
                    </button>
                  </div>
                  
                  <div className="flex items-center justify-between text-xs mt-1">
                    <select
                      value={lyric.animation}
                      onChange={(e) => updateLyric(lyric.id, { animation: e.target.value as any })}
                      className="bg-[#0D0D10] border border-white/10 text-white/80 rounded px-2 py-1 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="fade">Fade</option>
                      <option value="slide">Slide Up</option>
                      <option value="bounce">Pop/Bounce</option>
                    </select>

                    <button
                      onClick={() => onSeek(lyric.startTime)}
                      className="text-indigo-400 hover:text-indigo-300 transition text-[10px] font-medium"
                    >
                      Jump to Time
                    </button>
                  </div>
                  <LyricAppearanceEditor appearance={lyric.appearance} project={settings}
                    onChange={(appearance) => updateLyric(lyric.id, { appearance })} />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
