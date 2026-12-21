/**
 * Offline renderer: draws the overlay with Skia (@napi-rs/canvas), streams
 * RGBA frames into ffmpeg, mixes keyboard clacks into the source audio and
 * produces a finished H.264/AAC MP4.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createCanvas } from '@napi-rs/canvas';
import { APP_ROOT, loadProjectAssets, registerFonts } from './node-common.js';
import { FFMPEG_BIN, FFPROBE_BIN } from './tool-paths.js';
import { DESIGN, drawOverlay } from '../shared/render.js';
import { buildClackSchedule, buildMoveSoundSchedule, buildTimelinePlan } from '../shared/timeline.js';
import { MOVE_SOUND_KEYS } from '../shared/move-sounds.js';

const SAMPLE_RATE = 48000;
const CHANNELS = 2;

function run(cmd, args, { collect = true } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    child.stdout.on('data', (d) => collect && out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', reject);
    child.on('close', (code) => {
      const stdout = Buffer.concat(out);
      const stderr = Buffer.concat(err).toString();
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited with ${code}: ${stderr.trim().slice(-1500)}`));
    });
  });
}

export async function probeVideo(videoPath) {
  const { stdout } = await run(FFPROBE_BIN, [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', videoPath,
  ]);
  const data = JSON.parse(stdout.toString());
  const v = (data.streams || []).find((s) => s.codec_type === 'video');
  const a = (data.streams || []).find((s) => s.codec_type === 'audio');
  if (!v) throw new Error('The source has no video stream.');
  // Prefer the video stream duration: container duration can include a few ms of
  // audio padding and make the renderer expect a frame that does not exist.
  const duration = Number(v.duration) || Number(data.format?.duration) || 0;
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not determine the video duration.');
  const [num, den] = String(v.avg_frame_rate || v.r_frame_rate || '30/1').split('/').map(Number);
  return {
    duration,
    width: Number(v.width) || 0,
    height: Number(v.height) || 0,
    hasAudio: Boolean(a),
    fps: num && den ? num / den : 30,
  };
}

async function decodePcm(input, { channels = 1 } = {}) {
  const { stdout } = await run(FFMPEG_BIN, [
    '-v', 'error', '-i', input, '-vn', '-f', 'f32le', '-ac', String(channels), '-ar', String(SAMPLE_RATE), 'pipe:1',
  ]);
  const floats = new Float32Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.byteLength / 4));
  return new Float32Array(floats); // own the memory
}

function parseWavPcm16(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let pos = 12;
  let fmt = null;
  let data = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      fmt = {
        audioFormat: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      data = buf.subarray(body, Math.min(buf.length, body + size));
    }
    pos = body + size + (size % 2);
  }
  if (!fmt || !data || fmt.audioFormat !== 1 || fmt.bits !== 16) return null;
  const frames = Math.floor(data.length / 2 / fmt.channels);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let v = 0;
    for (let c = 0; c < fmt.channels; c++) v += data.readInt16LE((i * fmt.channels + c) * 2) / 32768;
    out[i] = v / fmt.channels;
  }
  if (fmt.sampleRate !== SAMPLE_RATE) {
    // linear resample (the bundled clacks are already 48k)
    const ratio = fmt.sampleRate / SAMPLE_RATE;
    const n = Math.round(out.length / ratio);
    const r = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i * ratio;
      const i0 = Math.floor(x);
      const i1 = Math.min(out.length - 1, i0 + 1);
      const f = x - i0;
      r[i] = out[i0] * (1 - f) + out[i1] * f;
    }
    return r;
  }
  return out;
}

async function loadClacks() {
  const dir = path.join(APP_ROOT, 'assets', 'keyboard');
  const files = fs.readdirSync(dir).filter((f) => /\.wav$/i.test(f)).sort();
  const result = [];
  for (const f of files) {
    const full = path.join(dir, f);
    let samples = parseWavPcm16(full);
    if (!samples) samples = await decodePcm(full, { channels: 1 });
    result.push(samples);
  }
  if (!result.length) throw new Error('No keyboard clack samples found in assets/keyboard.');
  return result;
}

async function loadMoveSounds() {
  const dir = path.join(APP_ROOT, 'assets', 'moves');
  const result = {};
  for (const key of MOVE_SOUND_KEYS) {
    const full = path.join(dir, `${key}.wav`);
    if (!fs.existsSync(full)) continue;
    let samples = parseWavPcm16(full);
    if (!samples) samples = await decodePcm(full, { channels: 1 });
    if (samples?.length) result[key] = samples;
  }
  if (!Object.keys(result).length) throw new Error('No move sound samples found in assets/moves.');
  return result;
}

function writeWavPcm16(file, samples, sampleRate = SAMPLE_RATE, channels = CHANNELS) {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
}

async function buildMixedAudio({ project, videoPath, hasAudio, outWav, plan, onProgress }) {
  const audioCfg = project.audio || {};
  const sourceGain = Math.max(0, Number(audioCfg.sourceGain ?? 1));
  const kb = audioCfg.keyboard || {};
  const kbEnabled = kb.enabled !== false;

  onProgress?.({ phase: 'Mixing audio', progress: 0.06 });
  const outputSamples = Math.max(1, Math.round(plan.outputDuration * SAMPLE_RATE));
  const mix = new Float32Array(outputSamples * CHANNELS);

  // Copy the source audio into the output timeline, inserting silent gaps at
  // every hold. The source sample at the hold time is delayed until the hold
  // ends, matching the held video frame.
  if (hasAudio) {
    const source = await decodePcm(videoPath, { channels: CHANNELS });
    const srcFrames = Math.floor(source.length / CHANNELS);
    let srcPos = 0;
    let outPos = 0;
    const copyTo = (target) => {
      const n = Math.max(0, Math.min(target, srcFrames) - srcPos);
      if (n > 0) {
        const maxFrames = Math.min(n, outputSamples - outPos);
        for (let f = 0; f < maxFrames; f++) {
          const si = (srcPos + f) * CHANNELS;
          const oi = (outPos + f) * CHANNELS;
          mix[oi] = source[si];
          mix[oi + 1] = source[si + 1];
        }
        srcPos += n;
        outPos += n;
      }
    };
    for (const h of plan.holds) {
      copyTo(Math.round(h.sourceTime * SAMPLE_RATE));
      // advance past the inserted silence; the source sample at the hold
      // position will be copied after it.
      outPos = Math.min(outputSamples, outPos + Math.round(h.pauseSeconds * SAMPLE_RATE));
    }
    copyTo(srcFrames);
    if (outPos < outputSamples) srcPos = srcFrames;

    // Short fades avoid a click at each hard mute/unmute edge.
    const fade = Math.round(0.006 * SAMPLE_RATE);
    for (const h of plan.holds) {
      const p0 = Math.round(h.outputTime * SAMPLE_RATE);
      const p1 = p0 + Math.round(h.pauseSeconds * SAMPLE_RATE);
      const n = Math.min(fade, p0, outputSamples - p1);
      for (let i = 0; i < n; i++) {
        const a = (i + 1) / n; // last sample before pause approaches 0
        const bi = (p0 - n + i) * CHANNELS;
        mix[bi] *= 1 - a;
        mix[bi + 1] *= 1 - a;
        const ci = (p1 + i) * CHANNELS;
        mix[ci] *= a;
        mix[ci + 1] *= a;
      }
    }
    if (sourceGain !== 1) {
      for (let i = 0; i < mix.length; i++) mix[i] *= sourceGain;
    }
    onProgress?.({ phase: 'Mixing audio', progress: 0.1 });
  }

  if (kbEnabled) {
    const schedule = buildClackSchedule(project, plan);
    if (schedule.length) {
      const clacks = await loadClacks();
      for (const hit of schedule) {
        const sample = clacks[Math.abs(hit.variant) % clacks.length];
        if (!sample?.length) continue;
        const start = Math.round(Math.max(0, hit.time) * SAMPLE_RATE);
        if (start >= outputSamples) continue;
        const n = Math.min(sample.length, outputSamples - start);
        for (let i = 0; i < n; i++) {
          const v = sample[i] * hit.gain;
          const oi = (start + i) * CHANNELS;
          mix[oi] += v;
          mix[oi + 1] += v;
        }
      }
    }
    onProgress?.({ phase: 'Mixing audio', progress: 0.14 });
  }

  const moveCfg = project.audio?.moveSounds || {};
  if (moveCfg.enabled !== false) {
    const schedule = buildMoveSoundSchedule(project, plan);
    if (schedule.length) {
      const sounds = await loadMoveSounds();
      for (const hit of schedule) {
        const sample = sounds[hit.key];
        if (!sample?.length) continue;
        const start = Math.round(Math.max(0, hit.time) * SAMPLE_RATE);
        if (start >= outputSamples) continue;
        const n = Math.min(sample.length, outputSamples - start);
        for (let i = 0; i < n; i++) {
          const v = sample[i] * hit.gain;
          const oi = (start + i) * CHANNELS;
          mix[oi] += v;
          mix[oi + 1] += v;
        }
      }
    }
  }

  // The Game Review tail is a frozen, silent hold: nothing (source or clicks)
  // may continue after the review card has taken over.
  if (plan.reviewHold) {
    const from = Math.max(0, Math.round(plan.reviewHold.outputTime * SAMPLE_RATE));
    mix.fill(0, from * CHANNELS);
  }

  // Prevent clipping by scaling the whole mix down if needed.
  let peak = 0;
  for (let i = 0; i < mix.length; i++) {
    const a = Math.abs(mix[i]);
    if (a > peak) peak = a;
  }
  if (peak > 0.985) {
    const s = 0.985 / peak;
    for (let i = 0; i < mix.length; i++) mix[i] *= s;
  }
  writeWavPcm16(outWav, mix);
  onProgress?.({ phase: 'Mixing audio', progress: 0.18 });
}

/**
 * Build the source-video filter chain. With holds, the source is split into
 * normal stretches and one-frame "hold" segments that clone the frozen frame
 * N extra times; the segments are concatenated into the output timeline.
 */
function buildBaseFilter(plan, fps, outW, outH) {
  const norm = `fps=${fps},scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=yuv420p`;
  if (!plan.holds.length) return `[0:v]${norm}[base]`;

  const N = Math.max(1, plan.sourceFrames);
  const segments = [];
  let prev = 0;
  for (const h of plan.holds) {
    const hi = Math.max(0, Math.min(N - 1, h.sourceFrame));
    if (hi > prev) segments.push({ type: 'normal', from: prev, to: hi });
    segments.push({ type: 'hold', frame: hi, extra: h.extraFrames });
    prev = hi + 1;
  }
  if (prev < N) segments.push({ type: 'normal', from: prev, to: N });
  if (!segments.length) return `[0:v]${norm}[base]`;

  const labels = segments.map((_, i) => `s${i}`);
  let chain = `[0:v]${norm},trim=end_frame=${N},setpts=PTS-STARTPTS[src];[src]split=${segments.length}${labels.map((l) => `[${l}]`).join('')};`;
  segments.forEach((seg, i) => {
    if (seg.type === 'normal') {
      chain += `[${labels[i]}]trim=start_frame=${seg.from}:end_frame=${seg.to},setpts=PTS-STARTPTS[v${i}];`;
    } else {
      chain += `[${labels[i]}]trim=start_frame=${seg.frame}:end_frame=${seg.frame + 1},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop=${seg.extra},setpts=PTS-STARTPTS[v${i}];`;
    }
  });
  chain += segments.map((_, i) => `[v${i}]`).join('') + `concat=n=${segments.length}:v=1:a=0,setpts=N/(${fps}*TB),format=yuv420p[base]`;
  return chain;
}

/**
 * Render the full project.
 * @param {object} opts
 * @param {string} opts.projectDir
 * @param {object} opts.project
 * @param {string} opts.outputPath
 * @param {Function} [opts.onProgress]  ({phase, progress, message})
 * @param {AbortSignal} [opts.signal]
 */
export async function renderProject({ projectDir, project, outputPath, onProgress, signal }) {
  registerFonts();
  const progress = (phase, p, message) => onProgress?.({ phase, progress: Math.max(0, Math.min(1, p)), message });
  progress('Checking source', 0.01);

  const videoName = project.video;
  if (!videoName) throw new Error('Project has no source video.');
  const videoPath = path.join(projectDir, 'media', path.basename(videoName));
  if (!fs.existsSync(videoPath)) throw new Error(`Source video not found: ${path.basename(videoName)}`);

  const probe = await probeVideo(videoPath);
  const outW = Number(project.output?.width) || DESIGN.width;
  const outH = Number(project.output?.height) || DESIGN.height;
  const fps = Math.max(1, Number(project.output?.fps) || 30);
  const crf = Number(project.output?.crf ?? 16);
  const preset = project.output?.preset || 'medium';
  const audioBitrate = project.output?.audioBitrate || '256k';
  const sourceDuration = probe.duration;
  const plan = buildTimelinePlan(project, { duration: sourceDuration, fps });
  const duration = plan.outputDuration;
  const frames = Math.max(1, plan.outputFrames);

  progress('Preparing assets', 0.03);
  const assets = await loadProjectAssets(projectDir, project);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-review-render-'));
  const audioPath = path.join(tmpDir, 'audio.wav');
  const cleanup = () => {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  };

  try {
    if (signal?.aborted) throw new Error('Render cancelled');
    await buildMixedAudio({
      project, videoPath, hasAudio: probe.hasAudio, outWav: audioPath, plan,
      onProgress: ({ progress: p, phase }) => progress(phase, p),
    });

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const scaleX = outW / DESIGN.width;
    const scaleY = outH / DESIGN.height;
    const overlayCanvas = createCanvas(outW, outH);
    const oCtx = overlayCanvas.getContext('2d');
    oCtx.imageSmoothingEnabled = true;

    const filter = [
      buildBaseFilter(plan, fps, outW, outH),
      `[base][1:v]overlay=0:0:format=auto:shortest=1,format=yuv420p[v]`,
    ].join(';');

    const args = [
      '-y', '-v', 'error',
      '-i', videoPath,
      '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${outW}x${outH}`,
      '-framerate', String(fps), '-i', 'pipe:0',
      '-i', audioPath,
      '-filter_complex', filter,
      '-map', '[v]', '-map', '2:a',
      '-c:v', 'libx264', '-preset', preset, '-crf', String(crf),
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', audioBitrate,
      '-t', duration.toFixed(3),
      '-movflags', '+faststart',
      outputPath,
    ];

    progress('Rendering video', 0.19);
    const ffmpeg = spawn(FFMPEG_BIN, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    ffmpeg.stderr.on('data', (d) => {
      stderr += d.toString();
      if (stderr.length > 20000) stderr = stderr.slice(-12000);
    });
    let spawnedError = null;
    ffmpeg.on('error', (err) => { spawnedError = err; });
    const closed = new Promise((resolve) => {
      ffmpeg.on('close', (code, sig) => resolve({ code, sig }));
    });

    const writeFrame = (buf) => new Promise((resolve, reject) => {
      const onError = (err) => { cleanupListeners(); reject(err); };
      const onDrain = () => { cleanupListeners(); resolve(); };
      const cleanupListeners = () => {
        ffmpeg.stdin.off('error', onError);
        ffmpeg.stdin.off('drain', onDrain);
      };
      ffmpeg.stdin.once('error', onError);
      if (!ffmpeg.stdin.write(buf)) ffmpeg.stdin.once('drain', onDrain);
      else { cleanupListeners(); resolve(); }
    });

    let lastReport = 0;
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) {
        ffmpeg.kill('SIGTERM');
        throw new Error('Render cancelled');
      }
      if (spawnedError) throw spawnedError;
      const t = i / fps;
      oCtx.save();
      oCtx.setTransform(1, 0, 0, 1, 0, 0);
      oCtx.clearRect(0, 0, outW, outH);
      oCtx.scale(scaleX, scaleY);
      drawOverlay(oCtx, plan.overlayProject, t, assets);
      oCtx.restore();
      const img = oCtx.getImageData(0, 0, outW, outH);
      const buf = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
      try {
        await writeFrame(buf);
      } catch (err) {
        if (spawnedError) throw spawnedError;
        ffmpeg.kill('SIGTERM');
        await closed;
        throw new Error(`ffmpeg stopped while rendering frame ${i}: ${stderr.trim().slice(-1000) || err.message}`);
      }
      if (i % 15 === 0 || i === frames - 1) {
        const p = 0.19 + (i + 1) / frames * 0.78;
        if (p - lastReport > 0.005 || i === frames - 1) {
          lastReport = p;
          progress('Rendering video', p, `${i + 1} / ${frames} frames`);
        }
      }
    }
    ffmpeg.stdin.end();
    const { code, sig } = await closed;
    if (code !== 0) {
      if (signal?.aborted) throw new Error('Render cancelled');
      throw new Error(`ffmpeg failed (${code ?? sig}): ${stderr.trim().slice(-1500)}`);
    }
    progress('Finishing', 0.985, 'Finalising MP4');
    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      throw new Error('ffmpeg finished but the output file is missing or empty.');
    }
    progress('Done', 1, 'Done');
    return {
      outputPath,
      duration,
      sourceDuration,
      width: outW,
      height: outH,
      fps,
      frames,
      size: fs.statSync(outputPath).size,
    };
  } catch (err) {
    try { fs.rmSync(outputPath, { force: true }); } catch { /* ignore */ }
    throw err;
  } finally {
    cleanup();
  }
}
