/**
 * The overlay composer. Everything is drawn in a 1280×720 design space;
 * the renderer simply applies a scale transform for 1080p exports.
 *
 * This module is intentionally free of DOM / Node specifics so the editor
 * preview and the offline ffmpeg export produce the same picture.
 */
import {
  BANNER,
  COLORS,
  clamp,
  drawAvatar,
  drawBetterIcon,
  drawClassificationBadge,
  drawShadowText,
  easeInOutCubic,
  easeOutCubic,
  fillRound,
  font,
  lerp,
  rr,
  smoothstep,
  strokeRound,
  wrapText,
} from './draw.js';
import {
  CLASSIFICATIONS,
  CLASSIFICATION_ORDER,
  FINISH_CLASSIFICATIONS,
  autoTitle,
  classificationOf,
  subtitleFor,
} from './classifications.js';

export const DESIGN = { width: 1280, height: 720 };

/** Fixed left-hand HUD, measured against the reference edit. */
export const HUD = {
  bar: { x: 17, y: 75, w: 28, h: 571 },
  avatar: { x: 24, y: 23, size: 40 },
  avatarBottom: { x: 24, y: 654, size: 40 },
  nameX: 75,
  topNameY: 48,
  topSideY: 65,
  bottomNameY: 683,
  bottomSideY: 700,
  nameSize: 18,
  sideSize: 11,
  labelBaselineTop: 89.5,
  labelBaselineBottom: 639.5,
  evalSize: 10,
};

/** Geometry of the game-review card, measured from the reference. */
export const REVIEW_CARD = {
  width: 548,
  height: 600,
  whiteCol: 40,
  iconCol: 113,
  blackCol: 193,
  labelLeft: 40,
  titleBaseline: 40,
  avatarTop: 57,
  avatarSize: 48,
  nameBaseline: 124,
  badgeTop: 150,
  badgeHeight: 31,
  badgeWidth: 76,
  firstRowCenter: 215,
  rowStep: 36.25,
  iconRadius: 13.5,
  footerBaseline: 578,
};

export const DEFAULT_ANNOTATION_FADE = { fadeIn: 0.25, fadeOut: 0.25 };
export const DEFAULT_EVAL_ANIMATION = 1.1;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function numberOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function sortedEvents(project) {
  return [...(project.events || [])].sort((a, b) => numberOr(a.at, 0) - numberOr(b.at, 0));
}

export function classificationCounts(project) {
  const counts = {
    white: Object.fromEntries(CLASSIFICATION_ORDER.map((k) => [k, 0])),
    black: Object.fromEntries(CLASSIFICATION_ORDER.map((k) => [k, 0])),
  };
  for (const ev of project.events || []) {
    const side = ev.side === 'black' ? 'black' : 'white';
    const key = ev.classification in CLASSIFICATIONS ? ev.classification : 'good';
    if (CLASSIFICATION_ORDER.includes(key)) counts[side][key] += 1;
  }
  return counts;
}

/** Map a White-perspective evaluation in pawns to White's win probability.
 *  Lichess-style logistic; calibrated to the reference's evaluation bar. */
export function evalToWhiteProb(evalPawns) {
  const n = Number(evalPawns);
  if (n === Infinity) return 1;
  if (n === -Infinity) return 0;
  return 1 / (1 + Math.exp(-0.00368208 * numberOr(evalPawns, 0) * 100));
}

export function formatEval(evalPawns) {
  return Math.abs(numberOr(evalPawns, 0)).toFixed(1);
}

/** Eval value at time t, animating from the previous value after each move. */
export function evalAt(project, time) {
  const anim = Math.max(0, numberOr(project?.hud?.evalAnimation, DEFAULT_EVAL_ANIMATION));
  let previousTarget = numberOr(project?.hud?.evalStart, 0);
  let value = previousTarget;
  for (const ev of sortedEvents(project)) {
    const at = numberOr(ev.at, 0);
    if (at > time) break;
    // Checkmate is a terminal result, not a numeric evaluation. It fills the
    // bar for the mating side and prints # instead of a decimal; any stored
    // numeric eval on that event is ignored.
    if (FINISH_CLASSIFICATIONS.includes(ev.classification)) {
      return ev.side === 'black' ? -Infinity : Infinity;
    }
    if (ev.eval === null || ev.eval === undefined || ev.eval === '') continue;
    const target = Number(ev.eval);
    if (!Number.isFinite(target)) continue;
    const p = anim <= 0 ? 1 : clamp((time - at) / anim, 0, 1);
    value = lerp(previousTarget, target, easeInOutCubic(p));
    previousTarget = target;
  }
  return value;
}

/* ------------------------------------------------------------------ */
/* HUD                                                                 */
/* ------------------------------------------------------------------ */

/** A sharp board-notation # in a tiny light tile, shown beside the winner's HUD name. */
function drawCheckmateMarker(ctx, cx, cy) {
  const s = 24;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  fillRound(ctx, cx - s / 2, cy - s / 2, s, s, 4, '#f3efe4');
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  strokeRound(ctx, cx - s / 2 + 0.5, cy - s / 2 + 0.5, s - 1, s - 1, 4, 'rgba(22, 20, 16, 0.9)', 1.2);
  ctx.fillStyle = '#171511';
  ctx.font = font(21, 'bold');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText('#');
  const top = m.actualBoundingBoxAscent || 16;
  const bottom = m.actualBoundingBoxDescent || 1;
  ctx.fillText('#', cx, cy + (top - bottom) / 2);
  ctx.restore();
}

export function drawHud(ctx, project, time, assets = {}) {
  if (project?.hud?.show === false) return;
  const { bar } = HUD;
  const evalValue = evalAt(project, time);
  const isMate = !Number.isFinite(evalValue);
  const prob = isMate ? (evalValue > 0 ? 1 : 0) : clamp(evalToWhiteProb(evalValue), 0, 1);

  ctx.save();
  // Optional backing plates for the player badges/names. Useful on bright
  // scenes and when the source already has a burnt-in HUD of its own.
  if (project?.hud?.plates) {
    const plate = 'rgba(8, 8, 7, 0.985)';
    fillRound(ctx, 14, 15, 184, 55, 12, plate);
    fillRound(ctx, 14, 648, 184, 62, 12, plate);
  }
  // Bar background and white share
  fillRound(ctx, bar.x, bar.y, bar.w, bar.h, 2.5, COLORS.evalBg);
  ctx.save();
  rr(ctx, bar.x, bar.y, bar.w, bar.h, 2.5);
  ctx.clip();
  ctx.fillStyle = COLORS.evalWhite;
  ctx.fillRect(bar.x, bar.y + bar.h * (1 - prob), bar.w, bar.h * prob + 1);
  ctx.restore();

  // Evaluation number, placed at the leading side's end of the bar. A
  // checkmate fills the bar for the winner and shows # instead of a decimal.
  const blackLeads = isMate ? evalValue < 0 : evalValue <= 0.0005;
  ctx.font = font(isMate ? HUD.evalSize + 4 : HUD.evalSize, isMate ? 'bold' : 'medium');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = blackLeads ? '#f2f0ed' : '#1b1916';
  ctx.fillText(isMate ? '#' : formatEval(evalValue), bar.x + bar.w / 2, blackLeads ? HUD.labelBaselineTop : HUD.labelBaselineBottom);

  // Player cards: Black on top, White on the bottom.
  const black = project?.players?.black || {};
  const white = project?.players?.white || {};
  drawAvatar(ctx, assets?.avatars?.black, HUD.avatar.x, HUD.avatar.y, HUD.avatar.size, {
    radius: 3,
    fallback: black.name || 'B',
    fallbackBg: '#37332e',
  });
  drawAvatar(ctx, assets?.avatars?.white, HUD.avatarBottom.x, HUD.avatarBottom.y, HUD.avatarBottom.size, {
    radius: 3,
    fallback: white.name || 'W',
    fallbackBg: '#37332e',
  });

  ctx.textAlign = 'left';
  ctx.font = font(HUD.nameSize, 'medium');
  const blackName = black.name || 'Black';
  const whiteName = white.name || 'White';
  const blackLabel = black.label || 'Black';
  const whiteLabel = white.label || 'White';
  drawShadowText(ctx, blackName, HUD.nameX, HUD.topNameY, { color: COLORS.name });
  drawShadowText(ctx, whiteName, HUD.nameX, HUD.bottomNameY, { color: COLORS.name });
  ctx.font = font(HUD.sideSize, 'medium');
  // Only show the side label when it adds information; a fresh project defaults
  // to names "White"/"Black", and showing the same word twice looks like a bug.
  if (blackLabel.trim().toLowerCase() !== blackName.trim().toLowerCase()) {
    drawShadowText(ctx, blackLabel, HUD.nameX, HUD.topSideY, { color: COLORS.sideLabel });
  }
  if (whiteLabel.trim().toLowerCase() !== whiteName.trim().toLowerCase()) {
    drawShadowText(ctx, whiteLabel, HUD.nameX, HUD.bottomSideY, { color: COLORS.sideLabel });
  }

  // Checkmate is a finish marker, not a classification badge: a sharp # tile
  // beside the winning player's name, shown only while the finishing card is up.
  const mates = activeEvents(project, time).filter((ev) => FINISH_CLASSIFICATIONS.includes(ev.classification));
  const mate = mates[mates.length - 1];
  if (mate) {
    const isBlack = mate.side === 'black';
    const name = isBlack ? blackName : whiteName;
    const local = time - numberOr(mate.at, 0);
    const fadeIn = Math.max(0.01, numberOr(project?.annotations?.fadeIn, DEFAULT_ANNOTATION_FADE.fadeIn));
    const fadeOut = Math.max(0.01, numberOr(project?.annotations?.fadeOut, DEFAULT_ANNOTATION_FADE.fadeOut));
    const alpha = smoothstep(clamp(local / fadeIn, 0, 1))
      * smoothstep(clamp((numberOr(mate.dur, 7) - local) / fadeOut, 0, 1));
    if (alpha > 0.002) {
      ctx.font = font(HUD.nameSize, 'medium');
      const nameW = ctx.measureText(name).width;
      ctx.save();
      ctx.globalAlpha *= alpha;
      drawCheckmateMarker(
        ctx,
        HUD.nameX + nameW + 17,
        (isBlack ? HUD.topNameY : HUD.bottomNameY) - 5,
      );
      ctx.restore();
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Annotation layout                                                   */
/* ------------------------------------------------------------------ */

/**
 * Build the full (un-revealed) layout for one annotation.
 * `ctx` is only used for text measurement.
 */
export function layoutAnnotation(ctx, project, ev) {
  const meta = classificationOf(ev.classification);
  const width = clamp(numberOr(ev.width, 424), 260, 620);
  const innerW = Math.min(BANNER.contentMaxWidth || 340, width - BANNER.padLeft - BANNER.padRight);

  const titleText = String(ev.title || '').trim() || autoTitle(ev.notation, ev.classification);
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = font(BANNER.titleSize, 'medium');
  const title = wrapText(ctx, titleText, innerW, font(BANNER.titleSize, 'medium'));
  ctx.font = font(BANNER.subtitleSize, 'medium');
  const subtitleText = subtitleFor(project, ev);
  const subtitle = wrapText(ctx, subtitleText, innerW, font(BANNER.subtitleSize, 'medium'));

  const bodyText = String(ev.body ?? '');
  let body = { lines: [], flowLength: 0 };
  if (bodyText.trim()) {
    ctx.font = font(BANNER.bodySize, 'regular');
    body = wrapText(ctx, bodyText, innerW, font(BANNER.bodySize, 'regular'));
  }

  let better = null;
  const betterValue = String(ev.betterWas || '').trim();
  if (betterValue) {
    const iconSpan = BANNER.betterIconRadius * 2 + BANNER.betterIconGap;
    const available = innerW - iconSpan;
    const lineText = `Better was: ${betterValue}`;
    ctx.font = font(BANNER.betterSize, 'medium');
    const wrapped = wrapText(ctx, lineText, available, font(BANNER.betterSize, 'medium'));
    better = {
      lines: wrapped.lines,
      height: wrapped.lines.length * BANNER.betterLineHeight,
      iconSpan,
      available,
    };
  }

  let tag = null;
  const tagValue = String(ev.tag || '').trim();
  if (tagValue) {
    ctx.font = font(BANNER.tagSize, 'medium');
    const textW = ctx.measureText(tagValue).width;
    tag = {
      text: tagValue,
      width: Math.min(innerW, textW + BANNER.tagPadX * 2),
      height: BANNER.tagHeight,
    };
  }

  const titleH = title.lines.length * BANNER.titleLineHeight;
  const subtitleH = subtitle.lines.length * BANNER.subtitleLineHeight;
  const headerH = BANNER.padTop + titleH + BANNER.subtitleGap + subtitleH;
  const bodyH = body.lines.length * BANNER.bodyLineHeight;
  const bodyBase = headerH + (body.lines.length ? BANNER.bodyGap + bodyH : 0);

  // Extras are laid out below the (fully revealed) body.
  let extrasH = 0;
  let betterTop = bodyBase;
  let tagTop = bodyBase;
  if (better) {
    betterTop = bodyBase + BANNER.betterGap;
    extrasH += BANNER.betterGap + better.height;
    tagTop = bodyBase + extrasH;
  }
  if (tag) {
    tagTop = bodyBase + extrasH + BANNER.tagGap;
    extrasH += BANNER.tagGap + tag.height;
  }
  const fullHeight = bodyBase + extrasH + BANNER.padBottom;

  const banner = {
    x: numberOr(ev.banner?.x, 620),
    y: numberOr(ev.banner?.y, 160),
    w: width,
    h: fullHeight,
  };
  const badge = {
    cx: numberOr(ev.badge?.cx, 500),
    cy: numberOr(ev.badge?.cy, 190),
    r: 61,
  };

  ctx.restore();
  return {
    meta,
    width,
    innerW,
    title,
    subtitle,
    body,
    better,
    tag,
    titleH,
    subtitleH,
    headerH,
    bodyH,
    extrasH,
    betterTop,
    tagTop,
    fullHeight,
    banner,
    badge,
  };
}

/** Draw one partially-revealed body line (newly typed characters fade in). */
function drawRevealedLine(ctx, line, x, baseline, revealChars, alpha, fadePx = 24) {
  if (revealChars <= line.start) return;
  const full = revealChars >= line.end;
  ctx.save();
  ctx.textAlign = 'left';
  if (full) {
    ctx.globalAlpha = alpha;
    ctx.fillText(line.text, x, baseline);
    ctx.restore();
    return;
  }
  const count = Math.max(0, Math.min(line.text.length, Math.floor(revealChars - line.start)));
  if (count <= 0) {
    ctx.restore();
    return;
  }
  const revealX = ctx.measureText(line.text.slice(0, count)).width;
  let prev = 0;
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    const w = ctx.measureText(line.text.slice(0, i + 1)).width;
    const charAlpha = clamp((revealX - prev) / fadePx, 0, 1);
    ctx.globalAlpha = alpha * charAlpha;
    ctx.fillText(line.text[i], x + prev, baseline);
    prev = w;
  }
  ctx.restore();
}

function easeOutBack(t) {
  const c1 = 1.35;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/** Draw one active annotation. Returns nothing; callers use layoutAnnotation
 *  for hit testing and editor guides. */
export function drawAnnotation(ctx, project, ev, time, assets = {}) {
  const at = numberOr(ev.at, 0);
  const dur = Math.max(0.05, numberOr(ev.dur, 7));
  const local = time - at;
  if (local < 0 || local > dur) return;

  const model = layoutAnnotation(ctx, project, ev);
  const fadeIn = Math.max(0.01, numberOr(project?.annotations?.fadeIn, DEFAULT_ANNOTATION_FADE.fadeIn));
  const fadeOut = Math.max(0.01, numberOr(project?.annotations?.fadeOut, DEFAULT_ANNOTATION_FADE.fadeOut));
  const entryP = clamp(local / fadeIn, 0, 1);
  const exitP = clamp((dur - local) / fadeOut, 0, 1);
  const alpha = smoothstep(entryP) * smoothstep(exitP);
  if (alpha <= 0.002) return;

  const typing = project?.typing?.enabled !== false;
  const rate = Math.max(1, numberOr(project?.typing?.rate, 30));
  const delay = Math.max(0, numberOr(project?.typing?.delay, 0.25));
  const flowLength = model.body.flowLength;

  let revealChars;
  let extraAlpha;
  if (typing) {
    revealChars = clamp((local - delay) * rate, 0, flowLength);
    const bodyDoneAt = delay + flowLength / rate;
    extraAlpha = model.extrasH > 0 ? smoothstep(clamp((local - bodyDoneAt) / BANNER.extraFade, 0, 1)) : 0;
  } else {
    revealChars = flowLength;
    extraAlpha = 1;
  }

  // Number of body lines currently on screen.
  let visibleLines = 0;
  if (model.body.lines.length) {
    if (!typing || revealChars >= flowLength) {
      visibleLines = model.body.lines.length;
    } else {
      visibleLines = model.body.lines.filter((line) => revealChars > line.start).length;
    }
  }
  const visibleBodyH = visibleLines * BANNER.bodyLineHeight;
  const baseVisible = model.headerH + (model.body.lines.length ? BANNER.bodyGap + visibleBodyH : 0);
  const boxHeight = baseVisible + model.extrasH * extraAlpha + BANNER.padBottom;
  const { x, y, w } = model.banner;

  // ---- Banner panel -------------------------------------------------
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  fillRound(ctx, x, y, w, boxHeight, BANNER.radius, COLORS.banner);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.save();
  rr(ctx, x, y, w, boxHeight, BANNER.radius);
  ctx.clip();

  fillRound(
    ctx,
    x + 0.5,
    y + BANNER.accentInset,
    BANNER.accentWidth,
    Math.max(0, boxHeight - BANNER.accentInset * 2),
    3,
    model.meta.color,
  );

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const textX = x + BANNER.padLeft;

  // Title
  ctx.font = font(BANNER.titleSize, 'medium');
  ctx.fillStyle = model.meta.titleColor;
  model.title.lines.forEach((line, i) => {
    ctx.fillText(line.text, textX, y + BANNER.padTop + BANNER.titleBaseline + i * BANNER.titleLineHeight);
  });

  // Subtitle
  const subtitleTop = y + BANNER.padTop + model.titleH + BANNER.subtitleGap;
  ctx.font = font(BANNER.subtitleSize, 'medium');
  ctx.fillStyle = COLORS.subtitle;
  model.subtitle.lines.forEach((line, i) => {
    ctx.fillText(line.text, textX, subtitleTop + BANNER.subtitleBaseline + i * BANNER.subtitleLineHeight);
  });

  // Body (typewriter reveal)
  if (model.body.lines.length) {
    ctx.font = font(BANNER.bodySize, 'regular');
    ctx.fillStyle = COLORS.body;
    const bodyTop = y + model.headerH + BANNER.bodyGap;
    for (let i = 0; i < visibleLines; i++) {
      const line = model.body.lines[i];
      drawRevealedLine(
        ctx,
        line,
        textX,
        bodyTop + BANNER.bodyBaseline + i * BANNER.bodyLineHeight,
        typing ? revealChars : flowLength,
        alpha,
      );
    }
  }

  // Extras: better move + tag chip
  if (model.extrasH > 0 && extraAlpha > 0.001) {
    ctx.save();
    ctx.globalAlpha = alpha * extraAlpha;
    const baseY = y + model.headerH + (model.body.lines.length ? BANNER.bodyGap + model.bodyH : 0);

    if (model.better) {
      ctx.font = font(BANNER.betterSize, 'medium');
      ctx.fillStyle = COLORS.better;
      const lineY = baseY + BANNER.betterGap;
      model.better.lines.forEach((line, i) => {
        const baseline = lineY + BANNER.betterBaseline + i * BANNER.betterLineHeight;
        if (i === 0) {
          drawBetterIcon(ctx, textX + BANNER.betterIconRadius, lineY + BANNER.betterLineHeight / 2, BANNER.betterIconRadius);
        }
        ctx.fillStyle = COLORS.better;
        ctx.fillText(line.text, textX + model.better.iconSpan, baseline);
      });
    }

    if (model.tag) {
      const chipY = baseY + model.extrasH - model.tag.height;
      fillRound(ctx, textX, chipY, model.tag.width, model.tag.height, 999, COLORS.chipBg);
      strokeRound(ctx, textX + 0.5, chipY + 0.5, model.tag.width - 1, model.tag.height - 1, 999, COLORS.chipBorder, 1);
      ctx.font = font(BANNER.tagSize, 'medium');
      ctx.fillStyle = COLORS.chipText;
      // vertically centre the 12.5px label in the 25px chip
      ctx.fillText(model.tag.text, textX + BANNER.tagPadX, chipY + 17);
    }
    ctx.restore();
  }

  ctx.restore(); // clip
  ctx.restore(); // banner

  // ---- Badge --------------------------------------------------------
  // A finish marker (#) is drawn beside the winner's HUD name instead of using
  // the ordinary classification circle.
  if (!FINISH_CLASSIFICATIONS.includes(ev.classification)) {
    const badgeP = clamp(local / 0.24, 0, 1);
    const badgeScale = (0.55 + 0.45 * easeOutCubic(badgeP)) * (1 + 0.045 * (easeOutBack(badgeP) - 1));
    drawClassificationBadge(ctx, {
      classification: ev.classification,
      cx: model.badge.cx,
      cy: model.badge.cy,
      radius: model.badge.r,
      alpha,
      scale: badgeScale,
      sacrifice: Boolean(ev.sacrifice),
    });
  }
}

export function activeEvents(project, time) {
  return sortedEvents(project).filter((ev) => {
    const at = numberOr(ev.at, 0);
    const dur = Math.max(0.05, numberOr(ev.dur, 7));
    return time >= at && time <= at + dur;
  });
}

/* ------------------------------------------------------------------ */
/* Game review card                                                    */
/* ------------------------------------------------------------------ */

export function reviewAlphaAt(project, time) {
  const review = project?.review;
  if (!review || review.show === false) return 0;
  const at = Number(review.at);
  if (!Number.isFinite(at)) return 0;
  return smoothstep(clamp((time - at) / 0.4, 0, 1));
}

export function reviewRect(project) {
  const center = project?.review?.center || {};
  const cx = numberOr(center.x, 680);
  const cy = numberOr(center.y, 360);
  return {
    x: cx - REVIEW_CARD.width / 2,
    y: cy - REVIEW_CARD.height / 2,
    w: REVIEW_CARD.width,
    h: REVIEW_CARD.height,
    cx,
    cy,
  };
}

function accuracyText(value) {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(1) : String(value);
}

function drawStatRow(ctx, project, counts, clsKey, index, rect) {
  const meta = classificationOf(clsKey);
  const rowCenter = rect.y + REVIEW_CARD.firstRowCenter + index * REVIEW_CARD.rowStep;
  const labelX = rect.x + REVIEW_CARD.labelLeft;

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = font(18, 'medium');
  ctx.fillStyle = '#f2f1ee';
  ctx.fillText(meta.label, labelX, rowCenter + 6);

  ctx.textAlign = 'center';
  ctx.fillStyle = meta.titleColor;
  ctx.fillText(String(counts.white[clsKey] ?? 0), rect.cx + REVIEW_CARD.whiteCol, rowCenter + 6);
  ctx.fillText(String(counts.black[clsKey] ?? 0), rect.cx + REVIEW_CARD.blackCol, rowCenter + 6);

  drawClassificationBadge(ctx, {
    classification: clsKey,
    cx: rect.cx + REVIEW_CARD.iconCol,
    cy: rowCenter,
    radius: REVIEW_CARD.iconRadius,
    alpha: 1,
  });
  ctx.restore();
}

export function drawReviewCard(ctx, project, alpha, assets = {}) {
  if (alpha <= 0.002) return;
  const rect = reviewRect(project);
  const counts = classificationCounts(project);
  const review = project.review || {};
  const accuracy = review.accuracy || {};

  ctx.save();
  ctx.globalAlpha = alpha;
  // Panel
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 16;
  fillRound(ctx, rect.x, rect.y, rect.w, rect.h, 12, '#201e1b');
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = font(27, 'medium');
  ctx.fillStyle = '#f7f6f4';
  ctx.fillText(review.title || 'Game Review', rect.cx, rect.y + REVIEW_CARD.titleBaseline);

  // Players
  const white = project?.players?.white || {};
  const black = project?.players?.black || {};
  const avatarY = rect.y + REVIEW_CARD.avatarTop;
  drawAvatar(ctx, assets?.avatars?.white, rect.cx + REVIEW_CARD.whiteCol - REVIEW_CARD.avatarSize / 2, avatarY, REVIEW_CARD.avatarSize, {
    radius: 4,
    fallback: white.name || 'W',
    fallbackBg: '#38342f',
  });
  drawAvatar(ctx, assets?.avatars?.black, rect.cx + REVIEW_CARD.blackCol - REVIEW_CARD.avatarSize / 2, avatarY, REVIEW_CARD.avatarSize, {
    radius: 4,
    fallback: black.name || 'B',
    fallbackBg: '#38342f',
  });
  ctx.font = font(15, 'medium');
  ctx.fillStyle = '#f2f1ee';
  ctx.textAlign = 'center';
  ctx.fillText(white.name || 'White', rect.cx + REVIEW_CARD.whiteCol, rect.y + REVIEW_CARD.nameBaseline);
  ctx.fillText(black.name || 'Black', rect.cx + REVIEW_CARD.blackCol, rect.y + REVIEW_CARD.nameBaseline);

  // Accuracy row
  const badgeTop = rect.y + REVIEW_CARD.badgeTop;
  const badgeH = REVIEW_CARD.badgeHeight;
  const badgeW = REVIEW_CARD.badgeWidth;
  const badgeCenter = badgeTop + badgeH / 2;
  ctx.textAlign = 'left';
  ctx.font = font(20, 'medium');
  ctx.fillStyle = '#f2f1ee';
  ctx.fillText('Accuracy', rect.x + REVIEW_CARD.labelLeft, badgeCenter + 6.5);

  fillRound(ctx, rect.cx + REVIEW_CARD.whiteCol - badgeW / 2, badgeTop, badgeW, badgeH, 5, '#fafafa');
  fillRound(ctx, rect.cx + REVIEW_CARD.blackCol - badgeW / 2, badgeTop, badgeW, badgeH, 5, '#383531');
  ctx.textAlign = 'center';
  ctx.font = font(18, 'semibold');
  ctx.fillStyle = '#1d1b18';
  ctx.fillText(accuracyText(accuracy.white), rect.cx + REVIEW_CARD.whiteCol, badgeCenter + 6);
  ctx.fillStyle = '#f7f6f4';
  ctx.fillText(accuracyText(accuracy.black), rect.cx + REVIEW_CARD.blackCol, badgeCenter + 6);

  // Classification rows
  CLASSIFICATION_ORDER.forEach((key, index) => {
    drawStatRow(ctx, project, counts, key, index, rect);
  });

  // Footer is optional: a cleared/blank footer simply hides the line.
  const footer = review.footer == null ? '' : String(review.footer).trim();
  if (footer) {
    ctx.textAlign = 'center';
    ctx.font = font(20, 'medium');
    ctx.fillStyle = '#f1f0ed';
    ctx.fillText(footer, rect.cx, rect.y + REVIEW_CARD.footerBaseline);
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Top-level composite                                                 */
/* ------------------------------------------------------------------ */

/**
 * Draw the complete overlay for a frame. The caller is responsible for
 * drawing the source video underneath (browser) or compositing with ffmpeg.
 */
export function drawOverlay(ctx, project, time, assets = {}) {
  const reviewAlpha = reviewAlphaAt(project, time);
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // A light black layer over the source only, so HUD and cards keep full contrast.
  const videoDim = clamp(numberOr(project?.videoDim, 0), 0, 0.9);
  if (videoDim > 0) {
    ctx.save();
    ctx.globalAlpha *= videoDim;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, DESIGN.width, DESIGN.height);
    ctx.restore();
  }

  // Dim the scene under the final review card.
  if (reviewAlpha > 0) {
    const dim = clamp(numberOr(project?.review?.dim, 0.5), 0, 0.95);
    ctx.save();
    ctx.globalAlpha = dim * reviewAlpha;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, DESIGN.width, DESIGN.height);
    ctx.restore();
  }

  drawHud(ctx, project, time, assets);
  for (const ev of activeEvents(project, time)) {
    drawAnnotation(ctx, project, ev, time, assets);
  }
  if (reviewAlpha > 0) {
    drawReviewCard(ctx, project, reviewAlpha, assets);
  }
  ctx.restore();
}

/**
 * Editor helpers. These return full-size rectangles (not mid-reveal) so
 * selection boxes and dragging don't jitter while text types in.
 */
export function annotationGeometry(ctx, project, ev) {
  const model = layoutAnnotation(ctx, project, ev);
  return {
    banner: { ...model.banner },
    badge: { ...model.badge },
    model,
  };
}

export function reviewGeometry(project) {
  return reviewRect(project);
}

/** Assemble avatars for the renderer from a {white, black} source image map. */
export function combineAssets(avatars = {}) {
  return { avatars };
}
