'use strict';

/**
 * Chess Review Studio — Electron shell.
 *
 * The editor remains the local Express app. Electron starts it on a random
 * loopback port, points its writable data root at the OS user-data folder, and
 * loads the existing UI in a BrowserWindow. ffmpeg/ffprobe paths are injected so
 * packaged builds don't depend on anything installed on the machine.
 */

const { app, BrowserWindow, dialog } = require('electron');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

const APP_NAME = 'Chess Review Studio';
let mainWindow = null;
let serverProcess = null;
let serverUrl = null;
let serverLog = null;
let quitting = false;

app.setName(APP_NAME);
app.setAppUserModelId('com.joonanykanen.chessreviewstudio');

function dataRoot() {
  return process.env.CRS_DATA_DIR
    ? path.resolve(process.env.CRS_DATA_DIR)
    : app.getPath('userData');
}

/** On first launch place the bundled demo in the writable user-data folder. */
function seedProjects(root) {
  const projects = path.join(root, 'projects');
  const demo = path.join(projects, 'studio-demo-walt-vs-jesse', 'project.json');
  if (fs.existsSync(demo)) return;
  const seed = path.join(app.getAppPath(), 'projects');
  if (!fs.existsSync(seed)) return;
  fs.mkdirSync(projects, { recursive: true });
  fs.cpSync(seed, projects, { recursive: true, force: false, errorOnExist: false });
  fs.mkdirSync(projects, { recursive: true });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(url, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/projects`);
      if (res.ok) return;
      lastError = new Error(`Server returned HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    if (!serverProcess || serverProcess.exitCode !== null) {
      throw new Error(`The editor server stopped before it was ready.${lastError ? ` ${lastError.message}` : ''}`);
    }
    await sleep(120);
  }
  throw new Error(`The editor server did not start in time.${lastError ? ` ${lastError.message}` : ''}`);
}

function logServer(stream, prefix) {
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    for (const line of chunk.split(/\r?\n/)) {
      if (!line.trim()) continue;
      console.log(`[server ${prefix}] ${line}`);
      if (serverLog) {
        try { serverLog.write(`${new Date().toISOString()} ${prefix}: ${line}\n`); } catch { /* ignore */ }
      }
    }
  });
}

async function startServer() {
  const root = dataRoot();
  fs.mkdirSync(root, { recursive: true });
  seedProjects(root);

  serverLog = fs.createWriteStream(path.join(root, 'server.log'), { flags: 'a' });

  let ffmpegPath;
  let ffprobePath;
  try {
    ffmpegPath = require('ffmpeg-static');
    ffprobePath = require('@ffprobe-installer/ffprobe').path;
  } catch (err) {
    throw new Error(`The bundled media tools could not be located. ${err.message}`);
  }
  if (!ffmpegPath || !fs.existsSync(ffmpegPath)) throw new Error('The bundled ffmpeg binary is missing.');
  if (!ffprobePath || !fs.existsSync(ffprobePath)) throw new Error('The bundled ffprobe binary is missing.');

  const port = await freePort();
  const entry = path.join(app.getAppPath(), 'server.js');
  serverProcess = spawn(process.execPath, [entry], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(port),
      CRS_DATA_DIR: root,
      CRS_FFMPEG_PATH: ffmpegPath,
      CRS_FFPROBE_PATH: ffprobePath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  logServer(serverProcess.stdout, 'out');
  logServer(serverProcess.stderr, 'err');
  serverProcess.on('exit', (code, signal) => {
    if (!quitting) {
      const details = code === null ? `signal ${signal}` : `exit code ${code}`;
      dialog.showErrorBox(APP_NAME, `The editor server stopped unexpectedly (${details}).\n\nSee ${path.join(root, 'server.log')} for details.`);
      app.quit();
    }
  });

  serverUrl = `http://127.0.0.1:${port}`;
  await waitForServer(serverUrl);
  return serverUrl;
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 980,
    minWidth: 1040,
    minHeight: 700,
    title: APP_NAME,
    backgroundColor: '#0f0e0c',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadURL(url).catch((err) => {
    dialog.showErrorBox(APP_NAME, `Could not load the editor. ${err.message}`);
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const url = await startServer();
      createWindow(url);
    } catch (err) {
      dialog.showErrorBox(APP_NAME, `Chess Review Studio could not start.\n\n${err.message}`);
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverUrl) createWindow(serverUrl);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    quitting = true;
    if (serverProcess && serverProcess.exitCode === null) {
      try { serverProcess.kill(); } catch { /* ignore */ }
    }
  });
}
