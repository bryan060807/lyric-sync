import React from 'react';

interface Props {
  urls: string[];
  files: File[];
  cuts: number[];
  duration: number;
  onChange: (cuts: number[]) => void;
  onMove: (from: number, to: number) => void;
  onSeek: (time: number) => void;
}

export function Storyboard({ urls, files, cuts, duration, onChange, onMove, onSeek }: Props) {
  const setCut = (index: number, value: number) => {
    const gap = Math.min(0.05 / duration, 0.5 / files.length);
    const min = (cuts[index - 1] ?? 0) + gap;
    const max = (cuts[index + 1] ?? 1) - gap;
    if (!Number.isFinite(value) || min > max) return;
    onChange(cuts.map((cut, i) => i === index ? Math.min(max, Math.max(min, value)) : cut));
  };

  return (
    <section className="mt-4 space-y-3 rounded-lg border border-white/10 bg-black/20 p-3">
      <div className="flex justify-between gap-2 text-sm">
        <h2 className="font-semibold">Storyboard</h2>
        <button className="text-indigo-300" onClick={() => onChange([])}>Space evenly</button>
      </div>
      <p className="text-xs text-white/60">Drag the cut markers or enter a time. Use the arrows to change which image plays in each slot.</p>
      <div className="relative mx-2 h-12" aria-label="Scene timeline">
        <div className="absolute inset-0 flex overflow-hidden rounded">
          {files.map((file, index) => {
            const start = cuts[index - 1] ?? 0;
            const end = cuts[index] ?? 1;
            return (
              <button key={urls[index]} type="button" className="relative min-w-0 overflow-hidden border-r border-black"
                style={{ width: `${(end - start) * 100}%` }} onClick={() => onSeek(start * duration)}
                title={file.name} aria-label={`Preview scene ${index + 1}`}>
                <img src={urls[index]} alt="" className="h-full w-full object-cover" />
                <span className="absolute bottom-0 left-0 bg-black/75 px-1 text-xs">{index + 1}</span>
              </button>
            );
          })}
        </div>
        {cuts.map((cut, index) => (
          <button key={index} type="button"
            className="absolute inset-y-0 z-10 w-3 -translate-x-1/2 cursor-ew-resize touch-none border-x border-indigo-200 bg-indigo-400/80 focus-visible:outline focus-visible:outline-white"
            style={{ left: `${cut * 100}%` }}
            aria-label={`Cut after scene ${index + 1} at ${(cut * duration).toFixed(2)} seconds`}
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
              setCut(index, (event.clientX - bounds.left) / bounds.width);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              setCut(index, cut + (event.key === 'ArrowLeft' ? -0.1 : 0.1) / duration);
            }}
          />
        ))}
      </div>
      <ol className="max-h-48 space-y-1 overflow-auto text-xs">
        {files.map((file, index) => (
          <li key={urls[index]} className="flex items-center gap-2">
            <button className="min-w-0 flex-1 truncate text-left text-indigo-200"
              onClick={() => onSeek((cuts[index - 1] ?? 0) * duration)} title={file.name}>
              {index + 1}. {file.name}
            </button>
            {index < cuts.length && (
              <label className="flex items-center gap-1 whitespace-nowrap">
                Cut at
                <input key={(cuts[index] * duration).toFixed(2)} type="number" step="0.01" min="0" max={duration}
                  defaultValue={Number((cuts[index] * duration).toFixed(2))}
                  aria-label={`Cut after scene ${index + 1} in seconds`}
                  className="w-20 rounded border border-white/10 bg-black/30 px-1 py-0.5"
                  onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                  onBlur={(event) => {
                    const value = event.currentTarget.valueAsNumber;
                    event.currentTarget.value = (cuts[index] * duration).toFixed(2);
                    setCut(index, value / duration);
                  }} /> s
              </label>
            )}
            <button className="px-1 disabled:opacity-30" disabled={index === 0}
              aria-label={`Move scene ${index + 1} earlier`} onClick={() => onMove(index, index - 1)}>↑</button>
            <button className="px-1 disabled:opacity-30" disabled={index === files.length - 1}
              aria-label={`Move scene ${index + 1} later`} onClick={() => onMove(index, index + 1)}>↓</button>
          </li>
        ))}
      </ol>
    </section>
  );
}
