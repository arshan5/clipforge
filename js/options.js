// Option lists shared by several panels (Captions, AI Scenes).

// Whisper language names (lower case, as the model expects). The model is multilingual.
const LANGUAGES = ['English', 'Chinese', 'Spanish', 'Hindi', 'Arabic', 'Portuguese', 'French', 'German', 'Japanese', 'Korean', 'Russian',
  'Italian', 'Indonesian', 'Turkish', 'Vietnamese', 'Thai', 'Dutch', 'Polish', 'Urdu', 'Bengali', 'Persian', 'Ukrainian', 'Swedish',
  'Greek', 'Czech', 'Romanian', 'Hungarian', 'Danish', 'Finnish', 'Norwegian', 'Hebrew', 'Tamil', 'Malay', 'Tagalog'];
export const LANG_ITEMS = [{ value: 'auto', label: 'Auto detect' }, ...LANGUAGES.map((l) => ({ value: l.toLowerCase(), label: l }))];

// AI Scenes
export const SCENE_MEDIA = [
  { header: 'Real stock videos (Pexels / Pixabay — monetisation safe)' },
  { value: 'footage', label: '🎬 Relevant footage (matches your words)' },
  { value: 'nature-footage', label: '🌿 Nature footage' },
  { value: 'ocean-footage', label: '🌊 Ocean & water footage' },
  { value: 'city-footage', label: '🏙️ City & people footage' },
  { value: 'space-footage', label: '🌌 Night sky & space footage' },
  { header: 'News & Editorial (Wikimedia — free, no key needed)' },
  { value: 'news', label: '📰 News / editorial (people, events, places)' },
  { value: 'news-short', label: '📰 News fast-cut (≤3 s clips, copyright safe)' },
  { header: 'Real stock photos' },
  { value: 'stock-image', label: '🖼️ Relevant photos' },
  { value: 'nature-image', label: '🏞️ Nature photos' },
  { header: 'Drawn by ClipForge (works offline)' },
  { value: 'cinematic', label: '🎞️ Cinematic (drawn explainer)' },
  { value: 'stock-video', label: '🎨 Simple animated scenes' },
  { value: 'ai-image', label: '✨ Abstract art' },
  { header: 'AI generated (Google AI — needs free key)' },
  { value: 'google-ai', label: '🤖 Google AI generated images' },
  { header: 'Your own files' },
  { value: 'library', label: '📁 My media library' },
];
export const SCENE_TRANSITIONS = [
  { value: 'off', label: 'Off' },
  { value: 'dissolve', label: 'Dissolve' },
  { value: 'fade', label: 'Fade to black' },
  { value: 'slide', label: 'Slide' },
  { value: 'random', label: 'Random mix' },
];
// value = key in FILTERS (engine.js)
export const SCENE_FILTERS = [
  { value: 'none', label: 'Off (no color grade)' },
  { value: 'mono', label: 'B&W' },
  { value: 'vintage', label: 'Vintage' },
  { value: 'warm', label: 'Warm' },
  { value: 'cool', label: 'Cool' },
  { value: 'vivid', label: 'Vivid' },
  { value: 'fade', label: 'Fade' },
  { value: 'dreamy', label: 'Dreamy' },
  { value: 'noir', label: 'Noir' },
  { value: 'cyber', label: 'Cyber' },
  { value: 'sunrise', label: 'Sunrise' },
  { value: 'arctic', label: 'Arctic' },
];
export const SCENE_MOTIONS = [
  { value: 'none', label: 'None' },
  { value: 'zoomIn', label: 'Zoom in' },
  { value: 'zoomOut', label: 'Zoom out' },
  { value: 'panLeft', label: 'Pan left' },
  { value: 'panRight', label: 'Pan right' },
  { value: 'panUp', label: 'Pan up' },
  { value: 'panDown', label: 'Pan down' },
  { value: 'random', label: 'Random mix' },
];
