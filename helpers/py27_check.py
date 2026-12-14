# -*- coding: utf-8 -*-
"""
py27_check.py - real Python 2.7 syntax checker for the "Python 2.7 Complete" VS Code extension.

!!! This file MUST stay valid Python 2.7 syntax (no f-strings, no print(), no annotations). !!!

Usage:
    python2.7 py27_check.py [--filename NAME] [--file PATH]

The source is read from stdin (raw UTF-8 bytes) unless --file is given.
Output: a single line of ASCII-only JSON on stdout:
    {"ok": bool, "python": "2.7.16", "diagnostics": [
        {"line": 1-based, "col": 1-based, "kind": "SyntaxError", "severity": "error", "message": "..."}]}

Line numbers are exact: a source file without a coding cookie but with non-ASCII bytes
(e.g. Greek) is decoded as UTF-8 and compiled as unicode text, which keeps every line number.
(The "missing # -*- coding: utf-8 -*-" problem itself is reported by the extension's own analyzer.)
"""
import sys
import re
import json
import warnings

BOM = '\xef\xbb\xbf'
CODING_RE = re.compile(r'^[ \t\f]*#.*?coding[:=][ \t]*([-\w.]+)')
BLANK_OR_COMMENT_RE = re.compile(r'^[ \t\f]*(?:#.*)?$')
NONASCII_RE = re.compile(r'[\x80-\xff]')


def find_cookie(data):
    lines = data.split('\n', 2)[:2]
    for index, line in enumerate(lines):
        match = CODING_RE.match(line)
        if match:
            return match.group(1)
        if index == 0 and not BLANK_OR_COMMENT_RE.match(line):
            break
    return None


def char_column(text, offset):
    """Convert a (byte based) 1-based SyntaxError offset to a 1-based character column."""
    if offset is None or offset < 1:
        return 1
    if text is None:
        return offset
    try:
        if isinstance(text, unicode):
            return offset
        return len(text[:offset - 1].decode('utf-8', 'replace')) + 1
    except Exception:
        return offset


def make(line, col, kind, severity, message):
    return {'line': line or 1, 'col': col or 1, 'kind': kind, 'severity': severity, 'message': message}


def check_source(data, filename):
    results = []
    if data.startswith(BOM):
        data = data[3:]
    data = data.replace('\r\n', '\n').replace('\r', '\n')
    if '\x00' in data:
        return [make(1, 1, 'SyntaxError', 'error', 'source code contains null bytes')]
    if not data.endswith('\n'):
        data += '\n'
    cookie = find_cookie(data)
    source = data
    if cookie is None and NONASCII_RE.search(data):
        try:
            source = data.decode('utf-8')
        except UnicodeDecodeError as err:
            line = data.count('\n', 0, err.start) + 1
            return [make(line, 1, 'SyntaxError', 'error',
                         'file is not valid UTF-8 - save it as UTF-8 (VS Code: bottom right > Save with Encoding > UTF-8)')]
    caught = []
    try:
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter('always')
            compile(source, filename, 'exec', 0, True)
    except SyntaxError as err:
        kind = err.__class__.__name__
        message = err.msg if getattr(err, 'msg', None) else (err.args[0] if err.args else 'invalid syntax')
        results.append(make(err.lineno, char_column(err.text, err.offset), kind, 'error', str(message)))
    except (TypeError, ValueError) as err:
        results.append(make(1, 1, 'SyntaxError', 'error', str(err)))
    for item in caught:
        try:
            results.append(make(getattr(item, 'lineno', 1), 1, item.category.__name__, 'warning', str(item.message)))
        except Exception:
            pass
    return results


def main(argv):
    filename = '<string>'
    path = None
    index = 1
    while index < len(argv):
        if argv[index] == '--filename' and index + 1 < len(argv):
            filename = argv[index + 1]
            index += 2
        elif argv[index] == '--file' and index + 1 < len(argv):
            path = argv[index + 1]
            index += 2
        else:
            index += 1
    if path is not None:
        handle = open(path, 'rb')
        try:
            data = handle.read()
        finally:
            handle.close()
    else:
        if sys.platform == 'win32':
            import msvcrt
            import os
            msvcrt.setmode(sys.stdin.fileno(), os.O_BINARY)
            msvcrt.setmode(sys.stdout.fileno(), os.O_BINARY)
        data = sys.stdin.read()
    diagnostics = check_source(data, filename)
    errors = [d for d in diagnostics if d['severity'] == 'error']
    sys.stdout.write(json.dumps({
        'ok': not errors,
        'python': '.'.join(str(part) for part in sys.version_info[:3]),
        'diagnostics': diagnostics,
    }))
    sys.stdout.write('\n')
    sys.stdout.flush()
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
