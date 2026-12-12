'use strict';
/* Minimal fake of the VS Code API, just enough to activate extension.js and exercise it with node. */
const path = require('path');

class Position { constructor(l, c) { this.line = l; this.character = c; } }
class Range {
  constructor(a, b, c, d) {
    if (typeof a === 'number') { this.start = new Position(a, b); this.end = new Position(c, d); }
    else { this.start = a; this.end = b; }
  }
}
class TextEdit {
  constructor(range, newText) { this.range = range; this.newText = newText; }
  static insert(pos, text) { return new TextEdit(new Range(pos, pos), text); }
  static replace(range, text) { return new TextEdit(range, text); }
}
class Diagnostic { constructor(range, message, severity) { this.range = range; this.message = message; this.severity = severity; } }
class CodeAction { constructor(title, kind) { this.title = title; this.kind = kind; } }
class WorkspaceEdit { constructor() { this.map = new Map(); } set(uri, edits) { this.map.set(uri.toString(), edits); } }
class MarkdownString { constructor(v) { this.value = v || ''; } appendCodeblock(c) { this.value += c; return this; } appendText(t) { this.value += t; return this; } }
class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
class Hover { constructor(contents, range) { this.contents = contents; this.range = range; } }

function makeDocument(file, text, opts) {
  opts = opts || {};
  const doc = {
    uri: { scheme: 'file', fsPath: file, toString: () => 'file://' + file },
    fileName: file, languageId: 'python', version: 1, isDirty: false, isUntitled: false, eol: 1,
    getText(range) {
      if (!range) return doc._text;
      const lines = doc._text.split('\n');
      const pick = (p) => lines.slice(0, p.line).reduce((s, l) => s + l.length + 1, 0) + p.character;
      return doc._text.slice(pick(range.start), pick(range.end));
    },
    get lineCount() { return doc._text.split('\n').length; },
    lineAt(x) {
      const n = typeof x === 'number' ? x : x.line;
      const t = doc._text.split('\n')[n];
      return { text: t, range: new Range(n, 0, n, t.length) };
    },
    getWordRangeAtPosition(pos, re) {
      const t = doc._text.split('\n')[pos.line];
      const rx = new RegExp(re.source, 'g');
      let m;
      while ((m = rx.exec(t)) !== null) if (m.index <= pos.character && pos.character <= m.index + m[0].length) return new Range(pos.line, m.index, pos.line, m.index + m[0].length);
      return undefined;
    },
    save: async () => true,
    _text: text
  };
  return doc;
}

class SemanticTokens { constructor(data) { this.data = data; } }
class SemanticTokensLegend { constructor(t, mo) { this.tokenTypes = t; this.tokenModifiers = mo; } }

function createVscode(state) {
  const handlers = {};
  const evt = (name) => (fn) => { (handlers[name] = handlers[name] || []).push(fn); return { dispose() {} }; };
  const settings = Object.assign({}, state.settings || {});
  const vscode = {
    version: '1.99.0-mock',
    SemanticTokens, SemanticTokensLegend,
    Position, Range, TextEdit, Diagnostic, CodeAction, WorkspaceEdit, MarkdownString, CompletionItem, Hover,
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
    CodeActionKind: { QuickFix: 'quickfix' },
    CompletionItemKind: { Keyword: 13, Function: 2, Class: 6, Method: 1, Module: 8, Constant: 20 },
    StatusBarAlignment: { Left: 1 }, ConfigurationTarget: { Global: 1, Workspace: 2 }, EndOfLine: { LF: 1, CRLF: 2 },
    ProgressLocation: { Window: 10 },
    env: { shell: state.shell || '/bin/bash' },
    extensions: { getExtension: () => undefined },
    commands: { registered: {}, registerCommand(id, fn) { vscode.commands.registered[id] = fn; return { dispose() {} }; }, executeCommand: async () => {} },
    languages: {
      collections: [],
      createDiagnosticCollection() {
        const map = new Map();
        const c = { set: (u, d) => map.set(u.toString(), d), get: (u) => map.get(u.toString()), delete: (u) => map.delete(u.toString()), dispose() {}, map };
        vscode.languages.collections.push(c); return c;
      },
      providers: {},
      registerCodeActionsProvider(sel, p) { vscode.languages.providers.codeAction = p; return { dispose() {} }; },
      registerCompletionItemProvider(sel, p) { vscode.languages.providers.completion = p; return { dispose() {} }; },
      registerHoverProvider(sel, p) { vscode.languages.providers.hover = p; return { dispose() {} }; },
      registerDocumentSemanticTokensProvider(sel, p) { vscode.languages.providers.semantic = p; return { dispose() {} }; }
    },
    window: {
      messages: [], terminals: [], activeTextEditor: undefined,
      createOutputChannel: () => ({ appendLine() {}, show() {}, dispose() {} }),
      createStatusBarItem: () => ({ text: '', show() { this.shown = true; }, hide() { this.shown = false; }, dispose() {} }),
      showInformationMessage: async (m) => { vscode.window.messages.push(m); return undefined; },
      showWarningMessage: async (m) => { vscode.window.messages.push(m); return undefined; },
      showErrorMessage: async (m) => { vscode.window.messages.push(m); return undefined; },
      createTerminal(o) { const t = { options: o, sent: [], show() {}, dispose() {}, sendText(x) { t.sent.push(x); } }; vscode.window.terminals.push(t); return t; },
      onDidChangeActiveTextEditor: evt('activeEditor'), onDidCloseTerminal: evt('closeTerminal')
    },
    workspace: {
      textDocuments: state.documents || [], workspaceFolders: undefined,
      getWorkspaceFolder: () => undefined,
      getConfiguration(section) {
        return {
          get(key, dflt) { const k = section + '.' + key; return k in settings ? settings[k] : dflt; },
          inspect(key) { const k = section + '.' + key; return k in settings ? { defaultValue: settings[k], key: k } : undefined; },
          update: async (key, value) => { settings[section + '.' + key] = value; state.updates = (state.updates || []).concat([[section + '.' + key, value]]); }
        };
      },
      onDidOpenTextDocument: evt('open'), onDidChangeTextDocument: evt('change'), onDidSaveTextDocument: evt('save'),
      onDidCloseTextDocument: evt('close'), onWillSaveTextDocument: evt('willSave'), onDidChangeConfiguration: evt('config'),
      openTextDocument: async (u) => state.documents.find((d) => d.uri === u || d.fsPath === u.fsPath)
    },
    fire(name, arg) { (handlers[name] || []).forEach((fn) => fn(arg)); },
    settings
  };
  return vscode;
}

function loadExtension(vscode) {
  const Module = require('module');
  const orig = Module._load;
  Module._load = function (request) { if (request === 'vscode') return vscode; return orig.apply(this, arguments); };
  const file = path.join(__dirname, '..', 'extension.js');
  delete require.cache[require.resolve(file)];
  const ext = require(file);
  Module._load = orig;
  return ext;
}

module.exports = { createVscode, makeDocument, loadExtension, Range, Position };
