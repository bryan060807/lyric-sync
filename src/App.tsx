import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { VideoPlayer } from './components/VideoPlayer';
import { LyricEditor } from './components/LyricEditor';
import { Storyboard } from './components/Storyboard';
import { Timeline } from './components/Timeline';
import { ExportModal } from './components/ExportModal';
import { BulkLyricModal } from './components/BulkLyricModal';
import { SyncAssistantModal } from './components/SyncAssistantModal';
import { Lyric, ProjectSettings, RenderTimeline } from './types';
import { DEFAULT_SETTINGS, normalizeProjectSettings } from './stylePresets';

export default function App() {
  const [customCuts, setCustomCuts] = useState<number[]>([]);
  const [savedStoryboard, setSavedStoryboard] = useState<{ names: string[]; cuts: number[] }>();
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [mediaType, setMediaType] = useState<'video' | 'image' | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [lyrics, setLyrics] = useState<Lyric[]>([]);
  const [previewLyrics, setPreviewLyrics] = useState<Lyric[] | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [seekTrigger, setSeekTrigger] = useState(0);
  const [projectDuration, setProjectDuration] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isBulkLyricModalOpen, setIsBulkLyricModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const playbackClockRef = useRef<() => number>(() => 0);
  const currentTimeRef = useRef(0);
  
  const [settings, setSettings] = useState<ProjectSettings>(DEFAULT_SETTINGS);

  // Load saved data on mount
  useEffect(() => {
    let hasLoadedLyrics = false;
    
    try {
      const savedLyrics = localStorage.getItem('lyric-studio-lyrics');
      if (savedLyrics) {
        const parsed = JSON.parse(savedLyrics);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setLyrics(parsed);
          hasLoadedLyrics = true;
        }
      }
      
      const savedSettings = localStorage.getItem('lyric-studio-settings');
      if (savedSettings) {
        setSettings(normalizeProjectSettings(JSON.parse(savedSettings)));
      }
    } catch (e) {
      console.error('Failed to load project from localStorage:', e);
    }

    if (!hasLoadedLyrics) {
      setLyrics([
        { id: '1', text: 'Welcome to LyricSync Pro', startTime: 1, endTime: 4, animation: 'slide' },
        { id: '2', text: 'Upload a background video or photo', startTime: 4.5, endTime: 7, animation: 'fade' },
        { id: '3', text: 'And sync your lyrics easily.', startTime: 7.5, endTime: 10, animation: 'bounce' }
      ]);
    }
  }, []);

  // Auto-save logic
  useEffect(() => {
    if (lyrics.length > 0) {
      localStorage.setItem('lyric-studio-lyrics', JSON.stringify(lyrics));
    }
    localStorage.setItem('lyric-studio-settings', JSON.stringify(settings));
  }, [lyrics, settings]);

  const audioPresent = audioFile !== null && audioUrl !== null;
  const duration = audioPresent
    ? audioDuration
    : mediaType === 'video'
      ? videoDuration
      : projectDuration;

  const cuts = useMemo(() => {
    const count = mediaFiles.length;
    if (mediaType !== 'image' || count < 2) return [];
    if (customCuts.length === count - 1) return customCuts;
    return Array.from({ length: count - 1 }, (_, index) => (index + 1) / count);
  }, [customCuts, mediaFiles.length, mediaType]);

  const slideDurations = useMemo(() => {
    if (mediaType !== 'image' || mediaFiles.length === 0 || duration <= 0) return undefined;
    return [...cuts, 1].map((end, index) => (end - (cuts[index - 1] ?? 0)) * duration);
  }, [cuts, duration, mediaFiles.length, mediaType]);

  const moveScene = (from: number, to: number) => {
    const move = <T,>(items: T[]) => {
      const next = [...items];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    };
    setMediaFiles(move);
    setMediaUrls(move);
  };

  const renderTimeline = useMemo<RenderTimeline | null>(() => {
    if (!mediaType) return null;
    return {
      mediaType,
      master: audioPresent ? 'audio' : mediaType === 'video' ? 'video' : 'project',
      projectDuration,
      renderDuration: duration,
      audioPresent,
      audioDuration: audioDuration > 0 ? audioDuration : undefined,
      videoDuration: videoDuration > 0 ? videoDuration : undefined,
      imageCount: mediaType === 'image' ? mediaFiles.length : 0,
      slideDurations,
    };
  }, [
    audioDuration,
    audioPresent,
    duration,
    mediaFiles.length,
    mediaType,
    projectDuration,
    slideDurations,
    videoDuration,
  ]);

  const updateCurrentTime = useCallback((time: number) => {
    const safeTime = Number.isFinite(time) ? Math.max(0, time) : 0;
    currentTimeRef.current = safeTime;
    setCurrentTime(safeTime);
  }, []);
  const getAppTime = useCallback(() => currentTimeRef.current, []);
  const visibleLyrics = previewLyrics ?? lyrics;

  const handleMediaUpload = (files: File[]) => {
    if (files.length === 0) return;
    const isVideo = files[0].type.startsWith('video/');
    if (isVideo) {
      setCustomCuts([]);
      mediaUrls.forEach((url) => URL.revokeObjectURL(url));
      setMediaUrls([URL.createObjectURL(files[0])]);
      setMediaFiles([files[0]]);
      setMediaType('video');
      setVideoDuration(0);
      setIsPlaying(false);
      updateCurrentTime(0);
      setSeekTrigger(prev => prev + 1);
    } else {
      let imageFiles = files.filter(f => f.type.startsWith('image/'));
      let restoredCuts: number[] = [];
      if (savedStoryboard && imageFiles.length === savedStoryboard.names.length) {
        const remaining = [...imageFiles];
        const ordered = savedStoryboard.names.map((name) => {
          const index = remaining.findIndex((file) => file.name === name);
          return index === -1 ? undefined : remaining.splice(index, 1)[0];
        });
        if (ordered.every((file): file is File => file !== undefined)) {
          imageFiles = ordered;
          restoredCuts = savedStoryboard.cuts;
          setSavedStoryboard(undefined);
        }
      }
      const urls = imageFiles.map(f => URL.createObjectURL(f));
      if (urls.length > 0) {
        mediaUrls.forEach((url) => URL.revokeObjectURL(url));
        setCustomCuts(restoredCuts);
        setMediaUrls(urls);
        setMediaFiles(imageFiles);
        setMediaType('image');
        setVideoDuration(0);
        setIsPlaying(false);
        updateCurrentTime(0);
        setSeekTrigger(prev => prev + 1);
        setProjectDuration(urls.length * 5);
      }
    }
  };

  const handleAudioUpload = (file: File) => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioFile(file);
    setAudioUrl(URL.createObjectURL(file));
    setAudioDuration(0);
    setIsPlaying(false);
    updateCurrentTime(0);
    setSeekTrigger(prev => prev + 1);
  };

  const handleSaveProject = () => {
    const projectData = {
      lyrics,
      settings,
      timeline: renderTimeline,
      storyboard: savedStoryboard ?? (mediaType === 'image' ? { names: mediaFiles.map((file) => file.name), cuts } : undefined),
    };
    const blob = new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lyric-sync-project-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLoadProject = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const projectData = JSON.parse(content);
        if (projectData.lyrics && Array.isArray(projectData.lyrics)) {
          setLyrics(projectData.lyrics);
        }
        if (projectData.settings) {
          setSettings(normalizeProjectSettings(projectData.settings));
        }
        const storyboard = projectData.storyboard;
        if (Array.isArray(storyboard?.names) && storyboard.names.length > 0
          && storyboard.names.every((name: unknown) => typeof name === 'string')
          && Array.isArray(storyboard.cuts) && storyboard.cuts.length === storyboard.names.length - 1
          && storyboard.cuts.every((cut: unknown, index: number) => typeof cut === 'number'
            && cut > (storyboard.cuts[index - 1] ?? 0) && cut < 1)) {
          setSavedStoryboard(storyboard);
          setCustomCuts([]);
          if (mediaType === 'image' && storyboard.names.length === mediaFiles.length
            && mediaFiles.every((file, index) => file.name === storyboard.names[index])) {
            setCustomCuts(storyboard.cuts);
            setSavedStoryboard(undefined);
          }
        } else {
          setSavedStoryboard(undefined);
          setCustomCuts([]);
        }
        if (Number(projectData.timeline?.projectDuration) > 0) {
          setProjectDuration(Number(projectData.timeline.projectDuration));
        }
      } catch (error) {
        console.error('Failed to parse project file', error);
        alert('Invalid project file.');
      }
    };
    reader.readAsText(file);
    
    // reset input
    e.target.value = '';
  };

  const handleSeek = (time: number) => {
    const nextTime = Math.min(Math.max(0, time), Math.max(0, duration));
    updateCurrentTime(nextTime);
    setSeekTrigger(prev => prev + 1);
  };

  // Timer loop for images (only when no audio track is loaded)
  useEffect(() => {
    let animationFrame: number;
    let lastTime = performance.now();

    const loop = (time: number) => {
      if (isPlaying && mediaType === 'image' && !audioUrl) {
        const delta = (time - lastTime) / 1000;
        setCurrentTime(() => {
          const next = currentTimeRef.current + delta;
          if (next >= duration) {
            setIsPlaying(false);
            currentTimeRef.current = duration;
            return duration;
          }
          currentTimeRef.current = next;
          return next;
        });
        lastTime = time;
        animationFrame = requestAnimationFrame(loop);
      }
    };

    if (isPlaying && mediaType === 'image' && !audioUrl) {
      animationFrame = requestAnimationFrame(loop);
    }
    return () => cancelAnimationFrame(animationFrame);
  }, [isPlaying, mediaType, duration, audioUrl]);

  return (
    <div className="flex flex-col h-screen bg-[#0A0A0C] overflow-hidden text-[#E0E0E6] font-sans">
      <TopBar 
        settings={settings}
        onSettingsChange={setSettings}
        onExportClick={() => setIsExportModalOpen(true)}
        onSaveProject={handleSaveProject}
        onLoadProject={handleLoadProject}
      />
      
      <main className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Sidebar: Editor */}
        <div className="w-full md:w-80 lg:w-96 flex-shrink-0 h-[40vh] md:h-full z-10 border-r border-white/5 bg-[#0D0D10]">
          <LyricEditor
            settings={settings}
            lyrics={lyrics}
            currentTime={currentTime}
            onUpdate={setLyrics}
            onSeek={handleSeek}
            onOpenBulk={() => setIsBulkLyricModalOpen(true)}
            onOpenSync={() => setIsSyncModalOpen(true)}
          />
        </div>

        {/* Right Main Content: Player & Timeline */}
        <div className="flex-1 flex flex-col p-4 md:p-8 bg-[#121218] overflow-y-auto custom-scrollbar relative">
          {/* Subtle background glow */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-indigo-600/10 rounded-full blur-[100px] pointer-events-none" />
          
          <div className="max-w-5xl mx-auto w-full relative z-10 flex flex-col h-full">
            <VideoPlayer
              mediaUrls={mediaUrls}
              mediaType={mediaType}
              audioUrl={audioUrl}
              lyrics={visibleLyrics}
              currentTime={currentTime}
              seekTrigger={seekTrigger}
              duration={duration}
              isPlaying={isPlaying}
              settings={settings}
              slideDurations={slideDurations}
              onTimeUpdate={updateCurrentTime}
              onSeek={handleSeek}
              onAudioDurationChange={setAudioDuration}
              onVideoDurationChange={setVideoDuration}
              onPlaybackEnded={() => setIsPlaying(false)}
              onTogglePlay={() => setIsPlaying((playing) => !playing)}
              onMediaUpload={handleMediaUpload}
              onAudioUpload={handleAudioUpload}
              playbackClockRef={playbackClockRef}
              getAppTime={getAppTime}
            />
            
            {savedStoryboard && (
              <p className="mt-3 text-sm text-indigo-200">Re-upload the saved storyboard’s images to restore their order and cuts.</p>
            )}
            {mediaType === 'image' && mediaFiles.length > 1 && duration > 0 && (
              <Storyboard urls={mediaUrls} files={mediaFiles} cuts={cuts} duration={duration}
                onChange={setCustomCuts} onMove={moveScene} onSeek={handleSeek} />
            )}
            <Timeline 
              lyrics={visibleLyrics}
              duration={duration}
              currentTime={currentTime}
              onSeek={handleSeek}
              onLyricSelect={(id) => {
                // Focus behavior could be added here
              }}
            />
          </div>
        </div>
      </main>

      <ExportModal 
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        settings={settings}
        lyrics={lyrics}
        mediaFiles={mediaFiles}
        mediaType={mediaType}
        audioFile={audioFile}
        timeline={renderTimeline}
      />
      
      <BulkLyricModal 
        isOpen={isBulkLyricModalOpen}
        onClose={() => setIsBulkLyricModalOpen(false)}
        onImport={(newLyrics) => setLyrics(newLyrics)}
        duration={duration}
      />
      
      <SyncAssistantModal
        isOpen={isSyncModalOpen}
        onClose={() => {
          setPreviewLyrics(null);
          setIsSyncModalOpen(false);
        }}
        lyrics={lyrics}
        duration={duration}
        mediaFiles={mediaFiles}
        mediaType={mediaType}
        audioFile={audioFile}
        onUpdate={(nextLyrics) => {
          setLyrics(nextLyrics);
          setPreviewLyrics(null);
        }}
        onPreviewChange={setPreviewLyrics}
        onSeek={handleSeek}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        currentTime={currentTime}
        isPlaying={isPlaying}
        getPlaybackTime={() => playbackClockRef.current()}
      />
    </div>
  );
}
