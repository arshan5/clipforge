// AI Scenes: turns the speech into a scene plan and builds a scene for every part of it, in sync with the voice.
// Scene sources (chosen in the panel):
//   generated animated scenes  - nature, ocean, city, space, abstract ... drawn by sceneGen.js from the words spoken (works offline)
//   real photos (online)       - searched on Openverse (public-domain / CC0 only, no credit needed) from the spoken keywords
//   cinematic                  - drawn explainer boards (Cinematic Studio)
//   my media library           - your own pictures / videos
import { state, emit, mutate, checkpoint, RATIOS } from './store.js';
import { generateCaptions } from './transcribe.js';
import { engine } from './engine.js';
import { toast, uid } from './util.js';
import { importFile } from './media.js';
import { buildCinematic } from './cinematic.js';
import { GEN_ABS } from './sceneGen.js';
import { hasStockKey, searchVideos, searchPhotos, searchWikimedia, downloadFile, openStockKeyDialog, isGoogleConnected, generateGoogleAiImage } from './stock.js';

export const STOP = new Set(('the a an and or but if then so of to in on at for with from by as is are was were be been being it its this that these those i you he she we they me my your our their his her them us ' +
  'do does did done have has had will would can could should just not no yes very really also about into out up down over than too more most some any all one like get got going gonna want need make made ' +
  'what when where who which how why there here today now ok okay hello welcome ' +
  'himself herself itself themselves myself yourself ourselves once always never ever every many much even still only because while whether before after again since until though ' +
  'another other such each both either neither something anything everything nothing someone anyone everyone could would should might must shall every sometimes often usually already almost maybe perhaps ' +
  "wasn't isn't aren't weren't don't doesn't didn't won't wouldn't couldn't shouldn't can't haven't hasn't hadn't i'm i've i'll he's she's it's that's there's what's lived easy hard " +
  'received applied wondering whispered whisper stared staring said says say told tell took take taken came come went gone give gave given began begin started start ' +
  'young small limited comfortable expensive short believed belonged moved forward built efforts struggled lives lived while where were anything nothing words word change changed will might').split(' '));

const MOTIONS = ['zoomIn', 'zoomOut', 'panLeft', 'panRight', 'panUp', 'panDown'];
const TRANSITIONS = ['dissolve', 'fade', 'slide'];

function setScene(patch) {
  Object.assign(state.scenes, patch);
  emit('scene-status');
}

const WORKER = 'https://clipforge-proxy.clipforge-arshan5-6426.workers.dev';

// Optional quality boost: ask a shared, free backend for stock-footage keywords that stay visually consistent
// across the whole video (same kind of locations/lighting/mood), instead of each scene's keywords being picked
// independently by keywordsOf(). Silently keeps the local keywords if the service is unreachable or slow - this
// never blocks or fails the build.
async function enhanceKeywordsCloud(plan) {
  try {
    const res = await fetch(`${WORKER}/keywords`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ transcript: plan.map((s) => s.text).join(' ').slice(0, 6000), scenes: plan.map((s) => ({ text: s.text })) }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.scenes) return;
    plan.forEach((sc, i) => {
      const kw = data.scenes[i] && data.scenes[i].keywords;
      if (kw && kw.length) sc.keywords = kw;
    });
  } catch (e) { /* offline, or the service is down - keep the local keywords */ }
}

export function keywordsOf(text, n = 3) {
  const freq = new Map();
  for (const w of String(text).toLowerCase().replace(/[^\p{L}\p{N}'\s-]/gu, ' ').split(/\s+/)) {
    if (w.length < 4 || STOP.has(w)) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map((e) => e[0]);
}

// Split [0, D] into N scenes, snapping the cuts to caption starts so scenes change where sentences change.
export function planScenes(caps, D, N) {
  const sorted = [...caps].sort((a, b) => a.start - b.start);
  const cand = sorted.map((c) => c.start).filter((s) => s > 0.8 && s < D - 0.8);
  const cuts = [0];
  for (let i = 1; i < N; i++) {
    const target = (i * D) / N;
    const last = cuts[cuts.length - 1];
    let best = null, bd = Infinity;
    for (const s of cand) {
      if (s <= last + 0.8) continue;
      const d = Math.abs(s - target);
      if (d < bd) { bd = d; best = s; }
    }
    if (best == null || bd > (D / N) * 0.6) best = target;
    if (best > last + 0.8 && best < D - 0.5) cuts.push(best);
  }
  cuts.push(D);
  const scenes = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = cuts[i], end = cuts[i + 1];
    const text = sorted.filter((c) => c.start >= start - 0.01 && c.start < end).map((c) => c.text).join(' ');
    scenes.push({ start, end, text, keywords: keywordsOf(text) });
  }
  return scenes;
}

// ---------- words -> a scene look ----------
const LEX = {
  mountains: /^(mountains?|sunrise|sunset|hills?|peaks?|climb\w*|summit|cliffs?|valley|rocks?|trek|hik\w+|heights?|top|ris(e|ing)|ambition|challenge|everest|journey)$/,
  ocean: /^(ocean|sea|waves?|beach|water|river|lake|swim\w*|boat|ship|sail\w*|island|coast|shore|surf\w*|fish\w*|dive|tide|flow)$/,
  forest: /^(forest|trees?|jungle|woods?|nature|green|leaf|leaves|plants?|garden|wildlife|animals?|birds?|camp\w*|earth|environment)$/,
  city: /^(city|cities|towns?|streets?|buildings?|office|urban|traffic|cars?|road|village|downtown|apartment|market|shop|store|work\w*|jobs?|business|company|neighbou?rhood|homes?|houses?|crowd|people|rent|bills?)$/,
  desert: /^(desert|sand|dry|drought|camel|dunes?|hot|heat|thirst\w*|arid|sahara|wasteland)$/,
  snow: /^(snow\w*|winter|cold|ice|frozen|freez\w+|blizzard|christmas|frost\w*|chill\w*)$/,
  storm: /^(rain\w*|storm\w*|thunder|lightning|clouds?|weather|flood|hurricane|tears|cr(y|ying|ied)|pain\w*|sad\w*|struggl\w+|reject\w*|fail\w*|fear|afraid|danger\w*|dark\w*|hopeless\w*|despair|depress\w*|lonel\w+|suffer\w*|trouble|crisis|war|fight\w*|meaningless|empty)$/,
  meadow: /^(flowers?|spring|fields?|grass|farm\w*|love\w*|happ(y|iness)|joy\w*|hope\w*|butterfl\w+|peace\w*|family|kids|child\w*|smile\w*|friends?|friendship|summer|picnic|kind\w*|grow\w*|life|born|lucky)$/,
  space: /^(space|stars?|galaxy|universe|planets?|moon|cosmos|astronaut|rocket|future|science|tech\w*|robots?|ai|digital|internet|innovat\w+|invent\w*|quantum|infinit\w+|dream\w*|imagin\w+)$/,
  abstract: /^(success\w*|money|wealth|rich|power\w*|ideas?|mind|think\w*|thought|goals?|focus|profit|win\w*|victory|champion|achiev\w+|secrets?|knowledge|learn\w*|wisdom|belie\w+|confiden\w+|motivat\w+|disciplin\w+|habits?|mindset|energy|passion|purpose|meaning|time|opportunit\w+|chance|dream\w*)$/,
};
const TOD_LEX = {
  night: /^(nights?|moon\w*|dark\w*|sleep\w*|dream\w*|midnight|lonel\w+|alone|ceiling|stars?|bed|bedroom|insomnia)$/,
  dawn: /^(sunrise|morning|dawn|begin\w*|hope\w*|start\w*|wake|waking|new|fresh|daybreak|early)$/,
  dusk: /^(sunset|evening|dusk|goodbye|farewell|twilight|late|ending|end|memories|memory|past|nostalg\w+)$/,
};
const ABS_LEX = {
  red: /^(love\w*|angry|anger|fire|passion\w*|fight\w*|war|danger\w*|heart\w*|rage|blood)$/,
  gold: /^(money|success\w*|rich|wealth|win\w*|power\w*|goals?|victory|champion|achiev\w+|profit|gold|expensive|luxur\w+|bought)$/,
  purple: /^(dream\w*|magic\w*|imagin\w+|future|ideas?|secrets?|mystery|belie\w+|faith|spirit\w*|wish\w*|fantasy)$/,
  teal: /^(health\w*|nature|growth|learn\w*|calm|peace\w*|knowledge|fresh|clean|balance|mindset)$/,
  blue: /^(sad\w*|lonel\w+|cold|think\w*|mind|quiet|time|meaning\w*|focus|silence|alone|tears|cry\w*|nights?)$/,
};
const THEME_QUERY = {
  mountains: 'mountain landscape', ocean: 'ocean sea waves', forest: 'forest trees', city: 'city skyline', desert: 'desert dunes',
  snow: 'snow winter landscape', storm: 'storm clouds', meadow: 'meadow flowers', space: 'night sky stars', abstract: 'bokeh lights',
};
const NATURE = ['mountains', 'meadow', 'ocean', 'forest', 'snow', 'desert', 'storm'];
const ALL = ['mountains', 'ocean', 'forest', 'city', 'meadow', 'desert', 'snow', 'storm', 'space', 'abstract'];
const ROTATION = ['mountains', 'ocean', 'forest', 'meadow', 'city', 'snow', 'desert'];
const TOD_CYCLE = ['day', 'dawn', 'dusk', 'day', 'night'];

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const tokens = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}'\s-]/gu, ' ').split(/\s+/).filter(Boolean);

// which themes a scene-media mode may use
function allowedThemes(mode) {
  if (/nature/.test(mode)) return NATURE;
  if (/^space/.test(mode)) return ['space', 'mountains', 'ocean', 'meadow', 'forest'];
  if (/^city/.test(mode)) return ['city'];
  if (/^ocean/.test(mode)) return ['ocean'];
  if (mode === 'ai-image') return ['abstract', 'space', 'mountains', 'ocean', 'meadow'];
  return ALL;
}

// A scene look (theme, time of day, seed, colours) for a piece of speech.
export function pickScene(text, mode, i, prev, prev2) {
  const words = tokens(text);
  const allowed = allowedThemes(mode);
  const score = (th) => words.filter((w) => LEX[th].test(w)).length;
  let best = null, bs = 0;
  for (const th of allowed) { const s = score(th) - (th === prev ? 1.2 : 0) - (th === prev && th === prev2 ? 3 : 0); if (s > bs) { bs = s; best = th; } }
  if (!best) { // nothing in the words: rotate so neighbouring scenes always look different
    const rot = ROTATION.filter((x) => allowed.includes(x));
    const pool = allowed.length === 1 ? allowed : rot.length ? rot : allowed;
    best = pool[i % pool.length];
    if (best === prev && pool.length > 1) best = pool[(i + 1) % pool.length];
  }
  let tod = null;
  for (const k of ['night', 'dawn', 'dusk']) if (words.some((w) => TOD_LEX[k].test(w))) { tod = k; break; }
  if (!tod) tod = TOD_CYCLE[i % TOD_CYCLE.length];
  if (/^space/.test(mode) && best !== 'space') tod = 'night';
  if (best === 'storm') tod = 'storm';
  let pal = null;
  for (const k of ['red', 'gold', 'purple', 'teal', 'blue']) if (words.some((w) => ABS_LEX[k].test(w))) { pal = k; break; }
  if (!pal) pal = GEN_ABS[i % GEN_ABS.length];
  return { theme: best, tod, seed: (hash(text || 'scene') + i * 101) % 100000, pal };
}

// ---------- real photos (Openverse: public-domain / CC0 only) ----------
// The free anonymous Openverse allowance is small (about 100 searches a day), so: one search per scene, and after the first
// refusal (429 / offline) no more searches are sent for 10 minutes. Scenes without a photo become generated scenes.
const OPENVERSE = 'https://api.openverse.org/v1/images/';
let photoBlockedUntil = 0;
export const photoServiceBlocked = () => Date.now() < photoBlockedUntil;
async function findPhoto(queries, used) {
  for (const q of queries) {
    if (photoServiceBlocked()) return null;
    try {
      const url = `${OPENVERSE}?q=${encodeURIComponent(q)}&page_size=15&license=cc0,pdm&source=flickr&mature=false&aspect_ratio=wide&extension=jpg`;
      let r;
      try { r = await fetch(url, { signal: AbortSignal.timeout(15000) }); } catch (e) { photoBlockedUntil = Date.now() + 10 * 60 * 1000; return null; }
      if (r.status === 429) { photoBlockedUntil = Date.now() + 10 * 60 * 1000; return null; }
      if (!r.ok) continue;
      const j = await r.json();
      for (const it of j.results || []) {
        if (used.has(it.id) || !it.url || (it.width && it.width < 640)) continue;
        used.add(it.id);
        const ir = await fetch(it.url, { signal: AbortSignal.timeout(20000) });
        if (!ir.ok) continue;
        const blob = await ir.blob();
        if (!/^image\//.test(blob.type) || blob.size < 20000) continue;
        const slug = q.replace(/[^a-z0-9]+/gi, '-').slice(0, 30);
        return { file: new File([blob], `photo-${slug}.jpg`, { type: blob.type }), credit: `${(it.title || 'Photo').slice(0, 60)} · ${it.creator || 'unknown'} · ${String(it.license || '').toUpperCase()} · Openverse`, query: q };
      }
    } catch (e) { /* offline, blocked or timed out: the caller falls back to a generated scene */ }
  }
  return null;
}

// ---------- real stock footage / photos (Pexels, Pixabay) ----------
// Search words for a scene. Most specific first; the last one is a mood fallback so a scene is never random.
const CONCRETE = /^(mirror|ceiling|window|door|room|bed|bedroom|house|home|street|streets|city|town|village|road|cars?|money|cash|bills|jobs?|office|work|desk|laptop|phone|books?|school|teacher|students?|friends?|family|mother|father|man|woman|boy|girl|child|children|baby|dog|cat|sun|sunrise|sunset|moon|stars?|sky|rain|storm|mountains?|ocean|sea|river|forest|trees?|flowers?|field|buildings?|train|plane|airport|factory|farm|market|shop|restaurant|food|kitchen|hospital|doctor|gym|running|walking|climbing|sleeping|crying|smiling|writing|reading|driving|coffee|clock|watch|rejection|letter|interview)$/;
const MOOD_QUERY = {
  mountains: 'mountain sunrise', ocean: 'ocean waves', forest: 'forest trees', city: 'city street people', desert: 'desert dunes', snow: 'snow winter',
  storm: 'sad man alone window rain', meadow: 'happy people nature', space: 'night sky stars', abstract: 'business success motivation',
};
function footageQueries(mode, kw, tq, text, theme) {
  const words = keywordsOf(text || '', 8);
  const conc = words.filter((w) => CONCRETE.test(w)), rest = words.filter((w) => !CONCRETE.test(w));
  const k0 = (conc[0] || kw[0] || ''), k1 = kw[1] || '';
  let qs;
  if (/^nature/.test(mode)) qs = [`${k0} ${tq}`, tq, 'nature landscape'];
  else if (/^ocean/.test(mode)) qs = [`${k0} ocean`, 'ocean waves', 'underwater sea'];
  else if (/^city/.test(mode)) qs = [`${k0} city`, 'people walking city street', 'city skyline'];
  else if (/^space/.test(mode)) qs = [`${k0} night sky`, 'stars night sky', 'galaxy milky way'];
  else qs = [conc.slice(0, 2).join(' '), conc[0], rest[0], MOOD_QUERY[theme] || tq];
  return [...new Set(qs.map((s) => String(s || '').replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 4);
}

// one real video for a scene (prefers a clip at least as long as the scene); returns { media, v } or null
async function findFootage(queries, need, used, portrait) {
  for (const q of queries) {
    const res = (await searchVideos(q, { portrait })).filter((v) => !used.has(v.id));
    if (!res.length) continue;
    res.sort((a, b) => (b.dur >= need) - (a.dur >= need));
    for (const v of res.slice(0, 3)) {
      used.add(v.id);
      try {
        const file = await downloadFile(v.link, `stock-${v.id.replace(/\W+/g, '-')}.mp4`, 50000);
        const m = await importFile(file);
        if (!m.duration) continue;
        m.credit = v.credit;
        return { media: m, v, q };
      } catch (e) { /* try the next result */ }
    }
  }
  return null;
}

async function findPhotoAny(queries, used, portrait) {
  if (!hasStockKey()) return findPhoto(queries, used);
  for (const q of queries) {
    const res = (await searchPhotos(q, { portrait })).filter((x) => !used.has(x.id));
    for (const ph of res.slice(0, 3)) {
      used.add(ph.id);
      try { return { file: await downloadFile(ph.link, `photo-${ph.id.replace(/\W+/g, '-')}.jpg`), credit: ph.credit, query: q }; } catch (e) { /* next */ }
    }
  }
  return null;
}

// ---------- Wikimedia Commons images (news / editorial, free, no key) ----------
// Extract search phrases from scene text: concrete nouns, multi-word terms, and fallback keywords.
function newsQueries(text, keywords) {
  const phrases = [];
  const words = String(text || '').replace(/[^\p{L}\p{N}'\s-]/gu, ' ').split(/\s+/).filter(Boolean);
  // multi-word phrases (potential proper nouns / names): 2–3 consecutive words ≥4 chars that aren't stop words
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i].length < 3 || STOP.has(words[i].toLowerCase())) continue;
    const two = words[i] + ' ' + words[i + 1];
    if (!STOP.has(words[i + 1].toLowerCase()) && words[i + 1].length >= 3) phrases.push(two);
  }
  const kw = keywords.slice(0, 3).join(' ');
  const out = [...new Set([...phrases.slice(0, 2), kw, keywords[0]].map((s) => String(s || '').trim()).filter(Boolean))];
  return out.slice(0, 5);
}

async function findWikiImage(queries, used) {
  for (const q of queries) {
    const results = (await searchWikimedia(q)).filter((x) => !used.has(x.id));
    for (const ph of results.slice(0, 3)) {
      used.add(ph.id);
      try {
        const file = await downloadFile(ph.link, `wiki-${ph.id.replace(/\W+/g, '-')}.jpg`, 10000);
        return { file, credit: ph.credit, query: q };
      } catch (e) { /* try next */ }
    }
  }
  return null;
}

async function inPool(items, size, fn) {
  let k = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (k < items.length) { const i = k++; await fn(items[i], i); } }));
}

// scene-media modes that never download anything (already fast); Fast mode has nothing to skip for these
const OFFLINE_MODES = new Set(['cinematic', 'stock-video', 'ai-image', 'library']);

export async function autoBuild() {
  const S = state.scenes;
  if (S.busy) return;
  const p = state.project;
  const voice = p.clips.filter((c) => c.track === 'audio');
  if (!voice.length) { toast('Add your voice or music in the Audio tab first. The scenes are built to match it.', 5000); return; }
  const D = voice.reduce((a, c) => Math.max(a, c.start + c.duration), 0);
  // Fast mode: skip real footage/photo/Wikimedia/Google-AI downloads entirely and draw every scene instead.
  const fast = S.fast && !OFFLINE_MODES.has(S.media);
  const effMedia = fast ? 'stock-video' : S.media;
  if (/footage$/.test(effMedia) && !hasStockKey()) {
    setScene({ status: 'Real footage needs a free Pexels (or Pixabay) key. Add it once and every build uses real videos.' });
    openStockKeyDialog();
    return;
  }
  const isNews = /^news/.test(effMedia);
  const newsShort = effMedia === 'news-short';

  setScene({ busy: true, status: 'Listening to the speech…', plan: [] });
  try {
    if (effMedia === 'cinematic') { await buildCinematicScenes(); return; }
    if (effMedia === 'google-ai' && !isGoogleConnected()) {
      setScene({ status: 'Connect your Google account first to use Google AI image generation.' });
      const { openGoogleAiDialog } = await import('./stock.js');
      openGoogleAiDialog();
      return;
    }

    // 1. speech -> timed text (reuse the captions if they already exist)
    let caps = p.captions.filter((c) => c.kind === 'caption');
    if (!caps.length) {
      await generateCaptions();
      caps = state.project.captions.filter((c) => c.kind === 'caption');
    }

    // 2. plan the scenes
    const secPerScene = newsShort ? 2.5 : isNews ? 3.5 : 4.5;
    const auto = Math.max(1, Math.min(60, Math.round(D / secPerScene)));
    const N = S.count > 0 ? Math.min(60, S.count) : auto;
    const plan = planScenes(caps, D, N);
    setScene({ plan, status: `Planned ${plan.length} scenes. Designing them…` });
    if (!fast && S.cloudKeywords) await enhanceKeywordsCloud(plan);

    // 3. a look for every scene
    const mode = effMedia;
    const library = mode === 'library';
    const photos = /^(stock|nature)-image$/.test(mode);
    const footage = /footage$/.test(mode);
    const rr = RATIOS[p.ratio] || [16, 9];
    const portrait = rr[1] > rr[0];
    let prev = null, prev2 = null;
    const looks = plan.map((sc, i) => { const l = pickScene(sc.text + ' ' + sc.keywords.join(' '), mode, i, prev, prev2); prev2 = prev; prev = l.theme; return l; });

    // real photos (online) for the photo modes; any scene without one gets a generated scene
    const got = new Array(plan.length).fill(null);
    let netFail = 0, lastErr = '';
    if (photos) {
      const used = new Set();
      let done = 0;
      await inPool(plan, 3, async (sc, i) => {
        const kw = sc.keywords;
        const tq = THEME_QUERY[looks[i].theme];
        const qs = /nature/.test(mode)
          ? [`${kw[0] || ''} ${tq}`.trim()]
          : [kw.slice(0, 2).join(' ') || tq];
        let ph = null;
        try { ph = await findPhotoAny(hasStockKey() ? [...qs, tq] : qs, used, portrait); } catch (e) { lastErr = e.message; }
        if (ph) { try { const m = await importFile(ph.file); m.credit = ph.credit; got[i] = m; } catch (e) { netFail++; } } else netFail++;
        done++;
        setScene({ status: `Finding photos for the scenes… ${done}/${plan.length}` });
      });
    }

    // News / editorial mode: Wikimedia Commons images (free, no key, great for people & events)
    if (isNews) {
      const used = new Set();
      let done = 0;
      await inPool(plan, 3, async (sc, i) => {
        const qs = newsQueries(sc.text, sc.keywords);
        let ph = null;
        try { ph = await findWikiImage(qs, used); } catch (e) { lastErr = e.message; }
        if (!ph && hasStockKey()) {
          try { ph = await findPhotoAny(sc.keywords.slice(0, 2), used, portrait); } catch (e) { /* fallback failed */ }
        }
        if (ph) { try { const m = await importFile(ph.file); m.credit = ph.credit; got[i] = m; } catch (e) { netFail++; } } else netFail++;
        done++;
        setScene({ status: `Finding images for the scenes… ${done}/${plan.length}` });
      });
    }

    // Google AI mode: generate every scene image with Gemini
    if (mode === 'google-ai') {
      let done = 0;
      for (let i = 0; i < plan.length; i++) {
        setScene({ status: `Generating AI images… ${++done}/${plan.length}` });
        try {
          const prompt = plan[i].keywords.join(', ') + '. ' + (plan[i].text || '').slice(0, 120);
          const file = await generateGoogleAiImage(prompt);
          if (file) { const m = await importFile(file); m.credit = 'AI generated · Google Gemini'; got[i] = m; } else netFail++;
        } catch (e) { lastErr = e.message; netFail++; }
      }
      if (!got.some(Boolean)) {
        setScene({ busy: false, status: 'Error: ' + (lastErr || 'Google AI could not generate any images. Check your key and try again.') });
        return;
      }
    }

    // real stock videos: every scene gets footage that matches what is being said
    const vgot = new Array(plan.length).fill(null);
    if (footage) {
      const used = new Set();
      let done = 0;
      await inPool(plan, 3, async (sc, i) => {
        try {
          vgot[i] = await findFootage(footageQueries(mode, sc.keywords, THEME_QUERY[looks[i].theme], sc.text, looks[i].theme), sc.end - sc.start, used, portrait);
        } catch (e) { lastErr = e.message; }
        done++;
        setScene({ status: `Finding real footage for the scenes… ${done}/${plan.length}` });
      });
      // Wikimedia fallback: scenes without stock footage get a Wikimedia image instead of a generated scene
      const wikiUsed = new Set();
      const missing = plan.map((sc, i) => (vgot[i] ? -1 : i)).filter((i) => i >= 0);
      await inPool(missing, 3, async (i) => {
        try {
          const qs = newsQueries(plan[i].text, plan[i].keywords);
          const ph = await findWikiImage(qs, wikiUsed);
          if (ph) { const m = await importFile(ph.file); m.credit = ph.credit; got[i] = m; }
        } catch (e) { /* wiki fallback failed, will use generated scene */ }
      });
      if (!vgot.some(Boolean) && !got.some(Boolean)) {
        setScene({ busy: false, status: 'Error: ' + (lastErr || 'no footage could be found. Check your internet connection and the key in Settings.') });
        return;
      }
    }

    // my media library
    let pool = [];
    if (library) {
      const all = Object.values(state.media).filter((m) => m.kind === 'image' || m.kind === 'video');
      pool = all.filter((m) => m.kind === 'video').concat(all.filter((m) => m.kind === 'image'));
      if (!pool.length) {
        setScene({ busy: false, status: 'Your Media library has no pictures or videos yet. Add some, or pick another scene source.' });
        return;
      }
    }

    // Google AI fallback: for scenes with no image from any source, generate one with Gemini
    if (isGoogleConnected()) {
      const missing = plan.map((sc, i) => (!got[i] && !vgot[i] && !library) ? i : -1).filter((i) => i >= 0);
      if (missing.length) {
        let done = 0;
        for (const i of missing) {
          setScene({ status: `Generating AI images for missing scenes… ${++done}/${missing.length}` });
          try {
            const prompt = plan[i].keywords.join(', ') + '. ' + (plan[i].text || '').slice(0, 120);
            const file = await generateGoogleAiImage(prompt);
            if (file) { const m = await importFile(file); m.credit = 'AI generated · Google Gemini'; got[i] = m; netFail = Math.max(0, netFail - 1); }
          } catch (e) { lastErr = e.message; }
        }
      }
    }

    // 4. captions choice
    if (!S.captions) mutate((pr) => { pr.captions = pr.captions.filter((c) => c.kind !== 'caption'); });

    // 5. lay the scenes on the video track
    if (p.clips.some((c) => c.track === 'video') && !confirm('Replace the current video track with the new scenes?')) {
      setScene({ busy: false, status: 'Cancelled. Your timeline was not changed.' });
      return;
    }
    let mi = 0, ti = 0;
    const clips = plan.flatMap((sc, i) => {
      const motion = S.motion === 'none' ? null
        : { type: S.motion === 'random' ? MOTIONS[(mi++ * 5) % MOTIONS.length] : S.motion, amt: S.amount };
      const transition = i === 0 || S.transitions === 'off' ? null
        : { type: S.transitions === 'random' ? TRANSITIONS[ti++ % TRANSITIONS.length] : S.transitions, dur: Math.min(0.5, (sc.end - sc.start) / 3) };
      const mk = (start, duration, extra) => {
        const clip = { id: uid(), mediaId: null, track: 'video', start, inPoint: 0, duration, volume: 0, fit: 'cover', scene: sc.keywords.join(' '), ...extra };
        if (motion) clip.motion = motion;
        if (S.filter && S.filter !== 'none') clip.filter = S.filter;
        return clip;
      };
      let out;
      if (vgot[i]) {
        // a stock video shorter than the scene is followed by a second part of it so the scene never has a hole
        const m = vgot[i].media, need = sc.end - sc.start;
        out = [];
        let t = sc.start, k = 0;
        while (t < sc.end - 0.02 && k < 8) {
          const take = Math.min(need - (t - sc.start), Math.max(0.5, m.duration - 0.1));
          out.push(mk(t, take, { mediaId: m.id, inPoint: 0 }));
          t += take; k++;
        }
      } else if (library) out = [mk(sc.start, sc.end - sc.start, { mediaId: pool[i % pool.length].id })];
      else if (got[i]) out = [mk(sc.start, sc.end - sc.start, { mediaId: got[i].id })];
      else out = [mk(sc.start, sc.end - sc.start, { vgen: looks[i] })];
      if (transition) out[0].transition = transition;
      return out;
    });
    checkpoint();
    state.project.clips = state.project.clips.filter((c) => c.track !== 'video').concat(clips);
    state.selection = null;
    emit('project'); emit('selection'); emit('media');
    engine.seek(0);
    const real = got.filter(Boolean).length;
    let note = '';
    if (footage) {
      const nreal = vgot.filter(Boolean).length;
      const wfb = got.filter(Boolean).length;
      note = nreal === plan.length ? ` (${nreal} real stock videos)` : wfb ? ` (${nreal} stock videos + ${wfb} Wikimedia images; ${plan.length - nreal - wfb} generated)` : ` (${nreal} real stock videos; ${plan.length - nreal} scenes found no match${lastErr ? ': ' + lastErr : ''} and show simple animated scenes)`;
    } else if (isNews) {
      note = real === plan.length ? ` (${real} Wikimedia images)` : netFail ? ` (${real} images found, ${netFail} scenes used generated scenes)` : ` (${real} images)`;
    } else if (mode === 'google-ai') {
      note = real === plan.length ? ` (${real} AI-generated images)` : netFail ? ` (${real} AI images, ${netFail} failed)` : ` (${real} AI images)`;
    } else if (photos) note = netFail && !real ? (photoServiceBlocked() ? ' (the free photo service is busy or offline right now, so animated scenes were used — try again in a few minutes)' : ' (no matching photos, so animated scenes were used)') : netFail ? ` (${real} real photos, ${netFail} generated because no photo matched)` : ` (${real} real photos)`;
    if (fast) note = ' (fast mode: generated scenes only)';
    setScene({ busy: false, status: `Done: ${clips.length} scenes built from the speech${note}.` });
    toast(`Built ${clips.length} scenes in sync with the speech.`, 4000);
  } catch (e) {
    setScene({ busy: false, status: 'Error: ' + e.message });
    toast(e.message, 6000);
  }
}

// Cinematic option of the dropdown: the drawn explainer boards of the Cinematic Studio
async function buildCinematicScenes() {
  const S = state.scenes;
  state.cin.style = S.cinStyle || state.cin.style;
  state.cin.captions = S.captions ? (state.project.style.tpl || 'Impact Yellow') : 'none';
  setScene({ status: 'Drawing cinematic scenes…' });
  await buildCinematic();
  const clips = state.project.clips.filter((c) => c.track === 'video' && c.board);
  setScene({ busy: false, status: clips.length ? `Done: ${clips.length} cinematic scenes drawn from the speech.` : (state.cin.status || 'Nothing was built.') });
}
