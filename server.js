/**
 * Chess Review Studio — local HTTP server.
 * Serves the editor UI, project/media APIs and the offline render queue.
 */
import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { APP_ROOT, PROJECTS_DIR, projectDirOf, readProject } from './lib/node-common.js';
import { createDefaultProject, normalizeProject } from './lib/default-project.js';
import { probeVideo, renderProject } from './lib/render-engine.js';
import { FFMPEG_BIN, FFPROBE_BIN } from './lib/tool-paths.js';

const PORT = Number(process.env.PORT || 7878);
const HOST = '127.0.0.1';
const PUBLIC_DIR = path.join(APP_ROOT, 'public');
const videoExtensions = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi']);
const imageExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));

const jobs = new Map();
const waveformCache = new Map();

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function slugify(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function validProjectId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,80}$/i.test(id);
}

function assertProject(id) {
  if (!validProjectId(id)) {
    const err = new Error('Invalid project id');
    err.status = 400;
    throw err;
  }
  const dir = projectDirOf(id);
  if (!fs.existsSync(path.join(dir, 'project.json'))) {
    const err = new Error('Project not found');
    err.status = 404;
    throw err;
  }
  return dir;
}

function safeFilename(name) {
  return path.basename(String(name || '')).replace(/[^A-Za-z0-9._-]/g, '_');
}

function writeProject(id, project) {
  const dir = assertProject(id);
  const now = new Date().toISOString();
  project.id = id;
  project.createdAt = project.createdAt || now;
  project.updatedAt = now;
  const tmp = path.join(dir, `.project.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(project, null, 2) + '\n');
  fs.renameSync(tmp, path.join(dir, 'project.json'));
  return project;
}

function listProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  return fs.readdirSync(PROJECTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const file = path.join(PROJECTS_DIR, d.name, 'project.json');
      if (!fs.existsSync(file)) return null;
      try {
        const p = JSON.parse(fs.readFileSync(file, 'utf8'));
        return {
          id: d.name,
          name: p.name || d.name,
          video: p.video || null,
          eventCount: Array.isArray(p.events) ? p.events.length : 0,
          updatedAt: p.updatedAt || fs.statSync(file).mtime.toISOString(),
          hasReview: Boolean(p.review?.show),
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

async function receiveUpload(req, dest) {
  const maxBytes = 8 * 1024 * 1024 * 1024;
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > maxBytes) {
    const err = new Error('File is too large');
    err.status = 413;
    throw err;
  }
  const ws = fs.createWriteStream(dest, { flags: 'w' });
  let received = 0;
  let tooLarge = false;
  req.on('data', (chunk) => {
    received += chunk.length;
    if (received > maxBytes) {
      tooLarge = true;
      req.unpipe(ws);
      ws.destroy();
      req.resume();
    }
  });
  try {
    await pipeline(req, ws);
  } catch (err) {
    try { fs.rmSync(dest, { force: true }); } catch { /* ignore */ }
    if (tooLarge) {
      const e = new Error('File is too large');
      e.status = 413;
      throw e;
    }
    throw err;
  }
  return { size: fs.statSync(dest).size };
}

function probeWaveform(videoPath) {
  return new Promise((resolve) => {
    const ff = spawn(FFMPEG_BIN, [
      '-v', 'error', '-i', videoPath, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1',
    ], { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    ff.stdout.on('data', (d) => chunks.push(d));
    ff.on('error', () => resolve(null));
    ff.on('close', (code) => {
      if (code !== 0) return resolve(null);
      resolve(Buffer.concat(chunks));
    });
  });
}

async function getWaveform(projectDir, project) {
  const videoPath = path.join(projectDir, 'media', path.basename(project.video || ''));
  if (!project.video || !fs.existsSync(videoPath)) return { peaks: [], audio: false };
  const st = fs.statSync(videoPath);
  const key = `${project.id || projectDir}:${project.video}:${st.mtimeMs}:${st.size}`;
  if (waveformCache.has(key)) return waveformCache.get(key);
  const raw = await probeWaveform(videoPath);
  if (!raw || raw.length < 2) {
    const result = { peaks: new Array(1200).fill(0), audio: false };
    waveformCache.set(key, result);
    return result;
  }
  const sampleCount = Math.floor(raw.length / 2);
  const bins = 1200;
  const peaks = new Array(bins).fill(0);
  for (let i = 0; i < sampleCount; i++) {
    const v = Math.abs(raw.readInt16LE(i * 2)) / 32768;
    const b = Math.min(bins - 1, Math.floor((i / sampleCount) * bins));
    if (v > peaks[b]) peaks[b] = v;
  }
  // Normalise so the loudest peak is 1 while preserving relative dynamics.
  const max = Math.max(...peaks, 0.0001);
  for (let i = 0; i < bins; i++) peaks[i] = Math.min(1, peaks[i] / max);
  const result = { peaks, audio: true, sampleCount, duration: sampleCount / 8000 };
  if (waveformCache.size > 24) waveformCache.delete(waveformCache.keys().next().value);
  waveformCache.set(key, result);
  return result;
}

function timestampSlug(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/* ------------------------------------------------------------------ */
/* API: projects                                                       */
/* ------------------------------------------------------------------ */

app.get('/api/projects', (req, res) => {
  res.json({ projects: listProjects() });
});

app.post('/api/projects', (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) { res.status(400).json({ error: 'Project name is required.' }); return; }
  if (name.length > 100) { res.status(400).json({ error: 'Project name is too long.' }); return; }
  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
  let base = slugify(name) || 'project';
  let id = base;
  let n = 2;
  while (fs.existsSync(path.join(PROJECTS_DIR, id))) { id = `${base}-${n++}`; }
  const dir = path.join(PROJECTS_DIR, id);
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'exports'), { recursive: true });
  const project = createDefaultProject(name);
  project.id = id;
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(project, null, 2) + '\n');
  res.status(201).json({ project });
});

app.get('/api/projects/:id', (req, res) => {
  const dir = assertProject(req.params.id);
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  res.json({ project: normalizeProject(raw, req.params.id) });
});

app.put('/api/projects/:id', (req, res) => {
  const dir = assertProject(req.params.id);
  const existing = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ error: 'A project object is required.' }); return;
  }
  const project = normalizeProject(body, req.params.id);
  project.createdAt = body.createdAt || existing.createdAt || project.createdAt;
  if (body.video === null || typeof body.video === 'string') project.video = body.video;
  writeProject(req.params.id, project);
  res.json({ ok: true, updatedAt: project.updatedAt });
});

app.delete('/api/projects/:id', (req, res) => {
  const dir = assertProject(req.params.id);
  const active = [...jobs.values()].find((j) => j.projectId === req.params.id && (j.status === 'running' || j.status === 'queued'));
  if (active) { res.status(409).json({ error: 'A render is running for this project.' }); return; }
  fs.rmSync(dir, { recursive: true, force: true });
  res.json({ ok: true });
});

app.get('/api/projects/:id/info', async (req, res) => {
  const dir = assertProject(req.params.id);
  const project = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  if (!project.video) { res.status(400).json({ error: 'This project has no source video yet.' }); return; }
  const videoPath = path.join(dir, 'media', path.basename(project.video));
  if (!fs.existsSync(videoPath)) { res.status(404).json({ error: 'Source video file is missing.' }); return; }
  const info = await probeVideo(videoPath);
  res.json(info);
});

app.get('/api/projects/:id/waveform', async (req, res) => {
  const dir = assertProject(req.params.id);
  const project = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  if (!project.video) { res.status(400).json({ error: 'This project has no source video yet.' }); return; }
  const result = await getWaveform(dir, { ...project, id: req.params.id });
  res.json(result);
});

/* ------------------------------------------------------------------ */
/* API: media uploads                                                  */
/* ------------------------------------------------------------------ */

app.post('/api/projects/:id/media', async (req, res) => {
  const dir = assertProject(req.params.id);
  const kind = String(req.query.kind || '');
  const filename = safeFilename(req.query.name);
  if (!filename || filename.startsWith('.')) {
    res.status(400).json({ error: 'A valid filename is required.' }); return;
  }
  const ext = path.extname(filename).toLowerCase();
  if (kind === 'video' && !videoExtensions.has(ext)) {
    res.status(400).json({ error: 'Unsupported video type. Use MP4, MOV, WebM, MKV or AVI.' }); return;
  }
  if (kind === 'image' && !imageExtensions.has(ext)) {
    res.status(400).json({ error: 'Unsupported image type. Use PNG, JPG, WebP or GIF.' }); return;
  }
  if (!kind && !videoExtensions.has(ext) && !imageExtensions.has(ext)) {
    res.status(400).json({ error: 'Unsupported file type.' }); return;
  }
  const mediaDir = path.join(dir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });
  const dest = path.join(mediaDir, filename);
  const { size } = await receiveUpload(req, dest);
  res.json({ filename, size });
});

app.get('/media/:projectId/:file', (req, res) => {
  const dir = assertProject(req.params.projectId);
  const name = safeFilename(req.params.file);
  const full = path.join(dir, 'media', name);
  if (!fs.existsSync(full)) { res.status(404).json({ error: 'Media file not found.' }); return; }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(full);
});

/* ------------------------------------------------------------------ */
/* API: rendering                                                      */
/* ------------------------------------------------------------------ */

app.post('/api/projects/:id/render', (req, res) => {
  const dir = assertProject(req.params.id);
  if ([...jobs.values()].some((j) => j.status === 'running' || j.status === 'queued')) {
    res.status(409).json({ error: 'Another render is already running. Wait for it to finish.' });
    return;
  }
  const project = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  if (!project.video) { res.status(400).json({ error: 'This project has no source video.' }); return; }
  const videoPath = path.join(dir, 'media', path.basename(project.video));
  if (!fs.existsSync(videoPath)) { res.status(404).json({ error: 'Source video file is missing.' }); return; }
  if (spawnSync(FFMPEG_BIN, ['-version'], { stdio: 'ignore' }).status !== 0) {
    res.status(500).json({ error: 'ffmpeg was not found on PATH. Install it and restart the studio.' }); return;
  }
  const outW = Number(project.output?.width) || 1280;
  const outH = Number(project.output?.height) || 720;
  const exportsDir = path.join(dir, 'exports');
  fs.mkdirSync(exportsDir, { recursive: true });
  const slug = slugify(project.name) || req.params.id;
  let filename = `${slug}-${outW}x${outH}-${timestampSlug()}.mp4`;
  let suffix = 2;
  while (fs.existsSync(path.join(exportsDir, filename))) {
    filename = `${slug}-${outW}x${outH}-${timestampSlug()}-${suffix++}.mp4`;
  }
  const outputPath = path.join(exportsDir, filename);
  const job = {
    id: crypto.randomUUID(),
    projectId: req.params.id,
    status: 'running',
    phase: 'Starting',
    progress: 0,
    message: '',
    startedAt: new Date().toISOString(),
    output: { filename, url: `/exports/${encodeURIComponent(req.params.id)}/${encodeURIComponent(filename)}` },
    error: null,
    abort: new AbortController(),
  };
  jobs.set(job.id, job);
  res.status(202).json({ job: { id: job.id } });

  renderProject({
    projectDir: dir,
    project,
    outputPath,
    signal: job.abort.signal,
    onProgress: ({ phase, progress, message }) => {
      job.phase = phase;
      job.progress = progress;
      job.message = message || '';
    },
  }).then((result) => {
    job.status = 'done';
    job.phase = 'Done';
    job.progress = 1;
    job.finishedAt = new Date().toISOString();
    job.result = {
      duration: result.duration,
      width: result.width,
      height: result.height,
      fps: result.fps,
      size: result.size,
    };
  }).catch((err) => {
    job.status = 'error';
    job.error = err.message || 'Render failed';
    job.phase = 'Failed';
    job.finishedAt = new Date().toISOString();
  });
});

app.get('/api/jobs/:jobId', (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) { res.status(404).json({ error: 'Render job not found.' }); return; }
  const { abort, ...safe } = job;
  res.json({ job: safe });
});

app.post('/api/jobs/:jobId/cancel', (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) { res.status(404).json({ error: 'Render job not found.' }); return; }
  if (job.status === 'running' || job.status === 'queued') {
    job.abort?.abort();
    job.phase = 'Cancelling';
  }
  res.json({ ok: true });
});

app.get('/exports/:projectId/:file', (req, res) => {
  const dir = assertProject(req.params.projectId);
  const name = safeFilename(req.params.file);
  const full = path.join(dir, 'exports', name);
  if (!fs.existsSync(full)) { res.status(404).json({ error: 'Export not found.' }); return; }
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(full);
});

/* ------------------------------------------------------------------ */
/* Static files and errors                                             */
/* ------------------------------------------------------------------ */

app.use('/assets', express.static(path.join(APP_ROOT, 'assets'), { maxAge: 0 }));
app.use('/shared', express.static(path.join(APP_ROOT, 'shared'), { maxAge: 0 }));
app.use(express.static(PUBLIC_DIR, { maxAge: 0 }));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error(`[error] ${req.method} ${req.originalUrl}: ${err.stack || err.message}`);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

/* ------------------------------------------------------------------ */
/* Startup                                                             */
/* ------------------------------------------------------------------ */

if (!fs.existsSync(PROJECTS_DIR)) fs.mkdirSync(PROJECTS_DIR, { recursive: true });

const server = app.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log(`\n  Chess Review Studio\n  ${url}\n`);
  const ffmpegOk = spawnSync(FFMPEG_BIN, ['-version'], { stdio: 'ignore' }).status === 0;
  const ffprobeOk = spawnSync(FFPROBE_BIN, ['-version'], { stdio: 'ignore' }).status === 0;
  if (!ffmpegOk || !ffprobeOk) console.warn('  ⚠ ffmpeg/ffprobe were not found on PATH — export will not work until they are installed.');
  if (process.argv.includes('--open')) {
    const opener = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
    try { spawn(opener[0], opener[1], { stdio: 'ignore', detached: true }).unref(); } catch { /* ignore */ }
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Try: PORT=${PORT + 1} npm start`);
    process.exit(1);
  }
  console.error(err);
  process.exit(1);
});
