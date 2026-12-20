// Render one composited frame (source video + overlay) for visual QA.
// usage: node scripts/snapshot.js <projectId> <time> [out.png]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readProject, loadProjectAssets, registerFonts } from '../lib/node-common.js';
import { drawOverlay, DESIGN } from '../shared/render.js';
import { probeVideo } from '../lib/render-engine.js';
import { buildTimelinePlan } from '../shared/timeline.js';

const [projectId, timeArg, outArg] = process.argv.slice(2);
if (!projectId || timeArg === undefined) {
  console.error('usage: node scripts/snapshot.js <projectId> <time> [out.png]');
  process.exit(1);
}
const time = Number(timeArg);
const { projectDir, project } = readProject(projectId);
const sourceInfo = await probeVideo(path.join(projectDir, 'media', project.video));
const plan = buildTimelinePlan(project, {
  duration: sourceInfo.duration,
  fps: Number(project.output?.fps) || 30,
});
const sourceTime = plan.sourceTimeForOutputTime(time);
registerFonts();
const assets = await loadProjectAssets(projectDir, project);
const W = project.output?.width || DESIGN.width;
const H = project.output?.height || DESIGN.height;
const tmp = path.join(os.tmpdir(), `crs-snap-${process.pid}-${Date.now()}.png`);
const videoPath = path.join(projectDir, 'media', project.video);
const r = spawnSync('ffmpeg', [
  '-y', '-v', 'error', '-ss', String(sourceTime), '-i', videoPath, '-frames:v', '1',
  '-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black`,
  tmp,
], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status || 1);
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');
ctx.drawImage(await loadImage(tmp), 0, 0, W, H);
ctx.save();
ctx.scale(W / DESIGN.width, H / DESIGN.height);
drawOverlay(ctx, plan.overlayProject, time, assets);
ctx.restore();
const out = outArg || path.join(os.tmpdir(), `snapshot-${projectId}-${time}.png`);
fs.writeFileSync(out, canvas.toBuffer('image/png'));
fs.rmSync(tmp, { force: true });
console.log(out);
