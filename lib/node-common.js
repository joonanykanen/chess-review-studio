import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlobalFonts, loadImage, Path2D } from '@napi-rs/canvas';

// shared/draw.js uses the browser's global Path2D for the bundled Font Awesome
// thumbs-up path. Node has no such global; expose @napi-rs/canvas's implementation
// so exported videos use the same glyph as the browser preview.
if (typeof globalThis.Path2D === 'undefined') globalThis.Path2D = Path2D;

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Desktop builds run from a read-only app bundle and keep writable projects
// (including their media and exports) in the OS user-data folder.
export const DATA_ROOT = process.env.CRS_DATA_DIR ? path.resolve(process.env.CRS_DATA_DIR) : APP_ROOT;
export const PROJECTS_DIR = path.join(DATA_ROOT, 'projects');
export const ASSETS_DIR = path.join(APP_ROOT, 'assets');
export const MEDIA_DIR_NAME = 'media';

let fontsRegistered = false;

/** Register the bundled Roboto cuts under the same family names the browser uses. */
export function registerFonts() {
  if (fontsRegistered) return;
  const pairs = [
    ['Roboto-Regular.ttf', 'CR-Regular'],
    ['Roboto-Medium.ttf', 'CR-Medium'],
    ['Roboto-SemiBold.ttf', 'CR-SemiBold'],
    ['Roboto-Bold.ttf', 'CR-Bold'],
    ['Roboto-Bold.ttf', 'CR-Black'],
  ];
  for (const [file, alias] of pairs) {
    const full = path.join(ASSETS_DIR, 'fonts', file);
    if (fs.existsSync(full)) GlobalFonts.registerFromPath(full, alias);
  }
  fontsRegistered = true;
}

export function projectDirOf(projectId) {
  if (!/^[a-z0-9][a-z0-9-_]*$/i.test(projectId)) throw new Error('Invalid project id');
  return path.join(PROJECTS_DIR, projectId);
}

export function readProject(projectId) {
  const projectDir = projectDirOf(projectId);
  const project = JSON.parse(fs.readFileSync(path.join(projectDir, 'project.json'), 'utf8'));
  return { projectDir, project };
}

export async function loadAvatarImage(projectDir, filename) {
  if (!filename) return null;
  const full = path.join(projectDir, MEDIA_DIR_NAME, path.basename(filename));
  if (!fs.existsSync(full)) return null;
  try {
    return await loadImage(full);
  } catch {
    return null;
  }
}

export async function loadProjectAssets(projectDir, project) {
  registerFonts();
  return {
    avatars: {
      white: await loadAvatarImage(projectDir, project?.players?.white?.avatar),
      black: await loadAvatarImage(projectDir, project?.players?.black?.avatar),
    },
  };
}
