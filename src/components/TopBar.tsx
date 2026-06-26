import React, { useRef } from 'react';
import { Cloud, Lock, Sparkles, Download, Upload } from 'lucide-react';
import { ProjectSettings } from '../types';

interface TopBarProps {
  settings: ProjectSettings;
  onSettingsChange: (settings: ProjectSettings) => void;
  onExportClick: () => void;
  onSaveProject: () => void;
  onLoadProject: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function TopBar({ settings, onSettingsChange, onExportClick, onSaveProject, onLoadProject }: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="h-14 bg-[#0D0D10] border-b border-white/10 flex items-center justify-between px-6 z-20">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 bg-indigo-600 rounded flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-white" />
        </div>
        <h1 className="font-display font-bold text-lg text-white tracking-tight uppercase">LyricSync <span className="text-white/40 font-light">Pro</span></h1>
        
        {/* Offline & Sync Status */}
        <div className="ml-6 hidden md:flex items-center gap-4 font-medium">
          <div className="flex items-center gap-1.5 text-green-400 bg-green-500/10 px-2.5 py-0.5 rounded border border-green-500/20 uppercase tracking-widest text-[10px]">
            <Cloud className="w-3.5 h-3.5" />
            <span>Auto-Saved</span>
          </div>
          <div className="flex items-center gap-1.5 text-white/60 bg-white/5 px-2.5 py-0.5 rounded border border-white/10 uppercase tracking-widest text-[10px]">
            <Lock className="w-3 h-3" />
            <span>Local Only</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Aspect Ratio Selector */}
        <select 
          value={settings.aspectRatio}
          onChange={(e) => onSettingsChange({ ...settings, aspectRatio: e.target.value as any })}
          className="hidden sm:block bg-white/5 border border-white/10 text-white/80 text-xs rounded px-3 py-1.5 focus:outline-none focus:border-indigo-500 transition"
        >
          <option value="16:9">16:9 (YouTube)</option>
          <option value="9:16">9:16 (Shorts/TikTok)</option>
          <option value="1:1">1:1 (Instagram)</option>
        </select>
        
        <input 
          type="file"
          accept=".json"
          ref={fileInputRef}
          className="hidden"
          onChange={onLoadProject}
        />

        <button 
          onClick={() => fileInputRef.current?.click()}
          className="bg-white/5 hover:bg-white/10 text-white px-3 py-1.5 rounded text-sm font-medium border border-white/10 transition flex items-center gap-1.5"
          title="Load Project (.json)"
        >
          <Upload className="w-4 h-4" /> Load
        </button>

        <button 
          onClick={onSaveProject}
          className="bg-white/5 hover:bg-white/10 text-white px-3 py-1.5 rounded text-sm font-medium border border-white/10 transition flex items-center gap-1.5"
          title="Save Project (.json)"
        >
          <Download className="w-4 h-4" /> Save
        </button>

        <div className="w-px h-6 bg-white/10 mx-1"></div>

        <button 
          onClick={onExportClick}
          className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-1.5 rounded text-sm font-medium transition shadow-lg shadow-indigo-600/20"
        >
          Export Preview
        </button>
      </div>
    </header>
  );
}
