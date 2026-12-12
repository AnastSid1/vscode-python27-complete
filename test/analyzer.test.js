'use strict';
const test = require('node:test');
const assert = require('node:assert');
const a = require('../lib/analyzer');

const codes = (text, opts) => a.analyze(text, opts).map((d) => d.code);
const find = (text, code, opts) => a.analyze(text, opts).filter((d) => d.code === code);

test('Greek without coding header -> error at the first Greek character', () => {
  const ds = find('print "γεια σου"\n', 'PY27-NOENC');
  assert.strictEqual(ds.length, 1);
  assert.strictEqual(ds[0].severity, 'error');
  assert.strictEqual(ds[0].line, 0);
  assert.strictEqual(ds[0].col, 7);
  assert.match(ds[0].message, /# -\*- coding: utf-8 -\*-/);
});

test('Greek in a comment also needs the header; header on line 1, 2 (after shebang) is accepted', () => {
  assert.ok(codes('# γεια\nx = 1\n').includes('PY27-NOENC'));
  assert.ok(!codes('# -*- coding: utf-8 -*-\nprint "γεια"\n').includes('PY27-NOENC'));
  assert.ok(!codes('#!/usr/bin/python\n# -*- coding: utf-8 -*-\nprint "γεια"\n').includes('PY27-NOENC'));
  assert.ok(!codes('# vim: set fileencoding=utf-8 :\nprint "γεια"\n').includes('PY27-NOENC'));
  // a cookie on line 3 does NOT count in Python 2.7
  assert.ok(codes('x = 1\ny = 2\n# -*- coding: utf-8 -*-\nprint "γεια"\n').includes('PY27-NOENC'));
  // cookie on line 2 does not count when line 1 is code
  assert.ok(codes('import os\n# -*- coding: utf-8 -*-\nprint "γεια"\n').includes('PY27-NOENC'));
  assert.ok(!codes('\uFEFFprint "γεια"\n').includes('PY27-NOENC'), 'BOM counts as utf-8 declaration');
});

test('ASCII-only file never needs a header', () => {
  assert.deepStrictEqual(codes('print "hello"\n'), []);
  assert.strictEqual(a.needsUtf8Header('print "hello"\n'), false);
  assert.strictEqual(a.needsUtf8Header('print "γεια"\n'), true);
  assert.strictEqual(a.needsUtf8Header('# -*- coding: utf-8 -*-\nprint "γεια"\n'), false);
});

test('declared ascii/latin-1 with Greek text warns', () => {
  assert.ok(codes('# -*- coding: latin-1 -*-\nprint "γεια"\n').includes('PY27-ENCMISMATCH'));
});

test('input("γεια τι κανεις") warns to use raw_input', () => {
  assert.strictEqual(find('# -*- coding: utf-8 -*-\nx = input("γεια τι κανεις")\n', 'PY27-INPUT').length, 0);
  const ds = a.analyze('# -*- coding: utf-8 -*-\nx = input("γεια τι κανεις")\n', { warnOnInput: true }).filter((d) => d.code === 'PY27-INPUT');
  assert.strictEqual(ds.length, 1);
  assert.strictEqual(ds[0].severity, 'warning');
  assert.strictEqual(ds[0].line, 1);
  assert.strictEqual(ds[0].col, 4);
  assert.strictEqual(ds[0].endCol, 9);
  assert.match(ds[0].message, /raw_input/);
});

test('raw_input, my_input( and "input(" inside strings/comments are not flagged', () => {
  assert.deepStrictEqual(codes('x = raw_input("a")\ny = my_input(1)\nz = obj.input(2)\ns = "input(1)"  # input(3)\n'), []);
  assert.deepStrictEqual(codes('def input(x):\n    return x\ninput(3)\n'), []);
});

test('print "hello" statement is fine', () => {
  assert.deepStrictEqual(codes('print "hello"\nprint "a", "b"\nprint\nprint >>f, "x"\n'), []);
});

test('print(1, 2) tuple trap (without print_function)', () => {
  const ds = find('print(1, 2)\n', 'PY27-PRINT-TUPLE');
  assert.strictEqual(ds.length, 1);
  assert.strictEqual(ds[0].severity, 'warning');
  assert.strictEqual(ds[0].endCol, 11);
  assert.match(ds[0].message, /tuple/);
  assert.ok(find('if x: print("a", "b")\n', 'PY27-PRINT-TUPLE').length === 1);
  assert.ok(find('print("a",\n      "b")\n', 'PY27-PRINT-TUPLE').length === 1, 'multi-line print');
});

test('print("single") and print("a" % (1, 2)) and print((1, 2)) are not flagged', () => {
  assert.deepStrictEqual(codes('print("hello")\nprint("a %s %s" % (1, 2))\nprint((1, 2))\nprint("a",)\nprint(f(1, 2))\n'), []);
});

test('print(1, 2) is fine with print_function', () => {
  assert.deepStrictEqual(codes('from __future__ import print_function\nprint(1, 2)\nprint("a", end="")\n'), []);
  assert.deepStrictEqual(codes('from __future__ import (division, print_function)\nprint(1, 2)\n'), []);
});

test('print(..., end="") without print_function is an error', () => {
  const ds = find('print("a", end="")\n', 'PY27-PRINT-KWARG');
  assert.strictEqual(ds.length, 1);
  assert.strictEqual(ds[0].severity, 'error');
});

test('mixed tabs and spaces', () => {
  const ds = find('if x:\n    a = 1\n\tb = 2\n', 'PY27-TABS');
  assert.ok(ds.length >= 1);
  assert.strictEqual(ds[0].severity, 'warning');
  const mixed = find('if x:\n    \ta = 1\n', 'PY27-TABS');
  assert.strictEqual(mixed.length, 1);
  assert.strictEqual(mixed[0].line, 1);
  assert.deepStrictEqual(codes('if x:\n    a = 1\n    b = 2\n'), []);
  assert.deepStrictEqual(codes('if x:\n\ta = 1\n\tb = 2\n'), []);
  assert.deepStrictEqual(codes('x = [1,\n\t2]\ns = """\n\tfoo\n    bar\n"""\n'), [], 'continuation lines and strings are ignored');
});

test('integer division 5 / 2', () => {
  const ds = find('print 5 / 2\n', 'PY27-INTDIV');
  assert.strictEqual(ds.length, 1);
  assert.strictEqual(ds[0].severity, 'info');
  assert.match(ds[0].message, /5 \/ 2 == 2/);
  assert.deepStrictEqual(codes('x = 5.0 / 2\ny = 5 / 2.0\nz = 5 // 2\nw = a / b\nv = "5 / 2"\n# 5 / 2\n'), []);
  assert.deepStrictEqual(codes('from __future__ import division\nx = 5 / 2\n'), []);
  assert.strictEqual(find('avg = total / len(items)\n', 'PY27-INTDIV').length, 1);
  assert.strictEqual(find('avg = len(items) / 2\n', 'PY27-INTDIV').length, 1);
  assert.strictEqual(find('avg = len(items) / 2.0\n', 'PY27-INTDIV').length, 0);
});

test('f-strings are flagged', () => {
  const ds = find('name = "a"\nprint f"hi {name}"\nx = F"{1}"\ny = rf"{1}"\n', 'PY27-FSTRING');
  assert.strictEqual(ds.length, 3);
  assert.strictEqual(ds[0].severity, 'error');
  assert.strictEqual(ds[0].line, 1);
  assert.strictEqual(ds[0].col, 6);
  assert.deepStrictEqual(codes('x = "f" + "{}".format(1)\nu = u"x"\nb = br"x"\n'), []);
});

test('other Python 3-only syntax', () => {
  assert.strictEqual(find('def f():\n    nonlocal x\n', 'PY27-PY3-SYNTAX').length, 1);
  assert.strictEqual(find('async def f():\n    pass\n', 'PY27-PY3-SYNTAX').length, 1);
  assert.strictEqual(find('def f():\n    yield from g()\n', 'PY27-PY3-SYNTAX').length, 1);
  assert.strictEqual(find('def f(a: int, b) -> str:\n    pass\n', 'PY27-PY3-SYNTAX').length, 2);
  assert.strictEqual(find('def f(a, *, b):\n    pass\n', 'PY27-PY3-SYNTAX').length, 1);
  assert.strictEqual(find('x: int = 5\n', 'PY27-PY3-SYNTAX').length, 1);
  assert.strictEqual(find('raise ValueError("x") from e\n', 'PY27-PY3-SYNTAX').length, 1);
  assert.deepStrictEqual(codes('def f(a, b=1, *args, **kw):\n    pass\nd = {1: 2}\nl = x[1:2]\nif a:\n    pass\nelse: pass\nlambda: 1\n'), []);
});

test('Greek variable names are Python 3 only', () => {
  const ds = find('# -*- coding: utf-8 -*-\nόνομα = "Γιώργος"\n', 'PY27-NONASCII-IDENT');
  assert.strictEqual(ds.length, 1);
  assert.strictEqual(ds[0].line, 1);
  assert.strictEqual(ds[0].severity, 'error');
  assert.deepStrictEqual(codes('# -*- coding: utf-8 -*-\nonoma = "Γιώργος"  # σχόλιο\n'), []);
});

test('Greek byte strings with len()/upper()', () => {
  const src = '# -*- coding: utf-8 -*-\nprint len("γεια")\nprint "γεια".upper()\nprint u"γεια".upper()\n';
  const ds = find(src, 'PY27-BYTESTR');
  assert.strictEqual(ds.length, 2);
  assert.strictEqual(find('from __future__ import unicode_literals\nprint len("γεια")\n', 'PY27-BYTESTR').length, 0);
});

test('file names that shadow stdlib modules', () => {
  assert.strictEqual(find('x = 1\n', 'PY27-SHADOW', { fileName: '/home/u/random.py' }).length, 1);
  assert.strictEqual(find('x = 1\n', 'PY27-SHADOW', { fileName: 'C:\\school\\ask1.py' }).length, 0);
});

test('ignore option hides codes', () => {
  assert.deepStrictEqual(codes('x = input("a")\n', { ignore: ['PY27-INPUT'] }), []);
});

test('the classic Python 2 school program has no false positives', () => {
  const src = [
    '# -*- coding: utf-8 -*-',
    'import math, random',
    'name = raw_input("Δώσε όνομα: ")',
    'print "Γεια σου", name',
    'for i in xrange(3):',
    '    print i,',
    'if 1 <> 2:',
    '    print "ok"',
    'try:',
    '    n = int(raw_input("n: "))',
    'except ValueError, e:',
    '    print "λάθος", e',
    'x = 7 // 2 + 3.0 / 2',
    'def f(a, b=2):',
    '    return a ** b',
    'class A(object):',
    '    pass',
    ''
  ].join('\n');
  assert.deepStrictEqual(codes(src), []);
});

test('futureInsertLine places the import after header/docstring/other future imports', () => {
  assert.strictEqual(a.futureInsertLine('import os\n'), 0);
  assert.strictEqual(a.futureInsertLine('# c\n\nimport os\n'), 2);
  assert.strictEqual(a.futureInsertLine('#!/usr/bin/python\n# -*- coding: utf-8 -*-\n"""doc\nmore"""\nimport os\n'), 4);
  assert.strictEqual(a.futureInsertLine('"""doc"""\nfrom __future__ import division\nimport os\n'), 2);
  assert.strictEqual(a.futureInsertLine('from __future__ import (division,\n    print_function)\nimport os\n'), 2);
});

test('CRLF files work', () => {
  const ds = a.analyze('x = input("a")\r\nprint(1, 2)\r\n');
  assert.deepStrictEqual(ds.map((d) => d.code), ['PY27-PRINT-TUPLE']);
  const ds2 = a.analyze('x = input("a")\r\nprint(1, 2)\r\n', { warnOnInput: true });
  assert.deepStrictEqual(ds2.map((d) => d.code), ['PY27-INPUT', 'PY27-PRINT-TUPLE']);
});
