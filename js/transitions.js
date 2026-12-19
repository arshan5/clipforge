// Transitions between two touching video / image clips. The transition belongs to the clip that comes AFTER the boundary.
import { state, emit, checkpoint, getClip } from './store.js';
import { toast } from './util.js';
import { engine } from './engine.js';

export const TRANSITIONS = [
  { id: 'dissolve', name: 'Dissolve' },
  { id: 'fade', name: 'Fade' },
  { id: 'slide', name: 'Slide' },
  { id: 'slideUp', name: 'Slide Up' },
  { id: 'slideDown', name: 'Slide Down' },
  { id: 'push', name: 'Push' },
  { id: 'wipeLeft', name: 'Wipe Left' },
  { id: 'wipeRight', name: 'Wipe Right' },
  { id: 'wipeUp', name: 'Wipe Up' },
  { id: 'wipeDown', name: 'Wipe Down' },
  { id: 'zoom', name: 'Zoom' },
  { id: 'spin', name: 'Spin' },
];

// toggles: dropping the same transition again removes it
export function applyTransition(nextClipId, type) {
  const c = getClip(nextClipId);
  if (!c) return false;
  checkpoint();
  if (c.transition && c.transition.type === type) { delete c.transition; toast('Transition removed.'); }
  else { c.transition = { type, dur: 0.5 }; toast(`${TRANSITIONS.find((x) => x.id === type).name} added between the clips.`); }
  emit('project');
  return true;
}

// the clip that starts at the boundary closest to time t (within tol seconds), or null
export function boundaryNear(t, tol = 0.5) {
  const vids = state.project.clips.filter((c) => c.track === 'video').sort((a, b) => a.start - b.start);
  let best = null, bd = tol;
  for (const a of vids) {
    const end = a.start + a.duration;
    const b = vids.find((x) => x !== a && Math.abs(x.start - end) < 0.06);
    if (!b) continue;
    const d = Math.abs(end - t);
    if (d <= bd) { bd = d; best = b; }
  }
  return best;
}

// click on a tile: use the boundary under the playhead, or the selected clip's start boundary
export function applyAtPlayhead(type) {
  let next = boundaryNear(engine.time);
  const sel = state.selection && state.selection.type === 'clip' ? getClip(state.selection.id) : null;
  if (!next && sel && sel.track === 'video') {
    const vids = state.project.clips.filter((c) => c.track === 'video');
    if (vids.some((x) => x !== sel && Math.abs(x.start + x.duration - sel.start) < 0.06)) next = sel;
  }
  if (!next) { toast('Park the playhead on a boundary between two clips (or drag a transition onto the ⇥ circle between them).', 4500); return false; }
  return applyTransition(next.id, type);
}
