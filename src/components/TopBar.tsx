import React, { useEffect, useRef, useState } from 'react';
import { Cloud, Lock, Sparkles, Download, Upload, Wand2, X, SlidersHorizontal } from 'lucide-react';
import {
  LyricFontFamily,
  ProjectSettings,
  TextAnimation,
  TextStylePreset,
  TextTransform,
  TextWeight,
} from '../types';
import { applyStylePreset, STYLE_PRESET_LABELS } from '../stylePresets';

const FONT_OPTIONS: LyricFontFamily[] = ['Montserrat', 'Arial', 'Impact', 'Georgia', 'Trebuchet MS', 'Courier New'];
const STYLE_PRESETS: TextStylePreset[] = ['clean', 'neon', 'cinematic', 'karaoke', 'dreamy', 'trap'];
const TEXT_ANIMATIONS: TextAnimation[] = ['fade-up', 'slide-up', 'pop', 'scale-punch', 'glow-pulse'];
const TEXT_TRANSFORMS: TextTransform[] = ['none', 'uppercase'];
const TEXT_WEIGHTS: TextWeight[] = ['normal', 'bold', 'extrabold'];

interface TopBarProps {
  settings: ProjectSettings;
  onSettingsChange: (settings: ProjectSettings) => void;
  onExportClick: () => void;
  onSaveProject: () => void;
  onLoadProject: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="mb-1 block text-[10px] font-semibold uppercase tracking-widest text-white/40">{children}</span>;
}

export function TopBar({ settings, onSettingsChange, onExportClick, onSaveProject, onLoadProject }: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isStyleOpen, setIsStyleOpen] = useState(false);

  const updateSettings = (updates: Partial<ProjectSettings>) => onSettingsChange({ ...settings, ...updates });
  const updateNumber = (key: keyof ProjectSettings, value: number, min: number, max: number) => {
    updateSettings({ [key]: clampNumber(value, min, max) } as Partial<ProjectSettings>);
  };

  useEffect(() => {
    if (!isStyleOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsStyleOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isStyleOpen]);

  return (
    <header className="h-14 bg-[#0D0D10] border-b border-white/10 flex items-center justify-between px-6 z-20 relative">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 bg-indigo-600 rounded flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-white" />
        </div>
        <h1 className="font-display font-bold text-lg text-white tracking-tight uppercase">LyricSync <span className="text-white/40 font-light">Pro</span></h1>
        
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
        <select
          value={settings.textStylePreset}
          onChange={(event) => onSettingsChange(applyStylePreset(settings, event.target.value as TextStylePreset))}
          className="hidden lg:block bg-white/5 border border-white/10 text-white/80 text-xs rounded px-3 py-1.5 focus:outline-none focus:border-indigo-500 transition"
          title="Lyric style preset"
        >
          {STYLE_PRESETS.map((preset) => (
            <option key={preset} value={preset} className="bg-[#0A0A0C]">{STYLE_PRESET_LABELS[preset]}</option>
          ))}
        </select>
        <button
          onClick={() => setIsStyleOpen(true)}
          aria-expanded={isStyleOpen}
          aria-haspopup="dialog"
          className="bg-fuchsia-600/20 hover:bg-fuchsia-600/30 text-fuchsia-100 px-3 py-1.5 rounded text-sm font-medium border border-fuchsia-400/30 transition flex items-center gap-1.5 shadow-lg shadow-fuchsia-600/10"
          title="Open lyric style controls"
        >
          <Wand2 className="w-4 h-4" /> Style
        </button>

        <select 
          value={settings.aspectRatio}
          onChange={(e) => updateSettings({ aspectRatio: e.target.value as ProjectSettings['aspectRatio'] })}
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

      {isStyleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-end bg-black/50 backdrop-blur-sm"
          onMouseDown={() => setIsStyleOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lyric-style-title"
            className="m-4 h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-white/10 bg-[#0A0A0C] p-5 shadow-2xl custom-scrollbar"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 id="lyric-style-title" className="flex items-center gap-2 text-lg font-bold text-white">
                  <SlidersHorizontal className="h-4 w-4 text-fuchsia-300" /> Lyric Style
                </h2>
                <p className="mt-1 text-xs text-white/45">Presets plus export-safe modifiers for preview and MP4.</p>
              </div>
              <button aria-label="Close lyric style controls" onClick={() => setIsStyleOpen(false)} className="rounded p-2 text-white/45 hover:bg-white/10 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <label>
                  <FieldLabel>Preset</FieldLabel>
                  <select value={settings.textStylePreset} onChange={(event) => onSettingsChange(applyStylePreset(settings, event.target.value as TextStylePreset))} className="w-full rounded border border-white/10 bg-white/5 px-3 py-2 text-white focus:border-fuchsia-400 focus:outline-none">
                    {STYLE_PRESETS.map((preset) => <option key={preset} value={preset} className="bg-[#0A0A0C]">{STYLE_PRESET_LABELS[preset]}</option>)}
                  </select>
                </label>
                <label>
                  <FieldLabel>Animation</FieldLabel>
                  <select value={settings.textAnimation} onChange={(event) => updateSettings({ textAnimation: event.target.value as TextAnimation })} className="w-full rounded border border-white/10 bg-white/5 px-3 py-2 text-white focus:border-fuchsia-400 focus:outline-none">
                    {TEXT_ANIMATIONS.map((animation) => <option key={animation} value={animation} className="bg-[#0A0A0C]">{animation}</option>)}
                  </select>
                </label>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <FieldLabel>Typography</FieldLabel>
                <div className="grid grid-cols-2 gap-3">
                  <select value={settings.fontFamily} onChange={(event) => updateSettings({ fontFamily: event.target.value as LyricFontFamily })} className="rounded border border-white/10 bg-black/20 px-3 py-2 text-white focus:border-fuchsia-400 focus:outline-none">
                    {FONT_OPTIONS.map((font) => <option key={font} value={font} className="bg-[#0A0A0C]">{font}</option>)}
                  </select>
                  <input type="number" min={24} max={120} value={settings.fontSize} onChange={(event) => updateNumber('fontSize', Number(event.target.value), 24, 120)} className="rounded border border-white/10 bg-black/20 px-3 py-2 font-mono text-white focus:border-fuchsia-400 focus:outline-none" />
                  <label className="flex items-center gap-2 rounded border border-white/10 bg-black/20 px-3 py-2 text-white/70">
                    <span className="text-xs uppercase tracking-widest text-white/35">Color</span>
                    <input type="color" value={settings.fontColor} onChange={(event) => updateSettings({ fontColor: event.target.value })} className="h-6 w-full cursor-pointer border-0 bg-transparent p-0" />
                  </label>
                  <select value={settings.textWeight} onChange={(event) => updateSettings({ textWeight: event.target.value as TextWeight })} className="rounded border border-white/10 bg-black/20 px-3 py-2 text-white focus:border-fuchsia-400 focus:outline-none">
                    {TEXT_WEIGHTS.map((weight) => <option key={weight} value={weight} className="bg-[#0A0A0C]">{weight}</option>)}
                  </select>
                  <select value={settings.textTransform} onChange={(event) => updateSettings({ textTransform: event.target.value as TextTransform })} className="rounded border border-white/10 bg-black/20 px-3 py-2 text-white focus:border-fuchsia-400 focus:outline-none">
                    {TEXT_TRANSFORMS.map((transform) => <option key={transform} value={transform} className="bg-[#0A0A0C]">{transform}</option>)}
                  </select>
                  <label>
                    <FieldLabel>Letter spacing</FieldLabel>
                    <input type="number" step={0.5} min={-4} max={12} value={settings.letterSpacing} onChange={(event) => updateNumber('letterSpacing', Number(event.target.value), -4, 12)} className="w-full rounded border border-white/10 bg-black/20 px-3 py-2 font-mono text-white focus:border-fuchsia-400 focus:outline-none" />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <label>
                  <FieldLabel>Outline px</FieldLabel>
                  <input type="number" min={0} max={8} step={0.5} value={settings.outlineWidth} onChange={(event) => updateNumber('outlineWidth', Number(event.target.value), 0, 8)} className="w-full rounded border border-white/10 bg-black/20 px-3 py-2 font-mono text-white" />
                </label>
                <label>
                  <FieldLabel>Outline color</FieldLabel>
                  <input type="color" value={settings.outlineColor} onChange={(event) => updateSettings({ outlineColor: event.target.value })} className="h-10 w-full cursor-pointer rounded border border-white/10 bg-black/20 p-1" />
                </label>
                <label>
                  <FieldLabel>Shadow blur</FieldLabel>
                  <input type="number" min={0} max={40} value={settings.shadowBlur} onChange={(event) => updateNumber('shadowBlur', Number(event.target.value), 0, 40)} className="w-full rounded border border-white/10 bg-black/20 px-3 py-2 font-mono text-white" />
                </label>
                <label>
                  <FieldLabel>Shadow color</FieldLabel>
                  <input type="color" value={settings.shadowColor} onChange={(event) => updateSettings({ shadowColor: event.target.value })} className="h-10 w-full cursor-pointer rounded border border-white/10 bg-black/20 p-1" />
                </label>
                <label>
                  <FieldLabel>Glow</FieldLabel>
                  <input type="number" min={0} max={1.5} step={0.05} value={settings.glowIntensity} onChange={(event) => updateNumber('glowIntensity', Number(event.target.value), 0, 1.5)} className="w-full rounded border border-white/10 bg-black/20 px-3 py-2 font-mono text-white" />
                </label>
                <label>
                  <FieldLabel>Glow color</FieldLabel>
                  <input type="color" value={settings.glowColor} onChange={(event) => updateSettings({ glowColor: event.target.value })} className="h-10 w-full cursor-pointer rounded border border-white/10 bg-black/20 p-1" />
                </label>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <label className="mb-3 flex items-center justify-between gap-3 text-white/80">
                  <span>
                    <span className="block text-xs font-medium text-white/70">Background plate</span>
                    <span className="block text-[11px] text-white/35">Adds a cinematic box/pill behind text.</span>
                  </span>
                  <input type="checkbox" checked={settings.backgroundEnabled} onChange={(event) => updateSettings({ backgroundEnabled: event.target.checked })} className="h-4 w-4 accent-fuchsia-500" />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label>
                    <FieldLabel>Plate color</FieldLabel>
                    <input type="color" value={settings.backgroundColor} onChange={(event) => updateSettings({ backgroundColor: event.target.value })} className="h-10 w-full cursor-pointer rounded border border-white/10 bg-black/20 p-1" />
                  </label>
                  <label>
                    <FieldLabel>Opacity</FieldLabel>
                    <input type="number" min={0} max={1} step={0.05} value={settings.backgroundOpacity} onChange={(event) => updateNumber('backgroundOpacity', Number(event.target.value), 0, 1)} className="w-full rounded border border-white/10 bg-black/20 px-3 py-2 font-mono text-white" />
                  </label>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
                <FieldLabel>Position: {settings.verticalPosition}%</FieldLabel>
                <input type="range" min={0} max={100} value={settings.verticalPosition} onChange={(event) => updateNumber('verticalPosition', Number(event.target.value), 0, 100)} className="w-full accent-fuchsia-500" />
                <div className="mt-1 flex justify-between text-[10px] uppercase tracking-widest text-white/30">
                  <span>Center</span><span>Lower third</span><span>Bottom</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
