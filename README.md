# LyricSync Pro

LyricSync Pro is a local-first React/Vite lyric video editor. It supports background video/image upload, optional audio upload, lyric block editing, bulk lyric import, timeline sync, live tap sync, project save/load, and a mock export flow.

## Local development

Prerequisites:

- Node.js 20+
- npm

Install dependencies:

```bash
npm install
```

Run locally on Fedora loopback:

```bash
npm run dev
```

Open:

```text
http://127.0.0.1:3210
```

For LAN testing only:

```bash
npm run dev:lan
```

## Validation

```bash
npm run lint
npm run build
```

## Environment

The generated AI Studio template mentioned `GEMINI_API_KEY`, and `@google/genai` is currently listed as a dependency. Static inspection of the app UI found no active Gemini API call path yet. Do not add secrets to source control. Add only local, untracked env files when a real Gemini feature is implemented.

## Current export behavior

The export modal currently simulates rendering and downloads mock MP4 placeholder data. A real export path still needs to be implemented before this can produce YouTube-ready video files.
