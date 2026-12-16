'use strict';
/* Builds the terminal command that runs a script through helpers/py27_runner.py in a Greek-safe way. */

function shellKind(shellPath, platform) {
  platform = platform || process.platform;
  const name = String(shellPath || '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
  if (name === 'powershell' || name === 'pwsh') return 'powershell';
  if (name === 'cmd') return 'cmd';
  if (name === 'fish') return 'fish';
  if (name === 'bash' || name === 'zsh' || name === 'sh' || name === 'dash' || name === 'ksh' || name === 'wsl') return 'posix';
  return platform === 'win32' ? 'powershell' : 'posix';
}

function quotePosix(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
function quotePowerShell(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
function quoteCmd(s) { return '"' + String(s).replace(/"/g, '') + '"'; }

/**
 * @param {{kind:string, platform:string, python:{cmd:string,args:string[]}, runner:string, script:string,
 *          scriptArgs?:string[], safeInput?:boolean, defaultEncoding?:boolean}} o
 */
function buildRunCommand(o) {
  const kind = o.kind;
  const q = kind === 'powershell' ? quotePowerShell : kind === 'cmd' ? quoteCmd : quotePosix;
  const flags = [];
  if (o.safeInput === false) flags.push('--no-safe-input');
  if (o.defaultEncoding === false) flags.push('--no-default-encoding');
  const argv = [o.python.cmd].concat(o.python.args || [], [o.runner], flags, [o.script], o.scriptArgs || []);
  const quoted = argv.map(q).join(' ');
  // Drop PYTHONSTARTUP so the Python extension's pythonrc.py (Python 3 syntax) is not
  // executed by Python 2.7. That file is what leaves the terminal stuck at >>>. (#9)
  if (kind === 'powershell') {
    return "chcp 65001 > $null; Remove-Item Env:PYTHONSTARTUP -ErrorAction SilentlyContinue; $env:PYTHONIOENCODING='utf-8'; & " + quoted;
  }
  if (kind === 'cmd') {
    return 'chcp 65001 > nul && set PYTHONSTARTUP= && set PYTHONIOENCODING=utf-8 && ' + quoted;
  }
  const env = '-u PYTHONSTARTUP PYTHONIOENCODING=utf-8' + (o.platform === 'darwin' ? ' LC_ALL=en_US.UTF-8' : '');
  return 'env ' + env + ' ' + quoted;
}

module.exports = { shellKind, buildRunCommand, quotePosix, quotePowerShell, quoteCmd };
