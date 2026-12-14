'use strict';
/* Real VS Code extension-host integration test (run with: node test/run-vscode-host.js). */
const vscode = require('vscode');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, label) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('timeout waiting for ' + label);
    await sleep(200);
  }
}
const results = [];
async function step(name, fn) {
  try { await fn(); results.push('PASS ' + name); } catch (e) { results.push('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

exports.run = async function () {
  const root = path.join(__dirname, '..', '..');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'py27-host-'));
  const resultFile = process.env.PY27_HOST_RESULT || path.join(work, 'result.txt');
  const ext = vscode.extensions.getExtension('sidiropoulosag.python27-complete');
  await step('extension is present and activates', async () => { assert.ok(ext, 'extension not found'); await ext.activate(); assert.ok(ext.isActive); });
  const py = process.env.PY27;
  if (py) await vscode.workspace.getConfiguration('python27').update('pythonPath', py, vscode.ConfigurationTarget.Global);

  await step('all commands are registered', async () => {
    const all = await vscode.commands.getCommands(true);
    ['selectInterpreter', 'enableMode', 'restoreLanguageServer', 'runFile', 'checkFile', 'addUtf8Header', 'convertTabs', 'showEnvironment']
      .forEach((c) => assert.ok(all.includes('python27.' + c), c));
  });

  const bad = path.join(work, 'greek_no_header.py');
  fs.writeFileSync(bad, 'name = input("γεια τι κανεις")\nprint "Γεια", name\nprint(1, 2)\nx = 5 / 2\nif x:\n    a = 1\n\tb = 2\nprint f"{x}"\ndef g(:\n', 'utf8');
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(bad));
  await vscode.window.showTextDocument(doc);
  let diags = [];
  await step('diagnostics: analyzer + real Python 2.7 syntax error appear', async () => {
    diags = await waitFor(() => { const d = vscode.languages.getDiagnostics(doc.uri).filter((x) => x.source === 'Python 2.7'); return d.some((x) => x.code === 'PY27-SYNTAX') ? d : null; }, 20000, 'diagnostics');
    const codes = diags.map((d) => d.code);
    ['PY27-NOENC', 'PY27-INPUT', 'PY27-PRINT-TUPLE', 'PY27-INTDIV', 'PY27-TABS', 'PY27-FSTRING', 'PY27-SYNTAX'].forEach((c) => assert.ok(codes.includes(c), c + ' missing in ' + codes.join()));
    results.push('INFO diagnostics: ' + diags.map((d) => d.code + '@' + (d.range.start.line + 1)).join(' '));
  });

  await step('quick fixes are offered and insert the UTF-8 header', async () => {
    const noenc = diags.find((d) => d.code === 'PY27-NOENC');
    const actions = await vscode.commands.executeCommand('vscode.executeCodeActionProvider', doc.uri, noenc.range, 'quickfix');
    const titles = actions.map((a) => a.title);
    assert.ok(titles.includes('Insert # -*- coding: utf-8 -*-'), titles.join(' | '));
    const act = actions.find((a) => a.title === 'Insert # -*- coding: utf-8 -*-');
    assert.ok(await vscode.workspace.applyEdit(act.edit));
    assert.strictEqual(doc.lineAt(0).text, '# -*- coding: utf-8 -*-');
    await waitFor(() => !vscode.languages.getDiagnostics(doc.uri).some((x) => x.code === 'PY27-NOENC'), 10000, 'NOENC to clear');
    const inputDiag = vscode.languages.getDiagnostics(doc.uri).find((x) => x.code === 'PY27-INPUT');
    const acts2 = await vscode.commands.executeCommand('vscode.executeCodeActionProvider', doc.uri, inputDiag.range, 'quickfix');
    const fix = acts2.find((a) => a.title === 'Replace input( with raw_input(');
    assert.ok(fix);
    await vscode.workspace.applyEdit(fix.edit);
    assert.ok(doc.lineAt(1).text.startsWith('name = raw_input('), doc.lineAt(1).text);
  });

  await step('auto UTF-8 header on save', async () => {
    const f = path.join(work, 'auto.py');
    fs.writeFileSync(f, 'print "Καλημέρα"\n', 'utf8');
    const d = await vscode.workspace.openTextDocument(vscode.Uri.file(f));
    const ed = await vscode.window.showTextDocument(d);
    await ed.edit((b) => b.insert(new vscode.Position(0, 0), '# σχόλιο\n'));
    await d.save();
    await sleep(300);
    const disk = fs.readFileSync(f, 'utf8');
    assert.ok(disk.startsWith('# -*- coding: utf-8 -*-\n'), JSON.stringify(disk));
  });

  await step('completion + hover', async () => {
    const f = path.join(work, 'comp.py');
    fs.writeFileSync(f, 'import math\nx = math.sq\nraw_inp\ninput("a")\n', 'utf8');
    const d = await vscode.workspace.openTextDocument(vscode.Uri.file(f));
    await vscode.window.showTextDocument(d);
    const c1 = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', d.uri, new vscode.Position(1, 11));
    assert.ok(c1.items.some((i) => (i.label.label || i.label) === 'sqrt'));
    const c2 = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', d.uri, new vscode.Position(2, 7));
    assert.ok(c2.items.some((i) => (i.label.label || i.label) === 'raw_input'));
    const h = await vscode.commands.executeCommand('vscode.executeHoverProvider', d.uri, new vscode.Position(3, 2));
    assert.ok(h.length && /eval/.test(h.map((x) => x.contents.map((c) => c.value).join('')).join('')), 'hover');
  });

  await step('Run File executes in the Python 2.7 terminal with Greek output', async () => {
    const out = path.join(work, 'run_out.txt');
    const f = path.join(work, 'runme.py');
    fs.writeFileSync(f, 'import io, sys\nx = input("γεια τι κανεις ")\nio.open(' + JSON.stringify(out) + ', "w", encoding="utf-8").write(u"OK " + x.decode("utf-8") + u" " + u"Ελληνικά" + u" " + unicode(sys.version_info[:2]))\n', 'utf8');
    const d = await vscode.workspace.openTextDocument(vscode.Uri.file(f));
    await vscode.window.showTextDocument(d);
    await vscode.commands.executeCommand('python27.runFile');
    const term = await waitFor(() => vscode.window.terminals.find((t) => t.name === 'Python 2.7'), 10000, 'terminal');
    await sleep(2000);
    term.sendText('καλα', true);
    await waitFor(() => fs.existsSync(out), 15000, 'script output file');
    const text = fs.readFileSync(out, 'utf8');
    assert.ok(/^OK καλα Ελληνικά \(2, 7\)/.test(text), text);
  });

  fs.writeFileSync(resultFile, results.join('\n') + '\n');
  if (results.some((r) => r.startsWith('FAIL'))) throw new Error('some host tests failed:\n' + results.join('\n'));
};
