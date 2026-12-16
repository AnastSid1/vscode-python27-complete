'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { buildRunCommand, shellKind } = require('../lib/shell');
const interp = require('../lib/interpreter');

const base = { python: { cmd: 'C:\\Python27\\python.exe', args: [] }, runner: 'C:\\ext\\helpers\\py27_runner.py', script: 'C:\\Users\\me\\γεια.py' };

test('shell kinds', () => {
  assert.strictEqual(shellKind('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'win32'), 'powershell');
  assert.strictEqual(shellKind('C:\\Program Files\\PowerShell\\7\\pwsh.exe', 'win32'), 'powershell');
  assert.strictEqual(shellKind('C:\\Windows\\System32\\cmd.exe', 'win32'), 'cmd');
  assert.strictEqual(shellKind('/bin/zsh', 'darwin'), 'posix');
  assert.strictEqual(shellKind('/usr/bin/fish', 'linux'), 'fish');
  assert.strictEqual(shellKind('', 'win32'), 'powershell');
});

test('PowerShell command', () => {
  const c = buildRunCommand(Object.assign({ kind: 'powershell', platform: 'win32' }, base));
  assert.strictEqual(c, "chcp 65001 > $null; Remove-Item Env:PYTHONSTARTUP -ErrorAction SilentlyContinue; $env:PYTHONIOENCODING='utf-8'; & 'C:\\Python27\\python.exe' 'C:\\ext\\helpers\\py27_runner.py' 'C:\\Users\\me\\γεια.py'");
});

test('cmd command', () => {
  const c = buildRunCommand(Object.assign({ kind: 'cmd', platform: 'win32' }, base));
  assert.strictEqual(c, 'chcp 65001 > nul && set PYTHONSTARTUP= && set PYTHONIOENCODING=utf-8 && "C:\\Python27\\python.exe" "C:\\ext\\helpers\\py27_runner.py" "C:\\Users\\me\\γεια.py"');
});

test('zsh/bash command on macOS and Linux', () => {
  const mac = buildRunCommand({ kind: 'posix', platform: 'darwin', python: { cmd: '/usr/local/bin/python2.7', args: [] }, runner: '/ext/helpers/py27_runner.py', script: "/Users/me/it's.py" });
  assert.strictEqual(mac, "env -u PYTHONSTARTUP PYTHONIOENCODING=utf-8 LC_ALL=en_US.UTF-8 '/usr/local/bin/python2.7' '/ext/helpers/py27_runner.py' '/Users/me/it'\\''s.py'");
  const lin = buildRunCommand({ kind: 'posix', platform: 'linux', python: { cmd: 'python2.7', args: [] }, runner: '/r.py', script: '/s.py' });
  assert.strictEqual(lin, "env -u PYTHONSTARTUP PYTHONIOENCODING=utf-8 'python2.7' '/r.py' '/s.py'");
  const fish = buildRunCommand({ kind: 'fish', platform: 'linux', python: { cmd: 'python2.7', args: [] }, runner: '/r.py', script: '/s.py' });
  assert.ok(fish.startsWith('env -u PYTHONSTARTUP PYTHONIOENCODING=utf-8 '));
});

test('py launcher + flags + args', () => {
  const c = buildRunCommand({ kind: 'powershell', platform: 'win32', python: { cmd: 'py', args: ['-2'] }, runner: 'r.py', script: 's.py', scriptArgs: ['a b'], safeInput: false, defaultEncoding: false });
  assert.ok(c.endsWith("& 'py' '-2' 'r.py' '--no-safe-input' '--no-default-encoding' 's.py' 'a b'"));
});

test('candidate lists contain the documented locations', () => {
  const win = interp.candidates('win32', { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, 'C:\\Users\\me').map(interp.display);
  ['C:\\Python27\\python.exe', 'py -2', 'py -2.7', 'python2.7', 'python2', 'python'].forEach((x) => assert.ok(win.includes(x), x));
  assert.ok(win.some((x) => /Programs\\Python\\Python27\\python\.exe$/.test(x)));
  const mac = interp.candidates('darwin', {}, '/Users/me').map(interp.display);
  ['python2.7', 'python2', '/usr/local/bin/python2.7', '/opt/homebrew/bin/python2.7', '/usr/bin/python2.7', '/Library/Frameworks/Python.framework/Versions/2.7/bin/python2.7'].forEach((x) => assert.ok(mac.includes(x), x));
});

test('splitCommand', () => {
  assert.deepStrictEqual(interp.splitCommand('py -2'), ['py', '-2']);
  assert.deepStrictEqual(interp.splitCommand('"C:\\Program Files\\Python27\\python.exe" -u'), ['C:\\Program Files\\Python27\\python.exe', '-u']);
});
