// Offline regression checks for Chess Review Studio.
// Run with: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createCanvas } from '@napi-rs/canvas';
import {
  CLASSIFICATION_ORDER, FINISH_CLASSIFICATIONS, autoTitle, classificationOf, subtitleFor,
} from '../shared/classifications.js';
import {
  classificationCounts, drawOverlay, evalAt, evalToWhiteProb, layoutAnnotation,
} from '../shared/render.js';
import { createDefaultProject } from '../lib/default-project.js';
import { loadProjectAssets, readProject, registerFonts, APP_ROOT } from '../lib/node-common.js';
import { probeVideo, renderProject } from '../lib/render-engine.js';
import { buildClackSchedule, buildMoveSoundSchedule, buildTimelinePlan } from '../shared/timeline.js';
import { MOVE_SOUND_KEYS, moveSoundKeyFor } from '../shared/move-sounds.js';
import { drawClassificationBadge } from '../shared/draw.js';

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

// The full reference footage is not distributed. Its text-only 13-move card
// dataset is kept under docs/reference for regression checks.
const REFERENCE_DATA = path.join(APP_ROOT, 'docs', 'reference', 'breaking-bad-walt-vs-mike.project.json');
function readReferenceData() {
  return JSON.parse(fs.readFileSync(REFERENCE_DATA, 'utf8'));
}

check('classification metadata is complete', () => {
  assert.equal(CLASSIFICATION_ORDER.length, 10);
  assert.deepEqual(FINISH_CLASSIFICATIONS, ['checkmate']);
  assert.ok(!CLASSIFICATION_ORDER.includes('checkmate'));
  for (const key of [...CLASSIFICATION_ORDER, ...FINISH_CLASSIFICATIONS]) {
    const c = classificationOf(key);
    assert.ok(c.label && c.color && c.titleColor && typeof c.symbol === 'string');
    assert.ok(c.phrase);
  }
});

check('auto titles and move symbols match the reference conventions', () => {
  assert.equal(autoTitle('Downstairs', 'best'), 'Downstairs is best');
  assert.equal(autoTitle("Don't Do This", 'book'), "Don't Do This is a book move");
  assert.equal(autoTitle('What Was That', 'inaccuracy'), 'What Was That is an inaccuracy');
  const project = readReferenceData();
  const byId = Object.fromEntries(project.events.map((e) => [e.id, e]));
  assert.equal(subtitleFor(project, byId.m02), '1... Mike · Downstairs');
  assert.equal(subtitleFor(project, byId.m04), "2... Mike · I'm Sorry?");
  assert.equal(subtitleFor(project, byId.m08), '4... Mike · Allows The Call??');
  assert.equal(subtitleFor(project, byId.m09), '5 Walt · Has To Be You!!');
  assert.equal(subtitleFor(project, byId.m13), '7 Walt · Needs Me!');
  assert.equal(subtitleFor(project, byId.m11), '6 Jesse · Jesse Runs');
});

check('demo and reference move counts agree with the review cards', () => {
  const ref = readReferenceData();
  const counts = classificationCounts(ref);
  assert.equal(counts.white.brilliant, 1);
  assert.equal(counts.white.great, 2);
  assert.equal(counts.white.best, 2);
  assert.equal(counts.white.good, 1);
  assert.equal(counts.white.book, 1);
  assert.equal(counts.white.inaccuracy, 0);
  assert.equal(counts.white.mistake, 0);
  assert.equal(counts.white.blunder, 0);
  assert.equal(counts.black.best, 2);
  assert.equal(counts.black.good, 1);
  assert.equal(counts.black.inaccuracy, 1);
  assert.equal(counts.black.mistake, 1);
  assert.equal(counts.black.blunder, 1);
  const demo = readProject('studio-demo-walt-vs-jesse').project;
  const dc = classificationCounts(demo);
  assert.equal(dc.white.brilliant, 1);
  assert.equal(dc.white.best, 1);
  assert.equal(dc.white.inaccuracy, 0);
  assert.equal(dc.black.inaccuracy, 1);
  assert.equal(dc.black.mistake, 1);
  assert.equal(dc.black.best, 0);
});

check('evaluation bar uses the calibrated win-probability curve', () => {
  assert.ok(Math.abs(evalToWhiteProb(-4.0) - 0.1865) < 0.002);
  assert.ok(Math.abs(evalToWhiteProb(4.0) - 0.8135) < 0.002);
  assert.ok(Math.abs(evalToWhiteProb(0) - 0.5) < 1e-9);
  const ref = readReferenceData();
  // After the move at 21.2 the bar animates to Black +4.5 and stays there.
  assert.ok(Math.abs(evalAt(ref, 30) - -4.5) < 1e-6);
  // The blunder at 148.7 swings the evaluation to White +3.0.
  assert.ok(Math.abs(evalAt(ref, 175) - 3.0) < 1e-6);
});

check('every classification badge renders', () => {
  registerFonts();
  assert.equal(typeof globalThis.Path2D, 'function', 'Node badge renderer needs Path2D for the thumbs-up glyph');
  const canvas = createCanvas(64, 64);
  const ctx = canvas.getContext('2d');
  for (const key of [...CLASSIFICATION_ORDER, ...FINISH_CLASSIFICATIONS]) {
    ctx.clearRect(0, 0, 64, 64);
    drawClassificationBadge(ctx, { classification: key, cx: 32, cy: 32, radius: 28 });
    const data = ctx.getImageData(0, 0, 64, 64).data;
    const opaque = Array.from(data).filter((_, i) => i % 4 === 3 && data[i] > 200).length;
    assert.ok(opaque > 500, `badge ${key} did not draw`);
  }
});

check('Checkmate is a finish marker, not a Game Review class', () => {
  assert.equal(classificationOf('checkmate').symbol, '#');
  const counts = classificationCounts({
    events: [
      { side: 'white', classification: 'great' },
      { side: 'white', classification: 'checkmate' },
      { side: 'black', classification: 'book' },
      { side: 'black', classification: 'blunder' },
    ],
  });
  assert.equal(counts.white.checkmate, undefined);
  assert.equal(counts.white.great, 1);
  assert.equal(counts.black.book, 1);
  assert.equal(counts.black.blunder, 1);
  assert.equal(counts.white.good, 0);
});

check('checkmate shows a # result and ignores numeric eval', () => {
  const { project } = readProject('studio-demo-walt-vs-jesse');
  const p = structuredClone(project);
  p.hud.evalStart = 0;
  p.hud.evalAnimation = 1;
  p.events = [{ id: 'mate', at: 2, side: 'white', classification: 'checkmate', eval: 9.9 }];
  assert.equal(evalAt(p, 1.9), 0);
  assert.equal(evalAt(p, 2), Infinity);
  assert.equal(evalToWhiteProb(evalAt(p, 2)), 1);
  p.events[0].side = 'black';
  assert.equal(evalAt(p, 2), -Infinity);
  assert.equal(evalToWhiteProb(evalAt(p, 2)), 0);
  p.events[0].classification = 'great';
  p.events[0].eval = 1.2;
  assert.ok(Math.abs(evalAt(p, 3) - 1.2) < 1e-9);
});

check('overlay composition draws the HUD, move cards and review card', () => {
  registerFonts();
  const ref = readReferenceData();
  const ctx = createCanvas(1280, 720).getContext('2d');
  ctx.clearRect(0, 0, 1280, 720);
  drawOverlay(ctx, ref, 26);
  const alphaAt = (x, y) => ctx.getImageData(x, y, 1, 1).data[3];
  // banner for move 2 (Downstairs) is active at 26s; its interior should be opaque
  assert.ok(alphaAt(700, 200) > 200, 'banner was not drawn');
  assert.ok(alphaAt(30, 300) > 200, 'HUD evaluation bar was not drawn');
  // far right / bottom should stay transparent outside annotations
  assert.equal(alphaAt(1260, 710), 0);
  // Game Review card at the end
  const ctx2 = createCanvas(1280, 720).getContext('2d');
  drawOverlay(ctx2, ref, 280);
  assert.ok(ctx2.getImageData(680, 360, 1, 1).data[3] > 200, 'review card was not drawn');
  const { project: demo } = readProject('studio-demo-walt-vs-jesse');
  assert.equal(demo.events.length, 4);
  assert.ok(demo.hud.plates, 'demo should use HUD plates');
  const layout = layoutAnnotation(ctx, demo, demo.events[2]);
  assert.ok(layout.body.lines.length >= 3);
});

check('typing freezes shift the overlay and extend the output', () => {
  const { project } = readProject('studio-demo-walt-vs-jesse');
  const plan = buildTimelinePlan(project, { duration: 26.6, fps: 60 });
  assert.equal(plan.sourceFrames, 1596);
  // Card starts now follow their dialogue lines and speakers: the second
  // "Did you do it?" (Jesse) ends at ~10.0 s, "I can't, now." (Walt) at
  // ~15.5 s, "It's gonna have to be you." (Walt) at 18.4 s, and
  // "No way, man." (Jesse) at 20.83 s.
  const cards = plan.holds.filter((h) => !h.isReview);
  assert.equal(cards.length, 4);
  assert.equal(plan.postPauseFrames, 84);
  assert.deepEqual(cards.map((h) => h.sourceFrame), [612, 936, 1107, 1254]);
  assert.deepEqual(cards.map((h) => h.typingFrames), [262, 297, 269, 302]);
  assert.deepEqual(cards.map((h) => h.extraFrames), [346, 381, 353, 386]);
  assert.equal(cards.reduce((sum, h) => sum + h.extraFrames, 0), 1466);
  // Event freezes (24.433 s) plus the 4.2 s Game Review tail.
  assert.equal(plan.totalExtraFrames, 1718);
  assert.equal(plan.outputFrames, 3314);
  assert.ok(Math.abs(plan.outputDuration - 55.23333333333333) < 1e-9);
  const byId = Object.fromEntries(plan.overlayProject.events.map((e) => [e.id, e]));
  assert.ok(Math.abs(byId.d01.at - 10.2) < 1e-9);
  assert.ok(Math.abs(byId.d02.at - 21.366666666666667) < 1e-9);
  assert.ok(Math.abs(byId.d03.at - 30.566666666666666) < 1e-9);
  assert.ok(Math.abs(byId.d04.at - 38.9) < 1e-9);
  assert.ok(Math.abs(plan.overlayProject.review.at - 51.03333333333333) < 1e-9);
  assert.ok(plan.holdAtOutputTime(10.21));
  assert.ok(plan.holdAtOutputTime(15.95));
  assert.equal(plan.holdAtOutputTime(15.98), null);
  assert.equal(plan.holdAtOutputTime(20.0), null);
  assert.ok(plan.holdAtOutputTime(21.37));
  assert.ok(plan.holdAtOutputTime(30.57));
  assert.ok(plan.holdAtOutputTime(38.91));
  assert.ok(plan.holdAtOutputTime(51.03));
  assert.equal(plan.holdAtOutputTime(55.23), null);
  assert.ok(Math.abs(plan.sourceTimeForOutputTime(10.2) - 10.2) < 1e-9);
  assert.ok(Math.abs(plan.sourceTimeForOutputTime(14.0) - 10.2) < 1e-9);
  assert.ok(Math.abs(plan.sourceTimeForOutputTime(21.37) - 15.6) < 1e-9);
  assert.ok(Math.abs(plan.sourceTimeForOutputTime(30.57) - 18.45) < 1e-9);
  assert.ok(Math.abs(plan.sourceTimeForOutputTime(38.91) - 20.9) < 1e-9);
  assert.ok(Math.abs(plan.outputTimeForSourceTime(10.2) - 10.2) < 1e-9);
  assert.ok(Math.abs(plan.outputTimeForSourceTime(15.6) - 21.366666666666667) < 1e-9);
  assert.ok(Math.abs(plan.outputTimeForSourceTime(18.45) - 30.566666666666666) < 1e-9);
  assert.ok(Math.abs(plan.outputTimeForSourceTime(20.9) - 38.9) < 1e-9);
  assert.ok(Math.abs(plan.outputTimeForSourceTime(26.6) - 51.03333333333333) < 1e-9);
  // Event freezes off, review freeze still on.
  const noCards = { ...project, freeze: { ...project.freeze, enabled: false } };
  const noCardPlan = buildTimelinePlan(noCards, { duration: 26.6, fps: 60 });
  assert.equal(noCardPlan.holds.filter((h) => !h.isReview).length, 0);
  assert.equal(noCardPlan.outputFrames, 1596 + 252);
  // With both off the plan is the straight source timeline.
  const plainProject = { ...noCards, review: { ...noCards.review, freeze: false } };
  const plain = buildTimelinePlan(plainProject, { duration: 26.6, fps: 60 });
  assert.equal(plain.outputFrames, 1596);
  assert.equal(plain.overlayProject, plainProject);
});

check('per-move reading pause overrides the default and covers the card', () => {
  const { project } = readProject('studio-demo-walt-vs-jesse');
  const custom = structuredClone(project);
  custom.events[0].readPause = 2.7;
  custom.events[0].dur = 1; // shorter than the freeze — the card must still show
  const plan = buildTimelinePlan(custom, { duration: 26.6, fps: 60 });
  const hold = plan.holds.find((h) => h.eventIds.includes('d01'));
  assert.equal(hold.postFrames, 162);
  assert.equal(hold.postPauseSeconds, 2.7);
  assert.equal(hold.extraFrames, hold.typingFrames + 162);
  const overlay = plan.overlayProject.events.find((e) => e.id === 'd01');
  assert.equal(overlay.dur, hold.pauseSeconds);
  const other = plan.holds.find((h) => h.eventIds.includes('d02'));
  assert.equal(other.postFrames, 84);
  const zero = structuredClone(project);
  zero.events[0].readPause = 0;
  const zeroHold = buildTimelinePlan(zero, { duration: 26.6, fps: 60 }).holds.find((h) => h.eventIds.includes('d01'));
  assert.equal(zeroHold.postFrames, 0);
  assert.equal(zeroHold.extraFrames, zeroHold.typingFrames);
});

check('demo cards follow the dialogue lines they annotate', () => {
  const { project } = readProject('studio-demo-walt-vs-jesse');
  // Last moments the burned-in subtitle was visible in the source, checked with
  // 30 fps subtitle OCR (end of "Did you do it?", "I can't, now.",
  // "It's gonna have to be you." and "No way, man." respectively). Every card
  // starts after its line has finished and belongs to the speaker who said it.
  const lineEnds = { d01: 10.03, d02: 15.47, d03: 18.37, d04: 20.83 };
  const speakers = { d01: 'black', d02: 'white', d03: 'white', d04: 'black' };
  for (const ev of project.events) {
    assert.ok(ev.at >= lineEnds[ev.id], `${ev.id} at ${ev.at} starts before its line ends`);
    assert.equal(ev.side, speakers[ev.id], `${ev.id} is attributed to the wrong speaker`);
  }
  assert.ok(project.review.at >= 26.59, 'the Game Review must follow the source dialogue');
  // With Walt's Best + Brilliant against Jesse's Inaccuracy + Mistake, Walt's
  // review accuracy cannot be the lower number.
  assert.ok(project.review.accuracy.white > project.review.accuracy.black, 'Walt must out-rank Jesse in accuracy');
});

check('Game Review holds the final frame, silently and at the end', () => {
  const { project } = readProject('studio-demo-walt-vs-jesse');
  const plan = buildTimelinePlan(project, { duration: 26.6, fps: 60 });
  const rh = plan.reviewHold;
  assert.ok(rh && rh.isReview);
  assert.equal(rh.sourceFrame, 1595);
  assert.equal(rh.typingFrames, 0);
  assert.equal(rh.extraFrames, 252);
  assert.ok(Math.abs(rh.outputTime - 51.01666666666667) < 1e-9);
  assert.equal(plan.holdAtOutputTime(51.1), rh);
  assert.ok(Math.abs(plan.sourceTimeForOutputTime(51.1) - rh.sourceTime) < 1e-9);
  // The review card is not shifted past its own freeze.
  assert.ok(Math.abs(plan.overlayProject.review.at - 51.03333333333333) < 1e-9);
  // No typing click is scheduled in the frozen review tail.
  const schedule = buildClackSchedule(project, plan);
  assert.ok(schedule.every((hit) => hit.time < rh.outputTime));
  // Turning the review freeze off leaves just the four card freezes.
  const off = { ...project, review: { ...project.review, freeze: false } };
  const offPlan = buildTimelinePlan(off, { duration: 26.6, fps: 60 });
  assert.equal(offPlan.reviewHold, null);
  assert.equal(offPlan.outputFrames, 3062);
});

check('move sounds map to the extracted originals and can be disabled', () => {
  assert.deepEqual(moveSoundKeyFor({ classification: 'book', side: 'white' }), 'standard-white');
  assert.deepEqual(moveSoundKeyFor({ classification: 'best', side: 'black' }), 'standard-black');
  assert.equal(moveSoundKeyFor({ classification: 'great', side: 'white' }), 'great');
  assert.equal(moveSoundKeyFor({ classification: 'inaccuracy', side: 'black' }), 'inaccuracy');
  assert.equal(moveSoundKeyFor({ classification: 'miss', side: 'white' }), null);
  assert.equal(moveSoundKeyFor({ classification: 'checkmate', side: 'white' }), 'checkmate');
  for (const key of MOVE_SOUND_KEYS) {
    assert.ok(fs.existsSync(path.join(APP_ROOT, 'assets', 'moves', `${key}.wav`)), `missing ${key}.wav`);
  }
  const { project } = readProject('studio-demo-walt-vs-jesse');
  const plan = buildTimelinePlan(project, { duration: 26.6, fps: 60 });
  const schedule = buildMoveSoundSchedule(project, plan);
  assert.deepEqual(schedule.map((h) => h.key), ['inaccuracy', 'standard-white', 'brilliant', 'mistake']);
  assert.ok(Math.abs(schedule[0].time - 10.2) < 1e-9);
  assert.equal(schedule[0].gain, 0.7);
  const off = structuredClone(project);
  off.audio.moveSounds = { enabled: false, gain: 0.7 };
  assert.deepEqual(buildMoveSoundSchedule(off, plan), []);
});

check('typing clacks follow the text reveal and respect per-move switches', () => {
  const { project } = readProject('studio-demo-walt-vs-jesse');
  const plan = buildTimelinePlan(project, { duration: 26.6, fps: 60 });
  const schedule = buildClackSchedule(project, plan);
  assert.ok(schedule.length > 40, 'expected a typing train');
  assert.ok(Math.abs(schedule[0].time - 10.4) < 1e-6, `first clack at ${schedule[0].time}`);
  assert.ok(schedule.some((hit) => hit.eventId === 'd01' && hit.time > 10.2 && hit.time < 11.6));
  const firstHold = plan.holds[0];
  const typingEnd = firstHold.outputTime + firstHold.typingFrames / plan.fps;
  const d01Clicks = schedule.filter((hit) => hit.eventId === 'd01');
  assert.ok(Math.max(...d01Clicks.map((hit) => hit.time)) <= typingEnd + 1e-6);
  assert.ok(schedule.every((hit) => hit.gain > 0 && hit.gain <= 1));
  const muted = JSON.parse(JSON.stringify(project));
  muted.events[0].clack = false;
  const mutedSchedule = buildClackSchedule(muted, buildTimelinePlan(muted, { duration: 26.6, fps: 60 }));
  assert.ok(!mutedSchedule.some((hit) => hit.eventId === 'd01'));
  const single = JSON.parse(JSON.stringify(project));
  single.audio.keyboard.mode = 'single';
  const singleSchedule = buildClackSchedule(single, buildTimelinePlan(single, { duration: 26.6, fps: 60 }));
  assert.equal(singleSchedule.length, 4);
});

check('end-to-end render produces a playable H.264/AAC MP4', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-review-test-'));
  try {
    const media = path.join(tmp, 'media');
    fs.mkdirSync(media, { recursive: true });
    const demoDir = path.join(APP_ROOT, 'projects', 'studio-demo-walt-vs-jesse');
    const source = path.join(demoDir, 'media', 'source.mp4');
    execFileSync('ffmpeg', [
      '-y', '-v', 'error', '-ss', '10', '-t', '3', '-i', source,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-pix_fmt', 'yuv420p', '-r', '30',
      '-c:a', 'aac', '-b:a', '128k', path.join(media, 'source.mp4'),
    ]);
    fs.copyFileSync(path.join(demoDir, 'media', 'avatar-walt.png'), path.join(media, 'avatar-walt.png'));
    fs.copyFileSync(path.join(demoDir, 'media', 'avatar-jesse.png'), path.join(media, 'avatar-jesse.png'));

    const project = createDefaultProject('Test render');
    project.id = 'test-render';
    project.video = 'source.mp4';
    project.players.white = { name: 'Walt', label: 'White', avatar: 'avatar-walt.png' };
    project.players.black = { name: 'Jesse', label: 'Black', avatar: 'avatar-jesse.png' };
    project.review.show = false;
    project.freeze = { enabled: true, duration: 0.5 };
    project.output = { width: 1280, height: 720, fps: 30, crf: 28, preset: 'ultrafast', audioBitrate: '128k' };
    project.events = [{
      id: 't1', at: 0.5, dur: 2.2, side: 'white', moveNo: '1', notation: 'Test Move',
      classification: 'brilliant', body: 'A short test commentary.', betterWas: 'Better Line', tag: 'Test',
      eval: 1.0, width: 420, banner: { x: 320, y: 120 }, badge: { cx: 1000, cy: 160 },
    }];
    const sourceInfo = await probeVideo(path.join(media, 'source.mp4'));
    const expectedPlan = buildTimelinePlan(project, { duration: sourceInfo.duration, fps: 30 });
    const out = path.join(tmp, 'out.mp4');
    await renderProject({ projectDir: tmp, project, outputPath: out });
    assert.ok(fs.existsSync(out) && fs.statSync(out).size > 10000);
    const info = await probeVideo(out);
    assert.equal(info.width, 1280);
    assert.equal(info.height, 720);
    // The file is the source excerpt plus this card's typing reveal and the
    // 0.5 s post-typing pause.
    assert.ok(Math.abs(info.duration - expectedPlan.outputDuration) < 0.08, `unexpected duration ${info.duration} vs ${expectedPlan.outputDuration}`);
    assert.ok(info.hasAudio, 'render has no audio stream');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

let failed = 0;
for (const { name, fn } of checks) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
  }
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exit(1);
