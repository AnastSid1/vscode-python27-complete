'use strict';
const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const analyzer = require('./lib/analyzer');
const interpreter = require('./lib/interpreter');
const shellLib = require('./lib/shell');
const providers = require('./lib/providers');
const semantic = require('./lib/semantic');

const SOURCE = analyzer.SOURCE;
const LANG = 'python';
const SELECTOR = [{ language: LANG, scheme: 'file' }, { language: LANG, scheme: 'untitled' }];
const CODING_LINE = '# -*- coding: utf-8 -*-';

let context;
let collection;
let statusItem;
let output;
let interpreterPromise = null;
let runTerminal;
let promptShownThisSession = false;
const timers = new Map();
const running = new Map();

function cfg() { return vscode.workspace.getConfiguration('python27'); }
function isPython(doc) { return !!doc && doc.languageId === LANG && (doc.uri.scheme === 'file' || doc.uri.scheme === 'untitled'); }
function helper(name) { return path.join(context.extensionPath, 'helpers', name); }
function log(msg) { if (output) output.appendLine('[' + new Date().toLocaleTimeString() + '] ' + msg); }
function eolOf(doc) { return doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n'; }

// ---------------------------------------------------------------------------------------------
// Interpreter
// ---------------------------------------------------------------------------------------------
function getInterpreter(force) {
  if (force || !interpreterPromise) {
    interpreterPromise = interpreter.resolve(cfg().get('pythonPath', '')).then(function (found) {
      if (found && !found.ok) log('Configured interpreter is not Python 2.7: ' + interpreter.display(found) + ' (' + (found.reason || found.version) + ')');
      else if (found) log('Python 2.7 interpreter: ' + interpreter.display(found) + ' (' + found.version + ')');
      else log('No Python 2.7 interpreter found (the built-in analyzer still works).');
      updateStatus();
      return found && found.ok ? found : null;
    });
    updateStatus();
  }
  return interpreterPromise;
}

let lastInterpreter = undefined;
function updateStatus() {
  if (!statusItem) return;
  const editor = vscode.window.activeTextEditor;
  if (!cfg().get('showStatusBar', true) || !editor || !isPython(editor.document)) { statusItem.hide(); return; }
  const pending = interpreterPromise;
  if (pending) {
    pending.then(function (found) {
      if (pending !== interpreterPromise) return;
      lastInterpreter = found;
      render(found);
    });
  } else render(null);
}
function render(found) {
  if (found) {
    statusItem.text = '$(terminal) Python ' + found.version;
    statusItem.tooltip = 'Python 2.7 interpreter: ' + interpreter.display(found) + '\nClick to change';
    statusItem.backgroundColor = undefined;
  } else {
    statusItem.text = '$(warning) Python 2.7: Set Path';
    statusItem.tooltip = 'No Python 2.7 interpreter found. Click to select one.';
  }
  statusItem.command = 'python27.selectInterpreter';
  const editor = vscode.window.activeTextEditor;
  if (editor && isPython(editor.document)) statusItem.show();
}

async function selectInterpreterCommand() {
  const found = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Searching for Python 2.7...' }, function () {
    return interpreter.detectAll();
  });
  const items = [{ label: '$(search) Auto-detect', description: 'clear the python27.pythonPath setting', action: 'auto' }];
  found.forEach(function (f) {
    items.push({ label: '$(terminal) Python ' + f.version, description: interpreter.display(f), action: 'set', value: interpreter.display(f).indexOf(' ') >= 0 && f.args.length === 0 ? f.cmd : interpreter.display(f) });
  });
  if (!found.length) items.push({ label: '$(info) No Python 2.7 found automatically', description: 'Install Python 2.7.x (e.g. 2.7.16) from python.org, or browse for it below', action: 'none' });
  items.push({ label: '$(folder-opened) Browse...', description: 'pick python.exe / python2.7', action: 'browse' });
  items.push({ label: '$(edit) Enter path or command...', description: 'for example C:\\Python27\\python.exe or py -2', action: 'enter' });
  const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Select the Python 2.7 interpreter' });
  if (!pick || pick.action === 'none') return;
  let value = '';
  if (pick.action === 'set') value = pick.value;
  if (pick.action === 'browse') {
    const uris = await vscode.window.showOpenDialog({ canSelectMany: false, title: 'Select python.exe / python2.7' });
    if (!uris || !uris.length) return;
    value = uris[0].fsPath;
  }
  if (pick.action === 'enter') {
    value = await vscode.window.showInputBox({ prompt: 'Path to python.exe / python2.7 (or a command such as: py -2)', value: cfg().get('pythonPath', '') });
    if (value === undefined) return;
  }
  if (value) {
    const parts = interpreter.splitCommand(value);
    const exists = fs.existsSync(value);
    const result = await interpreter.probe(exists ? value : parts[0], exists ? [] : parts.slice(1));
    if (!result.ok) {
      vscode.window.showErrorMessage('That is not Python 2.7 (Python 2.7.x is required)' + (result.version ? ' (found Python ' + result.version + ')' : ' (' + (result.reason || 'could not run it') + ')') + '.');
      return;
    }
  }
  await cfg().update('pythonPath', value, vscode.ConfigurationTarget.Global);
  interpreterPromise = null;
  await getInterpreter(true);
  refreshAll();
  vscode.window.showInformationMessage(value ? 'Python 2.7 interpreter set: ' + value : 'Python 2.7 interpreter: auto-detect');
}

// ---------------------------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------------------------
const SEVERITY = {
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  info: vscode.DiagnosticSeverity.Information,
  hint: vscode.DiagnosticSeverity.Hint
};

function toDiagnostic(d) {
  const diag = new vscode.Diagnostic(new vscode.Range(d.line, d.col, d.endLine, d.endCol), d.message, SEVERITY[d.severity]);
  diag.source = SOURCE;
  diag.code = d.code;
  return diag;
}

function runChecker(found, text, fileName, key) {
  return new Promise(function (resolve) {
    const previous = running.get(key);
    if (previous) { try { previous.kill(); } catch (e) { /* ignore */ } }
    let child;
    try {
      child = cp.spawn(found.cmd, found.args.concat([helper('py27_check.py'), '--filename', fileName]), {
        windowsHide: true, env: Object.assign({}, process.env, { PYTHONDONTWRITEBYTECODE: '1' })
      });
    } catch (e) { resolve(null); return; }
    running.set(key, child);
    const chunks = [];
    const timer = setTimeout(function () { try { child.kill(); } catch (e) { /* ignore */ } }, 10000);
    child.stdout.on('data', function (c) { chunks.push(c); });
    child.stderr.on('data', function () { /* ignored */ });
    child.on('error', function () { clearTimeout(timer); resolve(null); });
    child.on('close', function () {
      clearTimeout(timer);
      if (running.get(key) === child) running.delete(key);
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { resolve(null); }
    });
    child.stdin.on('error', function () { /* process ended early */ });
    child.stdin.end(Buffer.from(text, 'utf8'));
  });
}

async function refresh(doc) {
  if (!isPython(doc)) return;
  const settings = cfg();
  if (!settings.get('diagnostics.enable', true)) { collection.delete(doc.uri); return; }
  const text = doc.getText();
  const version = doc.version;
  const ignore = settings.get('diagnostics.ignore', []);
  const builtin = analyzer.analyze(text, { fileName: doc.uri.scheme === 'file' ? doc.fileName : '', ignore: ignore, warnOnInput: cfg().get('warnOnInput', false) });
  collection.set(doc.uri, builtin.map(toDiagnostic));
  if (!settings.get('diagnostics.pythonCheck', true)) return;
  const found = await getInterpreter(false);
  if (!found) return;
  const result = await runChecker(found, text, doc.uri.scheme === 'file' ? doc.fileName : '<untitled>', doc.uri.toString());
  if (!result || doc.version !== version || !result.diagnostics) return;
  const errorLines = new Set(builtin.filter(function (d) { return d.severity === 'error'; }).map(function (d) { return d.line; }));
  const lines = text.split('\n');
  const extra = [];
  result.diagnostics.forEach(function (d) {
    const line = Math.max(0, Math.min(lines.length - 1, d.line - 1));
    if (d.severity === 'error' && errorLines.has(line)) return;
    const lineText = (lines[line] || '').replace(/\r$/, '');
    let col = Math.max(0, Math.min(lineText.length, d.col - 1));
    let end = lineText.length;
    if (/Indentation|Tab/.test(d.kind)) { col = 0; end = Math.max(1, lineText.length); }
    else {
      const word = /^[\w\u0080-\uFFFF]+|^\S/.exec(lineText.slice(col));
      end = word ? col + word[0].length : Math.max(col + 1, lineText.length);
      if (end <= col) { col = Math.max(0, lineText.length - 1); end = lineText.length; }
    }
    const diag = new vscode.Diagnostic(new vscode.Range(line, col, line, Math.max(end, col)), d.kind + ': ' + d.message, d.severity === 'error' ? SEVERITY.error : SEVERITY.warning);
    diag.source = SOURCE;
    diag.code = d.severity === 'error' ? 'PY27-SYNTAX' : 'PY27-SYNTAX-WARNING';
    extra.push(diag);
  });
  if (extra.length) collection.set(doc.uri, builtin.map(toDiagnostic).concat(extra));
}

function schedule(doc, delay) {
  if (!isPython(doc)) return;
  const key = doc.uri.toString();
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(function () { timers.delete(key); refresh(doc).catch(function (e) { log('check failed: ' + e); }); }, delay));
}

function refreshAll() {
  vscode.workspace.textDocuments.forEach(function (doc) { if (isPython(doc)) schedule(doc, 50); });
}

// ---------------------------------------------------------------------------------------------
// Edits / quick fixes
// ---------------------------------------------------------------------------------------------
function lineInsertEdit(doc, line, text) {
  const eol = eolOf(doc);
  if (line >= doc.lineCount) {
    const last = doc.lineAt(doc.lineCount - 1);
    return vscode.TextEdit.insert(last.range.end, (last.text.length ? eol : '') + text + eol);
  }
  return vscode.TextEdit.insert(new vscode.Position(line, 0), text + eol);
}

function headerEdit(doc) {
  const first = doc.lineCount > 0 ? doc.lineAt(0).text : '';
  const line = /^#!/.test(first) ? 1 : 0;
  return lineInsertEdit(doc, line, CODING_LINE);
}

function futureEdit(doc, feature) {
  const line = analyzer.futureInsertLine(doc.getText());
  return lineInsertEdit(doc, line, 'from __future__ import ' + feature);
}

function tabsToSpaces(text) { return text.replace(/\t/g, '    '); }

function allTabEdits(doc) {
  const edits = [];
  for (let l = 0; l < doc.lineCount; l++) {
    const text = doc.lineAt(l).text;
    const lead = /^[ \t\f]*/.exec(text)[0];
    if (lead.indexOf('\t') >= 0) edits.push(vscode.TextEdit.replace(new vscode.Range(l, 0, l, lead.length), tabsToSpaces(lead)));
  }
  return edits;
}

const codeActionProvider = {
  provideCodeActions: function (doc, range, ctx) {
    const actions = [];
    const make = function (title, diag, edits, preferred) {
      const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
      action.edit = new vscode.WorkspaceEdit();
      action.edit.set(doc.uri, edits);
      if (diag) action.diagnostics = [diag];
      action.isPreferred = !!preferred;
      actions.push(action);
    };
    const hasPrintFn = /from\s+__future__\s+import[^\n]*print_function/.test(doc.getText());
    ctx.diagnostics.forEach(function (d) {
      if (d.source !== SOURCE) return;
      const code = typeof d.code === 'object' && d.code ? d.code.value : d.code;
      if (code === analyzer.CODE.NOENC) make('Insert ' + CODING_LINE, d, [headerEdit(doc)], true);
      if (code === analyzer.CODE.ENCMISMATCH) make('Change encoding declaration to utf-8', d, [vscode.TextEdit.replace(d.range, CODING_LINE)], true);
      if (code === analyzer.CODE.INPUT) make('Replace input( with raw_input(', d, [vscode.TextEdit.replace(d.range, 'raw_input')], true);
      if (code === analyzer.CODE.PRINT_TUPLE || code === analyzer.CODE.PRINT_KWARG) {
        if (!hasPrintFn) make('Add from __future__ import print_function', d, [futureEdit(doc, 'print_function')], code === analyzer.CODE.PRINT_KWARG);
      }
      if (code === analyzer.CODE.DIV) make('Add from __future__ import division', d, [futureEdit(doc, 'division')], false);
      if (code === analyzer.CODE.TABS) {
        const lead = doc.getText(d.range);
        make('Convert tabs to 4 spaces', d, [vscode.TextEdit.replace(d.range, tabsToSpaces(lead))], true);
        make('Convert all tabs in this file to 4 spaces', d, allTabEdits(doc), false);
      }
      if (code === analyzer.CODE.BYTESTR) make('Make it a unicode string (add u prefix)', d, [vscode.TextEdit.insert(d.range.start, 'u')], true);
    });
    return actions;
  }
};

function onWillSave(event) {
  const doc = event.document;
  if (!isPython(doc) || !cfg().get('autoAddUtf8Header', true)) return;
  if (analyzer.needsUtf8Header(doc.getText())) {
    log('Auto-added UTF-8 header to ' + doc.fileName);
    event.waitUntil(Promise.resolve([headerEdit(doc)]));
  }
}

async function addHeaderCommand() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isPython(editor.document)) return;
  if (analyzer.hasCodingCookie(editor.document.getText())) { vscode.window.showInformationMessage('This file already has an encoding line.'); return; }
  await editor.edit(function (b) { const e = headerEdit(editor.document); b.insert(e.range.start, e.newText); });
}

async function convertTabsCommand() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isPython(editor.document)) return;
  const edits = allTabEdits(editor.document);
  await editor.edit(function (b) { edits.forEach(function (e) { b.replace(e.range, e.newText); }); });
  vscode.window.showInformationMessage(edits.length ? 'Converted tabs in ' + edits.length + ' line(s) to 4 spaces.' : 'No tab indentation found.');
}

// ---------------------------------------------------------------------------------------------
// Python 3 squiggles off / on
// ---------------------------------------------------------------------------------------------
const MODE_SETTINGS = [
  ['python', 'languageServer', 'None', true],
  ['editor', 'unicodeHighlight.ambiguousCharacters', false, true],
  ['editor', 'unicodeHighlight.nonBasicASCII', false, true],
  ['python', 'linting.enabled', false, false],
  ['python', 'linting.pylintEnabled', false, false],
  ['python', 'linting.flake8Enabled', false, false],
  ['python', 'linting.mypyEnabled', false, false],
  ['python', 'analysis.typeCheckingMode', 'off', false],
  ['ruff', 'enable', false, false],
  ['ruff', 'lint.enable', false, false],
  ['flake8', 'enabled', false, false],
  ['pylint', 'enabled', false, false],
  ['mypy-type-checker', 'enabled', false, false]
];

function modeTarget() {
  return vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length
    ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
}
function targetValue(info, target) { return target === vscode.ConfigurationTarget.Workspace ? info.workspaceValue : info.globalValue; }

async function enableModeCommand(silent) {
  const target = modeTarget();
  const backup = context.globalState.get('python27.modeBackup') || { entries: {} };
  const changed = [];
  for (const entry of MODE_SETTINGS) {
    const section = entry[0], key = entry[1], value = entry[2], always = entry[3];
    const conf = vscode.workspace.getConfiguration(section);
    const info = conf.inspect(key);
    // setting not registered (extension not installed) -> nothing to change
    if (!info || (info.defaultValue === undefined && info.globalValue === undefined && info.workspaceValue === undefined)) continue;
    const effective = conf.get(key);
    if (effective === value) continue;
    if (!always && !(effective === true || (typeof effective === 'string' && typeof value === 'string'))) continue;
    const id = section + '.' + key;
    if (!backup.entries[id]) backup.entries[id] = { target: target, had: targetValue(info, target) !== undefined, value: targetValue(info, target) === undefined ? null : targetValue(info, target) };
    try { await conf.update(key, value, target); changed.push(id); } catch (e) { log('Could not update ' + id + ': ' + e); }
  }
  await context.globalState.update('python27.modeBackup', backup);
  if (!silent || changed.length) {
    const where = target === vscode.ConfigurationTarget.Workspace ? 'this workspace' : 'your user settings (no folder is open)';
    const choice = await vscode.window.showInformationMessage('Python 2.7 mode is on for ' + where + '. Python 3 squiggles are off' + (changed.length ? ' (' + changed.join(', ') + ')' : '') + '. Reload the window if red lines are still shown.', 'Reload Window');
    if (choice === 'Reload Window') vscode.commands.executeCommand('workbench.action.reloadWindow');
  }
}

async function restoreModeSettings() {
  const backup = context && context.globalState.get('python27.modeBackup');
  if (!backup || !backup.entries || !Object.keys(backup.entries).length) return false;
  for (const id of Object.keys(backup.entries)) {
    const entry = backup.entries[id];
    const dot = id.indexOf('.');
    const conf = vscode.workspace.getConfiguration(id.slice(0, dot));
    try { await conf.update(id.slice(dot + 1), entry.had ? entry.value : undefined, entry.target); } catch (e) { log('Could not restore ' + id + ': ' + e); }
  }
  await context.globalState.update('python27.modeBackup', undefined);
  return true;
}

async function restoreModeCommand() {
  const restored = await restoreModeSettings();
  if (!restored) {
    vscode.window.showInformationMessage('Nothing to restore: Python 2.7 mode was not enabled by this extension.');
    return;
  }
  const choice = await vscode.window.showInformationMessage('Default Python language server restored.', 'Reload Window');
  if (choice === 'Reload Window') vscode.commands.executeCommand('workbench.action.reloadWindow');
}

function maybePrompt(doc) {
  if (promptShownThisSession || !isPython(doc)) return;
  if (!cfg().get('promptEnableMode', true) || context.globalState.get('python27.promptDismissed')) return;
  const server = vscode.workspace.getConfiguration('python').get('languageServer');
  const pythonInstalled = !!(vscode.extensions.getExtension('ms-python.python') || vscode.extensions.getExtension('ms-python.vscode-pylance'));
  if (!pythonInstalled || server === 'None') return;
  promptShownThisSession = true;
  vscode.window.showInformationMessage('Python 3 checking (Pylance) marks valid Python 2.7 code as errors. Turn on Python 2.7 mode?', 'Enable Python 2.7 Mode', 'Not now', "Don't ask again").then(function (choice) {
    if (choice === 'Enable Python 2.7 Mode') enableModeCommand(false);
    else if (choice === "Don't ask again") context.globalState.update('python27.promptDismissed', true);
  });
}

// ---------------------------------------------------------------------------------------------
// Run file (Greek-safe)
// ---------------------------------------------------------------------------------------------
async function runFileCommand(resource) {
  let doc;
  if (resource && resource.scheme) doc = await vscode.workspace.openTextDocument(resource);
  else if (vscode.window.activeTextEditor) doc = vscode.window.activeTextEditor.document;
  if (!doc || !isPython(doc)) { vscode.window.showWarningMessage('Open a Python (.py) file to run it with Python 2.7.'); return; }
  if (doc.isUntitled) { vscode.window.showWarningMessage('Save the file first (Ctrl+S / Cmd+S), then run it.'); return; }
  if (doc.isDirty) await doc.save();
  const found = await getInterpreter(true);
  if (!found) {
    const choice = await vscode.window.showErrorMessage('Python 2.7 was not found. Select the interpreter (for example C:\\Python27\\python.exe).', 'Select Interpreter');
    if (choice === 'Select Interpreter') selectInterpreterCommand();
    return;
  }
  const settings = cfg();
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(doc.uri);
  const cwd = settings.get('runner.cwd', 'fileDirectory') === 'workspaceFolder' && workspaceFolder ? workspaceFolder.uri.fsPath : path.dirname(doc.fileName);
  const shellPath = vscode.env.shell || '';
  const command = shellLib.buildRunCommand({
    kind: shellLib.shellKind(shellPath, process.platform),
    platform: process.platform,
    python: { cmd: found.cmd, args: found.args },
    runner: helper('py27_runner.py'),
    script: doc.fileName,
    scriptArgs: settings.get('runner.args', []),
    safeInput: settings.get('safeInputFallback', true),
    defaultEncoding: settings.get('runner.forceDefaultEncodingUtf8', true)
  });
  if (runTerminal) { try { runTerminal.dispose(); } catch (e) { /* ignore */ } }
  runTerminal = vscode.window.createTerminal({
    name: 'Python 2.7', cwd: cwd,
    // null removes a variable. PYTHONSTARTUP is the Python extension's pythonrc.py,
    // which is Python 3 and crashes Python 2.7 into a REPL. (#9)
    env: { PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', PYTHONSTARTUP: null }
  });
  runTerminal.show(false);
  runTerminal.sendText(command, true);
  log('Run: ' + command);
}

// ---------------------------------------------------------------------------------------------
// Doctor
// ---------------------------------------------------------------------------------------------
async function doctorCommand() {
  output.show(true);
  log('---- Python 2.7 Complete: environment check ----');
  log('VS Code ' + vscode.version + ' on ' + process.platform + ' ' + process.arch + ', shell: ' + (vscode.env.shell || '?') + ' (' + shellLib.shellKind(vscode.env.shell, process.platform) + ')');
  const found = await getInterpreter(true);
  log(found ? 'Interpreter: ' + interpreter.display(found) + ' -> Python ' + found.version : 'Interpreter: NOT FOUND - run "Python 2.7: Select Interpreter"');
  log('Helpers: ' + ['py27_runner.py', 'py27_check.py'].map(function (n) { return n + (fs.existsSync(helper(n)) ? ' ok' : ' MISSING'); }).join(', '));
  log('python.languageServer = ' + JSON.stringify(vscode.workspace.getConfiguration('python').get('languageServer')) + ' (Python 2.7 mode wants "None")');
  log('autoAddUtf8Header = ' + cfg().get('autoAddUtf8Header') + ', safeInputFallback = ' + cfg().get('safeInputFallback'));
  if (found) {
    const probeCode = "import sys, codecs; print('default encoding: ' + sys.getdefaultencoding()); print('cp65001 known: ' + str(bool(__import__('codecs').lookup('utf-8'))))";
    cp.execFile(found.cmd, found.args.concat(['-c', probeCode]), { windowsHide: true }, function (err, stdout, stderr) { log((String(stdout) + String(stderr)).trim()); });
  }
}

async function checkNowCommand() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isPython(editor.document)) return;
  await refresh(editor.document);
  const count = (collection.get(editor.document.uri) || []).length;
  vscode.window.showInformationMessage(count ? 'Python 2.7 check: ' + count + ' problem(s) found - see the Problems panel.' : 'Python 2.7 check: no problems found.');
}

// ---------------------------------------------------------------------------------------------
function activate(ctx) {
  context = ctx;
  collection = vscode.languages.createDiagnosticCollection('python27');
  output = vscode.window.createOutputChannel('Python 2.7');
  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 90);
  ctx.subscriptions.push(collection, output, statusItem);

  const reg = function (id, fn) { ctx.subscriptions.push(vscode.commands.registerCommand(id, fn)); };
  reg('python27.selectInterpreter', selectInterpreterCommand);
  reg('python27.enableMode', function () { return enableModeCommand(false); });
  reg('python27.restoreLanguageServer', restoreModeCommand);
  reg('python27.runFile', runFileCommand);
  reg('python27.checkFile', checkNowCommand);
  reg('python27.addUtf8Header', addHeaderCommand);
  reg('python27.convertTabs', convertTabsCommand);
  reg('python27.showEnvironment', doctorCommand);

  ctx.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(SELECTOR, codeActionProvider, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }),
    vscode.languages.registerCompletionItemProvider(SELECTOR, providers.completionProvider, '.'),
    vscode.languages.registerHoverProvider(SELECTOR, providers.hoverProvider),
    vscode.languages.registerDocumentSemanticTokensProvider({ language: 'python' }, {
      provideDocumentSemanticTokens: function (doc) {
        if (!cfg().get('semanticHighlighting', true)) return new vscode.SemanticTokens(new Uint32Array(0));
        const data = semantic.encode(semantic.computeTokens(doc.getText()));
        return new vscode.SemanticTokens(Uint32Array.from(data));
      }
    }, new vscode.SemanticTokensLegend(semantic.TOKEN_TYPES, semantic.TOKEN_MODIFIERS)),
    vscode.workspace.onWillSaveTextDocument(onWillSave),
    vscode.workspace.onDidOpenTextDocument(function (doc) { schedule(doc, 50); maybePrompt(doc); }),
    vscode.workspace.onDidChangeTextDocument(function (e) { schedule(e.document, Math.max(100, cfg().get('diagnostics.debounceMs', 500))); }),
    vscode.workspace.onDidSaveTextDocument(function (doc) { schedule(doc, 20); }),
    vscode.workspace.onDidCloseTextDocument(function (doc) { collection.delete(doc.uri); clearTimeout(timers.get(doc.uri.toString())); }),
    vscode.window.onDidChangeActiveTextEditor(function (editor) { updateStatus(); if (editor) maybePrompt(editor.document); }),
    vscode.window.onDidCloseTerminal(function (t) { if (t === runTerminal) runTerminal = undefined; }),
    vscode.workspace.onDidChangeConfiguration(function (e) {
      if (e.affectsConfiguration('python27.pythonPath')) { interpreterPromise = null; getInterpreter(true).then(refreshAll); }
      else if (e.affectsConfiguration('python27')) { refreshAll(); updateStatus(); }
    })
  );

  getInterpreter(false).then(function () { refreshAll(); });
  updateStatus();
  vscode.workspace.textDocuments.forEach(function (doc) { maybePrompt(doc); });
  log('Python 2.7 Complete activated');
}

function deactivate() {
  running.forEach(function (child) { try { child.kill(); } catch (e) { /* ignore */ } });
  // Disabling or uninstalling the extension removes the Restore command, so put
  // the Python language server and linters back before the host unloads us. (#9)
  return restoreModeSettings();
}

module.exports = { activate, deactivate };
