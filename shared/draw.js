/**
 * Canvas drawing primitives shared by the browser preview and the
 * server-side renderer. No DOM or Node APIs in here.
 */
import { CLASSIFICATIONS, classificationOf } from './classifications.js';

/** The bundled Roboto cuts are registered under separate family names so
 *  the browser and Skia resolve exactly the same face for any weight. */
export const FONTS = {
  regular: 'CR-Regular',
  medium: 'CR-Medium',
  semibold: 'CR-SemiBold',
  bold: 'CR-Bold',
  black: 'CR-Black',
};

export function font(size, weight = 'regular') {
  return `${size}px ${FONTS[weight] || FONTS.regular}`;
}

export const COLORS = {
  banner: 'rgba(31, 29, 25, 0.94)',
  bannerSolid: '#1f1d19',
  titleLight: '#f3f1ec',
  body: '#f4f2ee',
  subtitle: '#cecbc5',
  accent: '#8faf3f',
  panel: '#1f1d1b',
  chipBg: 'rgba(255,255,255,0.075)',
  chipBorder: 'rgba(255,255,255,0.06)',
  chipText: '#ece9e3',
  better: '#b7d088',
  betterIcon: '#93a78b',
  evalBg: '#3f3b37',
  evalWhite: '#fafafa',
  name: '#f5f5f5',
  sideLabel: '#d1d1d1',
  gift: '#e86f4a',
};

export const BANNER = {
  radius: 8,
  padLeft: 19,
  padRight: 22,
  padTop: 18,
  padBottom: 18,
  accentWidth: 6,
  accentInset: 2,
  titleSize: 24,
  titleLineHeight: 30,
  titleBaseline: 22,
  subtitleSize: 15,
  subtitleLineHeight: 20,
  subtitleBaseline: 15,
  subtitleGap: 0,
  bodySize: 20.8,
  bodyLineHeight: 26.5,
  bodyBaseline: 18.5,
  bodyGap: 10,
  betterSize: 18,
  betterLineHeight: 26,
  betterBaseline: 19,
  betterIconRadius: 10.5,
  betterIconGap: 7,
  betterGap: 4,
  tagSize: 14,
  tagHeight: 26,
  tagBaseline: 18,
  tagPadX: 12,
  tagGap: 10,
  extraFade: 0.22,
  contentMaxWidth: 337,
};

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
export function lerp(a, b, t) {
  return a + (b - a) * t;
}
export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
export function easeInCubic(t) {
  return t * t * t;
}
export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function smoothstep(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Rounded-rectangle path. */
export function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function fillRound(ctx, x, y, w, h, r, fill) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function strokeRound(ctx, x, y, w, h, r, stroke, lineWidth = 1) {
  rr(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

/** Text with a soft shadow, for HUD labels that sit directly on video. */
export function drawShadowText(ctx, text, x, y, { color = '#fff', shadow = 'rgba(0,0,0,0.75)', blur = 3 } = {}) {
  ctx.save();
  ctx.shadowColor = shadow;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Wrap text to lines. Returns lines with [start,end) offsets into a
 *  normalised flow string so a typewriter reveal is easy. */
export function wrapText(ctx, text, maxWidth, fontSpec) {
  if (fontSpec) ctx.font = fontSpec;
  const paras = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const lines = [];
  let offset = 0;
  for (const para of paras) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push({ text: '', start: offset, end: offset, width: 0 });
      offset += 1;
      continue;
    }
    let current = '';
    let currentStart = offset;
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push({
          text: current,
          start: currentStart,
          end: currentStart + current.length,
          width: ctx.measureText(current).width,
        });
        offset += current.length + 1;
        current = word;
        currentStart = offset;
      }
    }
    lines.push({
      text: current,
      start: currentStart,
      end: currentStart + current.length,
      width: ctx.measureText(current).width,
    });
    offset += current.length + 1;
  }
  return { lines, flowLength: Math.max(0, offset - 1) };
}

/* ------------------------------------------------------------------ */
/* Classification badge icons                                          */
/* ------------------------------------------------------------------ */

function glyphExclamation(ctx, cx, r, scale = 1) {
  ctx.save();
  ctx.translate(cx, 0);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  const top = -0.427 * r;
  const stemBottom = 0.114 * r;
  const dotTop = 0.164 * r;
  const dotBottom = 0.344 * r;
  const wTop = 0.228 * r;
  const wBottom = 0.195 * r;
  const rad = 0.035 * r;
  ctx.beginPath();
  ctx.moveTo(-wTop / 2 + rad, top);
  ctx.lineTo(wTop / 2 - rad, top);
  ctx.quadraticCurveTo(wTop / 2, top, wTop / 2, top + rad);
  ctx.lineTo(wBottom / 2, stemBottom - rad);
  ctx.quadraticCurveTo(wBottom / 2, stemBottom, wBottom / 2 - rad, stemBottom);
  ctx.lineTo(-wBottom / 2 + rad, stemBottom);
  ctx.quadraticCurveTo(-wBottom / 2, stemBottom, -wBottom / 2, stemBottom - rad);
  ctx.lineTo(-wTop / 2, top + rad);
  ctx.quadraticCurveTo(-wTop / 2, top, -wTop / 2 + rad, top);
  ctx.closePath();
  ctx.fill();
  const dotW = 0.21 * r;
  rr(ctx, -dotW / 2, dotTop, dotW, dotBottom - dotTop, 0.025 * r);
  ctx.fill();
  ctx.restore();
}

// A chunky, chisel-cut question mark: flat upper-left terminal, broad arch,
// thick sweeping body and a square dot. The points are a hand-cleaned vector
// outline in units of the badge radius; x is centred on the glyph body.
const CHISEL_QUESTION = [
  [0.0513, 0.2098], [-0.1539, 0.2098], [-0.1632, 0.2051], [-0.1795, 0.1888],
  [-0.1795, 0.0816], [-0.1655, 0.0303], [-0.1189, -0.049], [-0.0793, -0.0932],
  [0.0046, -0.1632], [0.0583, -0.2215], [0.0769, -0.2634], [0.0769, -0.3054],
  [0.0676, -0.3287], [0.0466, -0.3543], [0.0046, -0.3776], [-0.0653, -0.3823],
  [-0.1026, -0.373], [-0.1912, -0.3217], [-0.2191, -0.3217], [-0.2494, -0.352],
  [-0.3473, -0.4779], [-0.3427, -0.5012], [-0.3194, -0.5245], [-0.2658, -0.5641],
  [-0.1446, -0.6154], [-0.07, -0.6294], [0.0186, -0.6294], [0.0792, -0.62],
  [0.1771, -0.5827], [0.2471, -0.5361], [0.3053, -0.4685], [0.3333, -0.4126],
  [0.3473, -0.3566], [0.3473, -0.2494], [0.3333, -0.1935], [0.3007, -0.1282],
  [0.2541, -0.0676], [0.1445, 0.0326], [0.1002, 0.0816], [0.0816, 0.1142],
  [0.0769, 0.1888], [0.0536, 0.2075],
];

/** The chisel question mark used by the mistake, blunder and inaccuracy badges. */
function glyphChiselQuestion(ctx, cx, r, scale = 1) {
  ctx.save();
  ctx.translate(cx, 0);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  for (let i = 0; i < CHISEL_QUESTION.length; i++) {
    const [x, y] = CHISEL_QUESTION[i];
    if (i === 0) ctx.moveTo(x * r, y * r);
    else ctx.lineTo(x * r, y * r);
  }
  ctx.closePath();
  ctx.fill();
  // Square dot, matching the exclamation marks.
  const dw = 0.27 * r;
  const dh = 0.266 * r;
  rr(ctx, -0.049 * r - dw / 2, 0.494 * r - dh / 2, dw, dh, 0.035 * r);
  ctx.fill();
  ctx.restore();
}

function glyphStar(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r * 0.675 : r * 0.28;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function glyphCheck(ctx, r) {
  ctx.save();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = r * 0.26;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.38 * r, 0.03 * r);
  ctx.lineTo(-0.08 * r, 0.33 * r);
  ctx.lineTo(0.47 * r, -0.29 * r);
  ctx.stroke();
  ctx.restore();
}

function glyphX(ctx, r) {
  ctx.save();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = r * 0.22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.31 * r, -0.31 * r);
  ctx.lineTo(0.31 * r, 0.31 * r);
  ctx.moveTo(0.31 * r, -0.31 * r);
  ctx.lineTo(-0.31 * r, 0.31 * r);
  ctx.stroke();
  ctx.restore();
}

function glyphHash(ctx, r) {
  ctx.save();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 0.16 * r;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(-0.40 * r, -0.155 * r);
  ctx.lineTo(0.40 * r, -0.155 * r);
  ctx.moveTo(-0.40 * r, 0.155 * r);
  ctx.lineTo(0.40 * r, 0.155 * r);
  ctx.moveTo(-0.13 * r, -0.39 * r);
  ctx.lineTo(-0.23 * r, 0.39 * r);
  ctx.moveTo(0.23 * r, -0.39 * r);
  ctx.lineTo(0.13 * r, 0.39 * r);
  ctx.stroke();
  ctx.restore();
}

function glyphBook(ctx, r) {
  ctx.save();
  ctx.translate(0, 0.05 * r);
  ctx.fillStyle = '#fff';
  // Left page
  ctx.beginPath();
  ctx.moveTo(-0.04 * r, -0.32 * r);
  ctx.bezierCurveTo(-0.19 * r, -0.44 * r, -0.38 * r, -0.46 * r, -0.55 * r, -0.40 * r);
  ctx.lineTo(-0.55 * r, 0.26 * r);
  ctx.bezierCurveTo(-0.38 * r, 0.21 * r, -0.20 * r, 0.24 * r, -0.04 * r, 0.37 * r);
  ctx.closePath();
  ctx.fill();
  // Right page
  ctx.beginPath();
  ctx.moveTo(0.04 * r, -0.32 * r);
  ctx.bezierCurveTo(0.19 * r, -0.44 * r, 0.38 * r, -0.46 * r, 0.55 * r, -0.40 * r);
  ctx.lineTo(0.55 * r, 0.26 * r);
  ctx.bezierCurveTo(0.38 * r, 0.21 * r, 0.20 * r, 0.24 * r, 0.04 * r, 0.37 * r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const THUMBS_UP_PATH =
  'M313.4 32.9c26 5.2 42.9 30.5 37.7 56.5l-2.3 11.4c-5.3 26.7-15.1 52.1-28.8 75.2l144 0c26.5 0 48 21.5 48 48c0 18.5-10.5 34.6-25.9 42.6C497 275.4 504 288.9 504 304c0 23.4-16.8 42.9-38.9 47.1c4.4 7.3 6.9 15.8 6.9 24.9c0 21.3-13.9 39.4-33.1 45.6c.7 3.3 1.1 6.8 1.1 10.4c0 26.5-21.5 48-48 48l-97.5 0c-19 0-37.5-5.6-53.3-16.1l-38.5-25.7C176 420.4 160 390.4 160 358.3l0-38.3 0-48 0-24.9c0-29.2 13.3-56.7 36-75l7.4-5.9c26.5-21.2 44.6-51 51.2-84.2l2.3-11.4c5.2-26 30.5-42.9 56.5-37.7zM32 192l64 0c17.7 0 32 14.3 32 32l0 224c0 17.7-14.3 32-32 32l-64 0c-17.7 0-32-14.3-32-32L0 224c0-17.7 14.3-32 32-32z';

function glyphThumbsUp(ctx, r) {
  const path = new Path2D(THUMBS_UP_PATH);
  ctx.save();
  const s = (r * 0.95) / 448;
  ctx.scale(s, s);
  ctx.translate(-256, -252);
  ctx.fillStyle = '#fff';
  ctx.fill(path);
  ctx.restore();
}

/** Draw the white glyph for a classification with the origin at the circle centre. */
export function drawClassificationGlyph(ctx, classification, r) {
  const meta = classificationOf(classification);
  ctx.fillStyle = '#fff';
  switch (meta.icon) {
    case 'brilliant':
      glyphExclamation(ctx, -0.18 * r, r);
      glyphExclamation(ctx, 0.18 * r, r);
      break;
    case 'great':
      glyphExclamation(ctx, 0, r);
      break;
    case 'best':
      glyphStar(ctx, r);
      break;
    case 'excellent':
      glyphThumbsUp(ctx, r);
      break;
    case 'good':
      glyphCheck(ctx, r);
      break;
    case 'book':
      glyphBook(ctx, r);
      break;
    case 'inaccuracy': {
      const q = 0.6;
      glyphChiselQuestion(ctx, -0.19 * r, r, q);
      // Make the exclamation match the question mark's total height.
      const ex = (1.257 * q) / 0.771;
      ctx.save();
      ctx.translate(0, 0.0415 * r * ex);
      glyphExclamation(ctx, 0.31 * r, r, ex);
      ctx.restore();
      break;
    }
    case 'mistake':
      glyphChiselQuestion(ctx, 0, r, 0.82);
      break;
    case 'miss':
      glyphX(ctx, r);
      break;
    case 'blunder':
      glyphChiselQuestion(ctx, -0.323 * r * 0.82, r, 0.82);
      glyphChiselQuestion(ctx, 0.323 * r * 0.82, r, 0.82);
      break;
    case 'checkmate':
      glyphHash(ctx, r);
      break;
    default:
      glyphCheck(ctx, r);
  }
}

/** The coral gift sub-badge for "played a sacrifice" brilliant moves. */
export function drawGiftBadge(ctx, cx, cy, r) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = COLORS.gift;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  // box
  rr(ctx, -0.52 * r, -0.02 * r, 1.04 * r, 0.72 * r, 0.1 * r);
  ctx.fill();
  // lid
  rr(ctx, -0.66 * r, -0.24 * r, 1.32 * r, 0.24 * r, 0.08 * r);
  ctx.fill();
  // ribbon (cut out of lid and box)
  ctx.fillStyle = COLORS.gift;
  ctx.fillRect(-0.08 * r, -0.26 * r, 0.16 * r, 0.98 * r);
  // bow loops
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.ellipse(-0.2 * r, -0.42 * r, 0.22 * r, 0.14 * r, -0.45, 0, Math.PI * 2);
  ctx.ellipse(0.2 * r, -0.42 * r, 0.22 * r, 0.14 * r, 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * The big coloured circle with the move glyph.
 * Alpha, entry-scale and optional sacrifice gift badge are included.
 */
export function drawClassificationBadge(ctx, { classification, cx, cy, radius, alpha = 1, scale = 1, sacrifice = false }) {
  if (alpha <= 0.001) return;
  const meta = classificationOf(classification);
  ctx.save();
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = meta.color;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  drawClassificationGlyph(ctx, classification, radius);
  if (sacrifice) drawGiftBadge(ctx, radius * 0.76, radius * 0.72, radius * 0.27);
  ctx.restore();
}

/** Small circle + white Y used by the "Better was: …" line. */
export function drawBetterIcon(ctx, cx, cy, r) {
  ctx.save();
  ctx.fillStyle = COLORS.betterIcon;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = r * 0.28;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.36, cy - r * 0.34);
  ctx.lineTo(cx, cy + r * 0.04);
  ctx.moveTo(cx + r * 0.36, cy - r * 0.34);
  ctx.lineTo(cx, cy + r * 0.04);
  ctx.moveTo(cx, cy + r * 0.04);
  ctx.lineTo(cx, cy + r * 0.46);
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Avatars                                                             */
/* ------------------------------------------------------------------ */

function imageDims(img) {
  const w = img?.naturalWidth || img?.width || 0;
  const h = img?.naturalHeight || img?.height || 0;
  return { w, h };
}

/** Draw an image cropped "cover" in a rounded rectangle. Falls back to initials. */
export function drawAvatar(ctx, img, x, y, size, { radius = 3, fallback = '', fallbackBg = '#343434' } = {}) {
  ctx.save();
  rr(ctx, x, y, size, size, radius);
  ctx.clip();
  const dims = imageDims(img);
  if (dims.w > 0 && dims.h > 0) {
    const s = Math.max(size / dims.w, size / dims.h);
    const dw = dims.w * s;
    const dh = dims.h * s;
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = fallbackBg;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#e8e8e8';
    ctx.font = font(Math.round(size * 0.45), 'semibold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((fallback || '?').trim().slice(0, 1).toUpperCase(), x + size / 2, y + size / 2 + 1);
  }
  ctx.restore();
}

/** Colour with an alpha multiplier on existing #rrggbb / rgb() colours is enough
 *  for our palette; this helper converts a hex colour to rgba. */
export function rgba(hex, alpha = 1) {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const v = parseInt(n, 16);
  const r = (v >> 16) & 255;
  const g = (v >> 8) & 255;
  const b = v & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export { CLASSIFICATIONS };
