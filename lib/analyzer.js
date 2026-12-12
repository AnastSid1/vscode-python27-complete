'use strict';
/*
 * Built-in Python 2.7 static analyzer for the "Python 2.7 Complete" extension.
 * Pure JavaScript, no dependencies, no VS Code API -> can be unit tested with plain node.
 * It always runs (even when no Python 2.7 interpreter has been found yet) and catches the classic
 * school problems: missing UTF-8 header, input() vs raw_input(), print(a, b) tuple trap, mixed tabs/spaces,
 * integer division, Greek identifiers and Python 3 only syntax.
 */

const SOURCE = 'Python 2.7';

const CODE = {
  NOENC: 'PY27-NOENC',
  ENCMISMATCH: 'PY27-ENCMISMATCH',
  INPUT: 'PY27-INPUT',
  PRINT_TUPLE: 'PY27-PRINT-TUPLE',
  PRINT_KWARG: 'PY27-PRINT-KWARG',
  TABS: 'PY27-TABS',
  DIV: 'PY27-INTDIV',
  FSTRING: 'PY27-FSTRING',
  PY3: 'PY27-PY3-SYNTAX',
  NONASCII_IDENT: 'PY27-NONASCII-IDENT',
  BYTESTR: 'PY27-BYTESTR',
  SHADOW: 'PY27-SHADOW'
};

const CODING_RE = /^[ \t\f]*#.*?coding[:=][ \t]*([-\w.]+)/;
const BLANK_OR_COMMENT_RE = /^[ \t\f]*(?:#.*)?$/;
const UTF8_NAMES = /^(utf-?8|utf8|u8|utf-8-sig|utf_8|utf_8_sig|cp65001)$/i;
const NARROW_NAMES = /^(ascii|us-ascii|latin-?1|iso-?8859-?1|iso8859-1|latin_1|cp1252|windows-1252|cp437|cp850)$/i;

const STDLIB_SHADOW = ['random', 'math', 'string', 'time', 'os', 'sys', 'csv', 'json', 'turtle', 're', 'copy',
  'socket', 'sqlite3', 'datetime', 'collections', 'itertools', 'test', 'types', 'email', 'logging', 'threading',
  'Tkinter', 'unittest', 'pickle', 'decimal', 'fractions', 'array', 'code', 'calendar', 'cmd', 'io', 'select',
  'signal', 'struct', 'tempfile', 'this', 'token', 'tokenize', 'xml', 'zipfile'];

/** Split into lines the way editors do. */
function splitLines(text) {
  return text.split('\n');
}

/**
 * Lexer: blanks out comments and string contents (keeps quotes and line breaks, same length as input),
 * and records every string literal.
 */
function lex(text) {
  const n = text.length;
  const out = text.split('');
  const strings = [];
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === '#') {
      let j = i;
      while (j < n && text[j] !== '\n' && text[j] !== '\r') { out[j] = ' '; j++; }
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      let ps = i;
      while (ps > 0 && i - ps < 2 && /[A-Za-z]/.test(text[ps - 1])) ps--;
      let prefix = text.slice(ps, i);
      if (!(/^(r|u|b|f|br|rb|ur|rf|fr)$/i.test(prefix)) || (ps > 0 && /\w/.test(text[ps - 1]))) {
        prefix = '';
        ps = i;
      }
      const triple = text.startsWith(c + c + c, i);
      const delim = triple ? 3 : 1;
      let j = i + delim;
      let terminated = false;
      while (j < n) {
        const d = text[j];
        if (d === '\\') {
          if (text[j + 1] === '\r' && text[j + 2] === '\n') j += 3; else j += 2;
          continue;
        }
        if (triple) {
          if (d === c && text.startsWith(c + c + c, j)) { j += 3; terminated = true; break; }
        } else {
          if (d === c) { j += 1; terminated = true; break; }
          if (d === '\n' || d === '\r') break;
        }
        j++;
      }
      if (j > n) j = n;
      const contentEnd = terminated ? j - delim : j;
      for (let k = i + delim; k < contentEnd; k++) {
        if (text[k] !== '\n' && text[k] !== '\r') out[k] = ' ';
      }
      strings.push({ start: i, prefixStart: ps, prefix: prefix.toLowerCase(), end: j, triple: triple,
        contentStart: i + delim, contentEnd: contentEnd, terminated: terminated });
      i = j;
      continue;
    }
    i++;
  }
  return { masked: out.join(''), strings: strings };
}

function makeLineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return function pos(offset) {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
    }
    return { line: lo, col: offset - starts[lo] };
  };
}

function findCookie(lines) {
  for (let i = 0; i < Math.min(2, lines.length); i++) {
    const m = CODING_RE.exec(lines[i].replace(/\r$/, ''));
    if (m) return { line: i, name: m[1] };
    if (i === 0 && !BLANK_OR_COMMENT_RE.test(lines[0].replace(/\r$/, ''))) break;
  }
  return null;
}

function firstNonAscii(text) {
  const start = text.charCodeAt(0) === 0xFEFF ? 1 : 0;
  const re = /[^\x00-\x7F]/g;
  re.lastIndex = start;
  const m = re.exec(text);
  return m ? m.index : -1;
}

function hasCodingCookie(text) { return findCookie(splitLines(text)) !== null || text.charCodeAt(0) === 0xFEFF; }

function needsUtf8Header(text) { return firstNonAscii(text) >= 0 && !hasCodingCookie(text); }

/** Which __future__ features are imported. */
function futureFeatures(masked) {
  const features = new Set();
  const re = /^[ \t]*from[ \t]+__future__[ \t]+import[ \t]*(\([^)]*\)|[^\n]*)/gm;
  let m;
  while ((m = re.exec(masked)) !== null) {
    m[1].replace(/[()\\]/g, ' ').split(',').forEach(function (part) {
      const name = part.trim().split(/\s+/)[0];
      if (name) features.add(name);
    });
  }
  return features;
}

function isBlankMasked(line) { return /^[ \t\f\r]*$/.test(line); }

/** Where "from __future__ import x" has to be inserted (0 based line). */
function futureInsertLine(text) {
  const lx = lex(text);
  const pos = makeLineIndex(text);
  const mlines = splitLines(lx.masked);
  const total = mlines.length;
  let first = 0;
  while (first < total && isBlankMasked(mlines[first])) first++;
  if (first >= total) return total - 1 < 0 ? 0 : total;
  let line = first;
  let docEnd = -1;
  const firstString = lx.strings.find(function (s) {
    const p = pos(s.prefixStart);
    return p.line === first && /^[ \t]*$/.test(mlines[first].slice(0, p.col));
  });
  if (firstString) {
    docEnd = pos(Math.max(firstString.start, firstString.end - 1)).line;
    line = docEnd + 1;
  }
  let lastFuture = -1;
  let l = docEnd >= 0 ? docEnd + 1 : first;
  while (l < total) {
    const ml = mlines[l];
    if (isBlankMasked(ml)) { l++; continue; }
    if (/^[ \t]*from[ \t]+__future__[ \t]+import\b/.test(ml)) {
      let end = l;
      let depth = (ml.match(/\(/g) || []).length - (ml.match(/\)/g) || []).length;
      while ((depth > 0 || /\\[ \t\r]*$/.test(mlines[end])) && end + 1 < total) {
        end++;
        depth += (mlines[end].match(/\(/g) || []).length - (mlines[end].match(/\)/g) || []).length;
      }
      lastFuture = end;
      l = end + 1;
      continue;
    }
    break;
  }
  if (lastFuture >= 0) return lastFuture + 1;
  return docEnd >= 0 ? docEnd + 1 : first;
}

function analyze(text, options) {
  options = options || {};
  const ignore = new Set(options.ignore || []);
  const diags = [];
  const lines = splitLines(text);
  const lx = lex(text);
  const masked = lx.masked;
  const mlines = splitLines(masked);
  const pos = makeLineIndex(text);
  const features = futureFeatures(masked);
  const unicodeLiterals = features.has('unicode_literals');

  function add(startOffset, endOffset, severity, code, message) {
    if (ignore.has(code)) return;
    const a = pos(startOffset);
    const b = pos(Math.max(startOffset, endOffset));
    diags.push({ line: a.line, col: a.col, endLine: b.line, endCol: b.col, severity: severity, code: code, message: message });
  }
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  function addLine(line, c1, c2, severity, code, message) {
    add(starts[line] + c1, starts[line] + c2, severity, code, message);
  }

  // ---- 1. coding cookie ----------------------------------------------------------------
  const cookie = findCookie(lines);
  const bom = text.charCodeAt(0) === 0xFEFF;
  const nonAscii = firstNonAscii(text);
  if (nonAscii >= 0 && !cookie && !bom) {
    const cp = text.codePointAt(nonAscii);
    add(nonAscii, nonAscii + (cp > 0xFFFF ? 2 : 1), 'error', CODE.NOENC,
      'Non-ASCII characters (e.g. Greek) require \u0060# -*- coding: utf-8 -*-\u0060 on line 1 or 2 in Python 2.7.');
  } else if (nonAscii >= 0 && cookie && NARROW_NAMES.test(cookie.name)) {
    addLine(cookie.line, 0, lines[cookie.line].replace(/\r$/, '').length, 'warning', CODE.ENCMISMATCH,
      'The file declares the encoding "' + cookie.name + '" but contains Greek/non-ASCII text. VS Code saves files as UTF-8, so change it to \u0060# -*- coding: utf-8 -*-\u0060.');
  }

  // ---- 2. input() ----------------------------------------------------------------------
  const definesInput = /(^|\n)[ \t]*def[ \t]+input\b|(^|\n)[ \t]*input[ \t]*=[^=]|import[^\n]*\binput\b/.test(masked);
  if (!definesInput && options && options.warnOnInput === true) {
    const re = /(?<![\w.])input[ \t]*\(/g;
    let m;
    while ((m = re.exec(masked)) !== null) {
      add(m.index, m.index + 5, 'warning', CODE.INPUT,
        'In Python 2.7, \u0060input()\u0060 evaluates what the user types as Python code and crashes on plain text or Greek. Use \u0060raw_input()\u0060 for strings.');
    }
  }

  // ---- 3. print(...) ---------------------------------------------------------------------
  const printFunction = features.has('print_function');
  if (!printFunction) {
    const re = /(?:^|[\n;:])[ \t]*(print)[ \t]*\(/g;
    let m;
    while ((m = re.exec(masked)) !== null) {
      const printStart = m.index + m[0].indexOf('print');
      const open = m.index + m[0].length - 1;
      let depth = 0, commas = 0, kwarg = false, close = -1, atArgStart = true;
      for (let i = open; i < masked.length; i++) {
        const ch = masked[i];
        if (ch === '(' || ch === '[' || ch === '{') {
          depth++;
          if (depth === 1) atArgStart = true;
          continue;
        }
        if (ch === ')' || ch === ']' || ch === '}') {
          depth--;
          if (depth === 0) { close = i; break; }
          continue;
        }
        if (depth === 1) {
          if (ch === ',') {
            const rest = masked.slice(i + 1);
            if (!/^\s*\)/.test(rest)) commas++;
            atArgStart = true;
            continue;
          }
          if (atArgStart && /[A-Za-z_]/.test(ch)) {
            const kw = /^(end|sep|file|flush)[ \t\r\n]*=(?!=)/.exec(masked.slice(i, i + 40));
            if (kw) kwarg = true;
            atArgStart = false;
          } else if (!/\s/.test(ch)) {
            atArgStart = false;
          }
        }
      }
      if (close < 0) continue;
      const afterLine = /^[ \t]*(?:;|\r?\n|$)/.test(masked.slice(close + 1, close + 200));
      if (!afterLine) continue;
      if (kwarg) {
        add(printStart, close + 1, 'error', CODE.PRINT_KWARG,
          'Python 2.7 does not support \u0060print(..., end=..., sep=..., file=...)\u0060 without \u0060from __future__ import print_function\u0060 (SyntaxError). Add the import, or use \u0060print a, b\u0060 / \u0060print a,\u0060.');
      } else if (commas > 0) {
        add(printStart, close + 1, 'warning', CODE.PRINT_TUPLE,
          'In Python 2.7, \u0060print(a, b)\u0060 prints a tuple \u0060(\'a\', \'b\')\u0060. Use \u0060print a, b\u0060 or add \u0060from __future__ import print_function\u0060.');
      }
    }
  }

  // ---- 4. mixed tabs and spaces ---------------------------------------------------------
  (function () {
    const insideString = new Set();
    lx.strings.forEach(function (s) {
      const a = pos(s.start).line, b = pos(Math.max(s.start, s.end - 1)).line;
      for (let l = a + 1; l <= b; l++) insideString.add(l);
    });
    const depthAt = [];
    let depth = 0;
    for (let l = 0; l < mlines.length; l++) {
      depthAt.push(depth);
      const ml = mlines[l];
      for (let k = 0; k < ml.length; k++) {
        const ch = ml[k];
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
      }
    }
    const tabLines = [], spaceLines = [];
    for (let l = 0; l < lines.length; l++) {
      if (insideString.has(l) || depthAt[l] > 0 || isBlankMasked(mlines[l])) continue;
      if (l > 0 && /\\[ \t\r]*$/.test(mlines[l - 1])) continue;
      const lead = /^[ \t\f]*/.exec(lines[l])[0];
      if (!lead) continue;
      const hasTab = lead.indexOf('\t') >= 0, hasSpace = lead.indexOf(' ') >= 0;
      if (hasTab && hasSpace) {
        addLine(l, 0, lead.length, 'warning', CODE.TABS,
          'Mixed tabs and spaces in indentation. Python 2.7 silently treats a tab as 8 spaces, which causes hidden indentation bugs. Use 4 spaces only.');
      } else if (hasTab) tabLines.push({ l: l, len: lead.length });
      else spaceLines.push({ l: l, len: lead.length });
    }
    if (tabLines.length && spaceLines.length) {
      const minority = tabLines.length <= spaceLines.length ? tabLines : spaceLines;
      const kind = minority === tabLines ? 'tabs' : 'spaces';
      minority.forEach(function (e) {
        addLine(e.l, 0, e.len, 'warning', CODE.TABS,
          'This file indents with both tabs and spaces (this line uses ' + kind + '). Python 2.7 silently treats a tab as 8 spaces, which causes hidden indentation bugs. Use 4 spaces only.');
      });
    }
  })();

  // ---- 5. integer division -----------------------------------------------------------------
  if (!features.has('division')) {
    const message = 'In Python 2.7, dividing two integers truncates the decimal (e.g. \u00605 / 2 == 2\u0060). Use \u0060float(a) / b\u0060, \u00605.0 / 2\u0060, or \u0060from __future__ import division\u0060.';
    const seen = new Set();
    function addDiv(a, b) {
      if (seen.has(a)) return;
      seen.add(a);
      add(a, b, 'info', CODE.DIV, message);
    }
    let m;
    const lit = /(?<![\w.])(\d+)[ \t]*\/(?![\/=])[ \t]*(\d+)(?![\w.])/g;
    while ((m = lit.exec(masked)) !== null) addDiv(m.index, m.index + m[0].length);
    const lenLeft = /(?<![\w.])len[ \t]*\([^()\n]*\)[ \t]*\/(?![\/=])[ \t]*/g;
    while ((m = lenLeft.exec(masked)) !== null) {
      const rest = masked.slice(m.index + m[0].length, m.index + m[0].length + 20);
      if (/^(\d+\.\d*|\.\d+|\d+[eE]|float[ \t]*\()/.test(rest)) continue;
      addDiv(m.index, m.index + m[0].length - 1);
    }
    const lenRight = /\/(?![\/=])[ \t]*len[ \t]*\([^()\n]*\)/g;
    while ((m = lenRight.exec(masked)) !== null) {
      const before = masked.slice(Math.max(0, m.index - 30), m.index);
      if (/float[ \t]*\([^)]*\)[ \t]*$|\d\.\d*[ \t]*$/.test(before)) continue;
      addDiv(m.index, m.index + m[0].length);
    }
  }

  // ---- 6. Python 3 only syntax ---------------------------------------------------------------
  lx.strings.forEach(function (s) {
    if (s.prefix.indexOf('f') >= 0) {
      const endOnFirstLine = Math.min(s.end, text.indexOf('\n', s.start) < 0 ? s.end : text.indexOf('\n', s.start));
      add(s.prefixStart, endOnFirstLine, 'error', CODE.FSTRING,
        'f-strings are not supported in Python 2.7. Use \u0060"... {}".format(x)\u0060 or \u0060"... %s" % x\u0060 instead.');
    }
  });
  for (let l = 0; l < mlines.length; l++) {
    const ml = mlines[l];
    let m;
    if ((m = /^([ \t]*)nonlocal[ \t]+[A-Za-z_]/.exec(ml))) {
      addLine(l, m[1].length, m[1].length + 8, 'error', CODE.PY3, '\u0060nonlocal\u0060 is Python 3 only and is not supported in Python 2.7. Use a mutable object (list/dict) or a class attribute instead.');
    }
    if ((m = /^([ \t]*)async[ \t]+(def|for|with)\b/.exec(ml))) {
      addLine(l, m[1].length, m[1].length + 5, 'error', CODE.PY3, '\u0060async\u0060 is Python 3 only and is not supported in Python 2.7.');
    }
    if ((m = /(^|=|\()[ \t]*(await)[ \t]+[\w(]/.exec(ml))) {
      const c = ml.indexOf('await', m.index);
      addLine(l, c, c + 5, 'error', CODE.PY3, '\u0060await\u0060 is Python 3 only and is not supported in Python 2.7.');
    }
    if ((m = /\byield[ \t]+from\b/.exec(ml))) {
      addLine(l, m.index, m.index + m[0].length, 'error', CODE.PY3, '\u0060yield from\u0060 is Python 3 only and is not supported in Python 2.7. Use a \u0060for\u0060 loop with \u0060yield\u0060.');
    }
    if ((m = /^([ \t]*)raise\b[^\n]*[ \t)]from[ \t]+\S/.exec(ml))) {
      const c = ml.search(/[ \t)]from[ \t]/) + 1;
      addLine(l, c, c + 4, 'error', CODE.PY3, '\u0060raise ... from ...\u0060 is Python 3 only and is not supported in Python 2.7.');
    }
    if ((m = /:=/.exec(ml)) && !/^[ \t]*(lambda|else|[\w]+[ \t]*\[)/.test(ml)) {
      addLine(l, m.index, m.index + 2, 'error', CODE.PY3, 'The walrus operator \u0060:=\u0060 is Python 3.8+ only and is not supported in Python 2.7.');
    }
    if ((m = /\)[ \t]*->/.exec(ml)) && /^[ \t]*def\b/.test(ml)) {
      const c = ml.indexOf('->');
      addLine(l, c, c + 2, 'error', CODE.PY3, 'Return type annotations (\u0060->\u0060) are Python 3 only and are not supported in Python 2.7.');
    }
    if ((m = /^([ \t]*)def[ \t]+\w+[ \t]*\((.*)\)[ \t]*(?:->[^\n]*)?:?[ \t]*$/.exec(ml))) {
      const inner = m[2];
      const innerStart = ml.indexOf('(', m[1].length) + 1;
      let depth = 0, tokStart = 0;
      const parts = [];
      for (let k = 0; k <= inner.length; k++) {
        const ch = inner[k];
        if (k === inner.length || (ch === ',' && depth === 0)) { parts.push({ s: tokStart, text: inner.slice(tokStart, k) }); tokStart = k + 1; continue; }
        if ('([{'.indexOf(ch) >= 0) depth++;
        else if (')]}'.indexOf(ch) >= 0) depth--;
      }
      parts.forEach(function (p) {
        if (/^[ \t]*\*[ \t]*$/.test(p.text)) {
          const c = innerStart + p.s + p.text.indexOf('*');
          addLine(l, c, c + 1, 'error', CODE.PY3, 'Keyword-only arguments (a bare \u0060*\u0060) are Python 3 only and are not supported in Python 2.7.');
        } else if (/^[ \t]*\*{0,2}[A-Za-z_]\w*[ \t]*:/.test(p.text)) {
          const c = innerStart + p.s + p.text.indexOf(':');
          addLine(l, c, c + 1, 'error', CODE.PY3, 'Type annotations are Python 3 only and are not supported in Python 2.7. Remove the \u0060: type\u0060 part.');
        }
      });
    }
    if ((m = /^([ \t]*)([A-Za-z_]\w*)[ \t]*:[ \t]*[A-Za-z_][\w.\[\], ]*[ \t]*=(?!=)/.exec(ml))) {
      const kw = ['else', 'try', 'finally', 'lambda', 'except', 'elif', 'if', 'while', 'for', 'with', 'class', 'def', 'print', 'exec'];
      if (kw.indexOf(m[2]) < 0 && !/^[ \t]*[A-Za-z_]\w*[ \t]*:[ \t]*(pass|break|continue|return|raise|print|exec|del|import|from|yield|assert|global)\b/.test(ml)) {
        const c = ml.indexOf(':', m[1].length);
        addLine(l, c, c + 1, 'error', CODE.PY3, 'Variable annotations (\u0060x: int = 5\u0060) are Python 3 only and are not supported in Python 2.7.');
      }
    }
  }

  // ---- 7. Greek (non-ASCII) identifiers ---------------------------------------------------
  {
    const re = /[\w\u0080-\uFFFF]*[\u0080-\uFFFF][\w\u0080-\uFFFF]*/g;
    let m;
    while ((m = re.exec(masked)) !== null) {
      if (m.index === 0 && m[0].charCodeAt(0) === 0xFEFF && m[0].length === 1) continue;
      add(m.index, m.index + m[0].length, 'error', CODE.NONASCII_IDENT,
        'Python 2.7 names (variables, functions) must use ASCII letters only. "' + m[0] + '" is only allowed in Python 3. Greek text is fine inside quotes and comments, e.g. onoma = "Γιώργος".');
    }
  }

  // ---- 8. Greek byte strings: len(), .upper() ... -----------------------------------------
  if (!unicodeLiterals) {
    lx.strings.forEach(function (s) {
      if (s.prefix.indexOf('u') >= 0 || s.prefix.indexOf('b') >= 0 || s.prefix.indexOf('f') >= 0) return;
      const content = text.slice(s.contentStart, s.contentEnd);
      if (!/[^\x00-\x7F]/.test(content)) return;
      const lineEnd = masked.indexOf('\n', s.end) < 0 ? masked.length : masked.indexOf('\n', s.end);
      const after = masked.slice(s.end, lineEnd);
      const ls = starts[pos(s.start).line];
      const before = masked.slice(ls, s.start);
      const isMethod = /^[ \t]*\.(upper|lower|title|capitalize|swapcase|center|ljust|rjust|isalpha|isupper|islower|istitle)[ \t]*\(/.test(after);
      const isIndex = /^[ \t]*\[/.test(after);
      const isLen = /\blen[ \t]*\([ \t]*$/.test(before) && /^[ \t]*\)/.test(after);
      if (isMethod || isIndex || isLen) {
        add(s.prefixStart, s.end, 'info', CODE.BYTESTR,
          'In Python 2.7 a plain "..." string is bytes: each Greek letter counts as 2 characters (len, indexing, upper/lower give wrong results). Use a unicode string u"..." (and print it with .encode("utf-8") if needed).');
      }
    });
  }

  // ---- 9. file name shadows a standard module -------------------------------------------------
  if (options.fileName) {
    const base = options.fileName.split(/[\\/]/).pop().replace(/\.py$/i, '');
    if (/\.py$/i.test(options.fileName) && STDLIB_SHADOW.indexOf(base) >= 0) {
      addLine(0, 0, Math.max(1, (lines[0] || '').replace(/\r$/, '').length), 'warning', CODE.SHADOW,
        'This file is called "' + base + '.py", which hides Python\'s own "' + base + '" module (' + 'import ' + base + ' will import this file). Rename the file.');
    }
  }

  diags.sort(function (a, b) { return a.line - b.line || a.col - b.col; });
  return diags;
}

module.exports = { analyze, CODE, SOURCE, lex, futureInsertLine, needsUtf8Header, hasCodingCookie, firstNonAscii, futureFeatures, findCookie };
