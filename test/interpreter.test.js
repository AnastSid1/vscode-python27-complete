'use strict';
/* Interpreter version parsing: any Python 2.7.x is accepted, Python 3 and 2.6 are rejected (issue #6). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const interp = require('../lib/interpreter');

test('parseVersion reads common --version outputs', () => {
  assert.strictEqual(interp.parseVersion('Python 2.7.16'), '2.7.16');
  assert.strictEqual(interp.parseVersion('Python 2.7.18\n'), '2.7.18');
  assert.strictEqual(interp.parseVersion('Python 2.7.5'), '2.7.5');
  assert.strictEqual(interp.parseVersion('Python 2.7.18+'), '2.7.18');
  assert.strictEqual(interp.parseVersion('Python 2.7.15 :: Anaconda, Inc.\n'), '2.7.15');
  assert.strictEqual(interp.parseVersion('Python 2.7.13 (v2.7.13:a06454b1afa1, Dec 17 2016, 20:53:40) [MSC v.1500 64 bit (AMD64)]'), '2.7.13');
  assert.strictEqual(interp.parseVersion('Python 2.7'), '2.7');
  assert.strictEqual(interp.parseVersion(' Python 3.13.5 '), '3.13.5');
  assert.strictEqual(interp.parseVersion(''), null);
  assert.strictEqual(interp.parseVersion('command not found'), null);
});

test('isPython27 accepts every 2.7.x and rejects 2.6 and 3.x', () => {
  ['2.7', '2.7.0', '2.7.5', '2.7.13', '2.7.15', '2.7.16', '2.7.18'].forEach((v) => assert.strictEqual(interp.isPython27(v), true, v));
  ['2.6', '2.6.9', '2.70', '3.0', '3.7.16', '3.13.5', '', null].forEach((v) => assert.strictEqual(interp.isPython27(v), false, String(v)));
});

// Fake interpreters: shell scripts that print a version like a real `python --version`.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'py27-fake-'));
function fake(name, version, stream) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, '#!/bin/sh\necho "Python ' + version + '"' + (stream === 'stderr' ? ' >&2' : '') + '\n');
  fs.chmodSync(file, 0o755);
  return file;
}

test('probe accepts 2.7.16, 2.7.18, 2.7.5 and "2.7.18+"', { skip: process.platform === 'win32' }, async () => {
  for (const [name, version, stream] of [['py2716', '2.7.16', 'stderr'], ['py2718', '2.7.18', 'stdout'], ['py275', '2.7.5', 'stderr'], ['py2718plus', '2.7.18+', 'stderr'], ['py2715conda', '2.7.15 :: Anaconda, Inc.', 'stderr']]) {
    const r = await interp.probe(fake(name, version, stream), []);
    assert.strictEqual(r.ok, true, version + ' should be accepted: ' + r.reason);
    assert.match(r.version, /^2\.7/);
  }
});

test('probe rejects Python 3 and Python 2.6 with a clear message', { skip: process.platform === 'win32' }, async () => {
  for (const version of ['3.13.5', '3.7.16', '2.6.9']) {
    const r = await interp.probe(fake('py' + version.replace(/\./g, ''), version, 'stdout'), []);
    assert.strictEqual(r.ok, false, version + ' should be rejected');
    assert.strictEqual(r.version, version);
    assert.strictEqual(r.reason, 'Python ' + version + ' is not Python 2.7 (Python 2.7.x is required, e.g. 2.7.16)');
  }
});

test('probe accepts real non-2.7.16 interpreters when available', async (t) => {
  const real = [process.env.PY27, '/workspace/py27-toolchain/root/envs/py27/bin/python2.7'].filter((p) => p && fs.existsSync(p));
  if (!real.length) return t.skip('no real Python 2.7 path given');
  for (const p of real) {
    const r = await interp.probe(p, []);
    assert.strictEqual(r.ok, true, p + ' -> ' + r.version + ' ' + r.reason);
  }
});
