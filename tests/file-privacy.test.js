'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const {spawn} = require('node:child_process');

const root = path.join(__dirname, '..');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function port() {
  return new Promise(resolve => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const value = server.address().port;
      server.close(() => resolve(value));
    });
  });
}
async function until(check, label) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await pause(50);
  }
  throw new Error('Timed out waiting for ' + label);
}

test('failed server file jobs remove uploads and do not expose their names or bytes', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'convertios-privacy-test-'));
  const address = 'http://127.0.0.1:' + await port();
  const child = spawn(process.execPath, [path.join(root, 'server.js')], {
    cwd: root,
    env: {...process.env, PORT: address.split(':').at(-1), TMP: temp, TEMP: temp, TMPDIR: temp,
      PYTHON_BIN: 'convertios-missing-python-for-privacy-test'},
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr.on('data', bytes => { stderr += bytes.toString(); });
  try {
    await until(async () => {
      try { return (await fetch(address + '/health')).ok; } catch { return false; }
    }, 'local server');
    for (const bytes of [Buffer.alloc(0), Buffer.from('PRIVATE-PAYLOAD-SECRET')]) {
      const form = new FormData();
      form.append('file', new Blob([bytes]), 'private-name-secret.png');
      const response = await fetch(address + '/convert/smart/image-to-text', {method: 'POST', body: form});
      assert.equal(response.status, bytes.length ? 500 : 400);
      const body = await response.text();
      assert.doesNotMatch(body, /private-name-secret|PRIVATE-PAYLOAD-SECRET/);
      await until(async () => {
        const health = await (await fetch(address + '/health')).json();
        return health.activeJobs === 0 && !fs.readdirSync(temp).some(name => name.startsWith('convertios-'));
      }, 'request cleanup');
    }
  } finally {
    child.kill();
    await until(() => child.exitCode !== null || child.signalCode !== null, 'server exit').catch(() => {});
    fs.rmSync(temp, {recursive: true, force: true, maxRetries: 3});
  }
  assert.doesNotMatch(stderr, /PRIVATE-PAYLOAD-SECRET|private-name-secret/);
});
