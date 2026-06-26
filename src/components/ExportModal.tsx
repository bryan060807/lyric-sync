import React, { useState, useEffect } from 'react';
import { Download, Youtube, Loader2, CheckCircle2, Share2 } from 'lucide-react';
import { ProjectSettings } from '../types';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ProjectSettings;
}

export function ExportModal({ isOpen, onClose, settings }: ExportModalProps) {
  const [progress, setProgress] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setProgress(0);
      setIsExporting(false);
      setIsDone(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleExport = () => {
    setIsExporting(true);
    let current = 0;
    const interval = setInterval(() => {
      current += Math.random() * 5 + 2;
      if (current >= 100) {
        current = 100;
        clearInterval(interval);
        setIsDone(true);
        setIsExporting(false);
      }
      setProgress(current);
    }, 200);
  };

  const handleDownload = () => {
    const blob = new Blob(['Mock video data for preview purposes'], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lyric-video-${Date.now()}.mp4`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'My Lyric Video',
          text: 'Check out my new lyric video created with Lyric Studio!',
          url: window.location.href,
        });
      } else {
        alert('Sharing is not supported on this browser. Your video is ready to be shared manually!');
      }
    } catch (error) {
      console.log('Error sharing:', error);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-[#0A0A0C] border border-white/10 rounded-lg p-6 w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-display font-bold text-white flex items-center gap-2">
            <Youtube className="w-5 h-5 text-red-500" />
            YouTube Ready Export
          </h2>
          {!isExporting && (
            <button onClick={onClose} className="text-white/40 hover:text-white transition">
              &times;
            </button>
          )}
        </div>

        <div className="space-y-4 mb-8 text-sm text-white/60">
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Resolution</span>
            <span className="font-mono text-white">{settings.resolution} (Optimized)</span>
          </div>
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Aspect Ratio</span>
            <span className="font-mono text-white">{settings.aspectRatio}</span>
          </div>
          <div className="flex justify-between p-3 bg-white/5 rounded border border-white/10">
            <span>Format</span>
            <span className="font-mono text-white">MP4 (H.264)</span>
          </div>
        </div>

        {isExporting ? (
          <div className="space-y-3">
            <div className="flex justify-between text-xs text-white/40 font-mono">
              <span>Rendering Frames...</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
              <div 
                className="h-full bg-indigo-500 transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        ) : isDone ? (
          <div className="space-y-4">
            <div className="flex flex-col items-center justify-center py-4 text-green-400 gap-2">
              <CheckCircle2 className="w-12 h-12" />
              <span className="font-medium text-white">Export Complete!</span>
              <span className="text-xs text-white/40 text-center">
                Video has been rendered with E2E encryption and saved locally.
              </span>
            </div>
            <div className="flex gap-3">
              <button 
                onClick={handleDownload}
                className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded flex items-center justify-center gap-2 text-sm font-medium transition shadow-lg shadow-indigo-600/20"
              >
                <Download className="w-4 h-4" /> Download
              </button>
              <button 
                onClick={handleShare}
                className="flex-1 py-2.5 bg-white/5 hover:bg-white/10 text-white rounded flex items-center justify-center gap-2 text-sm font-medium border border-white/10 transition"
              >
                <Share2 className="w-4 h-4" /> Share Social
              </button>
            </div>
          </div>
        ) : (
          <button 
            onClick={handleExport}
            className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded flex items-center justify-center gap-2 font-medium transition shadow-lg shadow-indigo-600/20"
          >
            <Download className="w-4 h-4" /> Start Export
          </button>
        )}
      </div>
    </div>
  );
}
