import React, { useRef, useEffect } from 'react';
import { Play, Pause, Upload, Clock, Music } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Lyric, ProjectSettings } from '../types';
import { formatTime } from '../utils';

interface VideoPlayerProps {
  mediaUrls: string[];
  mediaType: 'video' | 'image' | null;
  audioUrl: string | null;
  lyrics: Lyric[];
  currentTime: number;
  seekTrigger: number;
  duration: number;
  isPlaying: boolean;
  settings: ProjectSettings;
  onTimeUpdate: (time: number) => void;
  onSeek: (time: number) => void;
  onDurationChange: (duration: number) => void;
  onTogglePlay: () => void;
  onMediaUpload: (files: File[]) => void;
  onAudioUpload: (file: File) => void;
}

export function VideoPlayer({
  mediaUrls,
  mediaType,
  audioUrl,
  lyrics,
  currentTime,
  seekTrigger,
  duration,
  isPlaying,
  settings,
  onTimeUpdate,
  onSeek,
  onDurationChange,
  onTogglePlay,
  onMediaUpload,
  onAudioUpload
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  // Sync video play state with React state
  useEffect(() => {
    if (mediaType === 'video' && videoRef.current) {
      if (isPlaying && videoRef.current.paused) {
        videoRef.current.play().catch(e => console.error("Playback failed:", e));
      } else if (!isPlaying && !videoRef.current.paused) {
        videoRef.current.pause();
      }
    }
    if (audioRef.current) {
      if (isPlaying && audioRef.current.paused) {
        audioRef.current.play().catch(e => console.error("Audio playback failed:", e));
      } else if (!isPlaying && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    }
  }, [isPlaying, mediaType, audioUrl]);

  // Handle seeking from external controls
  useEffect(() => {
    if (seekTrigger === 0) return;
    if (mediaType === 'video' && videoRef.current) {
      videoRef.current.currentTime = currentTime;
    }
    if (audioRef.current) {
      audioRef.current.currentTime = currentTime;
    }
  }, [seekTrigger]);

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      onTimeUpdate(videoRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current && mediaType === 'video') {
      onDurationChange(videoRef.current.duration);
    }
  };

  const handleAudioLoaded = () => {
    if (audioRef.current && mediaType === 'image') {
      onDurationChange(audioRef.current.duration);
    }
  };

  const activeLyrics = lyrics.filter(
    (l) => currentTime >= l.startTime && currentTime <= l.endTime
  );

  const getAspectRatioClass = () => {
    switch (settings.aspectRatio) {
      case '9:16': return 'aspect-[9/16] max-h-[70vh] mx-auto';
      case '1:1': return 'aspect-square max-h-[70vh] mx-auto';
      default: return 'aspect-video w-full';
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={`relative bg-black rounded-lg border border-white/5 ring-1 ring-white/10 overflow-hidden shadow-2xl flex items-center justify-center ${getAspectRatioClass()}`}>
        
        {mediaUrls.length > 0 ? (
          <>
            {audioUrl && (
              <audio 
                ref={audioRef} 
                src={audioUrl} 
                onTimeUpdate={mediaType === 'image' ? (e) => onTimeUpdate(e.currentTarget.currentTime) : undefined}
                onLoadedMetadata={handleAudioLoaded} 
              />
            )}
            {mediaType === 'video' ? (
              <video
                ref={videoRef}
                src={mediaUrls[0]}
                className="w-full h-full object-cover"
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onClick={onTogglePlay}
                muted={!!audioUrl}
                playsInline
              />
            ) : (
              <img 
                src={mediaUrls[duration > 0 ? Math.min(Math.floor((currentTime / duration) * mediaUrls.length), mediaUrls.length - 1) : 0]} 
                className="w-full h-full object-cover"
                onClick={onTogglePlay}
                alt="Background"
              />
            )}
            {/* Lyric Overlay */}
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-end pb-16 md:pb-24 px-8 text-center">
              <AnimatePresence mode="wait">
                {activeLyrics.map((lyric) => {
                  const animProps = {
                    initial: lyric.animation === 'fade' ? { opacity: 0 } : 
                             lyric.animation === 'slide' ? { opacity: 0, y: 30 } : 
                             { opacity: 0, scale: 0.8 },
                    animate: { opacity: 1, y: 0, scale: 1 },
                    exit: lyric.animation === 'fade' ? { opacity: 0 } : 
                          lyric.animation === 'slide' ? { opacity: 0, y: -30 } : 
                          { opacity: 0, scale: 1.1 },
                    transition: { duration: 0.3 }
                  };

                  return (
                    <motion.div
                      key={lyric.id}
                      {...animProps}
                      className="font-display font-bold uppercase tracking-tight w-full leading-tight drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)] text-shadow-sm"
                      style={{ 
                        color: settings.fontColor,
                        fontSize: 'clamp(2rem, 5vw, 4rem)',
                        WebkitTextStroke: '1px rgba(0,0,0,0.3)'
                      }}
                    >
                      {lyric.text}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white/40 gap-4">
            <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-2">
              <Upload className="w-8 h-8 text-white/40" />
            </div>
            <p className="text-sm font-medium">Upload background media to start</p>
            <p className="text-xs text-white/30">Supports MP4, WebM, JPG, PNG</p>
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-sm font-medium transition"
            >
              Select File
            </button>
          </div>
        )}
        <input 
          type="file" 
          accept="video/*,image/*" 
          className="hidden" 
          ref={fileInputRef}
          multiple
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            if (files.length > 0) onMediaUpload(files);
          }}
        />
        <input 
          type="file" 
          accept="audio/*" 
          className="hidden" 
          ref={audioInputRef}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onAudioUpload(file);
          }}
        />
      </div>

      {/* Transport Controls */}
      <div className="flex items-center gap-4 bg-[#0D0D10] px-6 py-3 rounded-full border border-white/10 shadow-lg mt-2 mx-auto w-full max-w-2xl">
        <button
          onClick={onTogglePlay}
          disabled={mediaUrls.length === 0}
          className={`w-10 h-10 flex flex-shrink-0 items-center justify-center rounded-full transition ${mediaUrls.length > 0 ? 'bg-white hover:bg-white/90 text-black' : 'bg-white/5 text-white/20 cursor-not-allowed'}`}
        >
          {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-1" />}
        </button>
        
        <button
          onClick={() => audioInputRef.current?.click()}
          className={`w-8 h-8 flex flex-shrink-0 items-center justify-center rounded-full transition ${audioUrl ? 'bg-indigo-600/20 text-indigo-400' : 'bg-white/5 text-white/40 hover:bg-white/10 hover:text-white'}`}
          title={audioUrl ? "Audio track loaded (click to replace)" : "Add Audio Track"}
        >
          <Music className="w-4 h-4" />
        </button>
        
        <div className="flex-1 flex items-center gap-3 font-mono text-xs">
          <span className="text-white/60 w-14 text-right">{formatTime(currentTime)}</span>
          <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden relative cursor-pointer" onClick={(e) => {
            if (mediaUrls.length === 0 || duration === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const pos = (e.clientX - rect.left) / rect.width;
            onSeek(pos * duration);
          }}>
            <div 
              className="absolute top-0 left-0 h-full bg-white" 
              style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
            />
          </div>
          <span className="text-white/60 w-14">{formatTime(duration)}</span>
        </div>
      </div>
    </div>
  );
}
