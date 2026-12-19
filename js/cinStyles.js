// Cinematic Studio board styles: colours, fonts and background of each look.
// bg: 'solid' | 'grad' | 'grid' | 'lines' | 'sunburst' | 'chalk' | 'vignette' | 'waves'
const S = (id, name, emoji, o) => ({ id, name, emoji, weight: 700, ...o });

export const CIN_STYLES = [
  S('whiteboard', 'Whiteboard Explainer', '✏️', { bg: 'solid', c1: '#f8f6f0', ink: '#23232b', accent: '#e5532a', accent2: '#2563eb', font: 'Caveat', paper: true }),
  S('chalkboard', 'Chalkboard Lesson', '🍎', { bg: 'chalk', c1: '#1f3b2f', c2: '#2c5240', ink: '#f1f1e6', accent: '#ffd166', accent2: '#7dd3fc', font: 'Caveat' }),
  S('glassboard', 'Glassboard Lecture', '🔷', { bg: 'grad', c1: '#0b1220', c2: '#1e2b45', ink: '#e2e8f0', accent: '#38bdf8', accent2: '#f472b6', font: 'Caveat', glow: true }),
  S('motion', 'Motion Explainer', '🎯', { bg: 'grad', c1: '#0b1020', c2: '#252a6b', ink: '#ffffff', accent: '#fbbf24', accent2: '#22d3ee', font: 'Poppins' }),
  S('notebook', 'Notebook Sketch', '📓', { bg: 'lines', c1: '#fbf7ea', ink: '#2b3a67', accent: '#d9480f', accent2: '#2f9e44', font: 'Caveat' }),
  S('blueprint', 'Blueprint', '📐', { bg: 'grid', c1: '#12306b', c2: '#2c55a8', ink: '#dbeafe', accent: '#fde047', accent2: '#7dd3fc', font: 'Courier New' }),
  S('neon', 'Neon Glow', '💡', { bg: 'grad', c1: '#07040f', c2: '#1a0b2e', ink: '#ffffff', accent: '#ff2bd6', accent2: '#00f0ff', font: 'Poppins', glow: true, upper: true }),
  S('comic', 'Comic Pop', '💥', { bg: 'sunburst', c1: '#ffd43b', c2: '#ffe066', ink: '#111111', accent: '#e03131', accent2: '#1971c2', font: 'Bangers', weight: 400 }),
  S('paper', 'Paper Cutout', '✂️', { bg: 'waves', c1: '#eadfc8', c2: '#d6c6a3', ink: '#3b2f2f', accent: '#d9480f', accent2: '#2b8a3e', font: 'Playfair Display' }),
  S('sunset', 'Sunset Calm', '🌅', { bg: 'grad', c1: '#ffb26b', c2: '#2d1b4e', ink: '#fff4e6', accent: '#ffd166', accent2: '#ff6b9d', font: 'Montserrat' }),
  S('documentary', 'Cinematic Documentary', '🎞️', { bg: 'vignette', c1: '#1a1410', c2: '#050403', ink: '#f3e9d2', accent: '#c9a227', accent2: '#e07a3f', font: 'Cinzel' }),
  S('history', 'History · Archival', '📜', { bg: 'vignette', c1: '#4a3a22', c2: '#1b130a', ink: '#ead9b5', accent: '#d08c32', accent2: '#a33b2b', font: 'Special Elite', weight: 400 }),
  S('crime', 'True Crime', '🕵️', { bg: 'vignette', c1: '#1a0a0c', c2: '#030304', ink: '#f5f5f5', accent: '#d00000', accent2: '#ffb703', font: 'Oswald', upper: true }),
  S('news', 'News Explainer', '📰', { bg: 'grid', c1: '#0a1a3a', c2: '#17306b', ink: '#ffffff', accent: '#ffc400', accent2: '#ff3b30', font: 'Oswald', upper: true }),
  S('science', 'Science & Tech', '🧪', { bg: 'grid', c1: '#06202a', c2: '#0e4452', ink: '#e0fbfc', accent: '#3ddc97', accent2: '#4cc9f0', font: 'Montserrat', glow: true }),
  S('nature', 'Nature & Travel', '🌿', { bg: 'grad', c1: '#0c2a1a', c2: '#2d6a4f', ink: '#f1faee', accent: '#ffb703', accent2: '#90e0ef', font: 'Playfair Display' }),
  S('kinetic', 'Kinetic Typography', '🔠', { bg: 'solid', c1: '#000000', ink: '#ffffff', accent: '#ffe600', accent2: '#ff2d55', font: 'Anton', weight: 400, upper: true }),
  S('minimal', 'Minimal Modern', '◻️', { bg: 'solid', c1: '#f1f3f5', ink: '#212529', accent: '#4263eb', accent2: '#f03e3e', font: 'Inter' }),
  S('story', 'Storytelling · Inspire', '🔥', { bg: 'grad', c1: '#1a0f0a', c2: '#4a2410', ink: '#ffe8d6', accent: '#ff9f1c', accent2: '#e63946', font: 'Playfair Display', italic: true }),
  S('business', 'Business & Finance', '📈', { bg: 'grad', c1: '#0b132b', c2: '#1c2541', ink: '#e5e7eb', accent: '#3a86ff', accent2: '#06d6a0', font: 'Montserrat' }),
];

export const CIN_FONTS = ['Caveat', 'Inter', 'Poppins', 'Montserrat', 'Oswald', 'Cinzel', 'Anton', 'Playfair Display', 'Bangers', 'Special Elite', 'Courier New'];

export function customStyle(c) {
  return { id: 'custom', name: 'Your own style', emoji: '🎨', weight: 700, bg: 'solid', c1: c.bg, ink: c.ink, accent: c.accent, accent2: c.accent2 || c.accent, font: c.font };
}
export const DEFAULT_CUSTOM = { bg: '#fff7e6', ink: '#2b2b3a', accent: '#ef4444', accent2: '#3b82f6', font: 'Caveat' };

export const styleById = (id, custom) => (id === 'custom' ? customStyle(custom || DEFAULT_CUSTOM) : CIN_STYLES.find((s) => s.id === id) || CIN_STYLES[0]);

// the part of a style that is saved inside each board clip
export const styleSnapshot = (s) => ({ ...s });

// ---- colour helpers ----
export function shiftHue(hex, deg) {
  if (!deg) return hex;
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  let r = parseInt(m[1], 16) / 255, g = parseInt(m[2], 16) / 255, b = parseInt(m[3], 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let hh = 0;
  const l = (mx + mn) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) {
    if (mx === r) hh = ((g - b) / d) % 6; else if (mx === g) hh = (b - r) / d + 2; else hh = (r - g) / d + 4;
    hh *= 60;
  }
  hh = (hh + deg + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), mm = l - c / 2;
  const [rr, gg, bb] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v) => Math.round((v + mm) * 255).toString(16).padStart(2, '0');
  return '#' + to(rr) + to(gg) + to(bb);
}

// is this colour light? (to pick readable text on top)
export function isLight(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '#000000');
  if (!m) return false;
  return (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) > 150;
}

