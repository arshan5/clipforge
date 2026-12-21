# ClipForge backend proxy

A small Cloudflare Worker with three jobs, all free for anyone using the public ClipForge site — no account,
no API key, no credits:

1. **Stock-footage CORS proxy** (`GET /?url=...`) — proxies requests to a small allowlist of stock/media hosts
   (Pexels, Pixabay, Vimeo, Wikimedia) so the statically-hosted build of ClipForge (GitHub Pages) can reach
   APIs that don't send CORS headers, such as Pixabay. `js/stock.js` falls back to it only when the local
   `serve.ps1` helper isn't available.
2. **Managed transcription** (`POST /transcribe`, `GET /transcribe?id=...`) — proxies
   [AssemblyAI](https://www.assemblyai.com/) with a key held only here, so users don't need their own. `js/transcribe.js`
   uses this when the "Cloud transcription" toggle in the Captions panel is on; the in-browser Whisper model
   stays the free/offline default.
3. **Managed scene keywords** (`POST /keywords`) — proxies [Groq](https://console.groq.com/) with a key held
   only here, to pick stock-footage search keywords for AI Scenes that stay visually consistent across a
   whole video, instead of each scene being matched independently. `js/scenes.js` calls this automatically
   during `autoBuild()` (skipped in Fast mode), and falls back silently to its local keyword extraction if
   the call fails.

Already deployed at `https://clipforge-proxy.clipforge-arshan5-6426.workers.dev`.

## Endpoints

### `GET /?url=<encoded stock-host URL>`

Forwards the request to the target URL if its host is on the allowlist (`pexels.com`, `pixabay.com`,
`vimeo.com`, `akamaized.net`, `wikimedia.org`, `wikipedia.org`, or a subdomain of one of those), adding CORS
headers to the response. An optional `X-Auth` header on the request is forwarded as `Authorization` to the
upstream host.

### `POST /transcribe[?lang=<code>]`

Body: raw audio bytes (any format AssemblyAI accepts). Uploads the audio to AssemblyAI and creates a
transcription job. `lang` is a language code (e.g. `en`); omit it, or pass `auto`, to let AssemblyAI detect
the language.

Returns `{ "id": "<job id>" }`.

### `GET /transcribe?id=<job id>`

Polls an AssemblyAI job. Returns one of:

- `{ "status": "queued" | "processing" }` — still running, poll again.
- `{ "status": "error", "error": "<message>" }` — the job failed.
- `{ "status": "completed", "text": "<full transcript>", "words": [{ "text": "...", "start": 0.08, "end": 0.21 }, ...] }`
  — `start`/`end` are in seconds.

### `POST /keywords`

Body: `{ "transcript": "<full transcript text>", "scenes": [{ "text": "<scene's spoken text>" }, ...] }`.

Sends the transcript and scene list to Groq (`openai/gpt-oss-120b`), asking it to settle on one consistent
visual style for the whole video and then give each scene 2-4 concrete stock-footage search phrases that
match it.

Returns `{ "style": "<one sentence>", "scenes": [{ "keywords": ["...", "..."] }, ...] }` with exactly one
entry per input scene, in the same order.

## Secrets

`ASSEMBLYAI_API_KEY` and `GROQ_API_KEY` must be set as Worker secrets — never put them in this file or in
git:

```
npx wrangler secret put ASSEMBLYAI_API_KEY
npx wrangler secret put GROQ_API_KEY
```

Both have free tiers: an [AssemblyAI](https://www.assemblyai.com/) account gives $50 of free transcription
credit with no card required; a [Groq](https://console.groq.com/) account's API keys are free to create.
Without a key set, the matching endpoint replies with a `503` instead of a crash — the stock-footage proxy
keeps working either way.

## Redeploying

After an edit:

```
npx wrangler login
npx wrangler deploy
```
