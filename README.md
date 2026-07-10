# LyricSync Pro

LyricSync Pro is a local-first React/Vite lyric video editor. It supports background video/image upload, optional audio upload, lyric block editing, bulk lyric import, timeline sync, live tap sync, project save/load, and local server-side MP4 export.

## Local development

Prerequisites:

- Node.js 20+
- npm
- FFmpeg available on `PATH`

Install dependencies:

```bash
npm install
```

Run the frontend and local export API together:

```bash
npm run dev:full
```

Open:

```text
http://127.0.0.1:3210
```

The local export API listens on:

```text
http://127.0.0.1:3212
```

Health check:

```text
http://127.0.0.1:3210/api/export/health
```

For frontend-only work:

```bash
npm run dev
```

For API-only work:

```bash
npm run api
```

For LAN frontend testing only:

```bash
npm run dev:lan
```

## Validation

```bash
npm run lint
npm run build
```

## Export behavior

Export is server-side and loopback-only. LyricSync JSON is the editable project format. For each export, the API generates a temporary Advanced SubStation Alpha (`.ass`) subtitle file, burns it into the assembled media with FFmpeg, and returns an MP4:

```text
LyricSync JSON -> generated ASS -> FFmpeg burn-in -> MP4
```

ASS is only a render intermediate; it does not replace the editable JSON project.

### Unified timeline model

Preview, tap sync, lyric display, slideshow selection, and final rendering share one render timeline. The timeline records media type, project duration, optional audio/video durations, image count and slide durations, lyric times, and the resolved render duration. Media files are uploaded separately; local paths are never stored in project JSON.

The master clock and export duration are selected deterministically:

- external audio is master whenever it is present
- otherwise a background video is master
- otherwise an image slideshow uses its explicit project duration (five seconds per image by default)

When a background video and external audio are both loaded, the video's audio is muted and its visuals loop if needed to cover the audio-master duration. A shorter video is trimmed to the render duration. Lyric timestamps and generated ASS events are clipped to the same render boundary.

The server-side renderer supports:

- one background video, or multiple background images as an evenly timed slideshow
- optional audio track
- lyric timing overlays from the editor
- 16:9, 9:16, and 1:1 aspect ratios
- 1080p and 4K targets

Animation choices are currently flattened to timed text overlays in the rendered MP4. Browser preview animations remain available in the editor.

Multiple images are rendered as real fixed-duration video clips, normalized for scale/crop, sample aspect ratio, pixel format, and FPS, then concatenated in an FFmpeg filter graph. ASS subtitles are burned only after the slideshow timeline is assembled. FFmpeg receives an explicit render duration; sparse still-image timestamps and `-shortest` are not the timeline authority.

## Enable libx264 / x264

`libx264` is the preferred production encoder because it provides consistent CRF-based H.264 quality and broad MP4 compatibility. The export API checks FFmpeg at runtime and reports FFmpeg, `libx264`, `libopenh264`, `h264_nvenc`, `h264_vaapi`, and emergency `mpeg4` availability at `/api/export/health`. The export dialog also shows the encoder selected for the current mode.

Check the encoders in your active FFmpeg build:

```bash
ffmpeg -hide_banner -encoders | grep libx264
```

Check the complete local export capability report:

```bash
curl http://127.0.0.1:3212/api/export/health
```

Fedora and RPM Fusion FFmpeg builds may differ. If your package setup provides one, install an FFmpeg build compiled with `--enable-libx264`. LyricSync does not run package-manager or privileged installation commands.

If the system FFmpeg cannot provide `libx264`, point LyricSync at a custom x264-enabled binary:

```bash
FFMPEG_BIN=/path/to/ffmpeg npm run dev:full
```

When `libx264` is missing, the API and export dialog warn: “Best-quality x264 encoding is not available. Current export will use fallback encoder.” Export remains functional through detected fallbacks. Auto and GPU-allowed modes prefer `libx264`, then usable NVIDIA NVENC hardware, then `libopenh264`, then emergency MPEG-4. The x264-preferred CPU mode skips GPU encoders. VAAPI is currently status-only: it is not selected until the renderer has a verified hardware-device and `hwupload` filter path.

`libopenh264` remains the primary software fallback and uses bitrate-based profiles:

| Profile | Output size | libx264 | libopenh264 1080p / 4K | NVENC |
| --- | --- | --- | --- | --- |
| Draft preview | 720p-class | `ultrafast`, CRF 30 | 2M / 4M | `p3`, CQ 30 |
| Fast test | selected project size | `veryfast`, CRF 23 | 6M / 24M | `p4`, CQ 24 |
| Balanced | selected project size | `medium`, CRF 18 | 12M / 45M | `p5`, CQ 20 |
| Max quality | selected project size | `slow`, CRF 16 | 30M / 120M | `p6`, CQ 18 |

Image/slideshow exports add x264's `stillimage` tune. Video-background exports use the selected x264 CRF/preset without `stillimage`. H.264 outputs use `yuv420p`; included audio is encoded as AAC.

## Watermark overlay

LyricSync can burn a fixed watermark image into exports during the same FFmpeg render pass. Put the image here by default:

```text
public/watermark.png
```

The export dialog has a “Burn watermark” checkbox with position, size, margin, and opacity controls. Defaults are top-left, 250 px, 50 px margin, and 50% opacity. The API health check reports whether the watermark file exists. When enabled, the server overlays the watermark after the video/slideshow timeline is assembled and after ASS lyric subtitles are burned, then encodes the final MP4.

To use a different server-side file path without moving the asset into `public/`, start the API with:

```bash
LYRICSYNC_WATERMARK_PATH=/absolute/path/to/watermark.png npm run dev:full
```

## Environment

No environment variables are required for the current local-only UI. Optional API settings:

```bash
LYRICSYNC_API_PORT=3212
LYRICSYNC_MAX_UPLOAD_MB=1024
FFMPEG_BIN=ffmpeg
LYRICSYNC_EXPORT_PRESET=draft
LYRICSYNC_OUTPUT_FPS=24
LYRICSYNC_BITRATE_1080P=30M
LYRICSYNC_BITRATE_4K=120M
LYRICSYNC_WATERMARK_PATH=public/watermark.png
```

The export dialog offers draft, fast, balanced, and max-quality profiles; 24, 30, or 60 FPS output; a sanitized filename prefix; and auto, x264-preferred, or GPU encoder modes. Draft is the default while timing and UI behavior are being tested. The bitrate environment variables override bitrate-based encoder targets when set.

The generated AI Studio template mentioned `GEMINI_API_KEY`, and `@google/genai` is currently listed as a dependency. Static inspection of the app UI found no active Gemini API call path yet. Do not add secrets to source control. Add only local, untracked env files when a real Gemini feature is implemented.
