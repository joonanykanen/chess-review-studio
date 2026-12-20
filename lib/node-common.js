import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlobalFonts, loadImage } from '@napi-rs/canvas';

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROJECTS_DIR = path.join(APP_ROOT, 'projects');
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
