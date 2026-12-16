// `npm start`: runs the Laravel API (8000) and the React UI (5173) together.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const root = path.resolve(__dirname, '..');
const backend = path.join(root, 'backend');
const frontend = path.join(root, 'frontend');
const vite = path.join(frontend, 'node_modules', 'vite', 'bin', 'vite.js');
const children = [];
let stopping = false;

function portBusy(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    // `artisan serve` starts its own php child, so end the whole tree on Windows.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill();
  }
  process.exit(code);
}

function run(name, command, args, cwd, env = {}) {
  const child = spawn(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  children.push(child);
  child.on('error', (error) => {
    console.error(`[${name}] could not start "${command}": ${error.message}`);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) console.error(`[${name}] stopped (code ${code}).`);
    stop(code || 0);
  });
}

async function main() {
  if (!fs.existsSync(vite)) {
    console.error('Frontend packages are missing. Run: npm --prefix frontend install');
    process.exit(1);
  }
  if (await portBusy(5173, 'localhost')) {
    console.error('Port 5173 is already in use. The system may already be running: http://localhost:5173');
    process.exit(1);
  }

  process.on('SIGINT', () => stop(0));
  process.on('SIGTERM', () => stop(0));

  if (await portBusy(8000, '127.0.0.1')) {
    console.log('Port 8000 is already in use; using the API that is running there.');
  } else {
    run('api', 'php', ['artisan', 'serve', '--host=127.0.0.1', '--port=8000'], backend, {
      // An empty first entry keeps PHP's own folder of settings.
      PHP_INI_SCAN_DIR: path.delimiter + path.join(__dirname, 'php'),
    });
  }
  run('web', process.execPath, [vite, '--strictPort', ...process.argv.slice(2)], frontend);
}

main();
