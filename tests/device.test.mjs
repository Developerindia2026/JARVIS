// The PC agent and its rules. Needs public/jarvis-agent.cjs, which `npm test` builds first.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { agentLauncher } from '../src/lib/device/setup.ts';

const SITE = 'https://jarvis.example.com';
const PORT = 47616;

/** Plain http, because fetch does not allow setting Host and Origin. */
function ask(body, headers = {}, method = 'POST', port = PORT) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      { host: '127.0.0.1', port, method, headers: { origin: SITE, 'content-type': 'application/json', ...headers } },
      (response) => {
        let text = '';
        response.on('data', (chunk) => (text += chunk));
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, json: text ? JSON.parse(text) : null }));
      }
    );
    request.on('error', reject);
    request.end(method === 'POST' ? JSON.stringify(body) : undefined);
  });
}

const agentCode = await fs.readFile('public/jarvis-agent.cjs', 'utf8');

test('the launcher only accepts a plain site address and the real agent', () => {
  for (const bad of ['https://a.com" & calc & "', 'https://a.com/%PATH%', 'ftp://a.com', 'https://']) {
    assert.throws(() => agentLauncher(bad, agentCode), /address/, bad);
  }
  assert.throws(() => agentLauncher(SITE, '<!DOCTYPE html><title>Login</title>'), /did not return/);
});

test('an old file updates itself from its own site, and works each time it is opened', async (t) => {
  const port = 47618;
  let served = agentCode;
  const web = http.createServer((request, response) => response.end(served)).listen(0, '127.0.0.1');
  await new Promise((resolve) => web.once('listening', resolve));
  const site = `http://127.0.0.1:${web.address().port}`;
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'jarvis-update-test-'));
  t.after(async () => {
    web.close();
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  const oldCode = `${agentCode}\n// old\n`;
  await fs.writeFile(path.join(home, 'agent.cmd'), agentLauncher(site, oldCode));
  const installed = path.join(home, '.jarvis', 'agent', 'jarvis-agent.cjs');

  const open = async (origin) => {
    const agent = spawn('cmd.exe', ['/d', '/c', '.\\agent.cmd'], {
      cwd: home,
      env: { ...process.env, USERPROFILE: home, HOME: home, JARVIS_AGENT_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const closed = new Promise((resolve) => agent.once('close', resolve));
    try {
      await new Promise((resolve, reject) => {
        let log = '';
        agent.stdout.on('data', (chunk) => (log += chunk).includes('is running for') && resolve());
        agent.once('exit', () => reject(new Error(`The agent stopped: ${log}`)));
      });
      const { status } = await ask({ op: 'ping' }, { origin, host: `127.0.0.1:${port}` }, 'POST', port);
      return { status, code: await fs.readFile(installed, 'utf8') };
    } finally {
      spawn('taskkill', ['/pid', String(agent.pid), '/t', '/f'], { stdio: 'ignore' });
      await closed;
    }
  };
  // Twice with the same file; localhost and 127.0.0.1 are the same site
  for (const origin of [site, site.replace('127.0.0.1', 'localhost')]) {
    const { status, code } = await open(origin);
    assert.equal(status, 200);
    assert.ok(code === agentCode, 'the current agent is installed');
  }
  // A login page is never taken for an agent; the file still works by itself
  served = '<!DOCTYPE html><title>Login</title>';
  const offline = await open(site);
  assert.equal(offline.status, 200);
  assert.ok(offline.code === oldCode);
});

test('PC agent', async (t) => {
  // A home folder of its own, so the test does not touch real files
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'jarvis-agent-test-'));
  // Started like a user does: by the downloaded file, also when Chrome renamed it
  await fs.writeFile(path.join(home, 'jarvis-pc-agent (1).cmd'), agentLauncher(SITE, agentCode));
  const agent = spawn('cmd.exe', ['/d', '/c', '.\\jarvis-pc-agent (1).cmd'], {
    cwd: home,
    env: { ...process.env, USERPROFILE: home, HOME: home, JARVIS_AGENT_PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    const closed = new Promise((resolve) => agent.once('close', resolve));
    // Also stops the agent that the file started
    spawn('taskkill', ['/pid', String(agent.pid), '/t', '/f'], { stdio: 'ignore' });
    await closed;
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  await new Promise((resolve, reject) => {
    let log = '';
    const read = (chunk) => {
      log += chunk;
      if (log.includes('is running for')) resolve();
    };
    agent.stdout.on('data', read);
    agent.stderr.on('data', read);
    agent.once('exit', () => reject(new Error(`The agent stopped: ${log}`)));
  });

  assert.equal(await fs.readFile(path.join(home, '.jarvis', 'agent', 'jarvis-agent.cjs'), 'utf8'), agentCode);

  const tool = (turnId, name, input, extra = {}) => ask({ op: 'tool', payload: { turnId, name, input, ...extra } }).then(({ json }) => json);

  await t.test('only its own site may use it', async () => {
    assert.equal((await ask({ op: 'ping' }, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await ask({ op: 'ping' }, { host: `evil.example:${PORT}` })).status, 403);
    assert.equal((await ask({ op: 'ping' }, { 'content-type': 'text/plain' })).status, 405);
    const preflight = await ask(null, {}, 'OPTIONS');
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], SITE);
    assert.equal((await ask({ op: 'ping' })).json.ok, true);
    assert.equal((await ask({ op: 'constructor' })).json.ok, false);
  });

  await t.test('files, and the rules for them', async () => {
    const saved = await tool('1', 'write_file', { path: 'note.txt', content: 'hello' });
    assert.match(saved.value.result, /^Saved/);
    assert.equal((await tool('1', 'read_file', { path: 'note.txt' })).value.result.text, 'hello');
    assert.match((await tool('1', 'read_file', { path: '.env' })).value.result.error, /passwords or keys/);
    assert.equal((await tool('1', 'read_file', {})).ok, false, 'input is checked');
  });

  await t.test('risky actions wait for a yes, and run once', async () => {
    const file = path.join(home, '.jarvis', 'workspace', 'made.txt');
    const command = { command: `Set-Content -LiteralPath '${file}' -Value ok`, folder: '~' };
    const asked = await tool('2', 'run_command', command);
    assert.match(asked.value.confirmation, /Command chalana hai/);
    await assert.rejects(fs.access(file));

    assert.equal((await ask({ op: 'confirm', payload: { decision: 'no' } })).json.value, null);
    assert.equal((await ask({ op: 'confirm', payload: { decision: 'yes' } })).json.value, null, 'a refused action is gone');

    await tool('3', 'run_command', command);
    const done = await ask({ op: 'confirm', payload: { decision: 'yes' } });
    assert.match(done.json.value.result, /Exit code 0/);
    await fs.access(file);
    assert.equal((await ask({ op: 'confirm', payload: { decision: 'yes' } })).json.value, null);
  });

  await t.test('with full access nothing waits, but forbidden paths stay forbidden', async () => {
    const file = path.join(home, '.jarvis', 'workspace', 'full.txt');
    const access = { fullAccess: true, untrusted: true };
    const done = await tool('f', 'run_command', { command: `Set-Content -LiteralPath '${file}' -Value ok`, folder: '~' }, access);
    assert.equal(done.value.confirmation, null);
    await fs.access(file);
    assert.match((await tool('f', 'read_file', { path: '.env' }, access)).value.result.error, /passwords or keys/);
    assert.match((await tool('f', 'delete_path', { path: '~' }, access)).value.result.error, /must not be deleted/);
  });

  await t.test('ping reports a missing browser token, and a wrong one is refused', async () => {
    assert.deepEqual((await ask({ op: 'ping' })).json.value, { version: 3, browserToken: false, desktop: false });
    assert.equal((await ask({ op: 'browser_token', payload: { token: 'hello' } })).json.ok, false);
  });

  await t.test('websites are not opened with a command', async () => {
    const answer = await tool('w', 'run_command', { command: 'Start-Process "https://www.youtube.com"', folder: '~' });
    assert.match(answer.value.result.error, /open_website/);
    assert.equal(answer.value.confirmation, null);
  });

  await t.test('after untrusted text even harmless actions wait', async () => {
    const first = await tool('4', 'write_file', { path: 'x.txt', content: 'x' }, { untrusted: true });
    assert.ok(first.value.confirmation);
    assert.equal(first.value.untrusted, true);
  });

  await t.test('instant commands and status', async () => {
    assert.match((await ask({ op: 'instant', payload: { message: 'kitne baje hai' } })).json.value, /Abhi/);
    assert.equal((await ask({ op: 'instant', payload: { message: 'youtube mat kholo' } })).json.value, null);
    assert.equal((await ask({ op: 'status' })).json.value.available, true);
    // A JPEG; the picture itself is not kept
    assert.match((await ask({ op: 'screen' })).json.value, /^\/9j\//);
    assert.ok(!(await fs.readdir(os.tmpdir())).some((name) => name.startsWith('jarvis-screen-')));
  });
});
