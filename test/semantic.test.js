'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const sem = require('../lib/semantic');

function toks(src) {
  const lines = src.split('\n');
  return sem.computeTokens(src).map((t) => ({ text: lines[t.line].slice(t.col, t.col + t.length), line: t.line, col: t.col, type: t.type, mods: t.modifiers.join('+') }));
}
function find(src, text, line) {
  return toks(src).filter((t) => t.text === text && (line === undefined || t.line === line));
}
function one(src, text, line) {
  const f = find(src, text, line);
  assert.strictEqual(f.length, 1, text + ' occurrences: ' + JSON.stringify(f));
  return f[0];
}

test('legend uses standard VS Code types and modifiers', () => {
  ['namespace', 'class', 'function', 'method', 'parameter', 'variable', 'property', 'decorator', 'type', 'keyword'].forEach((x) => assert.ok(sem.TOKEN_TYPES.includes(x), x));
  ['declaration', 'definition', 'defaultLibrary', 'readonly'].forEach((x) => assert.ok(sem.TOKEN_MODIFIERS.includes(x), x));
});

test('imports are namespaces', () => {
  const src = 'import math, os.path as osp\nfrom random import randint, Random\n';
  assert.strictEqual(one(src, 'math', 0).type, 'namespace');
  assert.strictEqual(one(src, 'os', 0).type, 'namespace');
  assert.strictEqual(one(src, 'path', 0).type, 'namespace');
  assert.strictEqual(one(src, 'osp', 0).type, 'namespace');
  assert.strictEqual(one(src, 'random', 1).type, 'namespace');
  assert.strictEqual(one(src, 'randint', 1).type, 'variable');
  assert.strictEqual(one(src, 'Random', 1).type, 'class');
});

test('class, def, methods, parameters, self', () => {
  const src = [
    'class Animal(object):',
    '    def __init__(self, name, age=1):',
    '        self.name = name',
    '        return age',
    'def outer(a, b):',
    '    def inner(c):',
    '        return a + b + c',
    '    return inner',
    ''
  ].join('\n');
  const cls = one(src, 'Animal', 0);
  assert.strictEqual(cls.type, 'class'); assert.strictEqual(cls.mods, 'declaration'); assert.strictEqual(cls.col, 6);
  assert.strictEqual(one(src, 'object', 0).type, 'class');
  assert.strictEqual(one(src, 'object', 0).mods, 'defaultLibrary');
  const init = one(src, '__init__', 1);
  assert.strictEqual(init.type, 'method'); assert.strictEqual(init.mods, 'declaration');
  const selfDecl = one(src, 'self', 1);
  assert.strictEqual(selfDecl.type, 'parameter'); assert.strictEqual(selfDecl.mods, 'declaration');
  assert.strictEqual(one(src, 'name', 1).type, 'parameter');
  assert.strictEqual(one(src, 'age', 1).type, 'parameter');
  assert.strictEqual(one(src, 'self', 2).type, 'parameter');
  assert.strictEqual(find(src, 'name', 2).find((x) => x.col === 13).type, 'property');
  assert.strictEqual(find(src, 'name', 2).length, 2);
  assert.strictEqual(one(src, 'age', 3).type, 'parameter');
  const outer = one(src, 'outer', 4);
  assert.strictEqual(outer.type, 'function'); assert.strictEqual(outer.mods, 'declaration');
  assert.strictEqual(one(src, 'inner', 5).type, 'function');
  // closure: outer parameters referenced inside nested function stay parameters
  assert.strictEqual(one(src, 'a', 6).type, 'parameter');
  assert.strictEqual(one(src, 'b', 6).type, 'parameter');
  assert.strictEqual(one(src, 'c', 6).type, 'parameter');
});

test('default values in parameter lists are not parameters', () => {
  const src = 'def f(a, b=len("x"), c=MAX):\n    return a\n';
  assert.strictEqual(one(src, 'a', 0).type, 'parameter');
  assert.strictEqual(one(src, 'b', 0).type, 'parameter');
  assert.strictEqual(one(src, 'len', 0).mods, 'defaultLibrary');
  assert.strictEqual(one(src, 'c', 0).type, 'parameter');
  assert.strictEqual(one(src, 'MAX', 0).mods, 'readonly');
});

test('calls, methods, properties, constants', () => {
  const src = 'PI_X = 3\nfoo(1)\nx.bar()\nx.attr\nprint Foo()\n';
  assert.strictEqual(one(src, 'PI_X').mods, 'readonly');
  assert.strictEqual(one(src, 'foo').type, 'function');
  assert.strictEqual(one(src, 'bar').type, 'method');
  assert.strictEqual(one(src, 'attr').type, 'property');
  assert.strictEqual(one(src, 'Foo').type, 'class');
});

test('Python 2.7 builtins and exceptions', () => {
  const src = 'a = raw_input("x")\nfor i in xrange(3):\n    pass\ns = unicode(a)\nl = long(1)\nb = basestring\nv = ValueError\nt = TypeError\n';
  for (const name of ['raw_input', 'xrange']) {
    const t = one(src, name);
    assert.strictEqual(t.type, 'function', name); assert.strictEqual(t.mods, 'defaultLibrary', name);
  }
  for (const name of ['unicode', 'long', 'basestring']) {
    const t = one(src, name);
    assert.strictEqual(t.type, 'class', name); assert.strictEqual(t.mods, 'defaultLibrary', name);
  }
  for (const name of ['ValueError', 'TypeError']) {
    const t = one(src, name);
    assert.strictEqual(t.type, 'class', name); assert.strictEqual(t.mods, 'defaultLibrary', name);
  }
});

test('decorators', () => {
  const src = '@staticmethod\ndef f():\n    pass\n';
  assert.strictEqual(one(src, 'staticmethod').type, 'decorator');
  assert.strictEqual(one(src, 'f').type, 'function');
});

test('strings and comments (including Greek) are never tokenized', () => {
  const src = [
    '# -*- coding: utf-8 -*-',
    '# raw_input xrange ValueError σου σχόλιο',
    'print "γεια σου raw_input len"',
    "s = 'xrange class def'",
    'tri = """',
    'def hidden(a):',
    '    return xrange',
    '"""',
    'u = u"Ελληνικά"',
    'r = r"raw"',
    'name = raw_input("Δώσε όνομα: ")  # input',
    ''
  ].join('\n');
  const ts = toks(src);
  const bad = ts.filter((t) => [1, 2, 5, 6].includes(t.line) || (t.line === 3 && t.col > 4));
  assert.deepStrictEqual(bad, [], JSON.stringify(bad));
  assert.deepStrictEqual(ts.filter((t) => t.line === 8).map((t) => t.col), [0], 'u prefix of u"..." is not a token');
  assert.deepStrictEqual(ts.filter((t) => t.line === 9).map((t) => t.col), [0], 'r prefix is not a token');
  const ri = ts.filter((t) => t.text === 'raw_input');
  assert.strictEqual(ri.length, 1);
  assert.strictEqual(ri[0].line, 10);
  assert.strictEqual(ri[0].col, 7);
});

test('positions are UTF-16 columns and tokens never overlap', () => {
  const src = 'όνομα = 1\nx = raw_input("γεια")\n';
  const ts = sem.computeTokens(src);
  for (let i = 1; i < ts.length; i++) {
    const p = ts[i - 1], c = ts[i];
    assert.ok(c.line > p.line || c.col >= p.col + p.length, 'overlap');
  }
  const enc = sem.encode(ts);
  assert.strictEqual(enc.length, ts.length * 5);
});

test('school test file: builtins highlighted, Greek strings untouched', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'test_all_py27_problems.py'), 'utf8');
  const ts = toks(src);
  assert.ok(ts.some((t) => t.text === 'raw_input' && t.mods === 'defaultLibrary'));
  assert.ok(ts.some((t) => t.text === 'xrange' && t.mods === 'defaultLibrary'));
  assert.ok(ts.some((t) => t.text === 'sys' && t.type === 'namespace'));
  assert.ok(ts.some((t) => t.text === 'ValueError' && t.type === 'class'));
  // line 7 (index 6): x = input("γεια τι κανεις ")
  const line7 = ts.filter((t) => t.line === 6).map((t) => t.text);
  assert.deepStrictEqual(line7, ['x', 'input']);
});
