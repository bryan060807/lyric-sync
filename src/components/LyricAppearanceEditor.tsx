import React from 'react';
import { FONT_FAMILIES, resolveLyricAppearance, STYLE_PRESET_LABELS, TEXT_ANIMATIONS, TEXT_WEIGHTS } from '../stylePresets';
import type { LyricAppearance, ProjectSettings } from '../types';

const inputClass = 'w-full rounded border border-white/10 bg-[#0D0D10] px-2 py-1 text-white';

interface Props {
  appearance?: LyricAppearance;
  project: ProjectSettings;
  onChange: (appearance?: LyricAppearance) => void;
}

export function LyricAppearanceEditor({ appearance, project, onChange }: Props) {
  const { settings, x, y } = resolveLyricAppearance(project, appearance);
  const update = (patch: Partial<LyricAppearance>) => onChange({ ...appearance, ...patch });
  const select = <Key extends keyof LyricAppearance>(
    key: Key,
    label: string,
    options: readonly (readonly [string, string])[],
    inherited: string,
  ) => (
    <label>
      {label}
      <select className={inputClass} value={String(appearance?.[key] ?? '')}
        onChange={(event) => update({ [key]: event.target.value || undefined })}>
        <option value="">Default ({inherited})</option>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </label>
  );

  return (
    <details className="rounded border border-white/10 p-2 text-xs text-white/70">
      <summary className="cursor-pointer text-indigo-300">
        Block appearance{appearance && Object.values(appearance).some((value) => value !== undefined) ? ' · Custom' : ''}
      </summary>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {select('textStylePreset', 'Style', Object.entries(STYLE_PRESET_LABELS), STYLE_PRESET_LABELS[project.textStylePreset])}
        {select('fontFamily', 'Font', FONT_FAMILIES.map((value) => [value, value]), settings.fontFamily)}
        {select('textWeight', 'Weight', TEXT_WEIGHTS.map((value) => [value, value]), settings.textWeight)}
        {select('textAnimation', 'Animation', TEXT_ANIMATIONS.map((value) => [value, value]), settings.textAnimation)}
        <label>
          Size ({settings.fontSize})
          <input aria-label="Font size" className="w-full accent-indigo-400" type="range"
            min={24} max={120} value={settings.fontSize}
            onChange={(event) => update({ fontSize: event.target.valueAsNumber })} />
        </label>
        <label>
          Color
          <input className={inputClass} type="color" value={settings.fontColor}
            onChange={(event) => update({ fontColor: event.target.value })} />
        </label>
        {select('orientation', 'Orientation', [
          ['horizontal', 'Horizontal'], ['vertical-down', 'Vertical ↓'], ['vertical-up', 'Vertical ↑'],
        ], 'horizontal')}
        <label>
          Placement shortcut
          <select className={inputClass} value="" onChange={(event) => {
            const [x, y] = event.target.value.split(',').map(Number);
            if (event.target.value) update({ x, y });
          }}>
            <option value="">Choose position</option>
            <option value="50,15">Top</option>
            <option value="50,50">Center</option>
            <option value="50,85">Bottom</option>
            <option value="25,50">Left</option>
            <option value="75,50">Right</option>
          </select>
        </label>
        <label>
          X position ({x}%)
          <input aria-label="X position" className="w-full accent-indigo-400" type="range"
            min={0} max={100} value={x} onChange={(event) => update({ x: event.target.valueAsNumber })} />
        </label>
        <label>
          Y position ({y}%)
          <input aria-label="Y position" className="w-full accent-indigo-400" type="range"
            min={0} max={100} value={y} onChange={(event) => update({ y: event.target.valueAsNumber })} />
        </label>
      </div>
      <button type="button" className="mt-2 text-indigo-300 hover:text-indigo-200" onClick={() => onChange(undefined)}>
        Reset block to project style
      </button>
    </details>
  );
}
