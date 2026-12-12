# -*- coding: utf-8 -*-
"""
py27_runner.py - Greek-safe launcher for Python 2.7 scripts ("Python 2.7 Complete" VS Code extension).

!!! This file MUST stay valid Python 2.7 syntax (no f-strings, no print(), no annotations). !!!

Usage:
    python2.7 py27_runner.py [--no-safe-input] [--no-default-encoding] SCRIPT [SCRIPT ARGS...]

What it fixes for school use (Greek / UTF-8):
  * registers the codec alias  cp65001 -> utf-8   (Python 2.7 otherwise dies with
    "LookupError: unknown encoding: cp65001" on a Windows console after chcp 65001)
  * sys.setdefaultencoding('utf-8')  (no more "UnicodeDecodeError: 'ascii' codec can't decode byte 0xce")
  * Windows console: prints and reads Greek through the Unicode console API (WriteConsoleW / ReadConsoleW),
    so it works with ANY code page (CP437 / CP737 / CP1253 / 65001) and has no mojibake
  * writes input()/raw_input() prompts to stdout first (flushed) so Greek prompts are never mangled
  * a script with Greek text but WITHOUT a "# -*- coding: utf-8 -*-" line still runs (decoded as UTF-8
    in memory, line numbers stay exact)
  * safe input(): behaves like Python 2.7 input() (so 5, 3.14, [1,2] come back as numbers/lists) but
    when the typed text is not valid Python (plain text / Greek such as  καλα ) it returns the string
    instead of crashing with SyntaxError / NameError.   (--no-safe-input = strict Python 2.7 behaviour)
  * sys.argv, sys.path[0], __file__, __name__ == '__main__' look exactly like a direct run
"""
import sys
import os
import re
import imp
import codecs
import traceback
import __builtin__


# ---------------------------------------------------------------------------
# 1. cp65001 -> utf-8 codec alias
# ---------------------------------------------------------------------------
def _cp65001_search(name):
    if name.lower().replace('-', '_') == 'cp65001':
        return codecs.lookup('utf-8')
    return None

codecs.register(_cp65001_search)


# ---------------------------------------------------------------------------
# 2. Source loading (coding cookie / BOM / Greek without header)
# ---------------------------------------------------------------------------
_CODING_RE = re.compile(r'^[ \t\f]*#.*?coding[:=][ \t]*([-\w.]+)')
_BLANK_OR_COMMENT_RE = re.compile(r'^[ \t\f]*(?:#.*)?$')
_NONASCII_RE = re.compile(r'[\x80-\xff]')


def _find_cookie(data):
    lines = data.split('\n', 2)[:2]
    for index, line in enumerate(lines):
        match = _CODING_RE.match(line)
        if match:
            return match.group(1)
        if index == 0 and not _BLANK_OR_COMMENT_RE.match(line):
            break
    return None


def _load_source(path):
    """Return the source as str (has a coding cookie / is ASCII) or as unicode (UTF-8 decoded, no cookie).

    compile() of a unicode string in Python 2.7 keeps exact line numbers and turns plain "..." literals
    into UTF-8 byte strings - identical to a file that starts with  # -*- coding: utf-8 -*-
    """
    handle = open(path, 'rb')
    try:
        data = handle.read()
    finally:
        handle.close()
    if data.startswith(codecs.BOM_UTF8):
        data = data[len(codecs.BOM_UTF8):]
    data = data.replace('\r\n', '\n').replace('\r', '\n')
    if not data.endswith('\n'):
        data += '\n'
    if _find_cookie(data) is None and _NONASCII_RE.search(data):
        try:
            return data.decode('utf-8')
        except UnicodeDecodeError as err:
            line = data.count('\n', 0, err.start) + 1
            raise SyntaxError('%s is not valid UTF-8 (line %d) - save the file as UTF-8 or add a coding line'
                              % (path, line))
    return data


# ---------------------------------------------------------------------------
# 3. Windows console support (Unicode API) and UTF-8 stream wrappers
# ---------------------------------------------------------------------------
class _ConsoleWriter(object):
    """Unicode-safe stdout/stderr for a real Windows console."""

    def __init__(self, stream, handle, kernel32):
        self._stream = stream
        self._handle = handle
        self._k = kernel32
        self.encoding = 'utf-8'
        self.errors = 'strict'
        self.softspace = 0
        self.mode = 'w'

    def write(self, text):
        if isinstance(text, str):
            text = text.decode('utf-8', 'replace')
        elif not isinstance(text, unicode):
            text = unicode(text)
        import ctypes
        index = 0
        total = len(text)
        while index < total:
            chunk = text[index:index + 8192]
            if len(chunk) > 1 and 0xD800 <= ord(chunk[-1]) <= 0xDBFF:
                chunk = chunk[:-1]
            written = ctypes.c_uint32(0)
            ok = self._k.WriteConsoleW(self._handle, chunk, len(chunk), ctypes.byref(written), None)
            if not ok:
                self._stream.write(chunk.encode('utf-8', 'replace'))
            index += len(chunk)

    def writelines(self, lines):
        for line in lines:
            self.write(line)

    def flush(self):
        try:
            self._stream.flush()
        except Exception:
            pass

    def isatty(self):
        return True

    def fileno(self):
        return self._stream.fileno()

    def __getattr__(self, name):
        return getattr(self._stream, name)


def _console_readline(handle, kernel32):
    import ctypes
    pieces = []
    while True:
        buf = ctypes.create_unicode_buffer(1024)
        count = ctypes.c_uint32(0)
        ok = kernel32.ReadConsoleW(handle, buf, 1023, ctypes.byref(count), None)
        if not ok or count.value == 0:
            break
        piece = buf[:count.value]
        pieces.append(piece)
        if piece.endswith(u'\n'):
            break
    line = u''.join(pieces)
    if line.startswith(u'\x1a'):  # Ctrl+Z = end of input on Windows
        return u''
    return line.replace(u'\r\n', u'\n')


class _ConsoleReader(object):
    """Unicode-safe stdin for a real Windows console. Returns UTF-8 encoded byte strings (like a UTF-8 terminal)."""

    def __init__(self, stream, handle, kernel32):
        self._stream = stream
        self._handle = handle
        self._k = kernel32
        self.encoding = 'utf-8'
        self.errors = 'strict'
        self.mode = 'r'

    def readline(self, size=-1):
        return _console_readline(self._handle, self._k).encode('utf-8')

    def read(self, size=-1):
        pieces = []
        while True:
            line = self.readline()
            if not line:
                break
            pieces.append(line)
        return ''.join(pieces)

    def readlines(self, hint=-1):
        return list(self)

    def __iter__(self):
        return self

    def next(self):
        line = self.readline()
        if not line:
            raise StopIteration
        return line

    def isatty(self):
        return True

    def fileno(self):
        return self._stream.fileno()

    def __getattr__(self, name):
        return getattr(self._stream, name)


class _Utf8Writer(object):
    """Wrap a stream whose encoding is not UTF-8 (ASCII, cp437 ...) so Greek unicode/str output works."""

    def __init__(self, stream):
        self._stream = stream
        self.encoding = 'utf-8'
        self.errors = 'strict'
        self.softspace = 0

    def write(self, text):
        if isinstance(text, unicode):
            text = text.encode('utf-8')
        self._stream.write(text)

    def writelines(self, lines):
        for line in lines:
            self.write(line)

    def __getattr__(self, name):
        return getattr(self._stream, name)


def _setup_streams():
    """Returns True when stdin is a Windows console handled through the Unicode API."""
    console_in = False
    if sys.platform == 'win32':
        try:
            import ctypes
            kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)
            kernel32.GetStdHandle.restype = ctypes.c_void_p
            kernel32.GetStdHandle.argtypes = [ctypes.c_uint32]
            kernel32.GetConsoleMode.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint32)]
            kernel32.WriteConsoleW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_uint32,
                                               ctypes.POINTER(ctypes.c_uint32), ctypes.c_void_p]
            kernel32.ReadConsoleW.argtypes = [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_uint32,
                                              ctypes.POINTER(ctypes.c_uint32), ctypes.c_void_p]

            def is_console(handle):
                mode = ctypes.c_uint32(0)
                return bool(handle) and bool(kernel32.GetConsoleMode(handle, ctypes.byref(mode)))

            handle_in = kernel32.GetStdHandle(0xFFFFFFF6)   # STD_INPUT_HANDLE  (-10)
            handle_out = kernel32.GetStdHandle(0xFFFFFFF5)  # STD_OUTPUT_HANDLE (-11)
            handle_err = kernel32.GetStdHandle(0xFFFFFFF4)  # STD_ERROR_HANDLE  (-12)
            if is_console(handle_out):
                sys.stdout = _ConsoleWriter(sys.stdout, handle_out, kernel32)
            if is_console(handle_err):
                sys.stderr = _ConsoleWriter(sys.stderr, handle_err, kernel32)
            if is_console(handle_in):
                sys.stdin = _ConsoleReader(sys.stdin, handle_in, kernel32)
                console_in = True
        except Exception:
            pass
    for name in ('stdout', 'stderr'):
        stream = getattr(sys, name)
        if isinstance(stream, (_ConsoleWriter, _Utf8Writer)):
            continue
        encoding = (getattr(stream, 'encoding', None) or '').lower().replace('_', '-')
        if encoding not in ('utf-8', 'utf8', 'cp65001'):
            setattr(sys, name, _Utf8Writer(stream))
    return console_in


def _force_default_encoding():
    saved = (sys.stdin, sys.stdout, sys.stderr)
    try:
        reload(sys)
        sys.setdefaultencoding('utf-8')
    except Exception:
        pass
    sys.stdin, sys.stdout, sys.stderr = saved


# ---------------------------------------------------------------------------
# 4. raw_input() / input() that never mangle Greek prompts
# ---------------------------------------------------------------------------
_SAFE_TYPES = (int, long, float, complex, bool, str, unicode, list, tuple, dict, set, frozenset, type(None))


def _install_input(safe_input, console_in):
    original_raw_input = __builtin__.raw_input

    def raw_input(prompt=''):
        if console_in or sys.platform == 'win32':
            # Write the prompt ourselves and flush it; Windows' C-level prompt output can mangle UTF-8.
            if prompt is not None and prompt != '':
                sys.stdout.write(prompt if isinstance(prompt, basestring) else str(prompt))
            sys.stdout.flush()
            if console_in:
                line = sys.stdin.readline()
                if not line:
                    raise EOFError('EOF when reading a line')
                if line.endswith('\n'):
                    line = line[:-1]
                return line
            return original_raw_input('')
        if isinstance(prompt, unicode):
            prompt = prompt.encode('utf-8')
        return original_raw_input(prompt)

    def input(prompt=''):
        frame = sys._getframe(1)
        text = raw_input(prompt)
        if not safe_input:
            return eval(text, frame.f_globals, frame.f_locals)
        try:
            value = eval(text, frame.f_globals, frame.f_locals)
        except Exception:
            return text
        if isinstance(value, _SAFE_TYPES):
            return value
        return text

    raw_input.__doc__ = original_raw_input.__doc__
    __builtin__.raw_input = raw_input
    __builtin__.input = input


# ---------------------------------------------------------------------------
# 5. Run the script like  python script.py
# ---------------------------------------------------------------------------
def _runner_filename():
    return _print_user_exception.func_code.co_filename


def _print_user_exception(etype, value, tb):
    # hide the runner's own frames (the launcher and the input() wrapper) from the traceback
    runner_file = _runner_filename()
    entries = [entry for entry in traceback.extract_tb(tb) if entry[0] != runner_file]
    if entries:
        sys.stderr.write('Traceback (most recent call last):\n')
        sys.stderr.write(''.join(traceback.format_list(entries)))
    sys.stderr.write(''.join(traceback.format_exception_only(etype, value)))


def _windows_unicode_argv():
    try:
        from ctypes import POINTER, byref, c_int, windll, cdll
        from ctypes.wintypes import LPCWSTR, LPWSTR
        get_command_line = cdll.kernel32.GetCommandLineW
        get_command_line.argtypes = []
        get_command_line.restype = LPCWSTR
        command_line_to_argv = windll.shell32.CommandLineToArgvW
        command_line_to_argv.argtypes = [LPCWSTR, POINTER(c_int)]
        command_line_to_argv.restype = POINTER(LPWSTR)
        argc = c_int(0)
        argv = command_line_to_argv(get_command_line(), byref(argc))
        values = [argv[i] for i in range(argc.value)]
        start = len(values) - len(sys.argv)
        if start >= 0:
            return values[start:]
    except Exception:
        pass
    return None


_KEEPALIVE = []


def main():
    args = sys.argv[1:]
    safe_input = True
    set_default_encoding = True
    while args and args[0].startswith('--'):
        flag = args.pop(0)
        if flag == '--no-safe-input':
            safe_input = False
        elif flag == '--safe-input':
            safe_input = True
        elif flag == '--no-default-encoding':
            set_default_encoding = False
        else:
            sys.stderr.write('py27_runner: unknown option %s\n' % flag)
            return 2
    if not args:
        sys.stderr.write('usage: py27_runner.py [--no-safe-input] [--no-default-encoding] script.py [args...]\n')
        return 2

    sys.dont_write_bytecode = True
    script_arg = args[0]
    script_open = script_arg
    if sys.platform == 'win32':
        wide = _windows_unicode_argv()
        if wide:
            script_open = wide[1 + (len(sys.argv) - 1 - len(args))]
    script_path = os.path.abspath(script_open)
    if not os.path.isfile(script_path):
        sys.stderr.write('py27_runner: cannot open file %r\n' % script_arg)
        return 2

    if set_default_encoding:
        _force_default_encoding()
    console_in = _setup_streams()
    _install_input(safe_input, console_in)

    script_dir = os.path.dirname(script_path)
    user_file = script_path
    if isinstance(user_file, unicode):
        try:
            user_file = user_file.encode('ascii')
        except UnicodeError:
            pass
    filename = script_path
    if isinstance(filename, unicode):
        filename = filename.encode(sys.getfilesystemencoding() or 'utf-8', 'replace')

    sys.argv = [user_file] + args[1:]
    sys.path[0] = script_dir
    sys.excepthook = _print_user_exception

    main_module = imp.new_module('__main__')
    main_module.__dict__['__file__'] = user_file
    main_module.__dict__['__builtins__'] = __builtin__
    # keep the runner's own module alive: dropping the last reference would blank its globals
    _KEEPALIVE.append(sys.modules.get('__main__'))
    sys.modules['__main__'] = main_module
    namespace = main_module.__dict__

    try:
        source = _load_source(script_path)
        code = compile(source, filename, 'exec', 0, True)
    except SyntaxError:
        etype, value, tb = sys.exc_info()
        traceback.print_exception(etype, value, None)
        return 1
    try:
        exec code in namespace
    except SystemExit:
        raise
    except KeyboardInterrupt:
        sys.stderr.write('\nKeyboardInterrupt\n')
        return 130
    except:
        etype, value, tb = sys.exc_info()
        _print_user_exception(etype, value, tb)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
