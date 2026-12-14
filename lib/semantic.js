'use strict';
/*
 * Semantic highlighting for Python 2.7 (replaces Pylance's semantic tokens when Pylance is off).
 * Pure JavaScript, zero dependencies. Strings and comments are masked with the analyzer's lexer,
 * so Greek text inside quotes and comments is never tokenized.
 */
const analyzer = require('./analyzer');
const data = require('./data');

const TOKEN_TYPES = ['namespace', 'class', 'function', 'method', 'parameter', 'variable', 'property', 'decorator', 'type', 'keyword'];
const TOKEN_MODIFIERS = ['declaration', 'definition', 'defaultLibrary', 'readonly'];

const TYPE_INDEX = {};
TOKEN_TYPES.forEach(function (t, i) { TYPE_INDEX[t] = i; });
function modBits(list) {
  let bits = 0;
  (list || []).forEach(function (m) { const i = TOKEN_MODIFIERS.indexOf(m); if (i >= 0) bits |= (1 << i); });
  return bits;
}

const BUILTIN_CLASSES = new Set(['basestring', 'bool', 'bytearray', 'complex', 'dict', 'enumerate', 'file', 'float', 'frozenset',
  'int', 'list', 'long', 'memoryview', 'object', 'reversed', 'set', 'slice', 'str', 'super', 'tuple', 'type', 'unicode', 'property',
  'staticmethod', 'classmethod']);
const BUILTINS = new Set(Object.keys(data.BUILTINS).filter(function (n) { return n !== 'print' && n !== 'Ellipsis' && n !== 'NotImplemented'; }));
const EXCEPTIONS = new Set(Object.keys(data.EXCEPTIONS).concat(['StandardError', 'FloatingPointError', 'GeneratorExit', 'SystemExit',
  'ReferenceError', 'BufferError', 'LookupError', 'ImportWarning', 'Warning', 'DeprecationWarning', 'UserWarning', 'RuntimeWarning',
  'SyntaxWarning', 'UnicodeWarning', 'FutureWarning', 'PendingDeprecationWarning', 'BytesWarning']));
const CONSTANTS = new Set(['None', 'True', 'False', 'Ellipsis', 'NotImplemented', '__debug__']);
const KEYWORDS = new Set(['and', 'as', 'assert', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'exec', 'finally',
  'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'not', 'or', 'pass', 'print', 'raise', 'return', 'try', 'while', 'with', 'yield']);

const IDENT = /[A-Za-z_\u0080-\uFFFF][\w\u0080-\uFFFF]*/y;

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return starts;
}

function isConstantName(name) {
  return name.length > 1 && /^[A-Z][A-Z0-9_]*$/.test(name) && /[A-Z]/.test(name);
}

/**
 * Returns [{line, col, length, type, modifiers:[...]}] sorted by position. line/col are 0-based UTF-16 offsets.
 */
function computeTokens(text) {
  const masked = analyzer.lex(text).masked;
  const starts = lineStarts(text);
  const tokens = [];
  // scope stack: {kind:'module'|'class'|'function', indent, params:Set, globals:Set}
  const scopes = [{ kind: 'module', indent: -1, params: new Set(), globals: new Set() }];
  const moduleNames = new Set();

  // innermost function scope, looking through enclosing functions for a parameter name
  function functionFor(word) {
    let innermost = null;
    for (let i = scopes.length - 1; i >= 0; i--) {
      const sc = scopes[i];
      if (sc.kind !== 'function') continue;
      if (!innermost) innermost = sc;
      if (sc.params.has(word) && !sc.globals.has(word)) return sc;
    }
    return innermost;
  }
  function insideClassDirectly() {
    return scopes[scopes.length - 1].kind === 'class';
  }

  // split into logical lines keeping offsets
  const lines = [];
  for (let l = 0; l < starts.length; l++) {
    const end = l + 1 < starts.length ? starts[l + 1] - 1 : text.length;
    lines.push({ start: starts[l], text: masked.slice(starts[l], end).replace(/\r$/, '') });
  }

  function push(line, col, length, type, mods) {
    tokens.push({ line: line, col: col, length: length, type: type, modifiers: mods || [] });
  }

  // bracket continuation state
  let depth = 0;
  // statement context that spans tokens: null | 'import' | 'from' | 'from-import' | 'def' | 'class' | 'decorator' | 'global'
  let stmt = null;
  let stmtImportSeenAs = false;
  let pendingDef = null;
  let lambdaScope = null; // {name, isMethod, params:Set, collecting:boolean, depthAtStart}
  const stringPrefixStarts = new Set();
  analyzer.lex(text).strings.forEach(function (st) { if (st.prefixStart < st.start) stringPrefixStarts.add(st.prefixStart); });
  let afterDot = false;
  let prevWord = null;

  for (let li = 0; li < lines.length; li++) {
    const lineText = lines[li].text;
    const indentMatch = /^[ \t\f]*/.exec(lineText)[0];
    const indent = indentMatch.replace(/\t/g, '        ').length;
    const isBlank = /^[ \t\f]*$/.test(lineText);
    if (!isBlank && depth === 0) {
      while (scopes.length > 1 && indent <= scopes[scopes.length - 1].indent) scopes.pop();
      stmt = null;
      prevWord = null;
    }
    let decoratorLine = depth === 0 && /^[ \t\f]*@/.test(lineText);
    if (decoratorLine) stmt = 'decorator';
    lambdaScope = null;

    let i = 0;
    const n = lineText.length;
    while (i < n) {
      const ch = lineText[i];
      if (ch === ' ' || ch === '\t' || ch === '\f') { i++; continue; }
      IDENT.lastIndex = i;
      const m = IDENT.exec(lineText);
      if (m && m.index === i) {
        const word = m[0];
        const col = i;
        i += word.length;
        if (stringPrefixStarts.has(lines[li].start + col)) { afterDot = false; prevWord = null; continue; }
        // lookahead: next non-space char on this line (or later? keep simple: same line)
        let j = i;
        while (j < n && (lineText[j] === ' ' || lineText[j] === '\t')) j++;
        const next = j < n ? lineText[j] : '';
        const isCall = next === '(';
        const dotted = afterDot;
        afterDot = false;

        if (KEYWORDS.has(word) && !dotted) {
          if (word === 'import') {
            if (stmt === 'from') stmt = 'from-import';
            else if (stmt !== 'from-import') stmt = 'import';
            stmtImportSeenAs = false;
          } else if (word === 'from' && stmt === null && depth === 0) {
            stmt = 'from';
          } else if (word === 'def') {
            stmt = 'def';
          } else if (word === 'class') {
            stmt = 'class';
          } else if (word === 'as' && (stmt === 'import' || stmt === 'from-import')) {
            stmtImportSeenAs = true;
          } else if ((word === 'global' || word === 'nonlocal')) {
            stmt = 'global';
          } else if (word === 'lambda') {
            stmt = 'lambda';
            pendingDef = { params: new Set(), lambda: true, collecting: true, expectParam: true };
            lambdaScope = null;
          }
          prevWord = word;
          continue;
        }

        // decorators
        if (stmt === 'decorator') {
          push(li, col, word.length, 'decorator', []);
          prevWord = word;
          continue;
        }

        // imports
        if (stmt === 'import' || stmt === 'from') {
          push(li, col, word.length, 'namespace', []);
          moduleNames.add(word);
          prevWord = word;
          continue;
        }
        if (stmt === 'from-import') {
          if (stmtImportSeenAs) {
            stmtImportSeenAs = false;
          }
          if (word === '*') { prevWord = word; continue; }
          // imported names: module alias is namespace if it was "as"; otherwise we cannot know -> heuristic by name
          let type = 'variable', mods = [];
          if (prevWord === 'as') { type = 'variable'; }
          if (EXCEPTIONS.has(word) || BUILTIN_CLASSES.has(word)) { type = 'class'; mods = ['defaultLibrary']; }
          else if (BUILTINS.has(word)) { type = 'function'; mods = ['defaultLibrary']; }
          else if (isConstantName(word)) { mods = ['readonly']; }
          else if (/^[A-Z]/.test(word)) { type = 'class'; }
          push(li, col, word.length, type, mods);
          prevWord = word;
          continue;
        }

        if (stmt === 'def' && !dotted) {
          const isMethod = insideClassDirectly();
          push(li, col, word.length, isMethod ? 'method' : 'function', ['declaration']);
          pendingDef = { params: new Set(), isMethod: isMethod, indent: indent, collecting: true };
          stmt = 'def-params';
          prevWord = word;
          continue;
        }
        if (stmt === 'class' && !dotted) {
          push(li, col, word.length, 'class', ['declaration']);
          scopes.push({ kind: 'class', indent: indent, params: new Set(), globals: new Set() });
          stmt = null;
          prevWord = word;
          continue;
        }
        if (stmt === 'global') {
          const fn = functionFor(word);
          if (fn) fn.globals.add(word);
          push(li, col, word.length, 'variable', isConstantName(word) ? ['readonly'] : []);
          prevWord = word;
          continue;
        }

        // parameters in def(...) / lambda
        if (pendingDef && pendingDef.lambda && pendingDef.collecting && !dotted) {
          if (pendingDef.expectParam !== false) {
            push(li, col, word.length, 'parameter', ['declaration']);
            pendingDef.params.add(word);
          }
          pendingDef.expectParam = false;
          prevWord = word;
          continue;
        }
        if (pendingDef && stmt === 'def-params' && pendingDef.collecting && !dotted) {
          // default value expressions: only treat names that are parameter positions.
          // A name is a parameter if previous significant char is '(' or ',' or '*' at parameter level.
          if (pendingDef.expectParam !== false) {
            push(li, col, word.length, 'parameter', ['declaration']);
            pendingDef.params.add(word);
            pendingDef.expectParam = false;
            prevWord = word;
            continue;
          }
        }

        // classification of normal identifiers
        let type = null, mods = [];
        let fn = functionFor(word);
        if (lambdaScope && lambdaScope.params.has(word)) fn = lambdaScope;
        if (dotted) {
          if (moduleNames.has(prevWord) || false) {
            // module.attr
          }
          if (isCall) type = 'method';
          else type = 'property';
          if (isConstantName(word)) mods = ['readonly'];
          // module constants / functions
          if (moduleNames.has(prevWord)) {
            if (isCall) type = 'function';
            else if (!isConstantName(word)) type = 'variable';
            if (/^[A-Z][a-z]/.test(word) && !isCall) type = 'class';
          }
        } else if (CONSTANTS.has(word)) {
          prevWord = word; afterDot = false;
          continue; // keyword-colored by grammar
        } else if (word === 'self' || word === 'cls') {
          type = 'parameter';
        } else if (fn && fn.params.has(word) && !fn.globals.has(word)) {
          type = 'parameter';
        } else if (EXCEPTIONS.has(word)) {
          type = 'class'; mods = ['defaultLibrary'];
        } else if (BUILTINS.has(word) && !(fn && fn.locals && fn.locals.has(word))) {
          type = BUILTIN_CLASSES.has(word) ? 'class' : 'function';
          mods = ['defaultLibrary'];
        } else if (moduleNames.has(word)) {
          type = 'namespace';
        } else if (isConstantName(word)) {
          type = 'variable'; mods = ['readonly'];
        } else if (isCall) {
          type = /^[A-Z]/.test(word) ? 'class' : 'function';
        } else if (/^[A-Z]/.test(word)) {
          type = 'class';
        } else {
          type = 'variable';
        }
        push(li, col, word.length, type, mods);
        prevWord = word;
        continue;
      }

      // punctuation
      if (ch === '.') {
        // careful with numbers like 1.5 and ellipsis
        afterDot = !(i > 0 && /\d/.test(lineText[i - 1]) && !(prevWord && /[A-Za-z_]/.test(prevWord)));
        if (lineText[i + 1] === '.') afterDot = false;
        i++;
        continue;
      }
      afterDot = false;
      if (ch === '(' || ch === '[' || ch === '{') {
        depth++;
        i++;
        if (pendingDef && pendingDef.collecting && ch === '(' && pendingDef.parenDepth === undefined) {
          pendingDef.parenDepth = depth;
          pendingDef.expectParam = true;
        }
        prevWord = null;
        continue;
      }
      if (ch === ')' || ch === ']' || ch === '}') {
        if (pendingDef && pendingDef.collecting && ch === ')' && depth === pendingDef.parenDepth) {
          pendingDef.collecting = false;
          if (pendingDef.lambda) {
            // lambda params apply until end of statement; approximate with function scope not pushed
            stmt = null;
          } else {
            scopes.push({ kind: 'function', indent: pendingDef.indent, params: pendingDef.params, globals: new Set() });
            stmt = null;
          }
          pendingDef = null;
        }
        depth = Math.max(0, depth - 1);
        i++;
        continue;
      }
      if (ch === ',') {
        if (pendingDef && pendingDef.collecting) pendingDef.expectParam = true;
        if (stmt === 'import' || stmt === 'from-import') stmtImportSeenAs = false;
        i++;
        prevWord = null;
        continue;
      }
      if (ch === ':') {
        if (pendingDef && pendingDef.lambda && pendingDef.collecting) { pendingDef.collecting = false; lambdaScope = { kind: 'function', params: pendingDef.params, globals: new Set() }; pendingDef = null; stmt = null; }
        i++;
        continue;
      }
      if (ch === '=') {
        // default value inside params: names after '=' are not params until comma
        if (pendingDef && pendingDef.collecting && lineText[i + 1] !== '=') pendingDef.expectParam = false;
        i++;
        continue;
      }
      if (ch === '*') {
        i++;
        continue;
      }
      if (ch === ';') {
        stmt = null;
        i++;
        continue;
      }
      if (ch === '\\' ) { i++; continue; }
      // numbers
      if (/[0-9]/.test(ch)) {
        while (i < n && /[\w.]/.test(lineText[i])) i++;
        prevWord = null;
        continue;
      }
      i++;
      prevWord = null;
    }
    // line continuation with backslash keeps statement
    if (!/\\[ \t]*$/.test(lineText) && depth === 0) {
      if (stmt !== 'def-params') stmt = null;
    }
    if (pendingDef && pendingDef.lambda && !/\\[ \t]*$/.test(lineText)) { pendingDef = null; }
  }
  tokens.sort(function (a, b) { return a.line - b.line || a.col - b.col; });
  return tokens;
}

function encode(tokens) {
  const out = [];
  let prevLine = 0, prevCol = 0;
  tokens.forEach(function (t) {
    const dl = t.line - prevLine;
    const dc = dl === 0 ? t.col - prevCol : t.col;
    out.push(dl, dc, t.length, TYPE_INDEX[t.type], modBits(t.modifiers));
    prevLine = t.line;
    prevCol = t.col;
  });
  return out;
}

module.exports = { computeTokens, encode, TOKEN_TYPES, TOKEN_MODIFIERS, modBits };
