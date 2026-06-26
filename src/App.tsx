import React, { useState, useEffect } from 'react';
import { TopBar } from './components/TopBar';
import { VideoPlayer } from './components/VideoPlayer';
import { LyricEditor } from './components/LyricEditor';
import { Timeline } from './components/Timeline';
import { ExportModal } from './components/ExportModal';
import { BulkLyricModal } from './components/BulkLyricModal';
import { SyncAssistantModal } from './components/SyncAssistantModal';
import { Lyric, ProjectSettings } from './types';

export default function App() {
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [mediaType, setMediaType] = useState<'video' | 'image' | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [lyrics, setLyrics] = useState<Lyric[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [seekTrigger, setSeekTrigger] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isBulkLyricModalOpen, setIsBulkLyricModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  
  const [settings, setSettings] = useState<ProjectSettings>({
    resolution: '4K',
    aspectRatio: '16:9',
    fontColor: '#ffffff'
  });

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
        setSettings(JSON.parse(savedSettings));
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

  const handleMediaUpload = (files: File[]) => {
    if (files.length === 0) return;
    const isVideo = files[0].type.startsWith('video/');
    if (isVideo) {
      setMediaUrls([URL.createObjectURL(files[0])]);
      setMediaType('video');
      setIsPlaying(false);
      setCurrentTime(0);
      setSeekTrigger(prev => prev + 1);
    } else {
      const urls = files.filter(f => f.type.startsWith('image/')).map(f => URL.createObjectURL(f));
      if (urls.length > 0) {
        setMediaUrls(urls);
        setMediaType('image');
        setIsPlaying(false);
        setCurrentTime(0);
        setSeekTrigger(prev => prev + 1);
        setDuration(urls.length * 5); // 5 seconds per image default
      }
    }
  };

  const handleAudioUpload = (file: File) => {
    setAudioUrl(URL.createObjectURL(file));
  };

  const handleSaveProject = () => {
    const projectData = {
      lyrics,
      settings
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
          setSettings(projectData.settings);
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
    setCurrentTime(time);
    setSeekTrigger(prev => prev + 1);
  };

  // Timer loop for images (only when no audio track is loaded)
  useEffect(() => {
    let animationFrame: number;
    let lastTime = performance.now();

    const loop = (time: number) => {
      if (isPlaying && mediaType === 'image' && !audioUrl) {
        const delta = (time - lastTime) / 1000;
        setCurrentTime(prev => {
          const next = prev + delta;
          if (next >= duration) {
            setIsPlaying(false);
            return duration;
          }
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
              lyrics={lyrics}
              currentTime={currentTime}
              seekTrigger={seekTrigger}
              duration={duration}
              isPlaying={isPlaying}
              settings={settings}
              onTimeUpdate={setCurrentTime}
              onSeek={handleSeek}
              onDurationChange={setDuration}
              onTogglePlay={() => setIsPlaying(!isPlaying)}
              onMediaUpload={handleMediaUpload}
              onAudioUpload={handleAudioUpload}
            />
            
            <Timeline 
              lyrics={lyrics}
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
      />
      
      <BulkLyricModal 
        isOpen={isBulkLyricModalOpen}
        onClose={() => setIsBulkLyricModalOpen(false)}
        onImport={(newLyrics) => setLyrics(newLyrics)}
        duration={duration}
      />
      
      <SyncAssistantModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        lyrics={lyrics}
        duration={duration}
        onUpdate={setLyrics}
        onSeek={handleSeek}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        currentTime={currentTime}
        isPlaying={isPlaying}
      />
    </div>
  );
}
