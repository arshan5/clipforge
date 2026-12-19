// Real stock footage and photos for AI Scenes: Pexels (preferred) and Pixabay. Both are free with a personal key and their
// licences allow use in monetised videos (no attribution needed). Keys are stored only in this browser (localStorage).
// Requests go straight to the service; if the browser blocks that (CORS) they go through the small local helper in serve.ps1
// (/proxy) when running locally, or a public CORS proxy as a last resort when hosted statically (e.g. GitHub Pages), where
// there is no server to run that local helper.
import { h } from './util.js';

const LS = { pexels: 'clipforge.pexelsKey', pixabay: 'clipforge.pixabayKey', googleAi: 'clipforge.googleAiKey' };
export const getKey = (n) => (localStorage.getItem(LS[n]) || '').trim();
export function setKey(n, v) {
  v = (v || '').trim();
  if (v) localStorage.setItem(LS[n], v); else localStorage.removeItem(LS[n]);
}
export const hasStockKey = () => !!(getKey('pexels') || getKey('pixabay'));
export const hasGoogleAiKey = () => !!(getKey('googleAi') || _googleToken);

// Google OAuth token (in-memory, refreshed via "Continue with Google" sign-in)
let _googleToken = null;
let _googleTokenExpiry = 0;
export function setGoogleToken(token, expiresIn) {
  _googleToken = token;
  _googleTokenExpiry = Date.now() + (expiresIn || 3600) * 1000 - 30000;
  localStorage.setItem('clipforge.googleConnected', '1');
}
export function getGoogleAuth() {
  if (_googleToken && Date.now() < _googleTokenExpiry) return { type: 'oauth', token: _googleToken };
  const key = getKey('googleAi');
  if (key) return { type: 'key', token: key };
  return null;
}
export const isGoogleConnected = () => !!((_googleToken && Date.now() < _googleTokenExpiry) || getKey('googleAi'));

// Public CORS proxies, tried in order, only when there is no local helper (e.g. static hosting like GitHub
// Pages). These are third-party services we don't control, so more than one is listed in case one is down,
// rate-limited, or starts requiring a key the way corsproxy.io now does.
const PUBLIC_PROXIES = [
  (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
  (u) => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u),
];

async function net(url, auth, timeout = 30000) {
  const headers = auth ? { Authorization: auth } : {};
  try {
    return await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
  } catch (e) { /* blocked by the browser (CORS) or offline: try a proxy */ }
  try {
    const r = await fetch('/proxy?url=' + encodeURIComponent(url), { headers: auth ? { 'X-Auth': auth } : {}, signal: AbortSignal.timeout(timeout) });
    // 404 = no such route (static hosting, e.g. GitHub Pages); 5xx = the helper itself couldn't reach the target.
    // Anything else is a real response from the target (success or a real API error) passed through as-is.
    if (r.status !== 404 && r.status < 500) return r;
  } catch (e) { /* no local helper running (e.g. static hosting like GitHub Pages) */ }
  let last;
  for (const build of PUBLIC_PROXIES) {
    try {
      const r = await fetch(build(url), { headers, signal: AbortSignal.timeout(timeout) });
      if (r.ok) return r;
      last = r;
    } catch (e) { last = e; }
  }
  if (last instanceof Response) return last;
  throw last || new Error('network unavailable');
}

async function json(url, auth, who) {
  const r = await net(url, auth);
  if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error(`${who} did not accept the key. Check it in Settings.`);
  if (r.status === 429) throw new Error(`${who} says too many searches right now. Wait a few minutes and try again.`);
  if (!r.ok) throw new Error(`${who} search failed (${r.status}).`);
  return r.json();
}

const cache = new Map();
const cached = async (key, fn) => { if (!cache.has(key)) cache.set(key, fn().catch((e) => { cache.delete(key); throw e; })); return cache.get(key); };

function pickFile(files, want = 1280) {
  const mp4 = (files || []).filter((f) => /mp4/.test(f.file_type || 'video/mp4') && f.link && f.width && f.height);
  const sized = mp4.filter((f) => Math.max(f.width, f.height) <= 2000);
  const list = (sized.length ? sized : mp4).sort((a, b) => Math.max(a.width, a.height) - Math.max(b.width, b.height));
  return list.find((f) => Math.max(f.width, f.height) >= want) || list[list.length - 1] || null;
}

// -> [{ id, dur, link, w, h, credit }]
export async function searchVideos(q, { portrait = false } = {}) {
  return cached('v|' + q + '|' + portrait, async () => {
    const out = [];
    const pk = getKey('pexels');
    if (pk) {
      const j = await json(`https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&per_page=15&orientation=${portrait ? 'portrait' : 'landscape'}`, pk, 'Pexels');
      for (const v of j.videos || []) {
        const f = pickFile(v.video_files);
        if (f) out.push({ id: 'pexels:' + v.id, dur: v.duration || 0, link: f.link, w: f.width, h: f.height, credit: `Video by ${(v.user && v.user.name) || 'a creator'} · Pexels · ${v.url || ''}`.trim() });
      }
    }
    const xk = getKey('pixabay');
    if (xk && out.length < 4) {
      const j = await json(`https://pixabay.com/api/videos/?key=${encodeURIComponent(xk)}&q=${encodeURIComponent(q)}&per_page=15&safesearch=true`, '', 'Pixabay');
      for (const v of j.hits || []) {
        // 720p when the file is a sensible size (slow connections), otherwise the smaller one
        const vv = v.videos || {};
        const f = [vv.medium, vv.small, vv.large, vv.tiny].find((x) => x && x.url && x.width && (!x.size || x.size < 12e6)) || [vv.small, vv.tiny, vv.medium].find((x) => x && x.url && x.width);
        if (!f || (portrait ? f.width > f.height : f.width < f.height)) continue;
        out.push({ id: 'pixabay:' + v.id, dur: v.duration || 0, link: f.url, w: f.width, h: f.height, credit: `Video by ${v.user || 'a creator'} · Pixabay` });
      }
    }
    return out;
  });
}

export async function searchPhotos(q, { portrait = false } = {}) {
  return cached('p|' + q + '|' + portrait, async () => {
    const out = [];
    const pk = getKey('pexels');
    if (pk) {
      const j = await json(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=15&orientation=${portrait ? 'portrait' : 'landscape'}`, pk, 'Pexels');
      for (const p of j.photos || []) out.push({ id: 'pexels:' + p.id, link: (p.src && (p.src.large2x || p.src.large)) || '', credit: `Photo by ${p.photographer || 'a creator'} · Pexels · ${p.url || ''}`.trim() });
    }
    const xk = getKey('pixabay');
    if (xk && out.length < 4) {
      const j = await json(`https://pixabay.com/api/?key=${encodeURIComponent(xk)}&q=${encodeURIComponent(q)}&image_type=photo&orientation=${portrait ? 'vertical' : 'horizontal'}&per_page=15&safesearch=true&min_width=1280`, '', 'Pixabay');
      for (const p of j.hits || []) out.push({ id: 'pixabay:' + p.id, link: p.largeImageURL || p.webformatURL || '', credit: `Photo by ${p.user || 'a creator'} · Pixabay` });
    }
    return out.filter((x) => x.link);
  });
}

export async function downloadFile(link, name, minBytes = 20000) {
  const r = await net(link, '', 240000);
  if (!r.ok) throw new Error('download failed (' + r.status + ')');
  const blob = await r.blob();
  if (blob.size < minBytes) throw new Error('download was empty');
  return new File([blob], name, { type: blob.type || (/\.mp4/.test(name) ? 'video/mp4' : 'image/jpeg') });
}

// ---------- Google AI (Gemini) image generation ----------
// Connected via "Continue with Google" OAuth or manual API key fallback.
// When stock/Wikimedia search finds nothing, this generates an image on demand.
export async function generateGoogleAiImage(prompt) {
  const auth = getGoogleAuth();
  if (!auth) return null;
  const base = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent';
  const url = auth.type === 'key' ? `${base}?key=${encodeURIComponent(auth.token)}` : base;
  const headers = { 'Content-Type': 'application/json' };
  if (auth.type === 'oauth') headers['Authorization'] = `Bearer ${auth.token}`;
  const body = {
    contents: [{ parts: [{ text: `Generate a photorealistic, cinematic image for a video scene. The scene is about: ${prompt}. Make it vivid, well-lit, and suitable for a video background. No text or watermarks.` }] }],
    generationConfig: { responseMimeType: 'text/plain', responseModalities: ['IMAGE', 'TEXT'] },
  };
  const r = await fetch(url, {
    method: 'POST', headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) {
    const err = await r.text().catch(() => '');
    if (r.status === 401 || r.status === 403) {
      _googleToken = null;
      throw new Error('Google session expired. Click "Continue with Google" again to reconnect.');
    }
    if (r.status === 429) throw new Error('Google AI rate limit reached. Wait a moment and try again.');
    throw new Error(`Google AI error (${r.status}): ${err.slice(0, 100)}`);
  }
  const j = await r.json();
  const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
  const imgPart = parts.find((p) => p.inlineData && p.inlineData.mimeType && /^image\//.test(p.inlineData.mimeType));
  if (!imgPart) return null;
  const binary = atob(imgPart.inlineData.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: imgPart.inlineData.mimeType });
  const name = `ai-${Date.now()}.${imgPart.inlineData.mimeType === 'image/png' ? 'png' : 'jpg'}`;
  return new File([blob], name, { type: imgPart.inlineData.mimeType });
}

// ---------- Wikimedia Commons: free, no key, public domain/CC images ----------
// Great for news, editorial, public figures, landmarks, historical events.
export async function searchWikimedia(q) {
  return cached('w|' + q, async () => {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&format=json&origin=*`;
    let r;
    try { r = await net(url, '', 15000); } catch (e) { return []; }
    if (!r.ok) return [];
    const j = await r.json();
    const pages = Object.values((j.query && j.query.pages) || {});
    const out = [];
    for (const p of pages) {
      const ii = (p.imageinfo || [])[0];
      if (!ii || !ii.thumburl) continue;
      if (!/^image\/(jpeg|png|webp)/.test(ii.mime || '')) continue;
      if (ii.width && ii.width < 500) continue;
      const ext = ((ii.extmetadata) || {});
      const artist = (ext.Artist && ext.Artist.value || '').replace(/<[^>]+>/g, '').slice(0, 60);
      const license = (ext.LicenseShortName && ext.LicenseShortName.value) || '';
      out.push({
        id: 'wiki:' + p.pageid,
        link: ii.thumburl,
        w: ii.thumbwidth || ii.width || 1280,
        h: ii.thumbheight || ii.height || 720,
        credit: `${(p.title || '').replace(/^File:/, '').slice(0, 50)} · ${artist || 'Wikimedia'} · ${license || 'CC'} · Wikimedia Commons`,
      });
    }
    return out;
  });
}

// "Connect real footage" dialog (also reachable from Settings)
export function openStockKeyDialog(onDone) {
  const root = document.getElementById('modal-root');
  const close = () => { root.replaceChildren(); if (onDone) onDone(); };
  const fieldCss = { width: '100%', boxSizing: 'border-box', margin: '6px 0', padding: '10px 12px', border: '1px solid rgba(128,128,128,.35)', borderRadius: '10px', background: 'transparent', color: 'inherit', font: 'inherit' };
  const pex = h('input', { type: 'password', placeholder: 'Pexels API key', value: getKey('pexels'), style: fieldCss, autocomplete: 'off' });
  const pix = h('input', { type: 'password', placeholder: 'Pixabay API key (optional)', value: getKey('pixabay'), style: fieldCss, autocomplete: 'off' });
  const msg = h('div', { class: 'note' }, '');
  const test = async () => {
    setKey('pexels', pex.value); setKey('pixabay', pix.value);
    cache.clear();
    if (!hasStockKey()) { msg.textContent = 'Paste a key first.'; return; }
    msg.textContent = 'Testing…';
    try {
      const v = await searchVideos('mountain landscape');
      msg.textContent = v.length ? `Connected ✓  ${v.length} real videos found for "mountain landscape". Saved on this computer.` : 'The key works but returned no videos. Try again.';
    } catch (e) { msg.textContent = e.message; }
  };
  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const modal = h('div', { class: 'modal' },
    h('h3', {}, 'Connect real stock footage'),
    h('div', { class: 'sub' }, 'AI Scenes searches real videos and photos for every sentence of your speech.'),
    h('div', { class: 'note' }, 'Get a free key in about a minute: ', link('https://www.pexels.com/api/', 'pexels.com/api'), ' (recommended) or ', link('https://pixabay.com/api/docs/', 'pixabay.com/api/docs'),
      '. Both licences allow use in monetised videos without credit. Keys stay on this computer only.'),
    pex, pix, msg,
    h('div', { class: 'foot' }, h('button', { class: 'btn', onclick: test }, 'Save & test'), h('button', { class: 'btn primary', onclick: () => { setKey('pexels', pex.value); setKey('pixabay', pix.value); close(); } }, 'Done')));
  const bg = h('div', { class: 'modal-bg', onpointerdown: (e) => { if (e.target === bg) close(); } }, modal);
  root.replaceChildren(bg);
}

// "Connect Google AI" dialog — OAuth "Continue with Google" flow
// The user signs in with their Google account; the OAuth token lets us call Gemini API automatically.
// Also has a manual API key fallback for advanced users.
const GOOGLE_CLIENT_ID_KEY = 'clipforge.googleClientId';

function getClientId() { return (localStorage.getItem(GOOGLE_CLIENT_ID_KEY) || '').trim(); }

function googleSignIn(clientId, msg, onDone) {
  if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
    msg.textContent = 'Google sign-in library is still loading. Please wait a moment and try again.';
    return;
  }
  msg.textContent = 'Opening Google sign-in…';
  const tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: 'https://www.googleapis.com/auth/generative-language',
    callback: (resp) => {
      if (resp.error) {
        msg.textContent = 'Google sign-in failed: ' + (resp.error_description || resp.error);
        return;
      }
      setGoogleToken(resp.access_token, resp.expires_in);
      msg.innerHTML = '';
      msg.append(
        h('span', { style: { color: '#22c55e', fontWeight: 600 } }, '✓ Connected with Google!'),
        h('br', {}),
        h('span', {}, 'Google AI will generate images when no stock photo is found. Session lasts ~1 hour.')
      );
      if (onDone) onDone();
    },
  });
  tokenClient.requestAccessToken();
}

export function openGoogleAiDialog(onDone) {
  const root = document.getElementById('modal-root');
  const close = () => { root.replaceChildren(); if (onDone) onDone(); };
  const msg = h('div', { class: 'note', style: { marginTop: '12px', minHeight: '20px' } }, '');
  const fieldCss = { width: '100%', boxSizing: 'border-box', margin: '6px 0', padding: '10px 12px', border: '1px solid rgba(128,128,128,.35)', borderRadius: '10px', background: 'transparent', color: 'inherit', font: 'inherit' };

  // Google-styled "Continue with Google" button
  const googleBtnStyle = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
    width: '100%', padding: '12px 20px', margin: '16px 0 8px',
    border: '1px solid #dadce0', borderRadius: '24px', cursor: 'pointer',
    background: '#fff', color: '#3c4043', fontSize: '15px', fontWeight: 500, fontFamily: 'inherit',
  };
  const googleIcon = h('img', { src: 'https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg', width: 20, height: 20, alt: '' });

  const savedClientId = getClientId();
  const clientIdInput = h('input', { type: 'text', placeholder: 'Your Google Client ID', value: savedClientId, style: fieldCss, autocomplete: 'off' });

  const continueBtn = h('button', {
    style: googleBtnStyle,
    onclick: () => {
      const cid = clientIdInput.value.trim();
      if (!cid) { msg.textContent = 'Enter your Google Client ID first (see the instructions above).'; return; }
      localStorage.setItem(GOOGLE_CLIENT_ID_KEY, cid);
      googleSignIn(cid, msg, onDone);
    },
  }, googleIcon, 'Continue with Google');

  // If already connected
  const alreadyConnected = isGoogleConnected();

  // Manual API key fallback (collapsed by default)
  const manualKeyInput = h('input', { type: 'password', placeholder: 'Or paste an API key instead', value: getKey('googleAi'), style: { ...fieldCss, display: 'none' }, autocomplete: 'off' });
  const manualSave = h('button', { class: 'btn', style: { display: 'none' }, onclick: () => { setKey('googleAi', manualKeyInput.value); msg.textContent = manualKeyInput.value ? 'API key saved.' : 'Key removed.'; if (onDone) onDone(); } }, 'Save key');
  const toggleManual = h('a', { href: '#', style: { fontSize: '12px', opacity: 0.6 }, onclick: (e) => {
    e.preventDefault();
    const show = manualKeyInput.style.display === 'none';
    manualKeyInput.style.display = show ? '' : 'none';
    manualSave.style.display = show ? '' : 'none';
  } }, 'Advanced: use API key instead');

  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const modal = h('div', { class: 'modal' },
    h('h3', {}, 'Connect Google AI'),
    h('div', { class: 'sub' }, alreadyConnected
      ? 'Google AI is connected. You can reconnect or change the account below.'
      : 'Sign in with your Google account to let ClipForge generate AI images when no stock photo is found.'),
    h('div', { class: 'note', style: { fontSize: '12px', lineHeight: '1.5' } },
      h('b', {}, 'One-time setup:'), ' go to ', link('https://console.cloud.google.com/apis/credentials', 'Google Cloud Console'),
      ' → Create a project → Enable "Generative Language API" → Create OAuth client ID (Web application) → add ',
      h('code', { style: { background: 'rgba(128,128,128,.15)', padding: '1px 5px', borderRadius: '4px' } }, window.location.origin),
      ' as an Authorized JavaScript origin → copy the Client ID and paste it below.'),
    h('div', { style: { marginTop: '8px', fontSize: '12px' } }, 'Client ID:'),
    clientIdInput,
    continueBtn,
    msg,
    h('div', { style: { marginTop: '16px', textAlign: 'center' } }, toggleManual),
    manualKeyInput, manualSave,
    h('div', { class: 'foot', style: { marginTop: '12px' } }, h('button', { class: 'btn primary', onclick: close }, 'Done')));
  const bg = h('div', { class: 'modal-bg', onpointerdown: (e) => { if (e.target === bg) close(); } }, modal);
  root.replaceChildren(bg);
}
