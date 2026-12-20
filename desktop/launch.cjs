'use strict';

// Development launcher: `npm run desktop`. Keeps Node's ELECTRON_RUN_AS_NODE switch
// out of the child environment, which some developer shells set globally. In an
// installed desktop build the Electron main process is launched directly by the app.
const { spawn } = require('node:child_process');
const path = require('node:path');

let electron;
try {
  electron = require('electron');
} catch (err) {
  console.error('Electron is not installed. Run `npm install` first.');
  throw err;
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const args = [path.resolve(__dirname, '..'), ...process.argv.slice(2)];
const child = spawn(electron, args, { env, stdio: 'inherit', windowsHide: false });
child.on('error', (err) => {
  console.error(err.message);
  process.exit(1);
});
child.on('close', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
