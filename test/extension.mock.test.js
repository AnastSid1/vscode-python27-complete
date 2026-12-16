'use strict';
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { createVscode, makeDocument, loadExtension, Range, Position } = require('./mock-vscode');
const interp = require('../lib/interpreter');

const root = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

function applyEdits(text, edits) {
  const lines = text.split('\n');
  const off = (p) => lines.slice(0, p.line).reduce((s, l) => s + l.length + 1, 0) + p.character;
  return edits.slice().sort((a, b) => off(b.range.start) - off(a.range.start)).reduce((t, e) => t.slice(0, off(e.range.start)) + e.newText + t.slice(off(e.range.end)), text);
}

async function setup(text, extra) {
  const py = process.env.PY27 || (await interp.detectAll())[0];
  const pyPath = typeof py === 'string' ? py : py && py.cmd;
  const file = path.join(root, 'test_no_header_greek.py');
  const doc = makeDocument(file, text, {});
  const state = { documents: [doc], settings: Object.assign({
    'python27.pythonPath': pyPath || '', 'python27.autoAddUtf8Header': true, 'python27.safeInputFallback': true,
    'python.languageServer': 'Pylance', 'python27.diagnostics.debounceMs': 100 }, extra || {}) };
  const vscode = createVscode(state);
  vscode.window.activeTextEditor = { document: doc };
  const ext = loadExtension(vscode);
  const ctx = { subscriptions: [], extensionPath: root, globalState: { _m: {}, get(k) { return this._m[k]; }, update(k, v) { this._m[k] = v; return Promise.resolve(); } } };
  ext.activate(ctx);
  return { vscode, doc, ext, ctx, state, pyPath };
}

test('package.json commands all have registered handlers and vice versa', async () => {
  const { vscode } = await setup('x = 1\n');
  const declared = pkg.contributes.commands.map((c) => c.command).sort();
  assert.deepStrictEqual(Object.keys(vscode.commands.registered).sort(), declared);
  pkg.activationEvents.filter((e) => e.startsWith('onCommand:')).forEach((e) => assert.ok(declared.includes(e.slice(10)), e));
  assert.ok(pkg.contributes.menus['editor/title'].some((m) => m.command === 'python27.runFile'), 'play button in editor/title');
  assert.ok(pkg.contributes.keybindings.some((k) => k.key === 'ctrl+alt+2' && k.mac === 'cmd+alt+2'));
});

test('diagnostics: Greek file without header (analyzer + real Python 2.7 check, no duplicates)', async () => {
  const text = '#!/usr/bin/env python\nprint "Γεια σου κόσμε"\nname = input("Όνομα: ")\nprint(1, 2)\nx = 5 / 2\ndef f(:\n';
  const { vscode, doc, pyPath } = await setup(text);
  vscode.fire('open', doc);
  await sleep(1200);
  const ds = vscode.languages.collections[0].get(doc.uri);
  const codes = ds.map((d) => d.code);
  assert.ok(codes.includes('PY27-NOENC'), codes.join());
  assert.ok(!codes.includes('PY27-INPUT'));
  assert.ok(codes.includes('PY27-PRINT-TUPLE'));
  assert.ok(codes.includes('PY27-INTDIV'));
  if (pyPath) {
    assert.ok(codes.includes('PY27-SYNTAX'), 'real Python 2.7 syntax error: ' + codes.join());
    const syn = ds.find((d) => d.code === 'PY27-SYNTAX');
    assert.strictEqual(syn.range.start.line, 5);
    assert.strictEqual(syn.severity, 0);
  }
  assert.ok(ds.every((d) => d.source === 'Python 2.7'));
});

test('quick fixes: header after shebang, input -> raw_input, __future__, tabs', async () => {
  const text = '#!/usr/bin/env python\nprint "γεια"\nname = input("a")\nprint(1, 2)\nx = 5 / 2\nif x:\n    a = 1\n\tb = 2\n';
  const { vscode, doc } = await setup(text, { 'python27.diagnostics.pythonCheck': false, 'python27.warnOnInput': true });
  vscode.fire('open', doc);
  await sleep(400);
  const ds = vscode.languages.collections[0].get(doc.uri);
  const provider = vscode.languages.providers.codeAction;
  const titles = {};
  ds.forEach((d) => provider.provideCodeActions(doc, d.range, { diagnostics: [d] }).forEach((a) => { titles[a.title] = a.edit.map.get(doc.uri.toString()); }));
  assert.ok(titles['Insert # -*- coding: utf-8 -*-']);
  assert.strictEqual(applyEdits(text, titles['Insert # -*- coding: utf-8 -*-']).split('\n').slice(0, 3).join('|'), '#!/usr/bin/env python|# -*- coding: utf-8 -*-|print "γεια"');
  assert.strictEqual(applyEdits(text, titles['Replace input( with raw_input(']).split('\n')[2], 'name = raw_input("a")');
  assert.strictEqual(applyEdits(text, titles['Add from __future__ import print_function']).split('\n')[1], 'from __future__ import print_function');
  assert.ok(titles['Add from __future__ import division']);
  const tabFix = applyEdits(text, titles['Convert all tabs in this file to 4 spaces']);
  assert.ok(!/\t/.test(tabFix));
});

test('auto-add UTF-8 header on save (setting on / off)', async () => {
  let r = await setup('print "γεια"\n');
  let edits;
  r.vscode.fire('willSave', { document: r.doc, waitUntil: (p) => { edits = p; } });
  assert.strictEqual(applyEdits(r.doc.getText(), await edits), '# -*- coding: utf-8 -*-\nprint "γεια"\n');
  r = await setup('print "γεια"\n', { 'python27.autoAddUtf8Header': false });
  edits = undefined;
  r.vscode.fire('willSave', { document: r.doc, waitUntil: (p) => { edits = p; } });
  assert.strictEqual(edits, undefined);
  r = await setup('# -*- coding: utf-8 -*-\nprint "γεια"\n');
  edits = undefined;
  r.vscode.fire('willSave', { document: r.doc, waitUntil: (p) => { edits = p; } });
  assert.strictEqual(edits, undefined, 'no duplicate header');
});

test('Run File builds a bash command that really runs the Greek test file', async () => {
  const { vscode, pyPath, doc } = await setup(fs.readFileSync(path.join(root, 'test_no_header_greek.py'), 'utf8'));
  if (!pyPath) return;
  await vscode.commands.registered['python27.runFile']();
  const term = vscode.window.terminals[0];
  assert.strictEqual(term.options.name, 'Python 2.7');
  assert.strictEqual(term.options.cwd, root);
  const cmd = term.sent[0];
  assert.match(cmd, /^env -u PYTHONSTARTUP PYTHONIOENCODING=utf-8 /);
  assert.strictEqual(term.options.env.PYTHONSTARTUP, null);
  const r = cp.spawnSync('bash', ['-c', cmd], { input: 'Μαρία\n', encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /Γεια Μαρία/);
});

test('Run File respects safeInputFallback = false', async () => {
  const { vscode, pyPath } = await setup('x = 1\n', { 'python27.safeInputFallback': false });
  if (!pyPath) return;
  await vscode.commands.registered['python27.runFile']();
  assert.match(vscode.window.terminals[0].sent[0], /--no-safe-input/);
});

test('enable / restore Python 2.7 mode edits settings and remembers old values', async () => {
  const { vscode, state, ctx } = await setup('x = 1\n', { 'python.linting.enabled': true, 'python.linting.flake8Enabled': false, 'ruff.enable': true });
  await vscode.commands.registered['python27.enableMode']();
  assert.strictEqual(vscode.settings['python.languageServer'], 'None');
  assert.strictEqual(vscode.settings['python.linting.enabled'], false);
  assert.strictEqual(vscode.settings['ruff.enable'], false);
  assert.ok(ctx.globalState.get('python27.modeBackup'));
  await vscode.commands.registered['python27.restoreLanguageServer']();
  assert.strictEqual(vscode.settings['python.languageServer'], undefined);
  assert.strictEqual(vscode.settings['python.linting.enabled'], undefined);
});

test('disabling the extension restores Python 2.7 mode settings', async () => {
  const { vscode, ext, ctx } = await setup('x = 1\n', { 'python.linting.enabled': true });
  await vscode.commands.registered['python27.enableMode']();
  assert.strictEqual(vscode.settings['python.languageServer'], 'None');
  assert.ok(ctx.globalState.get('python27.modeBackup'));
  await ext.deactivate();
  assert.strictEqual(vscode.settings['python.languageServer'], undefined);
  assert.strictEqual(vscode.settings['python.linting.enabled'], undefined);
  assert.strictEqual(ctx.globalState.get('python27.modeBackup'), undefined);
});

test('completion and hover providers', async () => {
  const { vscode } = await setup('import math\nx = math.sq\nprint input\nd.it\nfrom math import \nimport r\n');
  const doc = makeDocument('/x.py', 'import math\nx = math.sq\nraw_inp\nd.it\nfrom math import \nimport r\ninput(\n', {});
  const cp1 = vscode.languages.providers.completion;
  const labels = (line, ch) => (cp1.provideCompletionItems(doc, new Position(line, ch)) || []).map((i) => i.label);
  assert.ok(labels(1, 'x = math.sq'.length).includes('sqrt'));
  assert.ok(labels(2, 7).includes('raw_input') && labels(2, 7).includes('xrange') && labels(2, 7).includes('print'));
  assert.ok(labels(3, 4).includes('iteritems') && labels(3, 4).includes('has_key'));
  assert.ok(labels(4, 'from math import '.length).includes('pi'));
  assert.ok(labels(5, 'import r'.length).includes('random'));
  const hv = vscode.languages.providers.hover.provideHover(doc, new Position(6, 2));
  assert.match(hv.contents.value, /eval/);
});
