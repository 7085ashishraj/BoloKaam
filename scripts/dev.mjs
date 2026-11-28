import { spawn } from 'node:child_process';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const api = spawn(process.execPath, ['server/index.mjs'], { stdio: 'inherit', env: { ...process.env, PORT: '3100' } });
const web = spawn(npm, ['exec', 'vite', '--', '--host', '127.0.0.1'], { stdio: 'inherit', shell: process.platform === 'win32' });
function stop() { api.kill(); web.kill(); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
api.on('exit', code => { if (code) { stop(); process.exitCode = code; } });
web.on('exit', stop);
