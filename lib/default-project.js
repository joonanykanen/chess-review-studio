/** Project schema defaults, shared by the server and the demo builder. */

export function createDefaultProject(name = 'Untitled review') {
  const now = new Date().toISOString();
  return {
    version: 1,
    id: '',
    name,
    notes: '',
    video: null,
    players: {
      white: { name: 'White', label: 'White', avatar: null },
      black: { name: 'Black', label: 'Black', avatar: null },
    },
    hud: { show: true, evalStart: 0, evalAnimation: 1.1, plates: false },
    videoDim: 0,
    typing: { enabled: true, rate: 30, delay: 0.6 },
    freeze: { enabled: true, duration: 1.2 },
    annotations: { fadeIn: 0.25, fadeOut: 0.25 },
    audio: {
      sourceGain: 1,
      keyboard: { enabled: true, gain: 0.6, mode: 'typing' },
      moveSounds: { enabled: true, gain: 0.7 },
    },
    review: {
      show: true,
      at: null,
      title: 'Game Review',
      footer: 'Game continues...',
      accuracy: { white: 0, black: 0 },
      center: { x: 680, y: 360 },
      dim: 0.5,
      freeze: true,
      hold: 4,
    },
    output: { width: 1280, height: 720, fps: 30, crf: 16, preset: 'medium', audioBitrate: '256k' },
    events: [],
    createdAt: now,
    updatedAt: now,
  };
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function mergeDefaults(base, incoming) {
  if (!isObject(incoming)) return base;
  const out = { ...base };
  for (const [key, value] of Object.entries(incoming)) {
    if (isObject(base[key]) && isObject(value)) out[key] = mergeDefaults(base[key], value);
    else if (value !== undefined) out[key] = value;
  }
  return out;
}

/** Fill in any missing fields from the defaults (used when reading old projects). */
export function normalizeProject(raw, id) {
  const base = createDefaultProject(isObject(raw) && raw.name ? raw.name : 'Untitled review');
  const merged = mergeDefaults(base, raw);
  merged.id = id;
  if (!Array.isArray(merged.events)) merged.events = [];
  merged.events = merged.events.filter(isObject);
  merged.createdAt = merged.createdAt || new Date().toISOString();
  merged.updatedAt = merged.updatedAt || merged.createdAt;
  return merged;
}
