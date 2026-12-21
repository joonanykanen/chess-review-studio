/* Chess Review Studio — editor frontend */
import {
  CLASSIFICATIONS,
  CLASSIFICATION_ORDER,
  FINISH_CLASSIFICATIONS,
  autoTitle,
  classificationOf,
  subtitleFor,
} from '/shared/classifications.js';
import {
  activeEvents,
  annotationGeometry,
  drawOverlay,
  reviewAlphaAt,
  reviewGeometry,
} from '/shared/render.js';
import { drawClassificationBadge, fillRound, rr } from '/shared/draw.js';
import { buildClackSchedule, buildMoveSoundSchedule, buildTimelinePlan, freezeConfig } from '/shared/timeline.js';
import { MOVE_SOUND_KEYS } from '/shared/move-sounds.js';

/* ------------------------------------------------------------------ */
/* Icons                                                               */
/* ------------------------------------------------------------------ */
const icon = (paths, { filled = false } = {}) =>
  `<svg class="icon" viewBox="0 0 24 24" ${filled ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true">${paths}</svg>`;
const ICONS = {
  play: icon('<path d="M8 5.2v13.6L19 12z"/>', { filled: true }),
  copy: icon('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>'),
  trash: icon('<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M7 7l1 13h8l1-13"/><path d="M10 11v5M14 11v5"/>'),
  back: icon('<path d="M15 6l-6 6 6 6"/>'),
  upload: icon('<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>'),
  download: icon('<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 19h16"/>'),
};

const CLACK_URLS = Array.from({ length: 10 }, (_, i) => `/assets/keyboard/clack-${String(i + 1).padStart(2, '0')}.wav`);
const MOVE_SOUND_URLS = MOVE_SOUND_KEYS.map((key) => ({ key, url: `/assets/moves/${key}.wav` }));

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
const state = {
  projects: [],
  projectId: null,
  project: null,
  selectedEventId: null,
  activeTab: 'project',
  currentTime: 0,       // source time (what the timeline and waveform show)
  outputTime: 0,        // overlay timeline time, including typing freezes and extra pauses
  duration: 0,          // source duration
  playAnchor: null,     // wall-clock anchor for outputTime while playing
  videoInfo: null,
  videoPlayable: false,
  playing: false,
  loading: false,
  waveform: null,
  assets: { avatars: { white: null, black: null } },
  iconUrls: {},
  dirty: false,
  saveTimer: null,
  saveQueue: Promise.resolve(),
  saveError: false,
  loadToken: 0,
  renderJobId: null,
  renderActive: false,
  renderPollTimer: null,
  drag: null,
  lastClackOutputTime: 0,
  newProjectFile: null,
  newProjectTouched: false,
  newProjectBusy: false,
  toastTimer: null,
  timelineW: 0,
  timelineH: 90,
  timelineDpr: 1,
};

let els = {};

/* ------------------------------------------------------------------ */
/* Tiny utilities                                                      */
/* ------------------------------------------------------------------ */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (v) => JSON.parse(JSON.stringify(v));
const uid = (prefix = 'id') => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);

function getByPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function setByPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (o[keys[i]] == null || typeof o[keys[i]] !== 'object') o[keys[i]] = {};
    o = o[keys[i]];
  }
  o[keys[keys.length - 1]] = value;
}

function formatTime(sec, decimals = 1) {
  if (!Number.isFinite(sec)) return decimals ? '0:00.0' : '0:00';
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  if (decimals > 0) return `${m}:${rem.toFixed(decimals).padStart(decimals + 3, '0')}`;
  return `${m}:${String(Math.round(rem)).padStart(2, '0')}`;
}
function formatBytes(n) {
  if (!Number.isFinite(n)) return '';
  if (n > 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n > 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n > 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}
function fileExt(name) {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return m ? `.${m[1].toLowerCase()}` : '';
}
async function api(path, options = {}) {
  const res = await fetch(path, options);
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
function uploadFile(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.responseType = 'text';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data = {};
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : {}; } catch { data = {}; }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Network error while uploading.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));
    xhr.send(file);
  });
}
function showToast(message, kind = 'info') {
  const toast = els.toast;
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  toast.dataset.kind = kind;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { toast.hidden = true; }, kind === 'error' ? 5200 : 3200);
}
function currentEvent() {
  if (!state.project || !state.selectedEventId) return null;
  return state.project.events.find((e) => e.id === state.selectedEventId) || null;
}
function sortedEvents() {
  return [...(state.project?.events || [])].sort((a, b) => Number(a.at) - Number(b.at));
}
function autoTitleFor(ev) {
  return (String(ev.title || '').trim() || autoTitle(ev.notation, ev.classification));
}
function classMeta(key) {
  return classificationOf(key);
}
function playerName(side) {
  const p = state.project?.players?.[side];
  return p?.name || (side === 'white' ? 'White' : 'Black');
}
function getPlan() {
  if (!state.project) return null;
  return buildTimelinePlan(state.project, {
    duration: state.duration || 0,
    fps: Number(state.project.output?.fps) || 30,
  });
}

function overlayProjectOf(plan) {
  return plan?.overlayProject || state.project;
}

function overlayEventFor(plan, id) {
  const overlay = overlayProjectOf(plan);
  return overlay?.events?.find((e) => e.id === id) || null;
}

/** Sync the overlay clock after a paused edit. While playing the clock is
 *  anchored to wall time and must not be reset by ordinary edits. */
function syncOutputTimeFromSource() {
  if (!state.project || state.playing) return;
  const plan = getPlan();
  if (!plan) return;
  state.outputTime = clamp(plan.outputTimeForSourceTime(state.currentTime), 0, plan.outputDuration);
  state.lastClackOutputTime = state.outputTime;
}

/** Local settled time of an annotation (overlay seconds). */
function eventSettledLocal(ev) {
  const p = state.project;
  let done = 0.9;
  if (p?.typing?.enabled !== false) {
    const len = String(ev.body || '').length;
    done = (Number(p?.typing?.delay) || 0.25) + len / Math.max(1, Number(p?.typing?.rate) || 30) + 0.65;
  }
  return Math.min(Math.max(0.8, done), Math.max(0.55, Number(ev.dur || 0) - 0.4));
}

/** Jumping to a move should show its fully revealed card. Because card
 *  typing starts under a pause, seek past enough of the hold to make that
 *  visible on the source-time timeline. */
function eventSettledTime(ev) {
  const plan = getPlan();
  if (!plan) return Number(ev.at) || 0;
  const overlayEv = overlayEventFor(plan, ev.id) || ev;
  const hold = plan.holds.find((h) => h.eventIds.includes(ev.id));
  const at = Number(overlayEv.at) || 0;
  const pause = hold?.pauseSeconds || 0;
  const cap = Math.max(0.1, Number(ev.dur || 0) - 0.04);
  const local = clamp(Math.max(eventSettledLocal(ev), pause + 0.04), 0.05, cap);
  return clamp(plan.sourceTimeForOutputTime(at + local), 0, state.duration || 0);
}

/* ------------------------------------------------------------------ */
/* Startup                                                             */
/* ------------------------------------------------------------------ */
async function init() {
  cacheElements();
  try { await ensureFonts(); } catch (e) { console.warn('Font loading warning', e); }
  buildIconUrls();
  ensurePreviewAudio();
  setupEventHandlers();
  resizeTimelineCanvas();
  if (window.ResizeObserver) new ResizeObserver(() => resizeTimelineCanvas()).observe(els.timelineCanvas.parentElement);
  requestAnimationFrame(frameLoop);
  await refreshProjects();
  const last = localStorage.getItem('crs.lastProject');
  const target = state.projects.find((p) => p.id === last) || state.projects[0];
  if (target) {
    await openProject(target.id, { initial: true });
  } else {
    renderInspector();
    updateChrome();
    showPreviewEmpty('Create a project to get started.');
    openNewProjectDialog();
  }
}

function cacheElements() {
  els = {
    projectSelect: $('#project-select'),
    newProjectBtn: $('#new-project-btn'),
    exportBtn: $('#export-btn'),
    saveState: $('#save-state'),
    saveStateText: $('#save-state-text'),
    saveNowBtn: $('#save-now-btn'),
    helpBtn: $('#help-btn'),
    addMoveBtn: $('#add-move-btn'),
    moveList: $('#move-list'),
    reviewBtn: $('#review-btn'),
    reviewSub: $('#review-sub'),
    previewCanvas: $('#preview-canvas'),
    previewEmpty: $('#preview-empty'),
    playBtn: $('#play-btn'),
    skipBack: $('#skip-back'),
    skipForward: $('#skip-forward'),
    timeCurrent: $('#time-current'),
    timeTotal: $('#time-total'),
    holdChip: $('#hold-chip'),
    sourceChip: $('#source-chip'),
    timelineCanvas: $('#timeline-canvas'),
    inspector: $('#inspector'),
    video: $('#source-video'),
    newDialog: $('#new-project-dialog'),
    newForm: $('#new-project-form'),
    newName: $('#new-project-name'),
    newFile: $('#new-video-file'),
    newDropzone: $('#new-dropzone'),
    newDzMain: $('#dz-main'),
    newDzSub: $('#dz-sub'),
    newProgress: $('#new-project-progress'),
    newBar: $('#new-upload-bar'),
    newLabel: $('#new-upload-label'),
    newPct: $('#new-upload-pct'),
    newError: $('#new-project-error'),
    newSubmit: $('#new-project-submit'),
    newCancel: $('#new-project-cancel'),
    helpDialog: $('#help-dialog'),
    helpClose: $('#help-close'),
    renderPanel: $('#render-panel'),
    renderTitle: $('#render-title'),
    renderBar: $('#render-bar'),
    renderPhase: $('#render-phase'),
    renderPct: $('#render-pct'),
    renderCancel: $('#render-cancel'),
    renderDownload: $('#render-download'),
    renderClose: $('#render-close'),
    toast: $('#toast'),
  };
  els.previewCtx = els.previewCanvas.getContext('2d');
  els.timelineCtx = els.timelineCanvas.getContext('2d');
}

async function ensureFonts() {
  if (!document.fonts?.load) return;
  const families = ['CR-Regular', 'CR-Medium', 'CR-SemiBold', 'CR-Bold', 'CR-Black'];
  await Promise.all(families.map((f) => document.fonts.load(`24px ${f}`)));
  await document.fonts.ready;
}

function buildIconUrls() {
  for (const key of [...CLASSIFICATION_ORDER, ...FINISH_CLASSIFICATIONS]) {
    const c = document.createElement('canvas');
    c.width = 72; c.height = 72;
    const ctx = c.getContext('2d');
    drawClassificationBadge(ctx, { classification: key, cx: 36, cy: 36, radius: 31 });
    state.iconUrls[key] = c.toDataURL('image/png');
  }
}

/* ------------------------------------------------------------------ */
/* Project list + navigation                                           */
/* ------------------------------------------------------------------ */
async function refreshProjects() {
  const { projects } = await api('/api/projects');
  state.projects = projects;
  fillProjectSelect();
}

function fillProjectSelect() {
  const sel = els.projectSelect;
  if (!state.projects.length) {
    sel.innerHTML = '<option value="">No projects yet</option>';
    sel.disabled = true;
    return;
  }
  sel.disabled = false;
  sel.innerHTML = state.projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name || p.id)}</option>`).join('');
  sel.value = state.projectId || '';
}

function updateProjectSelectLabel() {
  const p = state.project;
  if (!p) return;
  const entry = state.projects.find((x) => x.id === p.id);
  if (entry) entry.name = p.name;
  const opt = [...els.projectSelect.options].find((o) => o.value === p.id);
  if (opt) opt.textContent = p.name || p.id;
  document.title = `${p.name || 'Untitled'} — Chess Review Studio`;
}

async function openProject(id, opts = {}) {
  if (!id) return;
  const previousId = state.projectId;
  if (previousId && previousId !== id && !opts.initial) await flushSave();
  const token = ++state.loadToken;
  state.loading = true;
  pausePlayback();
  showPreviewEmpty('Loading project…');
  let data;
  try {
    data = await api(`/api/projects/${encodeURIComponent(id)}`);
  } catch (err) {
    if (token === state.loadToken) {
      state.loading = false;
      showToast(`Could not open project: ${err.message}`, 'error');
      els.projectSelect.value = previousId || '';
      hidePreviewEmpty();
      updateChrome();
    }
    return;
  }
  if (token !== state.loadToken) return;
  const project = data.project;
  pausePlayback();
  detachVideo();

  state.projectId = id;
  state.project = project;
  state.selectedEventId = null;
  state.activeTab = 'project';
  state.currentTime = 0;
  state.outputTime = 0;
  state.playAnchor = null;
  state.lastClackOutputTime = 0;
  state.duration = 0;
  state.videoInfo = null;
  state.videoPlayable = false;
  state.playing = false;
  state.waveform = null;
  state.assets = { avatars: { white: null, black: null } };
  state.dirty = false;
  state.saveError = false;
  setSaveState('saved', 'Saved');
  localStorage.setItem('crs.lastProject', id);
  els.projectSelect.value = id;
  document.title = `${project.name || 'Untitled'} — Chess Review Studio`;

  refreshMoveList();
  renderInspector();
  updateProjectSelectLabel();
  updateChrome();
  updateTransport();
  drawPreview();
  drawTimeline();
  els.sourceChip.textContent = project.video || 'No source video';

  showPreviewEmpty(project.video ? 'Loading video…' : 'This project has no source video yet.\nCreate a new project to attach one.');
  try {
    let info = null;
    if (project.video) {
      info = await api(`/api/projects/${encodeURIComponent(id)}/info`).catch((err) => {
        console.warn('probe info failed', err);
        return null;
      });
      if (token !== state.loadToken) return;
      state.videoInfo = info;
      if (info?.duration) state.duration = Number(info.duration) || 0;
    }
    let videoOk = false;
    if (project.video) {
      videoOk = await attachVideo(id, project, token);
      if (token !== state.loadToken) return;
      state.videoPlayable = videoOk;
      if (!state.duration && Number.isFinite(els.video.duration)) state.duration = els.video.duration;
      if (videoOk) {
        els.video.currentTime = 0;
        state.currentTime = 0;
        state.outputTime = 0;
        state.lastClackOutputTime = 0;
      }
    }
    const avatarPromise = loadAvatars(project, id, token);
    const wavePromise = project.video ? fetchWaveform(id, token) : Promise.resolve();
    await avatarPromise;
    if (token !== state.loadToken) return;
    state.loading = false;

    if (!project.video) {
      showPreviewEmpty('This project has no source video yet.\nCreate a new project to attach one.');
    } else if (!state.videoPlayable) {
      showPreviewEmpty('This browser cannot preview this source file.\nYou can still position annotations in the overlay-only preview and export with ffmpeg.', true);
    } else {
      hidePreviewEmpty();
    }
    updateChrome();
    updateTransport();
    resizeTimelineCanvas();
    drawTimeline();
    drawPreview();
    renderInspector();
    wavePromise.then(() => { if (token === state.loadToken) drawTimeline(); });
  } catch (err) {
    console.error(err);
    if (token !== state.loadToken) return;
    state.loading = false;
    showToast(`Could not finish loading the project: ${err.message}`, 'error');
    showPreviewEmpty(`Could not load the video.\n${err.message}`);
    updateChrome();
  }
}

function detachVideo() {
  const v = els.video;
  try { v.pause(); } catch { /* ignore */ }
  v.removeAttribute('src');
  try { v.load(); } catch { /* ignore */ }
}

function attachVideo(projectId, project, token) {
  return new Promise((resolve) => {
    const v = els.video;
    detachVideo();
    const url = `/media/${encodeURIComponent(projectId)}/${encodeURIComponent(project.video)}?v=${Date.now()}`;
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      v.removeEventListener('loadedmetadata', onMeta);
      v.removeEventListener('error', onError);
      if (token !== state.loadToken) { resolve(false); return; }
      applyAudioSettings();
      resolve(ok);
    };
    const onMeta = () => done(true);
    const onError = () => done(false);
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('error', onError);
    v.preload = 'auto';
    v.src = url;
    v.load();
  });
}

async function loadAvatars(project, projectId, token) {
  const [white, black] = await Promise.all([
    loadImageElement(project.players?.white?.avatar ? `/media/${encodeURIComponent(projectId)}/${encodeURIComponent(project.players.white.avatar)}` : null),
    loadImageElement(project.players?.black?.avatar ? `/media/${encodeURIComponent(projectId)}/${encodeURIComponent(project.players.black.avatar)}` : null),
  ]);
  if (token !== state.loadToken) return;
  state.assets = { avatars: { white, black } };
  drawPreview();
}

function loadImageElement(url) {
  return new Promise((resolve) => {
    if (!url) { resolve(null); return; }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function fetchWaveform(projectId, token) {
  try {
    const data = await api(`/api/projects/${encodeURIComponent(projectId)}/waveform`);
    if (token !== state.loadToken) return;
    state.waveform = data;
    drawTimeline();
  } catch (err) {
    console.warn('waveform failed', err);
  }
}

/* ------------------------------------------------------------------ */
/* Saving                                                             */
/* ------------------------------------------------------------------ */
function setSaveState(stateName, text) {
  els.saveState.dataset.state = stateName;
  els.saveStateText.textContent = text;
  els.saveState.title = stateName === 'dirty' ? 'Changes will save automatically…' : text;
}

function markDirty() {
  state.dirty = true;
  setSaveState('dirty', 'Unsaved');
  scheduleSave();
}

function scheduleSave() {
  if (!state.projectId) return;
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => { queueSave(); }, 650);
}

function queueSave() {
  if (!state.projectId || !state.project) return state.saveQueue;
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  const id = state.projectId;
  const snapshot = JSON.stringify(state.project);
  state.dirty = false;
  setSaveState('saving', 'Saving…');
  state.saveQueue = state.saveQueue.then(async () => {
    try {
      await api(`/api/projects/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: snapshot,
      });
      state.saveError = false;
      if (state.projectId === id && state.saveQueue && !state.dirty) setSaveState('saved', 'Saved');
    } catch (err) {
      state.saveError = true;
      state.dirty = true;
      setSaveState('error', 'Save failed');
      showToast(`Could not save: ${err.message}`, 'error');
    }
  });
  return state.saveQueue;
}

async function saveNow() {
  if (!state.projectId) return;
  if (state.dirty) queueSave();
  await state.saveQueue;
}

async function flushSave() {
  if (!state.projectId) return;
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  if (state.dirty) queueSave();
  await state.saveQueue;
}

/* ------------------------------------------------------------------ */
/* Chrome / page pieces                                               */
/* ------------------------------------------------------------------ */
function updateChrome() {
  const hasProject = Boolean(state.project);
  const hasVideo = Boolean(state.project?.video);
  const durationOk = state.duration > 0;
  els.exportBtn.disabled = !hasProject || !hasVideo || state.renderActive;
  els.exportBtn.innerHTML = state.renderActive
    ? `${ICONS.download} Rendering…`
    : `${ICONS.download} Export MP4`;
  els.addMoveBtn.disabled = !hasProject || !durationOk || state.loading || state.renderActive;
  els.playBtn.disabled = !state.videoPlayable;
  els.skipBack.disabled = !state.videoPlayable;
  els.skipForward.disabled = !state.videoPlayable;
  els.projectSelect.disabled = !state.projects.length;
  refreshReviewButton();
  updatePlayButton();
}

function updatePlayButton() {
  const playIcon = els.playBtn.querySelector('.play-icon');
  const pauseIcon = els.playBtn.querySelector('.pause-icon');
  if (!playIcon || !pauseIcon) return;
  playIcon.hidden = state.playing;
  pauseIcon.hidden = !state.playing;
  els.playBtn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  els.playBtn.title = state.playing ? 'Pause (Space)' : 'Play (Space)';
  els.playBtn.disabled = !state.videoPlayable;
}

function updateClock() {
  els.timeCurrent.textContent = formatTime(state.currentTime, 1);
  els.timeTotal.textContent = formatTime(state.duration, 1);
  if (els.holdChip) {
    const plan = getPlan();
    const held = plan ? plan.holdAtOutputTime(state.outputTime) : null;
    els.holdChip.hidden = !held;
    if (held) {
      const typing = held.typingFrames > 0
        && (state.outputTime - held.outputTime) * plan.fps < held.typingFrames - 1e-6;
      els.holdChip.textContent = held.isReview ? 'Review' : typing ? 'Typing' : 'Pause';
    }
  }
}

function updateTransport() {
  updateClock();
  updatePlayButton();
  els.sourceChip.textContent = state.project ? (state.project.video || 'No source video') : '';
}

function refreshReviewButton() {
  if (!state.project) { els.reviewSub.textContent = 'Not placed'; return; }
  const r = state.project.review || {};
  if (r.show === false) els.reviewSub.textContent = 'Hidden';
  else if (Number.isFinite(Number(r.at))) els.reviewSub.textContent = `at ${formatTime(Number(r.at), 1)}`;
  else els.reviewSub.textContent = 'Not placed';
}

function showPreviewEmpty(message, soft = false) {
  els.previewEmpty.textContent = message;
  els.previewEmpty.classList.toggle('soft', Boolean(soft));
  els.previewEmpty.hidden = false;
}
function hidePreviewEmpty() { els.previewEmpty.hidden = true; }

/* ------------------------------------------------------------------ */
/* Preview drawing                                                    */
/* ------------------------------------------------------------------ */
function drawPreview() {
  if (!state.project) return;
  const ctx = els.previewCtx;
  const W = 1280, H = 720;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const v = els.video;
  if (state.videoPlayable && v.readyState >= 2 && v.videoWidth > 0) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    const vw = v.videoWidth, vh = v.videoHeight;
    const s = Math.min(W / vw, H / vh);
    const dw = vw * s, dh = vh * s;
    ctx.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, W, H);
    // Soft diagonal studio backdrop, so overlay-only editing is not pitch black.
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0a0a09');
    g.addColorStop(0.55, '#0d0e0c');
    g.addColorStop(1, '#070807');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const plan = getPlan();
  const overlayProject = overlayProjectOf(plan);
  const overlayT = state.outputTime;
  ctx.save();
  drawOverlay(ctx, overlayProject, overlayT, state.assets);
  ctx.restore();

  // Editor-only guides for the selected move, when paused.
  if (!state.playing && state.selectedEventId) {
    const ev = overlayEventFor(plan, state.selectedEventId);
    if (ev && overlayT >= ev.at && overlayT <= ev.at + ev.dur) {
      const g = annotationGeometry(ctx, overlayProject, ev);
      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 4;
      ctx.beginPath();
      ctx.rect(g.banner.x - 2, g.banner.y - 2, g.banner.w + 4, g.banner.h + 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(g.badge.cx, g.badge.cy, g.badge.r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/* ------------------------------------------------------------------ */
/* Video playback                                                     */
/* ------------------------------------------------------------------ */
function applyAudioSettings() {
  const v = els.video;
  if (!v) return;
  const gain = Number(state.project?.audio?.sourceGain ?? 1);
  v.volume = clamp(Number.isFinite(gain) ? gain : 1, 0, 1);
}

// Preview keyboard clicks go through Web Audio. Creating a fresh HTMLAudio
// element for every click works in Chrome but piles up media elements in
// WebKit (Safari) and drags preview playback down to a slideshow.
const previewAudio = { ctx: null, buffers: null, moveBuffers: null, loading: null, failed: false };

function ensurePreviewAudio() {
  if (previewAudio.ctx) return previewAudio.ctx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    const ctx = new Ctx();
    previewAudio.ctx = ctx;
    const decode = (data) => new Promise((resolve, reject) => {
      const maybePromise = ctx.decodeAudioData(data.slice(0), resolve, reject);
      if (maybePromise && maybePromise.then) maybePromise.then(resolve, reject);
    });
    const load = async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Audio ${url} failed to load`);
      return await decode(await res.arrayBuffer());
    };
    previewAudio.loading = Promise.all([
      Promise.all(CLACK_URLS.map(load)).then((buffers) => { previewAudio.buffers = buffers; }),
      Promise.all(MOVE_SOUND_URLS.map(async ({ key, url }) => [key, await load(url)]))
        .then((entries) => { previewAudio.moveBuffers = Object.fromEntries(entries); }),
    ]).then(() => undefined).catch((err) => {
      previewAudio.failed = true;
      console.warn('Preview audio could not be prepared', err);
    });
    return ctx;
  } catch (err) {
    previewAudio.failed = true;
    console.warn('Web Audio is unavailable for preview clicks', err);
    return null;
  }
}

/** Call from a user gesture so Safari lets the AudioContext start. */
function resumePreviewAudio() {
  const ctx = ensurePreviewAudio();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function playClackSample(gain, variant = 0) {
  const idx = ((variant % CLACK_URLS.length) + CLACK_URLS.length) % CLACK_URLS.length;
  const ctx = ensurePreviewAudio();
  if (ctx && previewAudio.buffers) {
    try {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      g.gain.value = clamp(Number(gain) || 0, 0, 1);
      src.buffer = previewAudio.buffers[idx];
      src.connect(g);
      g.connect(ctx.destination);
      src.onended = () => {
        try { src.disconnect(); g.disconnect(); } catch { /* ignore */ }
      };
      src.start();
      return;
    } catch (err) {
      console.warn('Preview click could not play', err);
    }
  }
  if (!ctx || previewAudio.failed) {
    // Ultra-old browsers without Web Audio: fall back to a plain media element.
    const a = new Audio(CLACK_URLS[idx]);
    a.volume = clamp(Number(gain) || 0, 0, 1);
    a.play().catch(() => {});
  }
}

function playMoveSoundSample(key, gain) {
  const ctx = ensurePreviewAudio();
  const buffer = previewAudio.moveBuffers?.[key];
  if (ctx && buffer) {
    try {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      g.gain.value = clamp(Number(gain) || 0, 0, 1);
      src.buffer = buffer;
      src.connect(g);
      g.connect(ctx.destination);
      src.onended = () => {
        try { src.disconnect(); g.disconnect(); } catch { /* ignore */ }
      };
      src.start();
      return;
    } catch (err) {
      console.warn('Preview move sound could not play', err);
    }
  }
  if (!ctx || previewAudio.failed) {
    const a = new Audio(`/assets/moves/${key}.wav`);
    a.volume = clamp(Number(gain) || 0, 0, 1);
    a.play().catch(() => {});
  }
}

async function auditionMoveSounds() {
  const gain = Number(state.project?.audio?.moveSounds?.gain ?? 0.7);
  resumePreviewAudio();
  if (previewAudio.loading) await previewAudio.loading;
  MOVE_SOUND_KEYS.forEach((key, i) => {
    setTimeout(() => playMoveSoundSample(key, gain), i * 700);
  });
}

async function auditionKeyboard() {
  const kb = state.project?.audio?.keyboard || {};
  const gain = Number(kb.gain ?? 0.6);
  const mode = kb.mode === 'double' ? 'double' : kb.mode === 'typing' ? 'typing' : 'single';
  resumePreviewAudio();
  if (previewAudio.loading) await previewAudio.loading;
  if (mode === 'typing') {
    for (let i = 0; i < 7; i++) {
      setTimeout(() => playClackSample(gain, (i * 3 + 1) % CLACK_URLS.length), 55 + i * 78);
    }
  } else {
    playClackSample(gain, 1);
    if (mode === 'double') setTimeout(() => playClackSample(gain * 0.72, 4), 85);
  }
}

function triggerPreviewClacks(prevT, nowT) {
  if (!(nowT > prevT)) {
    state.lastClackOutputTime = nowT;
    return;
  }
  const plan = getPlan();
  if (!plan) {
    state.lastClackOutputTime = nowT;
    return;
  }
  for (const hit of buildMoveSoundSchedule(state.project, plan)) {
    if (hit.time > prevT && hit.time <= nowT) playMoveSoundSample(hit.key, hit.gain);
  }
  const kb = state.project?.audio?.keyboard;
  if (!kb || kb.enabled === false) {
    state.lastClackOutputTime = nowT;
    return;
  }
  const schedule = buildClackSchedule(state.project, plan);
  for (const hit of schedule) {
    if (hit.time > prevT && hit.time <= nowT) playClackSample(hit.gain, hit.variant);
  }
  state.lastClackOutputTime = nowT;
}

function startPlayback() {
  if (!state.project || !state.videoPlayable) { showToast('This source cannot be previewed in the browser.'); return; }
  if (state.playing) return;
  resumePreviewAudio();
  const v = els.video;
  const plan = getPlan();
  if (!plan) return;
  if (state.currentTime >= state.duration - 0.06 && state.outputTime >= plan.outputDuration - 0.05) {
    // Only restart from the top at the true end of the output. The Game Review
    // tail still has time to play after the source video has reached its end.
    try { v.currentTime = 0; } catch { /* ignore */ }
    state.currentTime = 0;
    state.outputTime = 0;
    state.lastClackOutputTime = 0;
  }

  state.outputTime = clamp(state.outputTime, 0, plan.outputDuration);
  // If source and overlay clocks disagree (e.g. after an edit while paused),
  // source time is authoritative for the first hold, but a pause already in
  // progress keeps its elapsed overlay time.
  if (!plan.holdAtOutputTime(state.outputTime)) {
    const mapped = plan.outputTimeForSourceTime(state.currentTime);
    if (Math.abs(mapped - state.outputTime) > 0.2) {
      state.outputTime = mapped;
      state.lastClackOutputTime = mapped;
    }
  }

  applyAudioSettings();
  state.playing = true;
  state.playAnchor = { wall: performance.now(), output: state.outputTime };
  state.lastClackOutputTime = state.outputTime - 0.02;
  updatePlayButton();

  const hold = plan.holdAtOutputTime(state.outputTime);
  if (hold) {
    try { v.pause(); } catch { /* ignore */ }
    if (Math.abs(v.currentTime - hold.sourceTime) > 0.03) {
      try { v.currentTime = hold.sourceTime; } catch { /* ignore */ }
    }
    state.currentTime = hold.sourceTime;
  } else {
    const target = plan.sourceTimeForOutputTime(state.outputTime);
    if (Math.abs(v.currentTime - target) > 0.04) {
      try { v.currentTime = target; } catch { /* ignore */ }
    }
    v.play().catch((err) => {
      state.playing = false;
      state.playAnchor = null;
      updatePlayButton();
      showToast(`Playback failed: ${err.message}`, 'error');
    });
  }
}

function pausePlayback() {
  const plan = getPlan();
  if (state.playing && state.playAnchor && plan) {
    state.outputTime = clamp(
      state.playAnchor.output + (performance.now() - state.playAnchor.wall) / 1000,
      0,
      plan.outputDuration,
    );
  }
  const wasPlaying = state.playing;
  if (!wasPlaying && els.video?.paused) return;
  state.playing = false;
  state.playAnchor = null;
  try { els.video.pause(); } catch { /* ignore */ }
  if (plan) {
    state.currentTime = clamp(plan.sourceTimeForOutputTime(state.outputTime), 0, state.duration || 0);
  }
  state.lastClackOutputTime = state.outputTime;
  updatePlayButton();
  if (state.project) {
    updateClock();
    drawPreview();
    drawTimeline();
  }
}

function togglePlayback() {
  if (state.playing) pausePlayback();
  else startPlayback();
}

function seekTo(t, { pause = true } = {}) {
  if (!state.project) return;
  if (pause && state.playing) pausePlayback();
  const dur = state.duration || 0;
  const target = clamp(Number.isFinite(t) ? t : 0, 0, dur);
  const plan = getPlan();
  state.currentTime = target;
  state.outputTime = plan
    ? clamp(plan.outputTimeForSourceTime(target), 0, plan.outputDuration)
    : target;
  state.lastClackOutputTime = state.outputTime;
  if (state.videoPlayable) {
    try { els.video.currentTime = target; } catch { /* ignore */ }
    if (state.playing) {
      state.playAnchor = { wall: performance.now(), output: state.outputTime };
      state.lastClackOutputTime = state.outputTime - 0.02;
      // If the new point is inside a hold, stay frozen there until it ends;
      // otherwise let the frame loop restart the video.
      if (plan?.holdAtOutputTime(state.outputTime)) {
        try { els.video.pause(); } catch { /* ignore */ }
      }
    }
  }
  updateClock();
  drawPreview();
  drawTimeline();
}

/** Seek on the output clock (used when the review card lives in a held tail
 *  where no further source time exists). */
function seekToOutput(t, { pause = true } = {}) {
  if (!state.project) return;
  if (pause && state.playing) pausePlayback();
  const plan = getPlan();
  if (!plan) return;
  const o = clamp(Number.isFinite(t) ? t : 0, 0, plan.outputDuration);
  const held = plan.holdAtOutputTime(o);
  state.outputTime = o;
  state.lastClackOutputTime = o;
  state.currentTime = clamp(plan.sourceTimeForOutputTime(o), 0, state.duration || 0);
  if (state.videoPlayable) {
    try { els.video.currentTime = held ? held.sourceTime : state.currentTime; } catch { /* ignore */ }
    if (state.playing) {
      state.playAnchor = { wall: performance.now(), output: o };
      state.lastClackOutputTime = o - 0.02;
      if (held) { try { els.video.pause(); } catch { /* ignore */ } }
    }
  }
  updateClock();
  drawPreview();
  drawTimeline();
}

/** Jump just far enough into the review fade to see the fully drawn card. */
function seekToReviewCard() {
  const plan = getPlan();
  const r = state.project?.review;
  if (!plan || !r || !Number.isFinite(Number(r.at))) return;
  const start = plan.outputTimeForSourceTime(Number(r.at));
  seekToOutput(Math.min(plan.outputDuration - 0.01, start + 0.55));
}

function frameLoop() {
  if (state.playing && state.videoPlayable && state.project) {
    const plan = getPlan();
    if (plan) {
      const now = performance.now();
      const v = els.video;
      const wallO = state.playAnchor
        ? state.playAnchor.output + (now - state.playAnchor.wall) / 1000
        : state.outputTime;

      if (v.ended && !plan.holdAtOutputTime(Math.max(0, wallO))) {
        // The source is over and no freeze remains. Normally the output clock
        // ends with the source; a Game Review tail keeps the clock running
        // through its held last frame, so fall through to the hold branch.
        state.outputTime = plan.outputDuration;
        state.currentTime = clamp(plan.sourceDuration, 0, state.duration || plan.sourceDuration);
        state.playing = false;
        state.playAnchor = null;
        state.lastClackOutputTime = state.outputTime;
        updatePlayButton();
        updateClock();
        drawPreview();
        drawTimeline();
      } else if (wallO >= plan.outputDuration) {
        state.outputTime = plan.outputDuration;
        state.currentTime = clamp(plan.sourceTimeForOutputTime(plan.outputDuration), 0, state.duration || 0);
        state.playing = false;
        state.playAnchor = null;
        state.lastClackOutputTime = state.outputTime;
        try { v.pause(); } catch { /* ignore */ }
        updatePlayButton();
        updateClock();
        drawPreview();
        drawTimeline();
      } else {
        state.outputTime = Math.max(0, wallO);
        const hold = plan.holdAtOutputTime(state.outputTime);
        if (hold) {
          if (!v.paused) {
            try { v.pause(); } catch { /* ignore */ }
          }
          if (!v.seeking && Math.abs(v.currentTime - hold.sourceTime) > 0.04) {
            try { v.currentTime = hold.sourceTime; } catch { /* ignore */ }
          }
          state.currentTime = clamp(hold.sourceTime, 0, state.duration || 0);
        } else {
          const targetSource = plan.sourceTimeForOutputTime(state.outputTime);
          state.currentTime = clamp(targetSource, 0, state.duration || 0);
          if (v.paused) {
            if (!v.seeking) {
              if (Math.abs(v.currentTime - targetSource) > 0.25) {
                try { v.currentTime = targetSource; } catch { /* ignore */ }
              }
              v.play().catch(() => {});
            }
          } else if (!v.seeking && Math.abs(v.currentTime - targetSource) > 0.25) {
            try { v.currentTime = targetSource; } catch { /* ignore */ }
          }
        }

        triggerPreviewClacks(state.lastClackOutputTime, state.outputTime);
        drawPreview();
        drawTimeline();
        updateClock();
      }
    }
  }
  requestAnimationFrame(frameLoop);
}

/* ------------------------------------------------------------------ */
/* Move list                                                          */
/* ------------------------------------------------------------------ */
function refreshMoveList() {
  if (!state.project) {
    els.moveList.innerHTML = '<div class="move-empty"><strong>No project open</strong>Create or select a project to start.</div>';
    return;
  }
  const events = sortedEvents();
  if (!events.length) {
    els.moveList.innerHTML = '<div class="move-empty"><strong>No moves yet</strong>Park the playhead on a line and press “Add move”.</div>';
    return;
  }
  const scroll = els.moveList.scrollTop;
  els.moveList.innerHTML = events.map((ev) => {
    const meta = classMeta(ev.classification);
    const selected = ev.id === state.selectedEventId ? ' selected' : '';
    return `<button class="move-item${selected}" type="button" data-event-id="${esc(ev.id)}" style="--cls-color:${meta.color}" title="${esc(autoTitleFor(ev))}">
      <img class="move-icon" src="${state.iconUrls[ev.classification] || ''}" alt="">
      <span class="move-main">
        <span class="move-title">${esc(autoTitleFor(ev))}</span>
        <span class="move-meta">${esc(playerName(ev.side))} · ${esc(meta.label)}</span>
      </span>
      <span class="move-time">${formatTime(Number(ev.at) || 0, 1)}</span>
    </button>`;
  }).join('');
  els.moveList.scrollTop = scroll;
}

/* ------------------------------------------------------------------ */
/* Inspector: event                                                   */
/* ------------------------------------------------------------------ */
function renderInspector() {
  const ev = currentEvent();
  if (ev) renderEventInspector(ev);
  else renderProjectSettings();
}

function updateEventDerivedUI(ev) {
  if (!ev) return;
  const title = autoTitleFor(ev);
  const subtitle = subtitleFor(state.project, ev);
  const titleEl = $('#event-title-text', els.inspector);
  if (titleEl) titleEl.textContent = title;
  const subEl = $('#event-subtitle-text', els.inspector);
  if (subEl) subEl.textContent = subtitle;
  const iconEls = [$('#event-badge-img', els.inspector), $('#event-class-preview', els.inspector)];
  for (const img of iconEls) {
    if (img && state.iconUrls[ev.classification]) img.src = state.iconUrls[ev.classification];
  }
  const titleInput = $('#ev-title', els.inspector);
  if (titleInput) titleInput.placeholder = autoTitle(ev.notation, ev.classification);
  const actorInput = $('#ev-actor', els.inspector);
  if (actorInput) actorInput.placeholder = playerName(ev.side);
  const sideButtons = $$('button[data-action="side"]', els.inspector);
  for (const btn of sideButtons) btn.classList.toggle('active', btn.dataset.side === ev.side);
}

function renderEventInspector(ev) {
  const meta = classMeta(ev.classification);
  const widthVal = Math.round(Number(ev.width ?? 423));
  const sideLabel = playerName(ev.side);
  const defaultReadPause = freezeConfig(state.project).duration;
  const isMate = FINISH_CLASSIFICATIONS.includes(ev.classification);
  els.inspector.innerHTML = `
    <div class="insp-top">
      <button class="btn btn-xs btn-ghost" type="button" data-action="back">${ICONS.back} Project</button>
      <div class="insp-actions">
        <button class="btn btn-xs btn-ghost" type="button" data-action="duplicate" title="Duplicate this move" aria-label="Duplicate move">${ICONS.copy}</button>
        <button class="btn btn-xs btn-ghost" type="button" data-action="delete" title="Delete this move" aria-label="Delete move">${ICONS.trash}</button>
      </div>
    </div>
    <div class="event-head">
      <img class="event-badge-img" id="event-badge-img" src="${state.iconUrls[ev.classification] || ''}" alt="">
      <div class="event-head-text">
        <div class="event-head-title" id="event-title-text">${esc(autoTitleFor(ev))}</div>
        <div class="event-head-sub" id="event-subtitle-text">${esc(subtitleFor(state.project, ev))}</div>
      </div>
    </div>

    <div class="section">
      <div class="section-title">Timing</div>
      <div class="field-grid two">
        <label class="field"><span>Appears at</span>
          <input class="input" type="number" step="0.001" min="0" data-ev="at" value="${String(Number(Number(ev.at || 0).toFixed(3)))}">
        </label>
        <label class="field"><span>Duration</span>
          <input class="input" type="number" step="0.1" min="0.2" data-ev="dur" value="${Number(ev.dur || 7).toFixed(1)}">
        </label>
      </div>
      <label class="field" style="margin-top:9px"><span>Read pause after typing (s)</span>
        <input class="input" type="number" step="0.1" min="0" max="30" data-ev="readPause" placeholder="Default (${defaultReadPause.toFixed(1)} s)" value="${ev.readPause !== null && ev.readPause !== undefined && ev.readPause !== '' ? Number(ev.readPause).toFixed(1) : ''}">
      </label>
      <p class="hint">The video stays frozen this long after the last character appears. Leave blank to use the default. If the pause outlasts Duration, the card extends to cover it.</p>
      <div class="inline-actions">
        <button class="btn btn-xs btn-subtle" id="ev-set-at" type="button" data-action="ev-set-at">Set to playhead</button>
        <button class="btn btn-xs btn-subtle" id="ev-preview" type="button" data-action="ev-preview">${ICONS.play} Preview move</button>
      </div>
    </div>

    <div class="section">
      <div class="section-title">Move</div>
      <label class="field"><span>Classification</span>
        <div class="class-row">
          <img class="class-preview" id="event-class-preview" src="${state.iconUrls[ev.classification] || ''}" alt="">
          <select class="input" data-ev="classification">
            ${CLASSIFICATION_ORDER.map((key) => `<option value="${key}" ${key === ev.classification ? 'selected' : ''}>${CLASSIFICATIONS[key].label}</option>`).join('')}
            <optgroup label="Finish">
              ${FINISH_CLASSIFICATIONS.map((key) => `<option value="${key}" ${key === ev.classification ? 'selected' : ''}>${CLASSIFICATIONS[key].label}</option>`).join('')}
            </optgroup>
          </select>
        </div>
      </label>
      <div class="field" style="margin-top:9px"><span>Side</span>
        <div class="segmented" role="group" aria-label="Side">
          <button type="button" data-action="side" data-side="white" class="${ev.side === 'white' ? 'active' : ''}">White</button>
          <button type="button" data-action="side" data-side="black" class="${ev.side === 'black' ? 'active' : ''}">Black</button>
        </div>
      </div>
      <div class="field-grid two" style="margin-top:9px">
        <label class="field"><span>Move no.</span>
          <input class="input" type="text" data-ev="moveNo" placeholder="1 or 1..." value="${esc(ev.moveNo || '')}">
        </label>
        <label class="field"><span>Actor</span>
          <input class="input" id="ev-actor" type="text" data-ev="actor" placeholder="${esc(sideLabel)}" value="${esc(ev.actor || '')}">
        </label>
      </div>
      <label class="field"><span>Notation</span>
        <input class="input" type="text" data-ev="notation" placeholder="e.g. Downstairs" value="${esc(ev.notation || '')}">
      </label>
    </div>

    <div class="section">
      <div class="section-title">Words</div>
      <label class="field"><span>Title</span>
        <input class="input" id="ev-title" type="text" data-ev="title" placeholder="${esc(autoTitle(ev.notation, ev.classification))}" value="${esc(ev.title || '')}">
      </label>
      <label class="field" style="margin-top:9px"><span>Commentary</span>
        <textarea class="input" data-ev="body" rows="5" placeholder="What is happening, and why does it matter?">${esc(ev.body || '')}</textarea>
      </label>
      <div class="field-grid two" style="margin-top:9px">
        <label class="field"><span>Better move</span>
          <input class="input" type="text" data-ev="betterWas" placeholder="optional" value="${esc(ev.betterWas || '')}">
        </label>
        <label class="field"><span>Tag</span>
          <input class="input" type="text" data-ev="tag" placeholder="optional" value="${esc(ev.tag || '')}">
        </label>
      </div>
      <p class="hint">Leave the title empty to generate it from the notation and classification.</p>
    </div>

    <div class="section">
      <div class="section-title">Evaluation & style</div>
      <div class="field-grid two">
        <label class="field"><span>Eval after move</span>
          <input class="input" type="${isMate ? 'text' : 'number'}" step="0.1" data-ev="eval" placeholder="${isMate ? '#' : 'No change'}" value="${isMate ? '#' : (ev.eval ?? '')}" ${isMate ? 'disabled title="Checkmate is a result, not a decimal evaluation"' : ''}>
        </label>
        <label class="field"><span>Card width</span>
          <div class="range-row">
            <input type="range" min="260" max="560" step="1" data-ev="width" value="${widthVal}">
            <span class="range-value">${widthVal}</span>
          </div>
        </label>
      </div>
      <p class="hint">${isMate ? 'Checkmate ends the game: the evaluation bar fills for the mating side and shows # instead of a decimal. The Eval after move field is disabled for Checkmate.' : "Evaluation is from White's point of view: positive favours White, negative favours Black. Leave blank to keep the bar unchanged."}</p>
      <div class="check-grid">
        <label class="check"><input type="checkbox" data-ev="sacrifice" ${ev.sacrifice ? 'checked' : ''}><span>Gift mark</span></label>
        <label class="check"><input type="checkbox" data-ev="clack" ${ev.clack === false ? '' : 'checked'}><span>Keyboard clacks</span></label>
        <label class="check"><input type="checkbox" data-ev="appendSymbol" ${ev.appendSymbol === false ? '' : 'checked'}><span>Move symbol</span></label>
      </div>
    </div>

    <div class="section">
      <details>
        <summary>Position &amp; fine-tuning</summary>
        <div class="field-grid four" style="margin-top:9px">
          <label class="field"><span>Badge X</span><input class="input" type="number" data-ev="badge.cx" value="${Math.round(ev.badge?.cx ?? 500)}"></label>
          <label class="field"><span>Badge Y</span><input class="input" type="number" data-ev="badge.cy" value="${Math.round(ev.badge?.cy ?? 190)}"></label>
          <label class="field"><span>Card X</span><input class="input" type="number" data-ev="banner.x" value="${Math.round(ev.banner?.x ?? 620)}"></label>
          <label class="field"><span>Card Y</span><input class="input" type="number" data-ev="banner.y" value="${Math.round(ev.banner?.y ?? 160)}"></label>
        </div>
        <p class="hint">Badge X/Y is the centre of the round icon; Card X/Y is the top-left of the text card. You can also drag them directly on the preview.</p>
      </details>
    </div>
  `;
}

/* ------------------------------------------------------------------ */
/* Inspector: project tabs                                            */
/* ------------------------------------------------------------------ */
function tabsHtml() {
  const tabs = [
    ['project', 'Project'],
    ['audio', 'Audio'],
    ['review', 'Review'],
  ];
  return `<div class="tabs" role="tablist" aria-label="Project settings">
    ${tabs.map(([id, label]) => `<button class="tab ${state.activeTab === id ? 'active' : ''}" type="button" role="tab" aria-selected="${state.activeTab === id}" data-tab="${id}">${label}</button>`).join('')}
  </div>`;
}

function renderProjectSettings() {
  if (!state.project) {
    els.inspector.innerHTML = '<div class="empty-panel">No project open.<br>Create a project with a source clip to begin.</div>';
    return;
  }
  const p = state.project;
  const info = state.videoInfo;
  const infoLine = info
    ? `${info.width}×${info.height} · ${Number(info.fps || 0).toFixed(2)} fps · ${formatTime(info.duration, 1)}${info.hasAudio ? ' · audio' : ' · no audio'}`
    : (p.video ? 'Reading video metadata…' : 'No video attached');
  let content = '';

  if (state.activeTab === 'project') {
    const whiteAvatar = state.assets.avatars.white?.src || null;
    const blackAvatar = state.assets.avatars.black?.src || null;
    const res = `${p.output?.width || 1280}x${p.output?.height || 720}`;
    const resOptions = [['1280x720', '1280 × 720 · 720p'], ['1920x1080', '1920 × 1080 · 1080p']];
    if (!resOptions.some(([v]) => v === res)) resOptions.push([res, `${p.output?.width} × ${p.output?.height}`]);
    const fps = Number(p.output?.fps || 30);
    const crf = Number(p.output?.crf ?? 16);
    content = `
      <div class="section">
        <div class="section-title">Project</div>
        <label class="field"><span>Project name</span>
          <input class="input" type="text" data-proj="name" value="${esc(p.name || '')}" maxlength="100">
        </label>
        <label class="field" style="margin-top:9px"><span>Notes</span>
          <textarea class="input" data-proj="notes" rows="2" style="min-height:62px" placeholder="Optional notes about this project">${esc(p.notes || '')}</textarea>
        </label>
        <div class="source-card" style="margin-top:10px">
          <strong>${esc(p.video || 'No source video')}</strong><br>
          <span class="dim">${esc(infoLine)}</span>
        </div>
        <p class="hint">To change the source clip, create a new project and add this one’s moves there.</p>
      </div>
      <div class="section">
        <div class="section-title">Players</div>
        ${renderPlayerRow('white', p.players?.white || {}, whiteAvatar)}
        ${renderPlayerRow('black', p.players?.black || {}, blackAvatar)}
      </div>
      <div class="section">
        <div class="section-title">HUD &amp; animation</div>
        <label class="check" style="margin-bottom:9px"><input type="checkbox" data-proj="hud.show" ${p.hud?.show !== false ? 'checked' : ''}><span>Show evaluation bar and player HUD</span></label>
        <label class="check" style="margin-bottom:9px"><input type="checkbox" data-proj="hud.plates" ${p.hud?.plates ? 'checked' : ''}><span>Backing plates behind player names</span></label>
        <div class="field-grid two">
          <label class="field"><span>Eval at start</span>
            <input class="input" type="number" step="0.1" data-proj="hud.evalStart" value="${Number(p.hud?.evalStart ?? 0).toFixed(1)}">
          </label>
          <label class="field"><span>Eval animation (s)</span>
            <input class="input" type="number" step="0.1" min="0" max="10" data-proj="hud.evalAnimation" value="${Number(p.hud?.evalAnimation ?? 1.1).toFixed(1)}">
          </label>
        </div>
        <p class="hint">Positive means White is ahead. The bar moves after each move that has an “Eval after move”.</p>
        <label class="field" style="margin-top:9px"><span>Dim clip (black layer)</span>
          <div class="range-row">
            <input type="range" min="0" max="0.5" step="0.01" data-proj="videoDim" data-unit="%" value="${Number(p.videoDim ?? 0)}">
            <span class="range-value">${Math.round(Number(p.videoDim ?? 0) * 100)}%</span>
          </div>
        </label>
        <p class="hint">Darkens only the source video. Try 10% on bright clips so the left evaluation bar and HUD stand out.</p>
        <label class="check" style="margin-top:6px"><input type="checkbox" data-proj="typing.enabled" ${p.typing?.enabled !== false ? 'checked' : ''}><span>Typewriter text reveal</span></label>
        <div class="field-grid two" style="margin-top:9px">
          <label class="field"><span>Reveal speed (chars/s)</span>
            <input class="input" type="number" step="1" min="5" max="120" data-proj="typing.rate" value="${Number(p.typing?.rate ?? 30)}">
          </label>
          <label class="field"><span>Reveal delay (s)</span>
            <input class="input" type="number" step="0.05" min="0" max="3" data-proj="typing.delay" value="${Number(p.typing?.delay ?? 0.25)}">
          </label>
        </div>
      </div>
      <div class="section">
        <div class="section-title">Freeze while cards type</div>
        <label class="check"><input type="checkbox" data-proj="freeze.enabled" ${p.freeze?.enabled !== false ? 'checked' : ''}><span>Freeze the video and mute dialogue while each explanation types in</span></label>
        <div class="field-grid two" style="margin-top:9px">
          <label class="field"><span>Default read pause after typing (s)</span>
            <input class="input" type="number" step="0.1" min="0" max="6" data-proj="freeze.duration" value="${Number(p.freeze?.duration ?? 1.2).toFixed(1)}">
          </label>
          <label class="field"><span>Total added to final video</span>
            <input class="input" type="text" id="freeze-added" value="${((() => { const pl = getPlan(); return pl ? `+${pl.extraSeconds.toFixed(1)}s` : '—'; })())}" disabled>
          </label>
        </div>
        <p class="hint">The source is held from the card’s appearance until the commentary has finished typing, then for this pause; the clip resumes afterwards. Keyboard clicks and move sounds play during the freeze. Each move can override this pause in its Timing section. The source timeline, waveform and move markers stay in source seconds; the export gets longer by the full typing freeze, the read pauses, and the Game Review hold when enabled. If a read pause outlasts Duration, the card extends to cover it.</p>
      </div>
      <div class="section">
        <div class="section-title">Output</div>
        <div class="field-grid two">
          <label class="field"><span>Resolution</span>
            <select class="input" id="proj-resolution">
              ${resOptions.map(([v, label]) => `<option value="${v}" ${v === res ? 'selected' : ''}>${label}</option>`).join('')}
            </select>
          </label>
          <label class="field"><span>Frame rate</span>
            <select class="input" data-proj="output.fps" data-number="true">
              ${[24, 30, 60].map((v) => `<option value="${v}" ${v === fps ? 'selected' : ''}>${v} fps</option>`).join('')}
            </select>
          </label>
        </div>
        <label class="field"><span>Export quality</span>
          <select class="input" data-proj="output.crf" data-number="true">
            <option value="14" ${crf === 14 ? 'selected' : ''}>Maximum · CRF 14</option>
            <option value="16" ${crf === 16 ? 'selected' : ''}>High · CRF 16</option>
            <option value="20" ${crf === 20 ? 'selected' : ''}>Balanced · CRF 20</option>
          </select>
        </label>
        <p class="hint">Rendering uses H.264 + AAC. The output always keeps the overlay layout at its design proportions.</p>
      </div>
      <div class="section">
        <div class="section-title">Danger zone</div>
        <button class="btn btn-xs btn-danger danger-btn" type="button" data-action="delete-project">Delete project…</button>
      </div>
    `;
  } else if (state.activeTab === 'audio') {
    const srcGain = Number(p.audio?.sourceGain ?? 1);
    const kb = p.audio?.keyboard || {};
    content = `
      <div class="section">
        <div class="section-title">Source audio</div>
        <div class="field">
          <span>Preview / export level</span>
          <div class="range-row">
            <input type="range" min="0" max="1" step="0.01" data-proj="audio.sourceGain" data-unit="%" value="${srcGain}">
            <span class="range-value">${Math.round(srcGain * 100)}%</span>
          </div>
        </div>
        <p class="hint">There is only one source audio track; the studio adds keyboard clacks on top when rendering.</p>
      </div>
      <div class="section">
        <div class="section-title">Move-made sounds</div>
        <label class="check"><input type="checkbox" data-proj="audio.moveSounds.enabled" ${p.audio?.moveSounds?.enabled !== false ? 'checked' : ''}><span>Add a move sound before the typing</span></label>
        <div class="field" style="margin-top:10px">
          <span>Move sound level</span>
          <div class="range-row">
            <input type="range" min="0" max="1" step="0.01" data-proj="audio.moveSounds.gain" data-unit="%" value="${Number(p.audio?.moveSounds?.gain ?? 0.7)}">
            <span class="range-value">${Math.round(Number(p.audio?.moveSounds?.gain ?? 0.7) * 100)}%</span>
          </div>
        </div>
        <div class="inline-actions" style="margin-top:10px">
          <button class="btn btn-xs btn-subtle" id="move-sound-test" type="button" data-action="move-sound-test">${ICONS.play} Test move sounds</button>
        </div>
        <p class="hint">Original sounds from the reference analysis. Book, Good, Best and Excellent use the standard chess-piece tick (White/Black variants). Great, Brilliant, Mistake, Inaccuracy and Blunder have their own effects, and Checkmate uses the chess.com CHECKMATE cue. Miss has no reference sound. Leave enough Reveal delay before typing so the sound can finish.</p>
      </div>
      <div class="section">
        <div class="section-title">Keyboard clacks</div>
        <label class="check"><input type="checkbox" data-proj="audio.keyboard.enabled" ${kb.enabled !== false ? 'checked' : ''}><span>Add clacks to moves in the export</span></label>
        <div class="field" style="margin-top:10px">
          <span>Clack level</span>
          <div class="range-row">
            <input type="range" min="0" max="1" step="0.01" data-proj="audio.keyboard.gain" data-unit="%" value="${Number(kb.gain ?? 0.6)}">
            <span class="range-value">${Math.round(Number(kb.gain ?? 0.6) * 100)}%</span>
          </div>
        </div>
        <div class="field" style="margin-top:9px">
          <span>Sound style</span>
          <select class="input" data-proj="audio.keyboard.mode">
            <option value="single" ${kb.mode !== 'double' && kb.mode !== 'typing' ? 'selected' : ''}>Single key clack</option>
            <option value="double" ${kb.mode === 'double' ? 'selected' : ''}>Double clack</option>
            <option value="typing" ${kb.mode === 'typing' ? 'selected' : ''}>Typing while the text reveals</option>
          </select>
        </div>
        <div class="inline-actions" style="margin-top:10px">
          <button class="btn btn-xs btn-subtle" id="audio-test" type="button" data-action="audio-test">${ICONS.play} Test clack</button>
        </div>
        <p class="hint">Every move has its own “Keyboard clacks” switch in the Move inspector. Typing mode plays single key clicks while the commentary types; Single/Double fire once when the card appears.</p>
      </div>
    `;
  } else {
    const r = p.review || {};
    const show = r.show !== false;
    const at = Number.isFinite(Number(r.at)) && r.at !== null ? Number(r.at) : '';
    const accW = r.accuracy?.white ?? 0;
    const accB = r.accuracy?.black ?? 0;
    const dim = Number(r.dim ?? 0.5);
    const cx = Number(r.center?.x ?? 680);
    const cy = Number(r.center?.y ?? 360);
    content = `
      <div class="section">
        <div class="section-title">Game review card</div>
        <label class="check"><input type="checkbox" data-proj="review.show" ${show ? 'checked' : ''}><span>Show the Game Review card at the end</span></label>
        <div class="field" style="margin-top:10px">
          <span>Appears at</span>
          <input class="input" type="number" step="0.1" min="0" data-proj="review.at" placeholder="Not set" value="${at === '' ? '' : Number(at).toFixed(1)}">
        </div>
        <label class="check" style="margin-top:10px"><input type="checkbox" data-proj="review.freeze" ${r.freeze !== false ? 'checked' : ''}><span>Freeze the final frame under the card</span></label>
        <div class="field-grid two" style="margin-top:9px">
          <label class="field"><span>Game Review hold (s)</span>
            <input class="input" type="number" step="0.1" min="0" max="30" data-proj="review.hold" value="${Number(r.hold ?? 4).toFixed(1)}">
          </label>
        </div>
        <div class="inline-actions">
          <button class="btn btn-xs btn-subtle" id="review-set-at" type="button" data-action="review-set-at">Set to playhead</button>
          <button class="btn btn-xs btn-subtle" id="review-preview" type="button" data-action="review-preview">${ICONS.play} Preview card</button>
        </div>
        <p class="hint">Move counts cover the ten move-quality classes (Brilliant, Great, Best … Blunder); a Checkmate finish is shown as its own # marker and is not counted. Enter the engine accuracy numbers below.</p>
        <p class="hint">“Appears at” is in source seconds. Typing freezes before that point are inserted into the exported video, so the card lands later in the final file. When frozen, put Appears at at the end of the clip: the final frame and silence are held for the Game Review hold after the source ends.</p>
      </div>
      <div class="section">
        <div class="section-title">Text &amp; accuracy</div>
        <label class="field"><span>Card title</span>
          <input class="input" type="text" data-proj="review.title" value="${esc(r.title || 'Game Review')}">
        </label>
        <label class="field" style="margin-top:9px"><span>Footer line (optional)</span>
          <input class="input" type="text" data-proj="review.footer" placeholder="Leave blank to hide" value="${esc(r.footer ?? '')}">
        </label>
        <div class="field-grid two" style="margin-top:9px">
          <label class="field"><span>White accuracy</span>
            <input class="input" type="number" step="0.1" min="0" max="100" data-proj="review.accuracy.white" value="${esc(accW)}">
          </label>
          <label class="field"><span>Black accuracy</span>
            <input class="input" type="number" step="0.1" min="0" max="100" data-proj="review.accuracy.black" value="${esc(accB)}">
          </label>
        </div>
      </div>
      <div class="section">
        <div class="section-title">Look &amp; placement</div>
        <div class="field">
          <span>Background dim behind the card</span>
          <div class="range-row">
            <input type="range" min="0" max="0.9" step="0.01" data-proj="review.dim" data-unit="%" value="${dim}">
            <span class="range-value">${Math.round(dim * 100)}%</span>
          </div>
        </div>
        <div class="field-grid two" style="margin-top:9px">
          <label class="field"><span>Card centre X</span>
            <input class="input" type="number" step="1" data-proj="review.center.x" value="${Math.round(cx)}">
          </label>
          <label class="field"><span>Card centre Y</span>
            <input class="input" type="number" step="1" data-proj="review.center.y" value="${Math.round(cy)}">
          </label>
        </div>
        <p class="hint">You can also drag the card while it is visible in the preview.</p>
      </div>
    `;
  }

  els.inspector.innerHTML = tabsHtml() + content;
}

function renderPlayerRow(side, player, avatarSrc) {
  const initial = (player.name || (side === 'white' ? 'W' : 'B')).slice(0, 1).toUpperCase();
  const thumb = avatarSrc
    ? `<img class="avatar-thumb" src="${esc(avatarSrc)}" alt="${esc(player.name || side)} avatar">`
    : `<div class="avatar-thumb placeholder" aria-hidden="true">${esc(initial)}</div>`;
  return `<div class="player-row">
    ${thumb}
    <div class="player-main">
      <div class="player-badge">${side === 'white' ? 'White' : 'Black'}</div>
      <input class="input" type="text" data-proj="players.${side}.name" value="${esc(player.name || '')}" placeholder="${side === 'white' ? 'White' : 'Black'}" maxlength="40">
    </div>
    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-avatar-input="${side}" hidden>
    <button class="btn btn-xs btn-subtle" type="button" data-action="avatar" data-side="${side}">Avatar</button>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Inspector interactions (delegated)                                 */
/* ------------------------------------------------------------------ */
function readControlValue(target, field) {
  if (target.type === 'checkbox') return target.checked;
  if (target.tagName === 'SELECT') {
    if (target.dataset.number === 'true') {
      const n = Number(target.value);
      return Number.isFinite(n) ? n : undefined;
    }
    return target.value;
  }
  if (target.type === 'number' || target.type === 'range') {
    if (target.value.trim() === '') {
      return field === 'eval' || field === 'review.at' || field === 'readPause' ? null : undefined;
    }
    const n = Number(target.value);
    return Number.isFinite(n) ? n : undefined;
  }
  return target.value;
}

function handleFieldChange(target) {
  if (target.matches?.('input[data-avatar-input]')) {
    const side = target.dataset.avatarInput;
    const file = target.files?.[0];
    target.value = '';
    if (file) uploadAvatar(side, file);
    return;
  }
  if (target.id === 'proj-resolution') {
    const [w, h] = target.value.split('x').map(Number);
    if (!state.project || !Number.isFinite(w) || !Number.isFinite(h)) return;
    state.project.output.width = w;
    state.project.output.height = h;
    afterProjectEdit('output.width');
    return;
  }
  const isEvent = target.dataset?.ev != null;
  const isProject = target.dataset?.proj != null;
  if (!isEvent && !isProject) return;
  const field = isEvent ? target.dataset.ev : target.dataset.proj;
  const value = readControlValue(target, field);
  if (value === undefined) return;

  if (isEvent) {
    const ev = currentEvent();
    if (!ev) return;
    setByPath(ev, field, value);
    constrainEvent(ev, field, target);
    refreshRangeLabel(target);
    afterEventEdit(ev, field);
  } else {
    setByPath(state.project, field, value);
    constrainProject(field, target);
    refreshRangeLabel(target);
    afterProjectEdit(field);
  }
}

function handleLiveInput(target) {
  if (!target.matches?.('[data-ev],[data-proj]')) return;
  const type = target.type;
  if (type === 'number' || type === 'checkbox' || target.tagName === 'SELECT') return;
  handleFieldChange(target);
}

function refreshRangeLabel(target) {
  if (target.type !== 'range') return;
  const out = target.closest('.range-row')?.querySelector('.range-value');
  if (!out) return;
  const val = Number(target.value);
  out.textContent = target.dataset.unit === '%' ? `${Math.round(val * 100)}%` : String(Math.round(val));
}

function constrainEvent(ev, field, target) {
  const dur = state.duration || 0;
  if (field === 'at') {
    ev.at = clamp(Number((Number(ev.at) || 0).toFixed(3)), 0, Math.max(0, dur - 0.05));
    if (ev.at + Number(ev.dur || 0) > dur) ev.dur = Math.max(0.2, round2(dur - ev.at));
    if (target) target.value = String(Number(Number(ev.at).toFixed(3)));
  } else if (field === 'dur') {
    ev.dur = clamp(round2(Number(ev.dur) || 0), 0.2, Math.max(0.2, dur - Number(ev.at || 0)));
    if (target) target.value = Number(ev.dur).toFixed(1);
  } else if (field === 'readPause') {
    if (ev.readPause === null || ev.readPause === undefined || ev.readPause === '') {
      ev.readPause = null;
      if (target) target.value = '';
    } else {
      ev.readPause = clamp(round2(Number(ev.readPause) || 0), 0, 30);
      if (target) target.value = Number(ev.readPause).toFixed(1);
    }
  } else if (field === 'width') {
    ev.width = clamp(Math.round(Number(ev.width) || 423), 260, 560);
  } else if (field === 'eval') {
    if (ev.eval !== null && ev.eval !== undefined && ev.eval !== '') ev.eval = round2(Number(ev.eval) || 0);
    else ev.eval = null;
  } else if (field === 'badge.cx') {
    ev.badge = ev.badge || {};
    ev.badge.cx = clamp(Number(ev.badge.cx) || 0, 0, 1280);
  } else if (field === 'badge.cy') {
    ev.badge = ev.badge || {};
    ev.badge.cy = clamp(Number(ev.badge.cy) || 0, 0, 720);
  } else if (field === 'banner.x') {
    ev.banner = ev.banner || {};
    ev.banner.x = clamp(Number(ev.banner.x) || 0, -400, 1280);
  } else if (field === 'banner.y') {
    ev.banner = ev.banner || {};
    ev.banner.y = clamp(Number(ev.banner.y) || 0, -100, 720);
  }
  if (ev.badge) { ev.badge.cx = Math.round(Number(ev.badge.cx) || 0); ev.badge.cy = Math.round(Number(ev.badge.cy) || 0); }
  if (ev.banner) { ev.banner.x = Math.round(Number(ev.banner.x) || 0); ev.banner.y = Math.round(Number(ev.banner.y) || 0); }
}

function constrainProject(field, target) {
  const p = state.project;
  if (!p) return;
  if (field === 'audio.sourceGain' || field === 'audio.keyboard.gain' || field === 'audio.moveSounds.gain') {
    setByPath(p, field, clamp(Number(getByPath(p, field)) || 0, 0, 1));
  } else if (field === 'videoDim') {
    p.videoDim = clamp(Number(p.videoDim) || 0, 0, 0.8);
  } else if (field === 'review.dim') {
    p.review.dim = clamp(Number(p.review.dim) || 0, 0, 0.95);
  } else if (field === 'hud.evalStart') {
    p.hud.evalStart = clamp(Number(p.hud.evalStart) || 0, -30, 30);
    if (target) target.value = Number(p.hud.evalStart).toFixed(1);
  } else if (field === 'hud.evalAnimation') {
    p.hud.evalAnimation = clamp(Number(p.hud.evalAnimation) || 0, 0, 10);
  } else if (field === 'typing.rate') {
    p.typing.rate = clamp(Number(p.typing.rate) || 30, 5, 120);
    if (target) target.value = p.typing.rate;
  } else if (field === 'typing.delay') {
    p.typing.delay = clamp(Number(p.typing.delay) || 0, 0, 3);
    if (target) target.value = p.typing.delay;
  } else if (field === 'freeze.duration') {
    p.freeze.duration = clamp(Number(p.freeze.duration) || 0, 0, 6);
    if (target) target.value = Number(p.freeze.duration).toFixed(1);
  } else if (field === 'review.accuracy.white' || field === 'review.accuracy.black') {
    const v = clamp(Number(getByPath(p, field)) || 0, 0, 100);
    setByPath(p, field, v);
  } else if (field === 'review.center.x') {
    p.review.center.x = clamp(Number(p.review.center.x) || 0, 0, 1280);
    if (target) target.value = Math.round(p.review.center.x);
  } else if (field === 'review.center.y') {
    p.review.center.y = clamp(Number(p.review.center.y) || 0, 0, 720);
    if (target) target.value = Math.round(p.review.center.y);
  } else if (field === 'review.at') {
    if (p.review.at === null || p.review.at === undefined) return;
    p.review.at = clamp(round2(Number(p.review.at) || 0), 0, Math.max(0, state.duration));
    if (target) target.value = Number(p.review.at).toFixed(1);
  } else if (field === 'review.hold') {
    p.review.hold = clamp(Number(p.review.hold) || 0, 0, 30);
    if (target) target.value = Number(p.review.hold).toFixed(1);
  } else if (field === 'output.fps') {
    p.output.fps = clamp(Number(p.output.fps) || 30, 1, 120);
  } else if (field === 'output.crf') {
    p.output.crf = clamp(Number(p.output.crf) || 16, 1, 40);
  }
}

function afterEventEdit(ev, field) {
  state.dirty = true;
  setSaveState('dirty', 'Unsaved');
  updateEventDerivedUI(ev);
  if (field === 'classification') renderInspector();
  refreshMoveList();
  syncOutputTimeFromSource();
  drawPreview();
  drawTimeline();
  scheduleSave();
}

function afterProjectEdit(field) {
  state.dirty = true;
  setSaveState('dirty', 'Unsaved');
  const p = state.project;
  if (!p) return;
  if (field === 'name') updateProjectSelectLabel();
  if (field.startsWith('audio')) applyAudioSettings();
  if (field === 'review.show' || field === 'review.at' || field === 'review.title' || field === 'review.footer' || field.startsWith('review.') || field.startsWith('players.') || field.startsWith('hud.') || field.startsWith('typing.')) {
    refreshReviewButton();
  }
  if (field === 'players.white.name' || field === 'players.black.name') {
    updateEventDerivedUI(currentEvent());
  }
  if (field.startsWith('freeze.') || field.startsWith('typing.') || field === 'output.fps' || field.startsWith('review.')) {
    const added = els.inspector.querySelector('#freeze-added');
    const pl = getPlan();
    if (added && pl) added.value = `+${pl.extraSeconds.toFixed(1)}s`;
  }
  syncOutputTimeFromSource();
  drawPreview();
  drawTimeline();
  updateChrome();
  scheduleSave();
}

function onInspectorClick(e) {
  const btn = e.target.closest('button[data-action], button[data-tab]');
  if (!btn || !els.inspector.contains(btn)) return;
  if (btn.dataset.tab) {
    state.activeTab = btn.dataset.tab;
    renderInspector();
    return;
  }
  switch (btn.dataset.action) {
    case 'back': deselectEvent(); break;
    case 'duplicate': duplicateEvent(); break;
    case 'delete': deleteEvent(); break;
    case 'side': {
      const ev = currentEvent();
      if (!ev) return;
      ev.side = btn.dataset.side === 'black' ? 'black' : 'white';
      const buttons = $$('button[data-action="side"]', els.inspector);
      for (const b of buttons) b.classList.toggle('active', b.dataset.side === ev.side);
      afterEventEdit(ev, 'side');
      break;
    }
    case 'avatar': {
      const row = btn.closest('.player-row');
      row?.querySelector('input[data-avatar-input]')?.click();
      break;
    }
    case 'delete-project': deleteProject(); break;
    case 'ev-set-at': setSelectedEventAtPlayhead(); break;
    case 'ev-preview': previewMove(); break;
    case 'review-set-at': setReviewAtPlayhead(); break;
    case 'review-preview': previewReview(); break;
    case 'audio-test': {
      auditionKeyboard();
      break;
    }
    case 'move-sound-test': {
      auditionMoveSounds();
      break;
    }
    default: break;
  }
}

function onInspectorChange(e) {
  const target = e.target;
  if (!(target instanceof Element)) return;
  if (target.matches('input[data-avatar-input]')) {
    handleFieldChange(target);
    return;
  }
  if (target.id === 'proj-resolution') {
    handleFieldChange(target);
    return;
  }
  if (!target.matches('[data-ev],[data-proj]')) return;
  if (target.type === 'range' || target.type === 'text' || target.type === 'textarea') return;
  handleFieldChange(target);
}

function onInspectorInput(e) {
  const target = e.target;
  if (target instanceof Element) handleLiveInput(target);
}

/* ------------------------------------------------------------------ */
/* Event actions                                                       */
/* ------------------------------------------------------------------ */
function selectEvent(id, { seek = true } = {}) {
  const ev = state.project?.events?.find((e) => e.id === id);
  if (!ev) return;
  if (state.playing) pausePlayback();
  state.selectedEventId = id;
  if (seek) seekTo(eventSettledTime(ev));
  renderInspector();
  refreshMoveList();
  drawPreview();
  drawTimeline();
}

function deselectEvent() {
  if (state.selectedEventId == null) return;
  state.selectedEventId = null;
  renderInspector();
  refreshMoveList();
  drawPreview();
  drawTimeline();
}

function suggestedMoveMeta() {
  const events = sortedEvents();
  const last = events[events.length - 1];
  if (!last) return { side: 'white', moveNo: '1' };
  const n = parseInt(String(last.moveNo || '1'), 10) || 1;
  if (last.side === 'black') return { side: 'white', moveNo: String(n + 1) };
  return { side: 'black', moveNo: `${n}...` };
}

function addEvent() {
  if (!state.project) return;
  if (!(state.duration > 0)) { showToast('Load a video source before adding moves.', 'error'); return; }
  if (state.playing) pausePlayback();
  const at = clamp(round1(state.currentTime), 0, Math.max(0, state.duration - 0.1));
  const remaining = state.duration - at;
  const dur = Math.max(1, Math.min(6.5, remaining));
  const suggestion = suggestedMoveMeta();
  const ev = {
    id: uid('move'),
    at,
    dur: round1(dur),
    side: suggestion.side,
    moveNo: suggestion.moveNo,
    notation: 'New Move',
    classification: 'best',
    body: '',
    betterWas: '',
    tag: '',
    eval: null,
    width: 423,
    banner: { x: 320, y: 150 },
    badge: { cx: 1080, cy: 180 },
    clack: true,
  };
  state.project.events.push(ev);
  state.dirty = true;
  setSaveState('dirty', 'Unsaved');
  selectEvent(ev.id, { seek: true });
  scheduleSave();
  setTimeout(() => { $('#inspector [data-ev="notation"]')?.focus(); }, 30);
}

function duplicateEvent() {
  const ev = currentEvent();
  if (!ev) return;
  const copy = clone(ev);
  copy.id = uid('move');
  copy.at = clamp(round1(Number(ev.at) + Number(ev.dur) + 0.15), 0, Math.max(0, state.duration - Number(ev.dur)));
  state.project.events.push(copy);
  state.dirty = true;
  setSaveState('dirty', 'Unsaved');
  selectEvent(copy.id, { seek: true });
  scheduleSave();
  showToast('Move duplicated');
}

function deleteEvent() {
  const ev = currentEvent();
  if (!ev) return;
  if (!window.confirm(`Delete “${autoTitleFor(ev)}”? This cannot be undone.`)) return;
  state.project.events = state.project.events.filter((e) => e.id !== ev.id);
  state.selectedEventId = null;
  state.dirty = true;
  setSaveState('dirty', 'Unsaved');
  renderInspector();
  refreshMoveList();
  syncOutputTimeFromSource();
  drawPreview();
  drawTimeline();
  scheduleSave();
  showToast('Move deleted');
}

function setSelectedEventAtPlayhead() {
  const ev = currentEvent();
  if (!ev) return;
  ev.at = clamp(round1(state.currentTime), 0, Math.max(0, state.duration - 0.1));
  if (ev.at + ev.dur > state.duration) ev.dur = Math.max(0.2, round1(state.duration - ev.at));
  const atInput = els.inspector.querySelector('[data-ev="at"]');
  if (atInput) atInput.value = ev.at.toFixed(1);
  const durInput = els.inspector.querySelector('[data-ev="dur"]');
  if (durInput) durInput.value = Number(ev.dur).toFixed(1);
  afterEventEdit(ev, 'at');
  seekTo(clamp(ev.at + 0.8, 0, state.duration));
}

function previewMove() {
  const ev = currentEvent();
  if (!ev) return;
  if (!state.videoPlayable) {
    seekTo(eventSettledTime(ev));
    showToast('Browser preview is unavailable — showing the settled overlay instead.');
    return;
  }
  pausePlayback();
  seekTo(ev.at, { pause: false });
  startPlayback();
}

function setReviewAtPlayhead() {
  if (!state.project) return;
  const r = state.project.review;
  r.at = clamp(round1(state.currentTime), 0, Math.max(0, state.duration));
  const input = els.inspector.querySelector('[data-proj="review.at"]');
  if (input) input.value = Number(r.at).toFixed(1);
  afterProjectEdit('review.at');
  seekToReviewCard();
}

function previewReview() {
  if (!state.project) return;
  const r = state.project.review;
  if (r.show === false) { showToast('The Game Review card is hidden. Tick “Show the Game Review card” first.'); return; }
  if (!Number.isFinite(Number(r.at))) { showToast('Set a time for the Game Review card first.'); return; }
  pausePlayback();
  seekToReviewCard();
}

/* ------------------------------------------------------------------ */
/* Project actions                                                    */
/* ------------------------------------------------------------------ */
async function uploadAvatar(side, file) {
  if (!state.project) return;
  const ext = fileExt(file.name);
  if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
    showToast('Choose a PNG, JPG, WebP or GIF image.', 'error');
    return;
  }
  try {
    const name = `avatar-${side}-${Date.now()}${ext}`;
    await uploadFile(`/api/projects/${encodeURIComponent(state.projectId)}/media?kind=image&name=${encodeURIComponent(name)}`, file);
    state.project.players[side].avatar = name;
    state.assets.avatars[side] = await loadImageElement(`/media/${encodeURIComponent(state.projectId)}/${encodeURIComponent(name)}?v=${Date.now()}`);
    state.dirty = true;
    setSaveState('dirty', 'Unsaved');
    drawPreview();
    renderInspector();
    updateChrome();
    scheduleSave();
    showToast(`${side === 'white' ? 'White' : 'Black'} avatar updated`);
  } catch (err) {
    showToast(`Avatar upload failed: ${err.message}`, 'error');
  }
}

async function deleteProject() {
  if (!state.projectId || !state.project) return;
  if (!window.confirm(`Delete “${state.project.name}” and all its exports? This cannot be undone.`)) return;
  const id = state.projectId;
  try {
    await flushSave();
    await api(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (err) {
    showToast(`Could not delete project: ${err.message}`, 'error');
    return;
  }
  await refreshProjects();
  state.project = null;
  state.projectId = null;
  state.selectedEventId = null;
  state.currentTime = 0;
  state.duration = 0;
  state.videoPlayable = false;
  state.playing = false;
  pausePlayback();
  detachVideo();
  localStorage.removeItem('crs.lastProject');
  renderInspector();
  refreshMoveList();
  updateChrome();
  updateTransport();
  drawPreview();
  drawTimeline();
  const next = state.projects[0];
  if (next) {
    await openProject(next.id, { initial: true });
  } else {
    showPreviewEmpty('No projects yet.\nCreate a new project to get started.');
    openNewProjectDialog();
  }
  showToast('Project deleted');
}

/* ------------------------------------------------------------------ */
/* Preview + timeline pointer interaction                             */
/* ------------------------------------------------------------------ */
function canvasPoint(evt) {
  const r = els.previewCanvas.getBoundingClientRect();
  return {
    x: ((evt.clientX - r.left) / r.width) * 1280,
    y: ((evt.clientY - r.top) / r.height) * 720,
  };
}

function inRect(p, r, pad = 0) {
  return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
}

function hitTestPreview(point) {
  if (!state.project) return null;
  const plan = getPlan();
  const overlayProject = overlayProjectOf(plan);
  const t = state.outputTime;
  if (reviewAlphaAt(overlayProject, t) > 0.2) {
    const r = reviewGeometry(overlayProject);
    if (inRect(point, r)) return { type: 'review' };
  }
  const evs = activeEvents(overlayProject, t);
  for (let i = evs.length - 1; i >= 0; i--) {
    const ev = evs[i];
    const g = annotationGeometry(els.previewCtx, overlayProject, ev);
    const dx = point.x - g.badge.cx;
    const dy = point.y - g.badge.cy;
    if (dx * dx + dy * dy <= (g.badge.r + 6) ** 2) return { type: 'badge', ev, geometry: g };
    if (inRect(point, g.banner)) return { type: 'banner', ev, geometry: g };
  }
  return null;
}

function onPreviewPointerDown(e) {
  if (e.button !== 0) return;
  if (!state.project) return;
  const point = canvasPoint(e);
  const hit = hitTestPreview(point);
  if (!hit) return;
  e.preventDefault();
  if (state.playing) pausePlayback();
  if (hit.type === 'review') {
    const r = reviewGeometry(state.project);
    const center = state.project.review.center || { x: 680, y: 360 };
    state.drag = {
      kind: 'preview', type: 'review', pointerId: e.pointerId,
      offX: point.x - Number(center.x ?? 680), offY: point.y - Number(center.y ?? 360),
      rect: r,
    };
  } else {
    const ev = hit.ev;
    if (ev.id !== state.selectedEventId) selectEvent(ev.id, { seek: false });
    const g = annotationGeometry(els.previewCtx, state.project, ev);
    if (hit.type === 'badge') {
      state.drag = {
        kind: 'preview', type: 'badge', pointerId: e.pointerId, id: ev.id,
        offX: point.x - g.badge.cx, offY: point.y - g.badge.cy,
      };
    } else {
      state.drag = {
        kind: 'preview', type: 'banner', pointerId: e.pointerId, id: ev.id,
        offX: point.x - g.banner.x, offY: point.y - g.banner.y,
        h: g.banner.h, w: g.banner.w,
      };
    }
  }
  try { els.previewCanvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  els.previewCanvas.style.cursor = 'grabbing';
  drawPreview();
}

function onPreviewPointerMove(e) {
  if (state.drag?.kind === 'preview' && e.pointerId === state.drag.pointerId) {
    const point = canvasPoint(e);
    const d = state.drag;
    if (d.type === 'review' && state.project) {
      const r = d.rect;
      const x = clamp(Math.round(point.x - d.offX), r.w / 2, 1280 - r.w / 2);
      const y = clamp(Math.round(point.y - d.offY), r.h / 2, 720 - r.h / 2);
      state.project.review.center = { x, y };
      syncPositionInputs();
    } else {
      const ev = state.project?.events?.find((x) => x.id === d.id);
      if (ev) {
        if (d.type === 'badge') {
          ev.badge = ev.badge || {};
          ev.badge.cx = Math.round(clamp(point.x - d.offX, 0, 1280));
          ev.badge.cy = Math.round(clamp(point.y - d.offY, 0, 720));
        } else {
          ev.banner = ev.banner || {};
          ev.banner.x = Math.round(clamp(point.x - d.offX, -ev.width + 140, 1280 - 80));
          ev.banner.y = Math.round(clamp(point.y - d.offY, -60, 720 - 70));
        }
        syncPositionInputs();
      }
    }
    state.dirty = true;
    setSaveState('dirty', 'Unsaved');
    drawPreview();
    scheduleSave();
    return;
  }
  if (!state.drag && state.project) {
    const hit = hitTestPreview(canvasPoint(e));
    els.previewCanvas.style.cursor = hit ? 'grab' : 'default';
  }
}

function endPreviewDrag(e) {
  if (state.drag?.kind !== 'preview') return;
  try { els.previewCanvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  state.drag = null;
  els.previewCanvas.style.cursor = 'grab';
  scheduleSave();
  refreshMoveList();
  drawPreview();
}

function syncPositionInputs() {
  const ev = currentEvent();
  const setVal = (sel, value) => {
    const el = els.inspector.querySelector(sel);
    if (el && document.activeElement !== el) el.value = value;
  };
  if (ev) {
    setVal('[data-ev="badge.cx"]', Math.round(ev.badge?.cx ?? 0));
    setVal('[data-ev="badge.cy"]', Math.round(ev.badge?.cy ?? 0));
    setVal('[data-ev="banner.x"]', Math.round(ev.banner?.x ?? 0));
    setVal('[data-ev="banner.y"]', Math.round(ev.banner?.y ?? 0));
  }
  const r = state.project?.review;
  if (r) {
    setVal('[data-proj="review.center.x"]', Math.round(r.center?.x ?? 680));
    setVal('[data-proj="review.center.y"]', Math.round(r.center?.y ?? 360));
  }
}

function resizeTimelineCanvas() {
  const canvas = els.timelineCanvas;
  if (!canvas) return;
  const wrap = canvas.parentElement;
  const cssW = Math.max(1, wrap.clientWidth);
  const cssH = 90;
  const dpr = window.devicePixelRatio || 1;
  state.timelineW = cssW;
  state.timelineH = cssH;
  state.timelineDpr = dpr;
  const bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  drawTimeline();
}

function timelineTimeFromX(x) {
  const r = els.timelineCanvas.getBoundingClientRect();
  const ratio = clamp((x - r.left) / r.width, 0, 1);
  return ratio * (state.duration || 0);
}

function hitTestTimelineEvent(x) {
  if (!state.project || !(state.duration > 0)) return null;
  const r = els.timelineCanvas.getBoundingClientRect();
  const px = x - r.left;
  const W = r.width;
  const events = sortedEvents();
  let containing = null;
  for (const ev of events) {
    const x1 = (Number(ev.at) / state.duration) * W;
    const x2 = ((Number(ev.at) + Number(ev.dur || 0)) / state.duration) * W;
    if (px >= Math.min(x1, x2) - 3 && px <= Math.max(x1, x2) + 3) containing = ev;
  }
  if (containing) return containing;
  let nearest = null;
  let best = 7;
  for (const ev of events) {
    const dist = Math.abs((Number(ev.at) / state.duration) * W - px);
    if (dist < best) { best = dist; nearest = ev; }
  }
  return nearest;
}

function onTimelinePointerDown(e) {
  if (e.button !== 0 || !state.project || !(state.duration > 0)) return;
  e.preventDefault();
  pausePlayback();
  const r = els.timelineCanvas.getBoundingClientRect();
  const y = e.clientY - r.top;
  if (y < 21) {
    const ev = hitTestTimelineEvent(e.clientX);
    if (ev) {
      if (ev.id !== state.selectedEventId) selectEvent(ev.id, { seek: false });
      state.drag = { kind: 'timeline', type: 'marker', pointerId: e.pointerId, id: ev.id };
      try { els.timelineCanvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      return;
    }
  }
  state.drag = { kind: 'timeline', type: 'seek', pointerId: e.pointerId };
  try { els.timelineCanvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  seekTo(timelineTimeFromX(e.clientX));
}

function onTimelinePointerMove(e) {
  if (state.drag?.kind !== 'timeline' || e.pointerId !== state.drag.pointerId) return;
  if (state.drag.type === 'seek') {
    seekTo(timelineTimeFromX(e.clientX), { pause: false });
    return;
  }
  const ev = state.project?.events?.find((x) => x.id === state.drag.id);
  if (!ev) return;
  const t = clamp(round1(timelineTimeFromX(e.clientX)), 0, Math.max(0, state.duration - 0.05));
  ev.at = t;
  const atInput = els.inspector.querySelector('[data-ev="at"]');
  if (atInput && document.activeElement !== atInput) atInput.value = t.toFixed(1);
  state.dirty = true;
  setSaveState('dirty', 'Unsaved');
  syncOutputTimeFromSource();
  drawPreview();
  drawTimeline();
  scheduleSave();
}

function endTimelineDrag(e) {
  if (state.drag?.kind !== 'timeline') return;
  try { els.timelineCanvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  const type = state.drag.type;
  state.drag = null;
  if (type === 'marker') {
    refreshMoveList();
    drawTimeline();
    scheduleSave();
  }
}

/* Timeline drawing */
function niceTimeStep(duration, width) {
  const target = Math.max(4, Math.floor(width / 95));
  const raw = duration / target;
  const steps = [0.5, 1, 2, 5, 10, 15, 20, 30, 60, 120, 300, 600, 900, 1800, 3600];
  return steps.find((s) => s >= raw) || 3600;
}

function drawTimeline() {
  const canvas = els.timelineCanvas;
  if (!canvas) return;
  const ctx = els.timelineCtx;
  const W = state.timelineW || canvas.parentElement?.clientWidth || 1;
  const H = state.timelineH || 90;
  const dpr = state.timelineDpr || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#11110f';
  ctx.fillRect(0, 0, W, H);

  const duration = state.duration || 0;
  if (!state.project || duration <= 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(18, H / 2, W - 36, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.font = '10px CR-Regular';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Add a source video to see its timeline', 18, 34);
    return;
  }
  const xOf = (t) => (clamp(t, 0, duration) / duration) * W;
  const waveTop = 27, waveBottom = 67, mid = (waveTop + waveBottom) / 2, half = (waveBottom - waveTop) / 2;

  // waveform
  const peaks = state.waveform?.peaks;
  if (peaks && peaks.length) {
    ctx.fillStyle = 'rgba(221, 217, 207, 0.17)';
    for (let x = 0; x < W; x += 2) {
      const i = Math.min(peaks.length - 1, Math.floor((x / W) * peaks.length));
      const amp = peaks[i] || 0;
      const h = Math.max(1, amp * half);
      ctx.fillRect(x, mid - h, 1.4, h * 2);
    }
  } else {
    ctx.fillStyle = 'rgba(221, 217, 207, 0.1)';
    ctx.fillRect(0, mid, W, 1);
  }

  // time labels
  const step = niceTimeStep(duration, W);
  ctx.font = '10px CR-Regular';
  ctx.fillStyle = 'rgba(226, 222, 213, 0.35)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const first = 0;
  for (let t = first; t <= duration + 0.001; t += step) {
    const x = xOf(t);
    ctx.fillStyle = 'rgba(226, 222, 213, 0.15)';
    ctx.fillRect(Math.min(W - 1, Math.max(0, x)), waveBottom + 3, 1, 5);
    ctx.fillStyle = 'rgba(226, 222, 213, 0.35)';
    const label = formatTime(t, 0);
    const lx = clamp(x, 15, W - 15);
    ctx.fillText(label, lx, H - 5);
  }

  // review marker
  const r = state.project.review;
  if (r?.show !== false && Number.isFinite(Number(r.at))) {
    const rx = xOf(Number(r.at));
    ctx.save();
    ctx.strokeStyle = 'rgba(238, 235, 229, 0.28)';
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rx, 22);
    ctx.lineTo(rx, waveBottom + 4);
    ctx.stroke();
    ctx.restore();
  }

  // event bars
  const events = sortedEvents();
  const drawEv = (ev) => {
    if (!(state.duration > 0)) return;
    const meta = classMeta(ev.classification);
    const x1 = xOf(Number(ev.at) || 0);
    const x2 = xOf((Number(ev.at) || 0) + (Number(ev.dur) || 0));
    const left = Math.min(x1, x2);
    const w = Math.max(4, Math.abs(x2 - x1));
    const selected = ev.id === state.selectedEventId;
    const y = selected ? 3 : 4;
    const h = selected ? 15 : 13;
    ctx.save();
    ctx.globalAlpha = selected ? 1 : 0.92;
    fillRound(ctx, left, y, w, h, 5, meta.color);
    if (selected) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(left - 0.5, y - 0.5, w + 1, h + 1, 5.5) : null;
      ctx.stroke();
    }
    ctx.restore();
  };
  for (const ev of events) if (ev.id !== state.selectedEventId) drawEv(ev);
  const selected = events.find((ev) => ev.id === state.selectedEventId);
  if (selected) drawEv(selected);

  // review chip above the event bars so it stays readable when a move ends at the same time
  if (r?.show !== false && Number.isFinite(Number(r.at))) {
    const rx = xOf(Number(r.at));
    ctx.save();
    const chipW = 44, chipH = 15;
    const cx = clamp(rx - chipW / 2, 2, W - chipW - 2);
    fillRound(ctx, cx, 4, chipW, chipH, 5, 'rgba(244, 241, 234, 0.16)');
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    rr(ctx, cx + 0.5, 4.5, chipW - 1, chipH - 1, 5);
    ctx.stroke();
    ctx.font = '9px CR-Medium';
    ctx.fillStyle = 'rgba(246, 243, 237, 0.94)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Review', cx + chipW / 2, 11.8);
    ctx.restore();
  }

  // playhead
  const px = xOf(state.currentTime);
  ctx.save();
  ctx.strokeStyle = 'rgba(243, 241, 236, 0.92)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(px, 0);
  ctx.lineTo(px, H - 1);
  ctx.stroke();
  ctx.fillStyle = '#f3f1ec';
  ctx.beginPath();
  ctx.moveTo(px - 5, 0);
  ctx.lineTo(px + 5, 0);
  ctx.lineTo(px, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* New project dialog                                                */
/* ------------------------------------------------------------------ */
function openNewProjectDialog() {
  state.newProjectFile = null;
  state.newProjectTouched = false;
  state.newProjectBusy = false;
  els.newName.value = '';
  els.newFile.value = '';
  els.newDropzone.classList.remove('has-file', 'dragover');
  els.newDzMain.textContent = 'Click or drop a video here';
  els.newDzSub.textContent = 'MP4, MOV, WebM or MKV · MP4 (H.264) previews best';
  els.newError.hidden = true;
  els.newError.textContent = '';
  els.newProgress.hidden = true;
  els.newBar.style.width = '0%';
  els.newSubmit.disabled = false;
  els.newCancel.disabled = false;
  if (!els.newDialog.open) els.newDialog.showModal();
  setTimeout(() => els.newName.focus(), 30);
}

function setNewProjectFile(file) {
  if (!file) return;
  const ext = fileExt(file.name);
  const allowed = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'];
  if (!allowed.includes(ext)) {
    state.newProjectFile = null;
    els.newFile.value = '';
    els.newDropzone.classList.remove('has-file');
    els.newDzMain.textContent = 'Click or drop a video here';
    els.newDzSub.textContent = 'MP4, MOV, WebM or MKV · MP4 (H.264) previews best';
    els.newError.textContent = 'Please choose a video file (MP4, MOV, WebM, MKV or AVI).';
    els.newError.hidden = false;
    return;
  }
  state.newProjectFile = file;
  els.newDropzone.classList.add('has-file');
  els.newDzMain.textContent = file.name;
  els.newDzSub.textContent = `${formatBytes(file.size)} · click to choose a different file`;
  els.newError.hidden = true;
  if (!state.newProjectTouched) {
    const clean = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    if (clean) els.newName.value = clean;
  }
}

async function createProjectFromForm(e) {
  e.preventDefault();
  if (state.newProjectBusy) return;
  const name = els.newName.value.trim() || 'Untitled review';
  const file = state.newProjectFile;
  if (!file) {
    els.newError.textContent = 'Choose a source video first.';
    els.newError.hidden = false;
    return;
  }
  state.newProjectBusy = true;
  els.newError.hidden = true;
  els.newSubmit.disabled = true;
  els.newCancel.disabled = true;
  els.newProgress.hidden = false;
  els.newBar.style.width = '0%';
  els.newLabel.textContent = 'Creating project…';
  els.newPct.textContent = '0%';
  let createdId = null;
  try {
    const { project } = await api('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    createdId = project.id;
    const ext = fileExt(file.name) || '.mp4';
    const filename = `source${ext}`;
    els.newLabel.textContent = 'Uploading video…';
    await uploadFile(
      `/api/projects/${encodeURIComponent(createdId)}/media?kind=video&name=${encodeURIComponent(filename)}`,
      file,
      (p) => {
        const pct = Math.round(p * 100);
        els.newBar.style.width = `${pct}%`;
        els.newPct.textContent = `${pct}%`;
      },
    );
    project.video = filename;
    els.newLabel.textContent = 'Preparing timeline…';
    els.newBar.style.width = '100%';
    els.newPct.textContent = '100%';
    // Persist the video reference before asking the server to probe it.
    await api(`/api/projects/${encodeURIComponent(createdId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(project),
    });
    let info = null;
    try { info = await api(`/api/projects/${encodeURIComponent(createdId)}/info`); } catch { /* ignore */ }
    if (info?.duration && project.review) {
      project.review.at = project.review.freeze !== false
        ? info.duration
        : Math.max(0, round1(info.duration - 7));
      await api(`/api/projects/${encodeURIComponent(createdId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(project),
      });
    }
    els.newDialog.close();
    await refreshProjects();
    await openProject(createdId, { initial: true });
    showToast('Project created');
  } catch (err) {
    console.error(err);
    if (createdId) {
      try { await api(`/api/projects/${encodeURIComponent(createdId)}`, { method: 'DELETE' }); } catch { /* ignore */ }
    }
    els.newError.textContent = `Could not create the project: ${err.message}`;
    els.newError.hidden = false;
    els.newLabel.textContent = 'Something went wrong';
  } finally {
    state.newProjectBusy = false;
    els.newSubmit.disabled = false;
    els.newCancel.disabled = false;
    els.newProgress.hidden = true;
  }
}

/* ------------------------------------------------------------------ */
/* Render UI                                                          */
/* ------------------------------------------------------------------ */
function setRenderPanelVisible(visible) {
  els.renderPanel.hidden = !visible;
}

function resetRenderPanelUI() {
  els.renderPanel.dataset.state = '';
  els.renderTitle.classList.remove('done', 'failed');
  els.renderTitle.textContent = 'Rendering MP4';
  els.renderBar.style.width = '0%';
  els.renderPhase.textContent = 'Starting…';
  els.renderPct.textContent = '0%';
  els.renderCancel.hidden = false;
  els.renderCancel.disabled = false;
  els.renderCancel.textContent = 'Cancel render';
  els.renderDownload.hidden = true;
  els.renderClose.hidden = true;
}

function renderProgressUI(job) {
  const pct = Math.round(clamp(Number(job.progress) || 0, 0, 1) * 100);
  els.renderBar.style.width = `${pct}%`;
  els.renderPct.textContent = `${pct}%`;
  const phase = job.phase || '';
  els.renderPhase.textContent = job.message ? `${phase} · ${job.message}` : (phase || 'Working…');
}

async function startRender() {
  if (state.renderActive) return;
  if (!state.project || !state.project.video) { showToast('This project has no source video.', 'error'); return; }
  pausePlayback();
  try {
    await flushSave();
  } catch { /* queueSave already reports */ }
  if (state.saveError) { showToast('Fix the save error before exporting.', 'error'); return; }
  try {
    const { job } = await api(`/api/projects/${encodeURIComponent(state.projectId)}/render`, { method: 'POST' });
    state.renderJobId = job.id;
    state.renderActive = true;
    state.saveError = false;
    resetRenderPanelUI();
    setRenderPanelVisible(true);
    updateChrome();
    pollRenderJob(job.id);
  } catch (err) {
    showToast(`Unable to start the export: ${err.message}`, 'error');
  }
}

async function pollRenderJob(jobId) {
  clearTimeout(state.renderPollTimer);
  if (state.renderJobId !== jobId) return;
  try {
    const { job } = await api(`/api/jobs/${encodeURIComponent(jobId)}`);
    if (state.renderJobId !== jobId) return;
    renderProgressUI(job);
    if (job.status === 'running' || job.status === 'queued') {
      state.renderPollTimer = setTimeout(() => pollRenderJob(jobId), 500);
      return;
    }
    state.renderActive = false;
    state.renderJobId = null;
    if (job.status === 'done') {
      els.renderPanel.dataset.state = 'done';
      els.renderTitle.textContent = 'Export ready';
      els.renderTitle.classList.add('done');
      els.renderPhase.textContent = `Finished · ${job.result?.width || state.project?.output?.width || 1280}×${job.result?.height || state.project?.output?.height || 720} · ${formatBytes(job.result?.size || 0)}`;
      els.renderPct.textContent = '100%';
      els.renderBar.style.width = '100%';
      els.renderCancel.hidden = true;
      els.renderDownload.hidden = false;
      els.renderDownload.href = job.output?.url || '#';
      els.renderDownload.setAttribute('download', job.output?.filename || 'export.mp4');
      els.renderDownload.textContent = 'Download MP4';
      els.renderClose.hidden = false;
      updateChrome();
      showToast('Export finished — your MP4 is ready.');
    } else {
      els.renderPanel.dataset.state = 'error';
      const msg = job.error || 'The render failed.';
      const cancelled = /cancel/i.test(msg);
      els.renderTitle.textContent = cancelled ? 'Render cancelled' : 'Export failed';
      els.renderTitle.classList.add('failed');
      els.renderPhase.textContent = msg;
      els.renderCancel.hidden = true;
      els.renderDownload.hidden = true;
      els.renderClose.hidden = false;
      updateChrome();
      if (!cancelled) showToast(`Export failed: ${msg}`, 'error');
    }
  } catch (err) {
    state.renderActive = false;
    state.renderJobId = null;
    els.renderPanel.dataset.state = 'error';
    els.renderTitle.textContent = 'Export failed';
    els.renderTitle.classList.add('failed');
    els.renderPhase.textContent = err.message;
    els.renderCancel.hidden = true;
    els.renderDownload.hidden = true;
    els.renderClose.hidden = false;
    updateChrome();
    showToast(`Lost contact with the renderer: ${err.message}`, 'error');
  }
}

function closeRenderPanel() {
  if (state.renderActive) return;
  setRenderPanelVisible(false);
}

async function cancelRender() {
  if (!state.renderJobId) return;
  try {
    await api(`/api/jobs/${encodeURIComponent(state.renderJobId)}/cancel`, { method: 'POST' });
    els.renderCancel.disabled = true;
    els.renderCancel.textContent = 'Cancelling…';
    els.renderPhase.textContent = 'Cancelling…';
  } catch (err) {
    showToast(`Could not cancel: ${err.message}`, 'error');
  }
}

/* ------------------------------------------------------------------ */
/* Static event wiring                                                */
/* ------------------------------------------------------------------ */
function setupEventHandlers() {
  els.projectSelect.addEventListener('change', () => {
    const id = els.projectSelect.value;
    if (id && id !== state.projectId) openProject(id);
  });
  els.newProjectBtn.addEventListener('click', openNewProjectDialog);
  els.helpBtn.addEventListener('click', () => { if (!els.helpDialog.open) els.helpDialog.showModal(); });
  els.helpClose.addEventListener('click', () => els.helpDialog.close());
  els.exportBtn.addEventListener('click', startRender);
  els.saveNowBtn?.addEventListener('click', async () => {
    await saveNow();
    if (!state.saveError) showToast('Project saved.', 'success');
  });
  els.renderCancel.addEventListener('click', cancelRender);
  els.renderClose.addEventListener('click', closeRenderPanel);

  els.addMoveBtn.addEventListener('click', addEvent);
  els.reviewBtn.addEventListener('click', () => {
    pausePlayback();
    state.selectedEventId = null;
    state.activeTab = 'review';
    renderInspector();
    refreshMoveList();
    const r = state.project?.review;
    if (Number.isFinite(Number(r?.at))) seekToReviewCard();
    drawPreview();
    drawTimeline();
  });

  els.moveList.addEventListener('click', (e) => {
    const item = e.target.closest('[data-event-id]');
    if (item) selectEvent(item.dataset.eventId, { seek: true });
  });

  els.inspector.addEventListener('click', onInspectorClick);
  els.inspector.addEventListener('change', onInspectorChange);
  els.inspector.addEventListener('input', onInspectorInput);
  els.inspector.addEventListener('submit', (e) => e.preventDefault());

  els.playBtn.addEventListener('click', togglePlayback);
  els.skipBack.addEventListener('click', () => {
    const t = clamp(state.currentTime - 5, 0, state.duration);
    seekTo(t, { pause: false });
  });
  els.skipForward.addEventListener('click', () => {
    const t = clamp(state.currentTime + 5, 0, state.duration);
    seekTo(t, { pause: false });
  });

  els.previewCanvas.addEventListener('pointerdown', onPreviewPointerDown);
  els.previewCanvas.addEventListener('pointermove', onPreviewPointerMove);
  els.previewCanvas.addEventListener('pointerup', endPreviewDrag);
  els.previewCanvas.addEventListener('pointercancel', endPreviewDrag);
  els.previewCanvas.addEventListener('pointerleave', () => {
    if (!state.drag) els.previewCanvas.style.cursor = 'default';
  });

  els.timelineCanvas.addEventListener('pointerdown', onTimelinePointerDown);
  els.timelineCanvas.addEventListener('pointermove', onTimelinePointerMove);
  els.timelineCanvas.addEventListener('pointerup', endTimelineDrag);
  els.timelineCanvas.addEventListener('pointercancel', endTimelineDrag);

  // Playback is driven by the output clock in frameLoop (it pauses the video
  // element for move-card freezes), so native play/pause events must not flip
  // the editor state. A paused seek still needs a redraw.
  els.video.addEventListener('seeked', () => { if (!state.playing) drawPreview(); });

  // New project dialog
  els.newDropzone.addEventListener('click', () => els.newFile.click());
  els.newDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.newFile.click(); }
  });
  els.newDropzone.addEventListener('dragover', (e) => { e.preventDefault(); els.newDropzone.classList.add('dragover'); });
  els.newDropzone.addEventListener('dragleave', () => els.newDropzone.classList.remove('dragover'));
  els.newDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.newDropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) setNewProjectFile(file);
  });
  els.newFile.addEventListener('change', () => setNewProjectFile(els.newFile.files?.[0]));
  els.newName.addEventListener('input', () => { state.newProjectTouched = els.newName.value.trim().length > 0; });
  els.newForm.addEventListener('submit', createProjectFromForm);
  els.newCancel.addEventListener('click', () => { if (!state.newProjectBusy) els.newDialog.close(); });
  els.newDialog.addEventListener('cancel', (e) => { if (state.newProjectBusy) e.preventDefault(); });
  els.helpDialog.addEventListener('click', (e) => { if (e.target === els.helpDialog) els.helpDialog.close(); });

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('beforeunload', (e) => {
    if (state.dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  // If the tab is closing while an edit is still in the 650ms autosave delay,
  // try one last best-effort save. A visible Save now button covers the rest.
  window.addEventListener('pagehide', () => {
    if (!state.dirty || !state.project || !state.projectId) return;
    try {
      const url = `/api/projects/${encodeURIComponent(state.projectId)}`;
      navigator.sendBeacon(url, new Blob([JSON.stringify(state.project)], { type: 'application/json' }));
    } catch { /* ignore */ }
  });
}

function onKeyDown(e) {
  const active = document.activeElement;
  const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
  const anyDialog = document.querySelector('dialog[open]');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    saveNow();
    return;
  }
  if (anyDialog || typing) return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePlayback();
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (currentEvent()) { e.preventDefault(); deleteEvent(); }
    return;
  }
  if (e.key === 'Escape') {
    if (state.selectedEventId) { e.preventDefault(); deselectEvent(); }
    return;
  }
  if (e.key === 'ArrowLeft') {
    e.preventDefault();
    seekTo(clamp(state.currentTime - (e.shiftKey ? 5 : 1), 0, state.duration), { pause: false });
    return;
  }
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    seekTo(clamp(state.currentTime + (e.shiftKey ? 5 : 1), 0, state.duration), { pause: false });
    return;
  }
}

window.__studio = {
  get state() { return state; },
  drawPreview: () => drawPreview(),
};

init().catch((err) => {
  console.error(err);
  const pre = document.getElementById('preview-empty');
  if (pre) {
    pre.hidden = false;
    pre.textContent = `The studio failed to start.\n${err.message}`;
  }
});
