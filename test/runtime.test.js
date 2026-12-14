'use strict';
/* Live tests against a real Python 2.7 (set PY27=/path/to/python2.7, or python2.7/python2 on PATH). */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const interp = require('../lib/interpreter');
const analyzer = require('../lib/analyzer');

const root = path.join(__dirname, '..');
const RUNNER = path.join(root, 'helpers', 'py27_runner.py');
const CHECK = path.join(root, 'helpers', 'py27_check.py');
let py = null;

test.before(async () => {
  if (process.env.PY27) { const r = await interp.probe(process.env.PY27, []); if (r.ok) py = r; }
  if (!py) { const all = await interp.detectAll(); py = all[0] || null; }
  if (py) console.log('# using ' + interp.display(py) + ' (Python ' + py.version + ')');
});

function tmp(name, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'py27-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, content, 'utf8');
  return file;
}
function run(opts, args) {
  return cp.spawnSync(py.cmd, py.args.concat(args), { encoding: 'utf8', input: opts.stdin || '', env: Object.assign({}, process.env, opts.env || {}) });
}
function runner(file, stdin, flags, env) {
  return run({ stdin: stdin, env: env }, [RUNNER].concat(flags || [], [file]));
}
function check(text) {
  const r = cp.spawnSync(py.cmd, py.args.concat([CHECK, '--filename', 'x.py']), { input: Buffer.from(text, 'utf8') });
  return JSON.parse(r.stdout.toString('utf8'));
}

test('helpers are valid Python 2.7 syntax (compile with a real Python 2.7)', (t) => {
  if (!py) return t.skip('no Python 2.7 available');
  [RUNNER, CHECK].forEach((f) => {
    const r = run({}, ['-c', 'import sys; compile(open(sys.argv[1], "rb").read(), sys.argv[1], "exec")', f]);
    assert.strictEqual(r.status, 0, f + ': ' + r.stderr);
  });
});

test('helpers contain no Python 3 only syntax (static scan with the built-in analyzer)', () => {
  [RUNNER, CHECK].forEach((f) => {
    const text = fs.readFileSync(f, 'utf8');
    const ds = analyzer.analyze(text).filter((d) => d.severity === 'error' && d.code !== 'PY27-NONASCII-IDENT');
    assert.deepStrictEqual(ds, [], f);
  });
});

test('checker: valid Python 2 code (print statement, <>, except X, e, backticks, exec) passes', (t) => {
  if (!py) return t.skip();
  const r = check('# -*- coding: utf-8 -*-\nprint "γεια"\nif 1 <> 2: print "x"\ntry:\n    pass\nexcept ValueError, e:\n    pass\nx = `1`\nexec "y = 1"\nprint >>sys.stderr, "a"\nz = 0777 + 10L\n');
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(r.diagnostics, []);
});

test('checker: Greek without header is parsed (line numbers exact), header problem is left to the analyzer', (t) => {
  if (!py) return t.skip();
  const r = check('print "γεια σου"\nx = 5\ndef f(:\n');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.diagnostics.length, 1);
  assert.strictEqual(r.diagnostics[0].line, 3);
  assert.strictEqual(r.diagnostics[0].kind, 'SyntaxError');
});

test('checker: exact line of syntax errors, Python 3 syntax rejected', (t) => {
  if (!py) return t.skip();
  let r = check('x = 1\nprint(1, end="")\n');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.diagnostics[0].line, 2);
  r = check('name = f"hi"\n');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.diagnostics[0].line, 1);
  r = check('def f():\n    nonlocal x\n');
  assert.strictEqual(r.ok, false);
  r = check('x = (1,\n');
  assert.strictEqual(r.ok, false);
  r = check('if x:\npass\n');
  assert.strictEqual(r.diagnostics[0].kind, 'IndentationError');
  assert.strictEqual(r.diagnostics[0].line, 2);
  r = check('if x:\n        a = 1\n\tb = 2\n');
  assert.strictEqual(r.ok, true, 'tab = 8 spaces is accepted by Python 2.7');
  r = check('return 1\n');
  assert.strictEqual(r.diagnostics[0].message, "'return' outside function");
  r = check('def f(a: int):\n    pass\n');
  assert.strictEqual(r.ok, false);
  r = check('async def f():\n    pass\n');
  assert.strictEqual(r.ok, false);
});

test('checker: column is a character column even after Greek text', (t) => {
  if (!py) return t.skip();
  const r = check('# -*- coding: utf-8 -*-\nx = "γεια" +* 3\n');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.diagnostics[0].line, 2);
  assert.ok(r.diagnostics[0].col >= 10 && r.diagnostics[0].col <= 13, 'col=' + r.diagnostics[0].col);
});

test('checker: invalid UTF-8 and BOM', (t) => {
  if (!py) return t.skip();
  const bad = cp.spawnSync(py.cmd, py.args.concat([CHECK]), { input: Buffer.from([0x78, 0x20, 0x3d, 0x20, 0x22, 0xce, 0x22, 0x0a]) });
  assert.strictEqual(JSON.parse(bad.stdout.toString()).ok, false);
  const bom = cp.spawnSync(py.cmd, py.args.concat([CHECK]), { input: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('print "γεια"\n')]) });
  assert.strictEqual(JSON.parse(bom.stdout.toString()).ok, true);
});

test('runner: test_all_py27_problems.py with Greek input, number input and raw_input', (t) => {
  if (!py) return t.skip();
  const r = runner(path.join(root, 'test_all_py27_problems.py'), 'καλα\n5\nΜαρία\n');
  assert.strictEqual(r.status, 0, r.stderr);
  const o = r.stdout;
  assert.match(o, /γεια σου/);
  assert.match(o, /x = καλα str/);               // Greek typed into input() did NOT crash
  assert.match(o, /n \* 2 = 10/);                // number typed into input() still evaluates
  assert.match(o, /Γεια σου Μαρία/);
  assert.match(o, /0 1 2/);
  assert.match(o, /1 <> 2 ειναι αληθες/);
  assert.match(o, /ValueError: invalid literal/);
  assert.match(o, /^2$/m);
  assert.match(o, /^2\.5$/m);
  assert.match(o, /^\(1, 2\)$/m);
  assert.match(o, /len\('γεια'\) = 8/);
  assert.match(o, /unicode len = 4/);
  assert.match(o, /ΕΛΛΗΝΙΚΆ/);
  assert.match(o, /getdefaultencoding\(\) = utf-8/);
  assert.match(o, /__name__ = __main__/);
  assert.match(o, /ΟΛΑ ΤΑ ΤΕΣΤ ΤΕΛΕΙΩΣΑΝ/);
});

test('runner: strict mode (--no-safe-input) reproduces the real Python 2.7 input() crash', (t) => {
  if (!py) return t.skip();
  const r = runner(path.join(root, 'test_all_py27_problems.py'), 'καλα\n', ['--no-safe-input']);
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /(NameError|SyntaxError)/);
  assert.ok(!/py27_runner/.test(r.stderr), 'traceback must not show the runner frames:\n' + r.stderr);
  assert.match(r.stderr, /test_all_py27_problems\.py/);
});

test('runner: safe input returns text for words and numbers/lists for numbers', (t) => {
  if (!py) return t.skip();
  const f = tmp('in.py', 'a = input("")\nb = input("")\nc = input("")\nd = input("")\ne = input("")\nfor v in (a, b, c, d, e):\n    print repr(v)\n');
  const r = runner(f, 'hello world\n3.5\n[1, 2]\nmax\n\n');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout.trim().split('\n').join('|'), "'hello world'|3.5|[1, 2]|'max'|''");
});

test('runner: file WITHOUT coding header and with Greek works, line numbers stay exact', (t) => {
  if (!py) return t.skip();
  const direct = run({}, [path.join(root, 'test_no_header_greek.py')]);
  assert.notStrictEqual(direct.status, 0, 'plain python fails without header');
  assert.match(direct.stderr, /Non-ASCII character/);
  const r = runner(path.join(root, 'test_no_header_greek.py'), 'Άννα\n');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /Γεια σου κόσμε/);
  assert.match(r.stdout, /Γεια Άννα/);
  const f = tmp('err.py', 'x = "γεια"\ny = 2\nprint 1 / 0\n');
  const e = runner(f, '');
  assert.strictEqual(e.status, 1);
  assert.match(e.stderr, /line 3, in <module>/);
  assert.match(e.stderr, /ZeroDivisionError/);
});

test('runner: ASCII locale / no PYTHONIOENCODING still prints Greek, unicode and str', (t) => {
  if (!py) return t.skip();
  const f = tmp('enc.py', 'import sys\nprint "α", u"β", u"γ".encode("utf-8")\nsys.stdout.write(u"δ\\n")\nprint "mix:" + u"ε" + "ζ"\nprint sys.stdout.encoding\n');
  const r = runner(f, '', [], { LC_ALL: 'C', LANG: 'C', PYTHONIOENCODING: '' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /α β γ\nδ\nmix:εζ\nutf-8/);
});

test('runner: cp65001 codec alias and setdefaultencoding', (t) => {
  if (!py) return t.skip();
  const f = tmp('cp.py', 'import codecs, sys\nprint codecs.lookup("cp65001").name\nprint repr(u"α".encode("cp65001"))\nprint len("α" + u"β"), sys.getdefaultencoding()\n');
  const r = runner(f, '');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /utf-8\n'\\xce\\xb1'\n2 utf-8/);
  const plain = run({}, ['-c', 'import codecs; codecs.lookup("cp65001")']);
  assert.notStrictEqual(plain.status, 0, 'plain Python 2.7 does not know cp65001 (this is the bug we fix)');
  const off = runner(tmp('off.py', 'import sys\nprint sys.getdefaultencoding()\n'), '', ['--no-default-encoding']);
  assert.match(off.stdout, /ascii/);
});

test('runner: sys.argv, sys.path[0], __file__, __name__, exit codes, sibling imports', (t) => {
  if (!py) return t.skip();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'py27-'));
  fs.writeFileSync(path.join(dir, 'helper_mod.py'), 'VALUE = 42\n');
  const main = path.join(dir, 'main.py');
  fs.writeFileSync(main, 'import sys, os\nimport helper_mod\nprint sys.argv[1:], os.path.samefile(sys.argv[0], __file__), os.path.samefile(sys.path[0], os.path.dirname(__file__)), __name__, helper_mod.VALUE\nif __name__ == "__main__":\n    sys.exit(3)\n');
  const r = cp.spawnSync(py.cmd, py.args.concat([RUNNER, main, 'a', 'β']), { encoding: 'utf8' });
  assert.strictEqual(r.status, 3);
  assert.match(r.stdout, /\['a', '\\xce\\xb2'\] True True __main__ 42/);
});

test('runner: SyntaxError in user script is reported with the right line', (t) => {
  if (!py) return t.skip();
  const r = runner(tmp('bad.py', 'x = 1\nprint "γεια"\nif x\n    pass\n'), '');
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /line 3/);
  assert.match(r.stderr, /SyntaxError/);
});

test('runner: raw_input with a Greek prompt, then EOF', (t) => {
  if (!py) return t.skip();
  const f = tmp('p.py', 'try:\n    s = raw_input("Δώσε όνομα: ")\n    print "[" + s + "]"\n    raw_input()\nexcept EOFError:\n    print "EOF"\n');
  const r = runner(f, 'Νίκος\n');
  assert.match(r.stdout, /Δώσε όνομα: \[Νίκος\]\nEOF/);
});

test('runner: pickling / __main__ classes still work (real __main__ module)', (t) => {
  if (!py) return t.skip();
  const f = tmp('pk.py', 'import pickle, sys\nclass A(object):\n    pass\ns = pickle.dumps(A())\nprint type(pickle.loads(s)).__name__, sys.modules["__main__"].__name__\n');
  const r = runner(f, '');
  assert.strictEqual(r.status, 0, r.stderr);
  assert.match(r.stdout, /A __main__/);
});

test('analyzer + checker agree on the two school test files', (t) => {
  if (!py) return t.skip();
  const all = fs.readFileSync(path.join(root, 'test_all_py27_problems.py'), 'utf8');
  const noHeader = fs.readFileSync(path.join(root, 'test_no_header_greek.py'), 'utf8');
  const codes1 = analyzer.analyze(all).map((d) => d.code);
  assert.ok(!codes1.includes('PY27-INPUT'));
  assert.ok(codes1.includes('PY27-PRINT-TUPLE'));
  assert.ok(codes1.includes('PY27-INTDIV'));
  assert.ok(codes1.includes('PY27-BYTESTR'));
  assert.ok(!codes1.includes('PY27-NOENC'));
  assert.deepStrictEqual(analyzer.analyze(noHeader).map((d) => d.code), ['PY27-NOENC']);
  assert.strictEqual(check(all).ok, true);
  assert.strictEqual(check(noHeader).ok, true, 'real Python 2.7 check passes (only the header is missing)');
});
