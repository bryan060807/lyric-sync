import React, { useState } from 'react';
import { FileText, AlignLeft } from 'lucide-react';
import { Lyric } from '../types';
import { generateId } from '../utils';

interface BulkLyricModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (lyrics: Lyric[]) => void;
  duration: number;
}

export function BulkLyricModal({ isOpen, onClose, onImport, duration }: BulkLyricModalProps) {
  const [text, setText] = useState('');

  if (!isOpen) return null;

  const handleImport = () => {
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length === 0) return;
    
    const timePerLine = duration > 0 ? duration / lines.length : 3;
    
    const newLyrics: Lyric[] = lines.map((line, i) => ({
      id: generateId(),
      text: line,
      startTime: i * timePerLine,
      endTime: (i + 1) * timePerLine,
      animation: 'fade'
    }));

    onImport(newLyrics);
    onClose();
    setText('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-[#0A0A0C] border border-white/10 rounded-lg p-6 w-full max-w-2xl shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-display font-bold text-white flex items-center gap-2">
            <AlignLeft className="w-5 h-5 text-indigo-400" />
            Bulk Import Lyrics
          </h2>
          <button onClick={onClose} className="text-white/40 hover:text-white transition">
            &times;
          </button>
        </div>

        <p className="text-xs text-white/50 mb-4">
          Paste your lyrics below. Each new line will be treated as a separate lyric block. 
          The duration will be evenly split across the current media length.
        </p>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Verse 1\nLine 1...\nLine 2..."
          className="w-full h-64 bg-[#0D0D10] border border-white/10 rounded-lg p-4 text-white/80 font-mono text-sm resize-none focus:outline-none focus:border-indigo-500 transition mb-6 custom-scrollbar"
        />

        <div className="flex gap-3 justify-end">
          <button 
            onClick={onClose}
            className="px-6 py-2 bg-white/5 hover:bg-white/10 text-white rounded text-sm font-medium border border-white/10 transition"
          >
            Cancel
          </button>
          <button 
            onClick={handleImport}
            className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-sm font-medium transition shadow-lg shadow-indigo-600/20 flex items-center gap-2"
          >
            <FileText className="w-4 h-4" /> Import Lyrics
          </button>
        </div>
      </div>
    </div>
  );
}
