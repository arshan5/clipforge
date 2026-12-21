// ClipForge backend proxy. Three things live here, all free for anyone using the public ClipForge site —
// no account, no API key, no credits:
//
// 1. Stock-footage CORS proxy (GET /?url=...): forwards requests to a small allowlist of stock/media hosts
//    so the static (GitHub Pages) build can reach APIs that don't send CORS headers (e.g. Pixabay), and as a
//    resilient fallback for ones that do (e.g. Wikimedia) but may be flaky for a given visitor.
// 2. Managed transcription (POST /transcribe, GET /transcribe?id=...): proxies AssemblyAI with a key held
//    only here, so users don't need their own. Faster and often more accurate than the in-browser Whisper
//    model already built into ClipForge, which stays as the free/offline default - this is an optional,
//    faster alternative, not a replacement.
// 3. Managed scene keywords (POST /keywords): proxies Groq with a key held only here, to pick stock-footage
//    search keywords for AI Scenes that stay visually consistent across a whole video, instead of each scene
//    being matched independently.
//
// Deployed with: npx wrangler deploy (see README.md in this folder). Secrets (never in this file or git):
//   npx wrangler secret put ASSEMBLYAI_API_KEY
//   npx wrangler secret put GROQ_API_KEY

const ALLOW_HOSTS = ['pexels.com', 'pixabay.com', 'vimeo.com', 'akamaized.net', 'wikimedia.org', 'wikipedia.org'];

function hostAllowed(host) {
  return ALLOW_HOSTS.some((h) => host === h || host.endsWith('.' + h));
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'X-Auth, Content-Type',
};

function json(data, status) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

async function handleStockProxy(request) {
  const reqUrl = new URL(request.url);
  const target = reqUrl.searchParams.get('url');
  if (!target) return new Response('missing url', { status: 400, headers: CORS });

  let targetUrl;
  try { targetUrl = new URL(target); } catch { return new Response('bad url', { status: 400, headers: CORS }); }
  if (targetUrl.protocol !== 'https:' || !hostAllowed(targetUrl.hostname)) {
    return new Response('host not allowed', { status: 403, headers: CORS });
  }

  const headers = { 'User-Agent': 'ClipForge/1.0 (https://arshan5.github.io/clipforge/) stock-footage-proxy' };
  const auth = request.headers.get('X-Auth');
  if (auth) headers['Authorization'] = auth;

  const upstream = await fetch(targetUrl.toString(), { headers });
  const out = new Response(upstream.body, upstream);
  out.headers.set('Access-Control-Allow-Origin', '*');
  return out;
}

// ---- Managed transcription (AssemblyAI) ----

async function handleTranscribeStart(request, env) {
  if (!env.ASSEMBLYAI_API_KEY) return json({ error: 'Cloud transcription is not configured on this server.' }, 503);
  const audio = await request.arrayBuffer();
  if (!audio.byteLength) return json({ error: 'No audio received.' }, 400);

  const uploadRes = await fetch('https://api.assemblyai.com/v2/upload', {
    method: 'POST',
    headers: { authorization: env.ASSEMBLYAI_API_KEY },
    body: audio,
  });
  if (!uploadRes.ok) return json({ error: 'Upload to the transcription service failed.' }, 502);
  const { upload_url } = await uploadRes.json();

  const lang = new URL(request.url).searchParams.get('lang');
  const createRes = await fetch('https://api.assemblyai.com/v2/transcript', {
    method: 'POST',
    headers: { authorization: env.ASSEMBLYAI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      audio_url: upload_url,
      punctuate: true,
      format_text: true,
      language_detection: !lang || lang === 'auto',
      ...(lang && lang !== 'auto' ? { language_code: lang } : {}),
    }),
  });
  if (!createRes.ok) return json({ error: 'The transcription service rejected the job.' }, 502);
  const job = await createRes.json();
  return json({ id: job.id });
}

async function handleTranscribePoll(request, env, id) {
  if (!env.ASSEMBLYAI_API_KEY) return json({ error: 'Cloud transcription is not configured on this server.' }, 503);
  const pollRes = await fetch(`https://api.assemblyai.com/v2/transcript/${encodeURIComponent(id)}`, {
    headers: { authorization: env.ASSEMBLYAI_API_KEY },
  });
  if (!pollRes.ok) return json({ error: 'Could not reach the transcription service.' }, 502);
  const job = await pollRes.json();
  if (job.status === 'error') return json({ status: 'error', error: job.error || 'Transcription failed.' });
  if (job.status !== 'completed') return json({ status: job.status });
  // Trim to just what the client needs: word-level timestamps (AssemblyAI gives milliseconds; we use seconds).
  const words = (job.words || []).map((w) => ({ text: w.text, start: w.start / 1000, end: w.end / 1000 }));
  return json({ status: 'completed', text: job.text, words });
}

// ---- Managed scene keywords (Groq) ----

async function callGroq(env, messages) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      messages,
      temperature: 0.4,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) throw new Error('groq request failed: ' + res.status);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

async function handleKeywords(request, env) {
  if (!env.GROQ_API_KEY) return json({ error: 'Cloud scene keywords are not configured on this server.' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request body.' }, 400); }
  const transcript = String(body.transcript || '').slice(0, 6000);
  const scenes = Array.isArray(body.scenes) ? body.scenes.slice(0, 60) : [];
  if (!scenes.length) return json({ error: 'No scenes given.' }, 400);

  try {
    const result = await callGroq(env, [
      {
        role: 'system',
        content:
          'You pick stock-footage search keywords for a video editor\'s auto-generated scenes. Read the whole ' +
          'transcript first and settle on ONE consistent visual style for the entire video (same kind of ' +
          'locations, people, lighting, mood) so the scenes feel like they belong together, not randomly matched. ' +
          'Then, for every scene listed, give 2-4 short, concrete stock-footage search phrases (nouns and visible ' +
          'actions, no abstract words, no camera jargon) consistent with that style. ' +
          'Reply with strict JSON: {"style":"<one sentence>","scenes":[{"keywords":["...", "..."]}, ...]} with ' +
          'exactly one entry per scene, in the same order given.',
      },
      {
        role: 'user',
        content: `Full transcript:\n${transcript}\n\nScenes:\n${scenes.map((s, i) => `${i + 1}. ${String(s.text || '').slice(0, 300)}`).join('\n')}`,
      },
    ]);
    const outScenes = scenes.map((_, i) => ({ keywords: (result.scenes && result.scenes[i] && result.scenes[i].keywords) || [] }));
    return json({ style: result.style || '', scenes: outScenes });
  } catch (e) {
    return json({ error: 'Scene-keyword generation failed.' }, 502);
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const reqUrl = new URL(request.url);
    if (reqUrl.pathname === '/transcribe') {
      const id = reqUrl.searchParams.get('id');
      if (request.method === 'GET' && id) return handleTranscribePoll(request, env, id);
      if (request.method === 'POST') return handleTranscribeStart(request, env);
      return json({ error: 'bad request' }, 400);
    }
    if (reqUrl.pathname === '/keywords' && request.method === 'POST') return handleKeywords(request, env);

    return handleStockProxy(request);
  },
};
