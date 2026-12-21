/**
 * Shared timeline helpers.
 *
 * Project times stay in source time. A "freeze" holds the source frame and
 * mutes the source audio for the whole time a card's commentary is typing,
 * then for an extra post-typing pause. The overlay is drawn on the shifted
 * output timeline, so this module computes both mappings and the keyboard
 * click schedule for the preview and the ffmpeg renderer.
 */

import { moveSoundKeyFor } from './move-sounds.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

function sortEvents(project) {
  return [...(project?.events || [])].sort((a, b) => num(a.at, 0) - num(b.at, 0));
}

/** `duration` is the extra pause after a card's typing has finished. */
export const DEFAULT_FREEZE = { enabled: true, duration: 1.2 };
/** Seconds the final frame is held for the Game Review outro. */
export const DEFAULT_REVIEW_HOLD = 4;

export function freezeConfig(project) {
  const f = project?.freeze || {};
  return {
    enabled: f.enabled !== false,
    duration: clamp(num(f.duration, DEFAULT_FREEZE.duration), 0, 10),
  };
}

/** Per-move override for the pause after the text has finished typing.
 *  A blank `readPause` falls back to project.freeze.duration. */
export function readPauseSeconds(project, ev) {
  const raw = ev?.readPause;
  if (raw !== null && raw !== undefined && raw !== '') {
    const n = Number(raw);
    if (Number.isFinite(n)) return clamp(n, 0, 30);
  }
  return freezeConfig(project).duration;
}

/** The Game Review freeze is a trailing hold: after the source ends, the last
 *  frame and the silence are held for `hold` seconds while the card stays up. */
export function reviewFreezeConfig(project) {
  const r = project?.review || {};
  return {
    enabled: r.show !== false && r.freeze !== false && Number.isFinite(Number(r.at)),
    hold: clamp(num(r.hold, DEFAULT_REVIEW_HOLD), 0, 30),
  };
}

/** The same character flow length wrapText computes in draw.js (independent of
 *  line wrapping): collapsed whitespace, paragraph breaks preserved. */
export function bodyFlowLength(text) {
  const paras = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  let offset = 0;
  for (const para of paras) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    offset += words.join(' ').length + 1;
  }
  return Math.max(0, offset - 1);
}

/** Seconds the typewriter needs to finish an annotation's body text, including
 *  the reveal delay. This matches drawAnnotation's body reveal timing. */
export function typingRevealSeconds(project, ev) {
  const typing = project?.typing || {};
  if (typing.enabled === false) return 0;
  const chars = bodyFlowLength(ev?.body ?? '');
  if (!chars) return 0;
  const rate = Math.max(1, num(typing.rate, 30));
  const delay = Math.max(0, num(typing.delay, 0.25));
  return delay + chars / rate;
}

/**
 * Build the freeze/hold plan.
 *
 * @param {object} project
 * @param {{duration:number, fps?:number}} opts  duration = source duration (seconds)
 */
export function buildTimelinePlan(project, { duration, fps } = {}) {
  const F = Math.max(1, num(fps, num(project?.output?.fps, 30)));
  const dur = Math.max(0, num(duration, 0));
  // Treat durations that are within 1 ms of a frame boundary as that integer
  // frame; container durations include audio padding and can overshoot by a
  // fraction of a frame.
  const sourceFrames = Math.max(0, Math.ceil(dur * F - 1e-3));
  const cfg = freezeConfig(project);
  const postPauseFrames = cfg.enabled ? Math.max(0, Math.round(cfg.duration * F)) : 0;

  // One hold per distinct source frame where a move card starts. A hold lasts
  // for the card's typing reveal, then the configured extra pause.
  const byFrame = new Map();
  if (sourceFrames > 0 && cfg.enabled) {
    for (const ev of sortEvents(project)) {
      const at = num(ev.at, NaN);
      if (!Number.isFinite(at) || at < 0 || at >= dur - 1e-9) continue;
      const frame = clamp(Math.round(at * F), 0, sourceFrames - 1);
      if (!byFrame.has(frame)) {
        byFrame.set(frame, { sourceFrame: frame, eventIds: [], typingSeconds: 0, readPauseSeconds: 0 });
      }
      const group = byFrame.get(frame);
      group.eventIds.push(ev.id);
      group.typingSeconds = Math.max(group.typingSeconds, typingRevealSeconds(project, ev));
      group.readPauseSeconds = Math.max(group.readPauseSeconds, readPauseSeconds(project, ev));
    }
  }
  const holds = [...byFrame.values()]
    .map((group) => {
      const typingFrames = Math.max(0, Math.round(group.typingSeconds * F));
      const postFrames = Math.max(0, Math.round(group.readPauseSeconds * F));
      return {
        ...group,
        typingFrames,
        postFrames,
        extraFrames: typingFrames + postFrames,
      };
    })
    .filter((h) => h.extraFrames > 0)
    .sort((a, b) => a.sourceFrame - b.sourceFrame);

  // A Game Review freeze is a trailing hold: it keeps the last source frame on
  // screen (and the audio silent) for review.hold seconds after the clip ends.
  const reviewCfg = reviewFreezeConfig(project);
  const reviewHoldFrames = reviewCfg.enabled && sourceFrames > 0
    ? Math.max(0, Math.round(reviewCfg.hold * F)) : 0;
  if (reviewHoldFrames > 0) {
    holds.push({
      sourceFrame: sourceFrames - 1,
      eventIds: [],
      typingSeconds: 0,
      typingFrames: 0,
      postFrames: reviewHoldFrames,
      extraFrames: reviewHoldFrames,
      isReview: true,
    });
  }

  let cumulative = 0;
  for (const h of holds) {
    h.sourceTime = h.sourceFrame / F;
    h.typingSeconds = h.typingFrames / F;
    h.postPauseSeconds = h.postFrames / F;
    h.pauseSeconds = h.extraFrames / F;
    h.outputFrame = h.sourceFrame + cumulative;
    h.outputTime = h.outputFrame / F;
    cumulative += h.extraFrames;
  }
  const totalExtraFrames = cumulative;
  const outputFrames = sourceFrames + totalExtraFrames;
  const outputDuration = outputFrames / F;
  const prefix = [0];
  for (const h of holds) prefix.push(prefix[prefix.length - 1] + h.extraFrames);

  function extrasBeforeFrame(frame) {
    let lo = 0, hi = holds.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (holds[mid].sourceFrame < frame) lo = mid + 1;
      else hi = mid;
    }
    return lo ? prefix[lo] : 0;
  }

  /** Output (overlay) time for a move-card's rounded source frame. */
  function overlayTimeForFrame(frame) {
    const f = clamp(frame, 0, sourceFrames);
    return (f + extrasBeforeFrame(f)) / F;
  }

  /** Output time for an arbitrary source instant (used by the editor clock). */
  function outputTimeForSourceTime(t) {
    const s = clamp(num(t, 0), 0, dur);
    if (!holds.length) return s;
    let extra = 0;
    for (const h of holds) {
      // The review tail is extra time after the source, not a source-time
      // offset; review.at must map to the start of the card, not past the tail.
      if (h.isReview) continue;
      if (h.sourceTime < s - 1e-9) extra += h.pauseSeconds;
      else break;
    }
    return s + extra;
  }

  /** Source instant corresponding to an output-clock time. */
  function sourceTimeForOutputTime(o) {
    const target = clamp(num(o, 0), 0, outputDuration);
    for (const h of holds) {
      if (h.pauseSeconds > 0 && target >= h.outputTime - 1e-9 && target < h.outputTime + h.pauseSeconds - 1e-9) {
        return h.sourceTime;
      }
    }
    let extra = 0;
    for (const h of holds) {
      if (target >= h.outputTime + h.pauseSeconds - 1e-9) extra += h.pauseSeconds;
      else break;
    }
    return clamp(target - extra, 0, dur);
  }

  function holdAtOutputTime(o) {
    const target = num(o, NaN);
    for (const h of holds) {
      if (target >= h.outputTime - 1e-9 && target < h.outputTime + h.pauseSeconds - 1e-9) return h;
    }
    return null;
  }

  // Overlay project: card starts at the hold's output time, review at the
  // continuous output time for its source time.
  let overlayProject = project;
  if (holds.length) {
    const holdByEvent = new Map();
    for (const h of holds) for (const id of h.eventIds) holdByEvent.set(id, h);
    overlayProject = {
      ...project,
      events: (project.events || []).map((ev) => {
        const at = num(ev.at, 0);
        const frame = clamp(Math.round(at * F), 0, sourceFrames);
        const hold = holdByEvent.get(ev.id);
        // A hold can outlast a short card Duration after a read-pause override;
        // keep the card visible until the frozen read time has actually ended.
        return { ...ev, at: overlayTimeForFrame(frame), dur: Math.max(num(ev.dur, 7), hold?.pauseSeconds || 0) };
      }),
      review: project.review && Number.isFinite(Number(project.review.at))
        ? { ...project.review, at: outputTimeForSourceTime(Number(project.review.at)) }
        : project.review,
    };
  }

  return {
    fps: F,
    sourceDuration: dur,
    sourceFrames,
    outputFrames,
    outputDuration,
    holds,
    totalExtraFrames,
    extraSeconds: totalExtraFrames / F,
    postPauseFrames,
    reviewHold: holds.find((h) => h.isReview) || null,
    reviewHoldFrames,
    overlayProject,
    extrasBeforeFrame,
    overlayTimeForFrame,
    outputTimeForSourceTime,
    sourceTimeForOutputTime,
    holdAtOutputTime,
  };
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Build the move-sound schedule in output time. Sounds land on the same frame
 * as the card (before typing and keyboard clicks when typing.delay leaves room).
 * Returns [{ time, gain, key, eventId }].
 */
export function buildMoveSoundSchedule(project, plan) {
  const cfg = project?.audio?.moveSounds || {};
  if (cfg.enabled === false) return [];
  const gain = Math.max(0, num(cfg.gain, 0.7));
  if (!(gain > 0)) return [];
  const overlay = plan?.overlayProject || project;
  const maxTime = num(plan?.outputDuration, Infinity);
  const items = [];
  for (const ev of sortEvents(overlay)) {
    const key = moveSoundKeyFor(ev);
    const time = num(ev.at, NaN);
    if (!key || !Number.isFinite(time) || time < 0 || time >= maxTime - 1e-4) continue;
    items.push({ time, gain, key, eventId: ev.id });
  }
  return items;
}

/**
 * Build the keyboard-clack schedule in output time.
 * Returns [{ time, gain, variant, eventId }].
 */
export function buildClackSchedule(project, plan) {
  const kb = project?.audio?.keyboard || {};
  if (kb.enabled === false) return [];
  const gain = Math.max(0, num(kb.gain, 0.6));
  if (!(gain > 0)) return [];
  const mode = kb.mode === 'double' ? 'double' : kb.mode === 'typing' ? 'typing' : 'single';
  const overlay = plan?.overlayProject || project;
  const events = sortEvents(overlay);
  const outDuration = num(plan?.outputDuration, Infinity);
  const maxTime = Number.isFinite(outDuration) ? outDuration : Infinity;
  const holdByEvent = new Map();
  for (const h of plan?.holds || []) for (const id of h.eventIds) holdByEvent.set(id, h);
  const typing = project?.typing || {};
  const typingOn = typing.enabled !== false;
  const rate = clamp(num(typing.rate, 30), 5, 120);
  const delay = clamp(num(typing.delay, 0.25), 0, 3);
  const items = [];
  const push = (time, variant, g = gain, eventId = '') => {
    if (!Number.isFinite(time) || time < 0 || time >= maxTime - 1e-4) return;
    const n = holdByEvent.get(eventId)?.eventIds?.length > 1 ? g * 0.85 : g;
    items.push({ time, gain: n, variant: ((variant % 10) + 10) % 10, eventId });
  };

  events.forEach((ev, eventIndex) => {
    if (ev.clack === false) return;
    const at = num(ev.at, NaN);
    if (!Number.isFinite(at) || at < 0 || at >= maxTime) return;
    const hold = holdByEvent.get(ev.id);
    const pause = hold?.pauseSeconds || 0;

    if (mode === 'typing') {
      const bodyChars = bodyFlowLength(ev.body ?? '');
      const eventSeed = hashString(String(ev.id || eventIndex));
      if (typingOn && bodyChars > 0) {
        const start = at + delay;
        const duration = bodyChars / rate;
        const base = clamp(3.1 / rate, 0.06, 0.16);
        const rand = rng(eventSeed);
        let t = start;
        let i = 0;
        if (duration <= 0.02) {
          push(t, (eventSeed + 3) % 10, gain, ev.id);
          return;
        }
        while (t < start + duration - 0.02) {
          push(t, (eventSeed + i * 7 + 3) % 10, gain, ev.id);
          t += base * (0.84 + 0.32 * rand());
          i += 1;
          if (i > 4000) break;
        }
      } else {
        // No typewriter body: fall back to a short typing burst across the
        // freeze if there is one, otherwise a brief burst at the card start.
        const start = at + (pause > 0 ? Math.min(0.12, Math.max(0.05, pause * 0.2)) : Math.max(0.05, delay * 0.6));
        const duration = pause > 0 ? Math.max(0.14, pause - (start - at) - 0.04) : 0.62;
        const rand = rng(eventSeed);
        let t = start;
        let i = 0;
        while (t < start + duration - 0.02) {
          push(t, (eventSeed + i * 7 + 1) % 10, gain, ev.id);
          t += 0.086 * (0.85 + 0.3 * rand());
          i += 1;
          if (i > 4000) break;
        }
      }
    } else {
      push(at, eventIndex * 3 + 1, gain, ev.id);
      if (mode === 'double') push(at + 0.085, eventIndex * 3 + 4, gain * 0.72, ev.id);
    }
  });

  return items.sort((a, b) => a.time - b.time);
}
