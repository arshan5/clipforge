# ClipForge by Arshan

A web-based video editor with **automatic captions**. Upload a video or audio file and the speech is turned into
word-by-word animated captions (English, Spanish, German, auto-detected). Contact: 03003412187

## Run it
Double-click **start.bat** (needs nothing installed) and open http://localhost:5173.
Use Chrome or Edge. The first caption run downloads the Whisper model once (~80 MB); later runs use the cache.

## Features
- Timeline: video / audio / text / caption lanes, drag, trim, split (S), delete, undo/redo, snapping, zoom
- Auto captions with Whisper running in the browser (private, no server). Models: fast / balanced / accurate
- Caption editor: edit text, retime on the timeline, export `.srt`
- CapCut-style word highlight, 7 presets, full style panel (font, colours, stroke, boxes, shadow, position)
- Filters, ratios (16:9, 9:16, 1:1, 4:5), light/dark mode, project auto-saved in the browser
- Export to MP4 (720p / 1080p) with captions burned in, frame-accurate (WebCodecs)

## Shortcuts
Space play/pause · S split · Del delete · Ctrl+Z / Ctrl+Y undo/redo · Ctrl+E export · arrows step the playhead

## Files
`index.html`, `css/styles.css`, `js/` (store, engine, captionRender, transcribe + whisper.worker, timeline, panels, inspector, preview, exportDialog).
Brand name and phone number are in `js/header.js` (`BRAND`) and `js/exportDialog.js`.
