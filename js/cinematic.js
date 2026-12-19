// Cinematic Studio: turns the voice-over into animated board scenes.
// speech -> sentences ("beats") -> one visual per beat (icon, number, chart, steps, compare, cycle, mind map) -> boards on the timeline.
import { state, emit, mutate, checkpoint, applyPreset } from './store.js';
import { generateCaptions, groupWords } from './transcribe.js';
import { engine } from './engine.js';
import { styleById, styleSnapshot } from './cinStyles.js';
import { STOP } from './scenes.js';
import { toast, uid } from './util.js';

function setCin(patch) {
  Object.assign(state.cin, patch);
  emit('cin-status');
}

// ---------- language helpers ----------
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
const clean = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}'-]/gu, '');

const EMOJI = [
  [/^(sad|sadness|lonely|alone|cry|crying|tears|pain|painful|hurt|struggle|struggled|struggling|depressed|depression|hopeless|despair|grief|suffer|suffering|meaningless|empty|sorrow)$/, '😔'],
  [/^(dream|dreams|dreamer|hope|hopes|wish|wishes|imagine|imagination|future|vision|believe|believed)$/, '💭'],
  [/^(sunrise|sunset|morning|dawn|daybreak)$/, '🌅'],
  [/^(night|nights|sleep|sleeping|bed|midnight|moonlight)$/, '🌙'],
  [/^(room|ceiling|bedroom|window)$/, '🛏️'],
  [/^(job|jobs|career|interview|hired|resume|employee|employer|boss)$/, '💼'],
  [/^(reject|rejected|rejection|rejections|denied|refused|failed|loser)$/, '❌'],
  [/^(bill|bills|debt|debts|expensive|poor|broke|rent|loan|loans)$/, '💸'],
  [/^(town|village|neighborhood|neighbourhood|street|streets|hometown)$/, '🏘️'],
  [/^(opportunity|opportunities|chance|chances|door|doors)$/, '🚪'],
  [/^(change|changes|changed|changing|transform|transformation|transformed|improve|better)$/, '🔄'],
  [/^(luck|lucky|fortune|born)$/, '🍀'],
  [/^(mirror|reflection|face|himself|herself)$/, '👤'],
  [/^(idea|ideas|think|thinking|brain|smart|clever|creative|creativity|mind|knowledge)$/, '💡'],
  [/^(money|cash|price|prices|cost|costs|pay|paid|dollar|dollars|profit|profits|rich|wealth|income|salary|invest|investing|budget|finance)$/, '💰'],
  [/^(time|clock|hour|hours|minute|minutes|fast|quick|quickly|speed|deadline|schedule|late)$/, '⏰'],
  [/^(world|global|globally|country|countries|earth|international|planet|travel|trip|journey)$/, '🌍'],
  [/^(people|team|person|user|users|customer|customers|community|friends|family|audience|everyone|crowd|human|humans|society)$/, '👥'],
  [/^(love|heart|care|passion|health|healthy|feel|feeling|emotion)$/, '❤️'],
  [/^(code|coding|computer|software|tech|technology|website|app|apps|digital|internet|online|browser|program|programming|developer|data)$/, '💻'],
  [/^(phone|mobile|smartphone|call|calls)$/, '📱'],
  [/^(video|videos|film|movie|movies|camera|youtube|edit|editor|editing|clip|clips|footage|record|recording|stream)$/, '🎬'],
  [/^(music|song|songs|audio|voice|sound|speech|speak|speaking|talk|talking|podcast|listen|microphone)$/, '🎙️'],
  [/^(book|books|learn|learning|study|school|teach|teacher|lesson|education|student|students|course|university|read|reading)$/, '📚'],
  [/^(goal|goals|target|targets|achieve|win|winning|success|successful|result|results|aim|mission)$/, '🎯'],
  [/^(rocket|launch|start|starting|begin|begins|startup|boost|startups|grow|growth)$/, '🚀'],
  [/^(star|stars|best|top|quality|great|amazing|excellent|favorite|premium)$/, '⭐'],
  [/^(secure|safe|safety|lock|locked|privacy|private|protect|protection|security|password)$/, '🔒'],
  [/^(search|find|finding|discover|look|looking|explore|research)$/, '🔍'],
  [/^(chat|message|messages|email|mail|text|texting|contact|conversation)$/, '✉️'],
  [/^(house|home|building|office|city|property|real)$/, '🏠'],
  [/^(car|cars|drive|driving|vehicle|road|transport|traffic)$/, '🚗'],
  [/^(food|eat|eating|cook|cooking|meal|restaurant|kitchen|recipe|hungry)$/, '🍽️'],
  [/^(sun|sunny|energy|power|solar|electric|electricity|light)$/, '☀️'],
  [/^(water|ocean|sea|rain|river|swim|wave|waves)$/, '💧'],
  [/^(tree|trees|nature|forest|green|plant|plants|garden|environment|animals|animal|wildlife)$/, '🌳'],
  [/^(fire|hot|burn|burning|heat|danger)$/, '🔥'],
  [/^(warning|problem|problems|risk|risks|crime|issue|issues|mistake|mistakes|wrong|fail|failure|threat)$/, '⚠️'],
  [/^(question|questions|why|how|what|wonder|mystery|unknown|answer)$/, '❓'],
  [/^(check|yes|correct|done|complete|simple|easy|easily|solved|solution|solutions|works|work)$/, '✅'],
  [/^(settings|gear|automatic|automatically|engine|tool|tools|machine|build|building|system|systems|process|processes)$/, '⚙️'],
  [/^(caption|captions|subtitle|subtitles|write|writing|words|word|language|languages|translate)$/, '💬'],
  [/^(gift|free|offer|offers|deal|discount|sale|bonus)$/, '🎁'],
  [/^(news|report|article|press|media|journalist|headline)$/, '📰'],
  [/^(history|historic|ancient|past|century|centuries|war|empire|old|years)$/, '🏛️'],
  [/^(law|court|justice|legal|police|judge|rules|rule|government)$/, '⚖️'],
  [/^(science|lab|experiment|research|scientist|scientists|atom|chemistry|physics|biology|discovery)$/, '🔬'],
  [/^(space|galaxy|universe|moon|star|astronaut|mars)$/, '🌌'],
  [/^(weather|cloud|clouds|storm|climate)$/, '☁️'],
  [/^(key|secret|secrets|unlock|access)$/, '🔑'],
  [/^(magic|artificial|intelligence|intelligent|robot|robots|machine)$/, '🤖'],
  [/^(creative|art|design|designer|draw|drawing|paint|color|colors|style)$/, '🎨'],
  [/^(business|company|companies|brand|market|marketing|sales|revenue|customer|startup|work|job|career)$/, '📈'],
  [/^(medical|doctor|hospital|medicine|disease|virus|patient)$/, '🩺'],
  [/^(sport|sports|game|games|play|playing|team|football|soccer|cricket|fitness|exercise|gym)$/, '🏆'],
];
const POOL = ['💡', '⭐', '🎯', '🔑', '🧩', '📌', '🌟', '🚀', '🧭', '🎨', '🔔', '✨'];

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

function emojiFor(words, fallbackKey = '') {
  for (const w of words) for (const [re, e] of EMOJI) if (re.test(w)) return e;
  return POOL[hash(fallbackKey || words.join(' ')) % POOL.length];
}

function keywordList(text, max = 4) {
  const toks = String(text).split(/\s+/).filter(Boolean);
  const scored = [];
  toks.forEach((raw, i) => {
    const w = clean(raw);
    if (w.length < 4 || STOP.has(w) || /^\d+$/.test(w)) return;
    let s = w.length + (i > 0 && /^[A-Z]/.test(raw) ? 4 : 0) + (i === toks.length - 1 ? 1 : 0);
    scored.push({ w, i, s });
  });
  const seen = new Set();
  const uniq = scored.filter((x) => (seen.has(x.w) ? false : seen.add(x.w)));
  return uniq.sort((a, b) => b.s - a.s).slice(0, max).sort((a, b) => a.i - b.i).map((x) => x.w);
}

const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
const MULT = { thousand: 1e3, million: 1e6, billion: 1e9 };

function findNumber(text, kws) {
  const m = /([$€£]?)(\d[\d,]*(?:\.\d+)?)\s*(%|percent|k\b|m\b|million|billion|thousand|x\b|hours?|minutes?|seconds?|days?|weeks?|months?|years?)?/i.exec(text);
  if (m) {
    const raw = m[2].replace(/,/g, '');
    let value = parseFloat(raw);
    if (!isFinite(value)) return null;
    const unit = (m[3] || '').toLowerCase();
    const plain = !m[1] && !unit && /^(1[5-9]|20)\d\d$/.test(raw);
    let suffix = '';
    if (unit === '%' || unit === 'percent') suffix = '%';
    else if (unit === 'k') suffix = 'K';
    else if (unit === 'm') suffix = 'M';
    else if (unit === 'x') suffix = '×';
    else if (unit) suffix = ' ' + unit;
    return { value, prefix: m[1] || '', suffix, decimals: raw.includes('.') ? raw.split('.')[1].length : 0, plain, label: kws.find((k) => k !== unit) || '' };
  }
  const toks = text.toLowerCase().replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!(t in NUMW) || NUMW[t] < 3) continue;
    let v = NUMW[t], j = i + 1;
    if (j < toks.length && toks[j] in NUMW && NUMW[toks[j]] < 10 && NUMW[t] >= 20) { v += NUMW[toks[j]]; j++; }
    let suffix = '';
    if (toks[j] === 'hundred') { v *= 100; j++; }
    if (toks[j] in MULT) { suffix = ' ' + toks[j]; v *= 1; if (v < 1e3) { /* "three million" -> 3 million */ } j++; }
    if (toks[j] === 'percent') suffix = '%';
    return { value: v, prefix: '', suffix, decimals: 0, plain: false, label: kws[0] || '' };
  }
  return null;
}

const has = (words, re) => words.some((w) => re.test(w));
const CHART_UP = /^(grow|growth|growing|grew|increase|increased|increasing|rise|rose|rising|sales|revenue|profit|profits|market|trend|trends|doubled|tripled|surge|boost|improve|improved|improving|results|stats|statistics|data|analytics|performance|scale)$/;
const CHART_DOWN = /^(decline|declined|decrease|decreased|drop|dropped|fall|fell|falling|lower|loss|losses|lost|cut|reduce|reduced|shrink)$/;
const COMPARE = /^(versus|vs|instead|better|worse|difference|different|compared|compare|unlike|rather|whereas|pros|cons|between|either)$/;
const CYCLE = /^(cycle|loop|repeat|repeats|repeating|again|daily|routine|process|rhythm|circle|regularly|continuous|continuously|constantly|every|over)$/;
const STEPS = /^(first|firstly|second|secondly|third|then|next|finally|step|steps|stage|stages|before|after|afterwards|begin|follow|simply|just)$/;

function chooseVisual(text, words, kws, i, prevKind) {
  const num = findNumber(text, kws);
  if (num) return { kind: 'number', data: num };
  if (has(words, CHART_UP) || has(words, CHART_DOWN)) {
    const down = has(words, CHART_DOWN) && !has(words, CHART_UP);
    const seed = hash(text);
    const base = down ? [0.95, 0.75, 0.55, 0.3] : [0.28, 0.5, 0.72, 0.95];
    const vals = base.map((v, k) => Math.max(0.12, Math.min(1, v + (((seed >> (k * 3)) & 7) - 3) * 0.015)));
    return { kind: 'chart', data: { vals, tag: down ? '▼' : '▲ ' + (kws[0] ? cap(kws[0]) : '') } };
  }
  if (has(words, COMPARE) && kws.length >= 2) return { kind: 'compare', data: { a: cap(kws[0]), b: cap(kws[kws.length - 1]) } };
  if (has(words, CYCLE) && kws.length >= 2) return { kind: 'cycle', data: { labels: kws.slice(0, 4).map(cap) } };
  if (has(words, STEPS) && kws.length >= 2) return { kind: 'steps', data: { labels: kws.slice(0, 3).map(cap) } };
  if (kws.length >= 3 && prevKind !== 'mindmap' && (prevKind === 'icon' || i % 3 === 2)) return { kind: 'mindmap', data: { center: emojiFor(words, text), nodes: kws.slice(0, 4).map(cap) } };
  return { kind: 'icon', data: { emoji: emojiFor(kws.length ? kws : words, text) } };
}

function shortLine(text, max = 62) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(' ') > 20 ? cut.lastIndexOf(' ') : max).replace(/[,;:]$/, '') + '…';
}

// ---------- speech -> beats ----------
function wordsOf(caps) {
  const out = [];
  for (const c of caps) {
    if (c.words && c.words.length) out.push(...c.words);
    else {
      const ws = String(c.text).split(/\s+/).filter(Boolean);
      ws.forEach((t, i) => out.push({ text: t, start: c.start + ((c.end - c.start) * i) / ws.length, end: c.start + ((c.end - c.start) * (i + 1)) / ws.length }));
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export function sentencesFromWords(words) {
  const sents = [];
  let cur = [];
  const flush = () => { if (cur.length) { sents.push(cur); cur = []; } };
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    const endsSentence = /[.!?…。]$/.test(w.text);
    if (endsSentence || (next && next.start - w.end > 0.9) || cur.length >= 22 || (cur.length > 3 && w.end - cur[0].start > 7)) flush();
  });
  flush();
  // very short fragments join the sentence after them
  const merged = [];
  for (let i = 0; i < sents.length; i++) {
    if (sents[i].length < 3 && sents[i + 1]) { sents[i + 1] = sents[i].concat(sents[i + 1]); continue; }
    merged.push(sents[i]);
  }
  return merged.map((ws) => ({ start: ws[0].start, end: ws[ws.length - 1].end, text: ws.map((x) => x.text).join(' ') }));
}

export function planBeats(words, D) {
  const sents = sentencesFromWords(words);
  let prevKind = '';
  const beats = sents.map((s, i) => {
    const tokens = s.text.split(/\s+/).map(clean).filter(Boolean);
    const kws = keywordList(s.text, 4);
    const v = i === 0 ? { kind: 'icon', data: { emoji: emojiFor(kws.length ? kws : tokens, s.text) } } : chooseVisual(s.text, tokens, kws, i, prevKind);
    prevKind = v.kind;
    const phrase = (kws.slice(0, 3).map(cap).join(' ') || cap(tokens.find((t) => t.length > 2) || 'Idea'));
    return { start: s.start, end: s.end, text: s.text, phrase: phrase.length > 26 ? kws.slice(0, 2).map(cap).join(' ') : phrase, line: shortLine(s.text), emoji: emojiFor(kws.length ? kws : tokens, s.text), kind: v.kind, data: v.data };
  });
  for (let i = 0; i < beats.length; i++) beats[i].end = beats[i + 1] ? beats[i + 1].start : D;
  return beats;
}

function groupBeats(beats, mode) {
  const size = mode === 'lecture' ? 4 : 2;
  const groups = [];
  for (let i = 0; i < beats.length; i += size) groups.push(beats.slice(i, i + size));
  if (groups.length > 1 && groups[groups.length - 1].length === 1) groups[groups.length - 2].push(...groups.pop());
  return groups;
}

export async function buildCinematic() {
  const S = state.cin;
  if (S.busy) return;
  const p = state.project;
  const voice = p.clips.filter((c) => c.track === 'audio');
  if (!voice.length) { toast('Add your voice-over in the Audio tab first. Cinematic scenes are drawn from the speech.', 5500); return; }
  const D = voice.reduce((a, c) => Math.max(a, c.start + c.duration), 0);

  setCin({ busy: true, status: 'Listening to the voice-over…', plan: [] });
  try {
    // 1. speech -> timed words (reuse what we already have unless asked to transcribe again)
    let caps = state.project.captions.filter((c) => c.kind === 'caption');
    let words = null;
    if (!S.retranscribe) words = caps.length ? wordsOf(caps) : (state.project.transcript && state.project.transcript.length ? state.project.transcript : null);
    if (!words) {
      await generateCaptions();
      caps = state.project.captions.filter((c) => c.kind === 'caption');
      words = wordsOf(caps);
    }
    if (!words.length) throw new Error('No speech was found in the audio.');
    state.project.transcript = words.map((w) => ({ text: w.text, start: w.start, end: w.end }));

    // 2. beats + a visual for each
    setCin({ status: 'Choosing what to draw for every sentence…' });
    const beats = planBeats(words, D);
    setCin({ plan: beats.map((b) => ({ kind: b.kind, phrase: b.phrase, start: b.start })) });

    // 3. look
    const base = styleById(S.style, S.custom);
    const seed = hash(beats.map((b) => b.text).join('|'));
    const hue = S.look === 'exact' ? 0 : S.look === 'surprise' ? Math.round((Math.random() * 2 - 1) * 150) : ((seed % 7) - 3) * 18;

    // 4. boards on the timeline
    const existing = state.project.clips.filter((c) => c.track === 'video');
    const generated = existing.filter((c) => c.board || c.scene);
    if ((existing.length > generated.length || (!S.replace && existing.length)) && !confirm('Replace the current video track with the cinematic scenes?')) {
      setCin({ busy: false, status: 'Cancelled. Your timeline was not changed.' });
      return;
    }
    const groups = groupBeats(beats, S.mode);
    const clips = groups.map((g, gi) => {
      const start = gi === 0 ? 0 : g[0].start;
      const end = groups[gi + 1] ? groups[gi + 1][0].start : D;
      const gtext = g.map((b) => b.text).join(' ');
      const heading = S.mode === 'lecture' ? (keywordList(gtext, 2).map(cap).join(' · ') || g[0].phrase) : '';
      const board = {
        st: styleSnapshot(base), mode: S.mode, hue, explain: S.explain === 'sentence', dur: end - start, heading,
        beats: g.map((b) => ({ ...b, start: b.start - start, end: b.end - start })),
      };
      const clip = { id: uid(), mediaId: null, track: 'video', start, inPoint: 0, duration: Math.max(0.5, end - start), volume: 0, fit: 'cover', board, gen: 'cinematic' };
      if (gi > 0) clip.transition = { type: 'dissolve', dur: 0.4 };
      return clip;
    });

    // 5. captions option
    checkpoint();
    if (S.captions === 'none') state.project.captions = state.project.captions.filter((c) => c.kind !== 'caption');
    else {
      // captions wanted: rebuild them from the words if they were removed by an earlier build
      if (!state.project.captions.some((c) => c.kind === 'caption')) {
        const chunks = words.map((w) => ({ text: w.text, timestamp: [w.start, w.end] }));
        state.project.captions.push(...groupWords(chunks, 0, state.cap.wordsPerLine));
      }
      applyPreset(S.captions);
    }
    state.project.clips = state.project.clips.filter((c) => c.track !== 'video').concat(clips);
    state.selection = null;
    emit('project'); emit('selection'); emit('media');
    engine.seek(0);
    const note = /stock/.test(S.footage) ? ' Stock footage connects with the backend, so this build uses graphics only.' : '';
    setCin({ busy: false, status: `Done: ${beats.length} sentences drawn on ${clips.length} boards.${note}` });
    toast(`Built ${clips.length} cinematic boards from your voice-over.`, 4500);
  } catch (e) {
    setCin({ busy: false, status: 'Error: ' + e.message });
    toast(e.message, 6000);
  }
}

