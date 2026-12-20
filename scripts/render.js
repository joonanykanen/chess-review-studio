#!/usr/bin/env node
// Offline export from the command line.
// usage: node scripts/render.js <projectId> [output.mp4]
import path from 'node:path';
import fs from 'node:fs';
import { readProject, projectDirOf, APP_ROOT } from '../lib/node-common.js';
import { renderProject } from '../lib/render-engine.js';

const [projectId, outArg] = process.argv.slice(2);
if (!projectId) {
  console.error('usage: node scripts/render.js <projectId> [output.mp4]');
  process.exit(1);
}
const { projectDir, project } = readProject(projectId);
const slug = (project.name || projectId).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || projectId;
const ts = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const out = outArg
  ? path.resolve(outArg)
  : path.join(projectDir, 'exports', `${slug}-${project.output?.width || 1280}x${project.output?.height || 720}-${ts}.mp4`);

console.log(`Rendering "${project.name}" → ${out}`);
const started = Date.now();
let lastPct = -1;
let lastPhase = '';
try {
  const result = await renderProject({
    projectDir,
    project,
    outputPath: out,
    onProgress: ({ phase, progress, message }) => {
      const pct = Math.round(progress * 100);
      const show = phase !== lastPhase || pct >= lastPct + 5 || progress >= 1;
      if (show) {
        console.log(`${phase} · ${pct}%${message && phase === 'Rendering video' ? ` — ${message}` : ''}`);
        lastPhase = phase;
        lastPct = pct;
      }
    },
  });
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  console.error(`Render failed: ${err.message}`);
  process.exit(1);
}
