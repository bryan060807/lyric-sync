import { resolveLyricAppearance } from '../stylePresets';
import React, { useRef, useEffect } from 'react';
import { Play, Pause, Upload, Music } from 'lucide-react';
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
  slideDurations?: number[];
  onTimeUpdate: (time: number) => void;
  onSeek: (time: number) => void;
  onAudioDurationChange: (duration: number) => void;
  onVideoDurationChange: (duration: number) => void;
  onPlaybackEnded: () => void;
  onTogglePlay: () => void;
  onMediaUpload: (files: File[]) => void;
  onAudioUpload: (file: File) => void;
  playbackClockRef: React.MutableRefObject<() => number>;
  getAppTime: () => number;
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
  slideDurations,
  onTimeUpdate,
  onSeek,
  onAudioDurationChange,
  onVideoDurationChange,
  onPlaybackEnded,
  onTogglePlay,
  onMediaUpload,
  onAudioUpload,
  playbackClockRef,
  getAppTime,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const requestedTimeRef = useRef(currentTime);
  requestedTimeRef.current = currentTime;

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
    const requestedTime = requestedTimeRef.current;
    if (mediaType === 'video' && videoRef.current) {
      const videoDuration = videoRef.current.duration;
      videoRef.current.currentTime = audioUrl && Number.isFinite(videoDuration) && videoDuration > 0
        ? requestedTime % videoDuration
        : requestedTime;
    }
    if (audioRef.current) {
      audioRef.current.currentTime = requestedTime;
    }
  }, [audioUrl, mediaType, seekTrigger]);

  const getPlaybackTime = () => {
    if (audioRef.current) {
      return audioRef.current.currentTime;
    }
    if (mediaType === 'video' && videoRef.current) {
      return videoRef.current.currentTime;
    }
    return getAppTime();
  };
  playbackClockRef.current = getPlaybackTime;

  useEffect(() => {
    if (!isPlaying) return;

    let frameId = 0;
    const tick = () => {
      const masterTime = getPlaybackTime();
      if (audioRef.current && videoRef.current && Number.isFinite(videoRef.current.duration) && videoRef.current.duration > 0) {
        const visualTime = masterTime % videoRef.current.duration;
        if (Math.abs(videoRef.current.currentTime - visualTime) > 0.15) {
          videoRef.current.currentTime = visualTime;
        }
      }
      onTimeUpdate(masterTime);
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [audioUrl, getAppTime, isPlaying, mediaType, onTimeUpdate]);

  const handleTimeUpdate = () => {
    onTimeUpdate(getPlaybackTime());
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current && mediaType === 'video') {
      const loadedDuration = videoRef.current.duration;
      onVideoDurationChange(Number.isFinite(loadedDuration) ? loadedDuration : 0);
    }
  };

  const handleAudioLoaded = () => {
    if (audioRef.current) {
      const loadedDuration = audioRef.current.duration;
      onAudioDurationChange(Number.isFinite(loadedDuration) ? loadedDuration : 0);
    }
  };

  const activeImageIndex = (() => {
    if (!slideDurations?.length) {
      return duration > 0
        ? Math.min(Math.floor((currentTime / duration) * mediaUrls.length), mediaUrls.length - 1)
        : 0;
    }
    let boundary = 0;
    const index = slideDurations.findIndex((slideDuration) => {
      boundary += slideDuration;
      return currentTime < boundary;
    });
    return index === -1 ? slideDurations.length - 1 : index;
  })();

  const activeLyrics = lyrics.filter(
    (l) => currentTime >= l.startTime && currentTime <= l.endTime
  );
  const animationPropsFor = (settings: ProjectSettings) => {
    switch (settings.textAnimation) {
      case 'slide-up':
        return { initial: { opacity: 0, y: 42 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -28 }, transition: { duration: 0.34, ease: 'easeOut' } };
      case 'pop':
        return { initial: { opacity: 0, scale: 0.72 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 1.12 }, transition: { duration: 0.28, ease: 'backOut' } };
      case 'scale-punch':
        return { initial: { opacity: 0, scale: 0.55, y: 10 }, animate: { opacity: 1, scale: [1.08, 0.98, 1], y: 0 }, exit: { opacity: 0, scale: 1.08 }, transition: { duration: 0.42, ease: 'easeOut' } };
      case 'glow-pulse':
        return { initial: { opacity: 0, y: 18, scale: 0.94 }, animate: { opacity: 1, y: 0, scale: [1, 1.025, 1] }, exit: { opacity: 0, y: -18 }, transition: { duration: 1.8, ease: 'easeInOut', repeat: Infinity } };
      case 'fade-up':
      default:
        return { initial: { opacity: 0, y: 26 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -18 }, transition: { duration: 0.32, ease: 'easeOut' } };
    }
  };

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
                onTimeUpdate={(event) => onTimeUpdate(event.currentTarget.currentTime)}
                onLoadedMetadata={handleAudioLoaded}
                onEnded={onPlaybackEnded}
              />
            )}
            {mediaType === 'video' ? (
              <video
                ref={videoRef}
                src={mediaUrls[0]}
                className="w-full h-full object-cover"
                onTimeUpdate={audioUrl ? undefined : handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={audioUrl ? undefined : onPlaybackEnded}
                onClick={onTogglePlay}
                muted={!!audioUrl}
                loop={!!audioUrl}
                playsInline
              />
            ) : (
              <img 
                src={mediaUrls[activeImageIndex]}
                className="w-full h-full object-cover"
                onClick={onTogglePlay}
                alt="Background"
              />
            )}
            {/* Lyric Overlay */}
            <div className="absolute inset-0 pointer-events-none text-center [container-type:size]">
              <AnimatePresence>
                {activeLyrics.map((lyric) => {
                  const { settings: style, x, y, rotation } = resolveLyricAppearance(settings, lyric.appearance);
                  const glowBlur = Math.round(style.glowIntensity * 28);
                  const textShadow = [
                    `${style.shadowColor} 0 ${style.shadowOffsetY}px ${style.shadowBlur}px`,
                    glowBlur > 0 ? `${style.glowColor} 0 0 ${glowBlur}px` : null,
                    glowBlur > 0 ? `${style.glowColor} 0 0 ${Math.round(glowBlur * 1.8)}px` : null,
                  ].filter(Boolean).join(', ');

                  return (
                    <div key={lyric.id} className="absolute" style={{
                      left: `${x}%`,
                      top: `${y}%`,
                      width: rotation ? '92cqh' : '92cqw',
                      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                    }}>
                      <motion.div {...animationPropsFor(style)}>
                        <span
                          className="inline-block max-w-full break-words whitespace-pre-line"
                          style={{
                            color: style.fontColor,
                            fontFamily: `${style.fontFamily}, sans-serif`,
                            fontSize: `${style.fontSize / 10.8}cqh`,
                            fontWeight: style.textWeight === 'extrabold' ? 900 : style.textWeight === 'bold' ? 800 : 500,
                            letterSpacing: `${style.letterSpacing}px`,
                            lineHeight: style.lineHeight,
                            textShadow,
                            textTransform: style.textTransform === 'uppercase' ? 'uppercase' : 'none',
                            WebkitTextStroke: `${style.outlineWidth}px ${style.outlineColor}`,
                            backgroundColor: style.backgroundEnabled ? `${style.backgroundColor}${Math.round(style.backgroundOpacity * 255).toString(16).padStart(2, '0')}` : 'transparent',
                            borderRadius: style.backgroundEnabled ? `${style.backgroundRadius}px` : undefined,
                            padding: style.backgroundEnabled ? '0.16em 0.42em 0.22em' : undefined,
                            boxDecorationBreak: 'clone',
                            WebkitBoxDecorationBreak: 'clone',
                          }}
                        >
                          {lyric.text}
                        </span>
                      </motion.div>
                    </div>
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
            const files = Array.from(e.currentTarget.files ?? []) as File[];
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
      {audioUrl && mediaType === 'video' && (
        <p className="text-center text-xs text-white/40">
          External audio is the master clock; background video audio is muted and visuals loop as needed.
        </p>
      )}
    </div>
  );
}
