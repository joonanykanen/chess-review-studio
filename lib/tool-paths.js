/** Paths to the ffmpeg tools. The desktop app supplies bundled binaries via env. */
export const FFMPEG_BIN = process.env.CRS_FFMPEG_PATH || 'ffmpeg';
export const FFPROBE_BIN = process.env.CRS_FFPROBE_PATH || 'ffprobe';
