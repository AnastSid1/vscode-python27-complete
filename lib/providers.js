'use strict';
/* Completion + hover providers for Python 2.7 (builtins, keywords, school stdlib modules). */
const vscode = require('vscode');
const data = require('./data');

function markdown(signature, doc) {
  const md = new vscode.MarkdownString();
  md.appendCodeblock(signature, 'python');
  if (doc) md.appendText('\n' + doc);
  return md;
}

function inComment(prefix) {
  const hash = prefix.indexOf('#');
  if (hash < 0) return false;
  const before = prefix.slice(0, hash);
  return ((before.match(/"/g) || []).length % 2 === 0) && ((before.match(/'/g) || []).length % 2 === 0);
}

function moduleItems(name) {
  const mod = data.MODULES[name];
  if (!mod) return [];
  return Object.keys(mod).filter(function (k) { return k !== '_doc'; }).map(function (k) {
    const entry = mod[k];
    const looksCallable = /\(/.test(entry[0]);
    const item = new vscode.CompletionItem(k, looksCallable ? vscode.CompletionItemKind.Function : vscode.CompletionItemKind.Constant);
    item.detail = name + '.' + entry[0];
    item.documentation = markdown(name + '.' + entry[0], entry[1]);
    return item;
  });
}

function methodItems() {
  const items = [];
  const add = function (table, kind) {
    Object.keys(table).forEach(function (k) {
      const item = new vscode.CompletionItem(k, vscode.CompletionItemKind.Method);
      item.detail = kind + ' method (Python 2.7)';
      item.documentation = new vscode.MarkdownString(table[k]);
      item.sortText = '5_' + k;
      items.push(item);
    });
  };
  add(data.STR_METHODS, 'str / unicode');
  add(data.LIST_METHODS, 'list');
  add(data.DICT_METHODS, 'dict');
  return items;
}

const completionProvider = {
  provideCompletionItems: function (document, position) {
    const prefix = document.lineAt(position.line).text.slice(0, position.character);
    if (inComment(prefix) || /^\s*#/.test(prefix)) return undefined;
    let m = /^\s*from\s+([\w.]+)\s+import\s+[\w, ]*$/.exec(prefix);
    if (m) return moduleItems(m[1]);
    if (/^\s*import\s+[\w., ]*$/.test(prefix) || /^\s*from\s+[\w.]*$/.test(prefix)) {
      return data.MODULE_NAMES.map(function (name) {
        const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Module);
        item.detail = 'Python 2.7 module';
        return item;
      });
    }
    m = /([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\.(\w*)$/.exec(prefix);
    if (m) {
      if (data.MODULES[m[1]]) return moduleItems(m[1]);
      return methodItems();
    }
    if (/["'][^"']*$/.test(prefix) && ((prefix.match(/"/g) || []).length % 2 === 1 || (prefix.match(/'/g) || []).length % 2 === 1)) return undefined;
    const items = [];
    Object.keys(data.KEYWORDS).forEach(function (k) {
      const item = new vscode.CompletionItem(k, vscode.CompletionItemKind.Keyword);
      item.documentation = new vscode.MarkdownString(data.KEYWORDS[k]);
      items.push(item);
    });
    Object.keys(data.BUILTINS).forEach(function (k) {
      const entry = data.BUILTINS[k];
      const kind = /^[A-Z_]/.test(k) || k === 'basestring' ? vscode.CompletionItemKind.Class : vscode.CompletionItemKind.Function;
      const item = new vscode.CompletionItem(k, kind);
      item.detail = entry[0];
      item.documentation = markdown(entry[0], entry[1]);
      items.push(item);
    });
    Object.keys(data.EXCEPTIONS).forEach(function (k) {
      const item = new vscode.CompletionItem(k, vscode.CompletionItemKind.Class);
      item.detail = 'Python 2.7 exception';
      item.documentation = new vscode.MarkdownString(data.EXCEPTIONS[k]);
      items.push(item);
    });
    return items;
  }
};

const hoverProvider = {
  provideHover: function (document, position) {
    const range = document.getWordRangeAtPosition(position, /[A-Za-z_]\w*/);
    if (!range) return undefined;
    const line = document.lineAt(position.line).text;
    const before = line.slice(0, range.start.character);
    if (inComment(line.slice(0, range.end.character))) return undefined;
    const word = document.getText(range);
    const dotted = /([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\.$/.exec(before);
    if (dotted) {
      const mod = data.MODULES[dotted[1]];
      if (mod && mod[word]) return new vscode.Hover(markdown(dotted[1] + '.' + mod[word][0], mod[word][1]), range);
      const note = data.DICT_METHODS[word] || data.STR_METHODS[word] || data.LIST_METHODS[word];
      if (note) return new vscode.Hover(markdown('.' + word + '(...)', note), range);
      return undefined;
    }
    if (data.BUILTINS[word]) return new vscode.Hover(markdown(data.BUILTINS[word][0], data.BUILTINS[word][1]), range);
    if (data.KEYWORDS[word]) return new vscode.Hover(markdown(word, data.KEYWORDS[word]), range);
    if (data.EXCEPTIONS[word]) return new vscode.Hover(markdown(word, data.EXCEPTIONS[word]), range);
    if (data.MODULES[word]) return new vscode.Hover(markdown('import ' + word, data.MODULES[word]._doc), range);
    return undefined;
  }
};

module.exports = { completionProvider, hoverProvider };
