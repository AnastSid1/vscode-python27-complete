'use strict';
/* Python 2.7 interpreter detection (no VS Code API, testable with plain node). */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

function splitCommand(text) {
  const parts = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(text)) !== null) parts.push(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
  return parts;
}

/**
 * Read the version from `python --version` output (Python 2 prints it on stderr, Python 3 on stdout).
 * Handles e.g. "Python 2.7.16", "Python 2.7.18+", "Python 2.7.15 :: Anaconda, Inc.".
 * Returns "major.minor[.micro]" or null.
 */
function parseVersion(output) {
  const m = /Python\s+v?(\d+\.\d+(?:\.\d+)?)/i.exec(String(output || ''));
  return m ? m[1] : null;
}

/** Any Python 2.7.x is supported (2.7.0 ... 2.7.18), whatever the micro / patch number. */
function isPython27(version) {
  return /^2\.7(?:\.\d+)?$/.test(String(version || ''));
}

function notPython27Reason(version) {
  return 'Python ' + version + ' is not Python 2.7 (Python 2.7.x is required, e.g. 2.7.16)';
}

function probe(cmd, args) {
  return new Promise(function (resolve) {
    let done = false;
    const finish = function (value) { if (!done) { done = true; resolve(value); } };
    try {
      cp.execFile(cmd, (args || []).concat(['--version']), { timeout: 8000, windowsHide: true, encoding: 'utf8' }, function (err, stdout, stderr) {
        const out = String(stdout || '') + ' ' + String(stderr || '');
        const version = parseVersion(out);
        if (!version) return finish({ ok: false, cmd: cmd, args: args || [], version: null, reason: err ? String(err.message || err).split('\n')[0] : 'no version output' });
        const ok = isPython27(version);
        finish({ ok: ok, cmd: cmd, args: args || [], version: version, reason: ok ? '' : notPython27Reason(version) });
      });
    } catch (e) {
      finish({ ok: false, cmd: cmd, args: args || [], version: null, reason: String(e && e.message || e) });
    }
  });
}

function display(c) {
  return [c.cmd].concat(c.args || []).join(' ');
}

function listDir(dir) { try { return fs.readdirSync(dir); } catch (e) { return []; } }

function candidates(platform, env, home) {
  platform = platform || process.platform;
  env = env || process.env;
  home = home || os.homedir();
  const list = [];
  const file = function (p) { list.push({ cmd: p, args: [], file: true }); };
  const command = function (cmd, args) { list.push({ cmd: cmd, args: args || [], file: false }); };
  if (platform === 'win32') {
    file('C:\\Python27\\python.exe');
    file('C:\\Python27-32\\python.exe');
    file('C:\\Python27-64\\python.exe');
    if (env.LOCALAPPDATA) {
      file(path.win32.join(env.LOCALAPPDATA, 'Programs', 'Python', 'Python27', 'python.exe'));
      file(path.win32.join(env.LOCALAPPDATA, 'Programs', 'Python', 'Python27-32', 'python.exe'));
    }
    if (env.ProgramFiles) file(path.win32.join(env.ProgramFiles, 'Python27', 'python.exe'));
    if (env['ProgramFiles(x86)']) file(path.win32.join(env['ProgramFiles(x86)'], 'Python27', 'python.exe'));
    command('py', ['-2.7']);
    command('py', ['-2']);
    command('python2.7');
    command('python2');
    command('python');
  } else {
    command('python2.7');
    command('python2');
    ['/usr/local/bin/python2.7', '/opt/homebrew/bin/python2.7', '/usr/bin/python2.7', '/usr/local/bin/python2',
      '/Library/Frameworks/Python.framework/Versions/2.7/bin/python2.7'].forEach(file);
    file(path.join(home, '.pyenv', 'shims', 'python2.7'));
    listDir(path.join(home, '.pyenv', 'versions')).filter(function (v) { return /^2\.7/.test(v); }).forEach(function (v) {
      file(path.join(home, '.pyenv', 'versions', v, 'bin', 'python'));
    });
    ['miniconda3', 'anaconda3', 'miniforge3', 'mambaforge', 'opt/anaconda3', 'opt/miniconda3'].forEach(function (root) {
      listDir(path.join(home, root, 'envs')).forEach(function (envName) {
        if (/(py|python)?_?2\.?7|py27/i.test(envName)) file(path.join(home, root, 'envs', envName, 'bin', 'python'));
      });
    });
    command('python');
  }
  return list;
}

async function probeCandidate(c) {
  if (c.file && !fs.existsSync(c.cmd)) return { ok: false, cmd: c.cmd, args: c.args, version: null, reason: 'not found' };
  return probe(c.cmd, c.args);
}

/** Probe all candidates. Returns every working Python 2.7 (de-duplicated by version+real path). */
async function detectAll(options) {
  options = options || {};
  const list = candidates(options.platform, options.env, options.home);
  const results = await Promise.all(list.map(probeCandidate));
  const seen = new Set();
  const found = [];
  results.forEach(function (r) {
    if (!r.ok) return;
    let key = display(r);
    if (r.args.length === 0) { try { key = fs.realpathSync(r.cmd); } catch (e) { key = r.cmd; } }
    if (seen.has(key)) return;
    seen.add(key);
    found.push(r);
  });
  return found;
}

/** Resolve the python27.pythonPath setting ("" = auto-detect). */
async function resolve(configured, options) {
  configured = (configured || '').trim();
  if (configured) {
    let cmd = configured, args = [];
    if (!(fs.existsSync(configured) && fs.statSync(configured).isFile())) {
      const parts = splitCommand(configured);
      cmd = parts[0];
      args = parts.slice(1);
    }
    const r = await probe(cmd, args);
    return Object.assign(r, { configured: true });
  }
  const all = await detectAll(options);
  return all.length ? Object.assign(all[0], { configured: false }) : null;
}

module.exports = { parseVersion, isPython27, probe, candidates, detectAll, resolve, splitCommand, display };
