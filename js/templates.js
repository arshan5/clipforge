// Caption template library: every template is a set of style overrides on top of DEFAULT_STYLE.
// Categories follow the tool's pill row: Pro, Highlight, Trending, Basic, Glow, Word, Monoline, Multiline, Frame, Aesthetic, Glitch.

export const CATEGORIES = ['Pro', 'Highlight', 'Trending', 'Basic', 'Glow', 'Word', 'Monoline', 'Multiline', 'Frame', 'Aesthetic', 'Glitch'];

const t = (cat, name, style) => ({ cat, name, style });
const NEON = (c, f = 'Poppins') => ({ fontFamily: f, fontSize: 70, caseMode: 'upper', color: '#ffffff', activeText: c, strokeW: 0, boxMode: false, shadowColor: c, shadowBlur: 34 });

export const TEMPLATES = [
  // ---- Pro ----
  t('Pro', 'Impact Yellow', { fontFamily: 'Anton', fontSize: 84, bold: false, caseMode: 'upper', activeText: '#ffd400', strokeW: 7, boxMode: false, shadowBlur: 14 }),
  t('Pro', 'Green Pop', { fontFamily: 'Anton', fontSize: 82, bold: false, caseMode: 'upper', activeText: '#22e06b', strokeW: 7, boxMode: false, shadowBlur: 12 }),
  t('Pro', 'Highlight Pill', { fontFamily: 'Montserrat', fontSize: 62, boxActive: '#ffd400', activeText: '#111111', boxOpacity: 0, shadowBlur: 6 }),
  t('Pro', 'Clean Reveal', { fontFamily: 'Inter', fontSize: 60, boxMode: false, idleAlpha: 0, shadowBlur: 18 }),
  t('Pro', 'Neon Word', { fontFamily: 'Poppins', fontSize: 70, caseMode: 'upper', activeText: '#00f5d4', strokeColor: '#6d28d9', strokeW: 5, boxMode: false, shadowColor: '#00f5d4', shadowBlur: 24 }),
  t('Pro', 'Sunset Gradient', { fontFamily: 'Poppins', fontSize: 72, caseMode: 'upper', color: '#ffd166', activeText: '#ffffff', gradTo: '#ff3d81', boxMode: false, shadowBlur: 14 }),
  t('Pro', 'Subtitle Pro', { fontFamily: 'Inter', fontSize: 52, bold: false, boxMode: false, bg: '#000000', bgOpacity: 0.72, wordHighlight: false, pop: false, shadowBlur: 0 }),
  t('Pro', 'Comic Punch', { fontFamily: 'Bangers', fontSize: 88, bold: false, caseMode: 'upper', activeText: '#ffe600', strokeColor: '#1a1a1a', strokeW: 8, boxMode: false, shadowBlur: 10 }),
  t('Pro', 'Minimal Focus', { fontFamily: 'Inter', fontSize: 56, bold: false, boxMode: false, idleAlpha: 0.45, shadowBlur: 12 }),
  t('Pro', 'Keyword Color', { fontFamily: 'Montserrat', fontSize: 66, activeText: '#ff4d6d', strokeW: 4, boxMode: false, shadowBlur: 8 }),
  t('Pro', 'Red Box Bold', { fontFamily: 'Montserrat', fontSize: 70, caseMode: 'upper', boxActive: '#e11d2e', boxOpacity: 0, shadowBlur: 6 }),
  t('Pro', 'Big Stack', { fontFamily: 'Anton', fontSize: 96, bold: false, caseMode: 'upper', activeText: '#ffd400', strokeW: 7, boxMode: false, maxW: 0.62, shadowBlur: 12 }),

  // ---- Highlight ----
  t('Highlight', 'Box Highlight', {}),
  t('Highlight', 'Karaoke Pop', { fontFamily: 'Montserrat', fontSize: 66, boxActive: '#ff3d81', boxOpacity: 0, shadowBlur: 8 }),
  t('Highlight', 'Karaoke Mint', { fontFamily: 'Montserrat', fontSize: 66, boxActive: '#2ee6a6', activeText: '#062b1f', boxOpacity: 0, shadowBlur: 8 }),
  t('Highlight', 'Single Line', { fontFamily: 'Montserrat', fontSize: 62, activeText: '#ffd400', strokeW: 5, boxMode: false, single: true }),
  t('Highlight', 'Sunset Reveal', { fontFamily: 'Poppins', fontSize: 70, caseMode: 'upper', color: '#ffb347', activeText: '#ffffff', gradTo: '#ff3d81', boxMode: false, idleAlpha: 0, shadowBlur: 14 }),
  t('Highlight', 'Ice Highlight', { fontFamily: 'Inter', fontSize: 64, boxActive: '#7dd3fc', activeText: '#0b2a3c', boxOpacity: 0, shadowBlur: 8 }),
  t('Highlight', 'Marker', { fontFamily: 'Permanent Marker', fontSize: 66, bold: false, boxActive: '#fde047', activeText: '#111111', boxOpacity: 0, shadowBlur: 4 }),
  t('Highlight', 'Sweep Gold', { fontFamily: 'Montserrat', fontSize: 66, caseMode: 'upper', activeText: '#fbbf24', boxMode: false, idleAlpha: 0.55, shadowBlur: 14 }),
  t('Highlight', 'Soft Violet', { fontFamily: 'Poppins', fontSize: 64, boxActive: '#8b5cf6', boxOpacity: 0.2, boxIdle: '#ffffff', shadowBlur: 6 }),

  // ---- Trending ----
  t('Trending', 'Hormozi', { fontFamily: 'Montserrat', fontSize: 78, bold: true, caseMode: 'upper', activeText: '#22e06b', strokeW: 8, boxMode: false, maxW: 0.8, shadowBlur: 10 }),
  t('Trending', 'Beast Bold', { fontFamily: 'Anton', fontSize: 96, bold: false, caseMode: 'upper', activeText: '#ffe600', strokeW: 10, boxMode: false, shadowBlur: 16 }),
  t('Trending', 'Podcast Pop', { fontFamily: 'Poppins', fontSize: 60, boxActive: '#6366f1', boxOpacity: 0.1, shadowBlur: 6 }),
  t('Trending', 'Reels Clean', { fontFamily: 'Inter', fontSize: 58, activeText: '#ff7a45', boxMode: false, shadowBlur: 16 }),
  t('Trending', 'Viral Red', { fontFamily: 'Bebas Neue', fontSize: 104, bold: false, caseMode: 'upper', activeText: '#ff2d2d', strokeW: 8, boxMode: false, shadowBlur: 12 }),
  t('Trending', 'Story Time', { fontFamily: 'Poppins', fontSize: 64, italic: true, activeText: '#ffd400', boxMode: false, shadowBlur: 14 }),

  // ---- Basic ----
  t('Basic', 'Classic White', { fontFamily: 'Inter', fontSize: 56, boxMode: false, shadowBlur: 18, wordHighlight: false, pop: false }),
  t('Basic', 'Classic Yellow', { fontFamily: 'Inter', fontSize: 56, color: '#ffd400', strokeW: 3, boxMode: false, shadowBlur: 8, wordHighlight: false, pop: false }),
  t('Basic', 'Black Bar', { fontFamily: 'Inter', fontSize: 54, boxMode: false, bg: '#000000', bgOpacity: 0.72, wordHighlight: false, pop: false, shadowBlur: 0 }),
  t('Basic', 'Outline Only', { fontFamily: 'Montserrat', fontSize: 64, boxMode: false, strokeW: 6, shadowBlur: 0, wordHighlight: false, pop: false }),
  t('Basic', 'Soft Shadow', { fontFamily: 'Poppins', fontSize: 58, boxMode: false, shadowBlur: 28, wordHighlight: false, pop: false }),
  t('Basic', 'Typewriter', { fontFamily: 'Courier New', fontSize: 52, boxMode: false, bg: '#000000', bgOpacity: 0.6, idleAlpha: 0, shadowBlur: 0, pop: false }),

  // ---- Glow ----
  t('Glow', 'Cyan Glow', NEON('#00f5d4')),
  t('Glow', 'Pink Glow', NEON('#ff3d9a')),
  t('Glow', 'Gold Glow', NEON('#ffd700')),
  t('Glow', 'Electric Blue', NEON('#3b82f6')),
  t('Glow', 'Toxic Green', NEON('#a3ff12')),

  // ---- Word (one word at a time) ----
  t('Word', 'One Word Pop', { fontFamily: 'Montserrat', fontSize: 112, caseMode: 'upper', strokeW: 9, boxMode: false, oneWord: true, shadowBlur: 12 }),
  t('Word', 'One Word Yellow', { fontFamily: 'Anton', fontSize: 132, bold: false, caseMode: 'upper', activeText: '#ffd400', strokeW: 9, boxMode: false, oneWord: true, shadowBlur: 14 }),
  t('Word', 'Word Box', { fontFamily: 'Poppins', fontSize: 100, caseMode: 'upper', boxActive: '#ff3d81', boxOpacity: 0, oneWord: true, shadowBlur: 0 }),
  t('Word', 'Word Neon', { ...NEON('#00f5d4'), fontSize: 110, oneWord: true }),
  t('Word', 'Word Impact', { fontFamily: 'Bebas Neue', fontSize: 160, bold: false, caseMode: 'upper', activeText: '#ff6a1a', strokeW: 10, boxMode: false, oneWord: true, shadowBlur: 12 }),

  // ---- Monoline (always one line) ----
  t('Monoline', 'Line White', { fontFamily: 'Inter', fontSize: 58, boxMode: false, single: true, shadowBlur: 16, wordHighlight: false, pop: false }),
  t('Monoline', 'Line Bar', { fontFamily: 'Inter', fontSize: 52, boxMode: false, single: true, bg: '#000000', bgOpacity: 0.72, shadowBlur: 0, wordHighlight: false, pop: false }),
  t('Monoline', 'Line Yellow', { fontFamily: 'Montserrat', fontSize: 60, activeText: '#ffd400', boxMode: false, single: true, strokeW: 4, shadowBlur: 8 }),
  t('Monoline', 'Mono Pill', { fontFamily: 'Poppins', fontSize: 56, single: true, boxActive: '#6366f1', boxOpacity: 0, shadowBlur: 6 }),

  // ---- Multiline (narrow stacked text) ----
  t('Multiline', 'Stack Center', { fontFamily: 'Montserrat', fontSize: 72, caseMode: 'upper', boxMode: false, maxW: 0.5, activeText: '#ffd400', shadowBlur: 12 }),
  t('Multiline', 'Stack Bold', { fontFamily: 'Anton', fontSize: 80, bold: false, caseMode: 'upper', boxMode: false, maxW: 0.42, activeText: '#22e06b', strokeW: 6, shadowBlur: 10 }),
  t('Multiline', 'Stack Outline', { fontFamily: 'Montserrat', fontSize: 70, caseMode: 'upper', boxMode: false, maxW: 0.5, strokeW: 6, wordHighlight: false, pop: false, shadowBlur: 0 }),
  t('Multiline', 'Stack Box', { fontFamily: 'Inter', fontSize: 56, boxMode: false, maxW: 0.5, bg: '#000000', bgOpacity: 0.7, shadowBlur: 0, activeText: '#ffd400' }),

  // ---- Frame (outline around the text block) ----
  t('Frame', 'Frame White', { fontFamily: 'Montserrat', fontSize: 60, caseMode: 'upper', boxMode: false, frame: '#ffffff', frameW: 6, maxW: 0.6, shadowBlur: 0 }),
  t('Frame', 'Frame Yellow', { fontFamily: 'Anton', fontSize: 78, bold: false, caseMode: 'upper', boxMode: false, frame: '#ffd400', frameW: 7, activeText: '#ffd400', maxW: 0.6, shadowBlur: 0 }),
  t('Frame', 'Frame Red', { fontFamily: 'Bebas Neue', fontSize: 96, bold: false, caseMode: 'upper', boxMode: false, frame: '#ff2d2d', frameW: 7, activeText: '#ff2d2d', maxW: 0.6, shadowBlur: 0 }),
  t('Frame', 'Frame Neon', { ...NEON('#00f5d4'), fontSize: 62, frame: '#00f5d4', frameW: 5, maxW: 0.6 }),

  // ---- Aesthetic ----
  t('Aesthetic', 'Soft Serif', { fontFamily: 'Playfair Display', fontSize: 62, bold: false, italic: true, boxMode: false, spacing: 0.03, activeText: '#ffd6a5', shadowBlur: 14 }),
  t('Aesthetic', 'Lowercase Light', { fontFamily: 'Inter', fontSize: 54, bold: false, caseMode: 'lower', boxMode: false, spacing: 0.07, shadowBlur: 10, wordHighlight: false, pop: false }),
  t('Aesthetic', 'Pastel Pink', { fontFamily: 'Poppins', fontSize: 58, bold: false, caseMode: 'lower', boxMode: false, spacing: 0.04, activeText: '#ff9ecd', shadowBlur: 10 }),
  t('Aesthetic', 'Retro Cream', { fontFamily: 'Georgia', fontSize: 60, italic: true, color: '#fff3d6', activeText: '#ffb347', boxMode: false, shadowBlur: 10 }),
  t('Aesthetic', 'Dreamy', { fontFamily: 'Playfair Display', fontSize: 64, bold: false, boxMode: false, activeText: '#c4b5fd', shadowColor: '#c4b5fd', shadowBlur: 26, spacing: 0.02 }),

  // ---- Glitch ----
  t('Glitch', 'Glitch RGB', { fontFamily: 'Montserrat', fontSize: 72, caseMode: 'upper', boxMode: false, glitch: true, shadowBlur: 0 }),
  t('Glitch', 'Glitch Red', { fontFamily: 'Anton', fontSize: 88, bold: false, caseMode: 'upper', activeText: '#ff2d4a', boxMode: false, glitch: true, shadowBlur: 0 }),
  t('Glitch', 'Cyber Glitch', { fontFamily: 'Poppins', fontSize: 68, caseMode: 'upper', activeText: '#00f5d4', boxMode: false, glitch: true, shadowColor: '#00f5d4', shadowBlur: 18 }),
  t('Glitch', 'VHS', { fontFamily: 'Courier New', fontSize: 56, caseMode: 'upper', boxMode: false, glitch: true, bg: '#000000', bgOpacity: 0.45, shadowBlur: 0 }),
];

export const TEMPLATE_BY_NAME = Object.fromEntries(TEMPLATES.map((x) => [x.name, x]));
export const DEFAULT_TEMPLATE = 'Impact Yellow';
export const templatesIn = (cat) => TEMPLATES.filter((x) => x.cat === cat);
export const fontsUsed = () => [...new Set(TEMPLATES.map((x) => x.style.fontFamily).filter(Boolean))];
