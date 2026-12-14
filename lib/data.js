'use strict';
/* Python 2.7 reference data used for completions and hovers. Format: name: [signature, description] */

const KEYWORDS = {
  'and': 'Boolean AND operator.',
  'as': 'Used in "import x as y", "with ... as f" and "except Error as e".',
  'assert': 'assert condition, "message" - raises AssertionError when the condition is false.',
  'break': 'Leave the nearest enclosing for/while loop.',
  'class': 'Define a class. In Python 2.7 use "class Name(object):" for new-style classes.',
  'continue': 'Skip to the next iteration of the loop.',
  'def': 'Define a function.',
  'del': 'Delete a name, list item or dict key.',
  'elif': 'Else-if branch of an if statement.',
  'else': 'Fallback branch of if / for / while / try.',
  'except': 'Handle an exception. Python 2.7 accepts both "except ValueError, e:" and "except ValueError as e:".',
  'exec': 'Python 2 statement that runs code from a string: exec "code" in namespace.',
  'finally': 'Block that always runs after try/except.',
  'for': 'for item in iterable: ...',
  'from': 'from module import name',
  'global': 'Declare that a name inside a function refers to the module-level variable.',
  'if': 'Conditional statement.',
  'import': 'Import a module.',
  'in': 'Membership test, and the "for x in y" separator.',
  'is': 'Identity test (same object).',
  'lambda': 'Anonymous one-expression function: lambda x: x * 2',
  'not': 'Boolean NOT operator.',
  'or': 'Boolean OR operator.',
  'pass': 'Do nothing (empty block placeholder).',
  'print': 'Python 2 statement: print "text", value  (a trailing comma suppresses the newline). print(a, b) prints a TUPLE unless "from __future__ import print_function" is used.',
  'raise': 'Raise an exception. Python 2.7: raise ValueError("message").',
  'return': 'Return a value from a function.',
  'try': 'Start an exception-handling block.',
  'while': 'Loop while a condition is true.',
  'with': 'Context manager statement: with open("f.txt") as f: ...',
  'yield': 'Make a function a generator.',
  'None': 'The null value.',
  'True': 'Boolean true (equal to 1).',
  'False': 'Boolean false (equal to 0).'
};

const BUILTINS = {
  'abs': ['abs(x)', 'Absolute value of a number.'],
  'all': ['all(iterable)', 'True if every element is true (or the iterable is empty).'],
  'any': ['any(iterable)', 'True if at least one element is true.'],
  'apply': ['apply(function, args[, kwargs])', 'Deprecated: call function with args. Use function(*args, **kwargs).'],
  'basestring': ['basestring', 'Common base class of str and unicode. Use isinstance(x, basestring). Python 2 only.'],
  'bin': ['bin(x)', 'Binary string of an integer, e.g. bin(5) == "0b101".'],
  'bool': ['bool([x])', 'Convert to True/False.'],
  'bytearray': ['bytearray([source[, encoding]])', 'Mutable sequence of bytes.'],
  'callable': ['callable(object)', 'True if the object can be called. (Removed in Python 3.0-3.1.)'],
  'chr': ['chr(i)', 'Character for the byte value i (0-255). For Greek letters use unichr(). Python 2: returns a 1-byte str.'],
  'classmethod': ['classmethod(function)', 'Decorator: turn a method into a class method.'],
  'cmp': ['cmp(x, y)', 'Returns -1, 0 or 1 depending on x < y, x == y, x > y. Python 2 only.'],
  'compile': ['compile(source, filename, mode)', 'Compile source text to a code object.'],
  'complex': ['complex([real[, imag]])', 'Create a complex number.'],
  'delattr': ['delattr(object, name)', 'Delete an attribute.'],
  'dict': ['dict(...)', 'Create a dictionary. Python 2.7 dicts have iteritems(), iterkeys(), itervalues() and has_key().'],
  'dir': ['dir([object])', 'List the names of an object or of the current scope.'],
  'divmod': ['divmod(a, b)', 'Returns (a // b, a % b).'],
  'enumerate': ['enumerate(iterable[, start=0])', 'Yields (index, item) pairs.'],
  'eval': ['eval(expression[, globals[, locals]])', 'Evaluate a Python expression from a string. input() in Python 2.7 does eval(raw_input()).'],
  'execfile': ['execfile(filename[, globals[, locals]])', 'Run a Python file. Python 2 only.'],
  'file': ['file(name[, mode[, buffering]])', 'Open a file (Python 2 only). Prefer open().'],
  'filter': ['filter(function, iterable)', 'Python 2.7: returns a LIST of the items for which function(item) is true.'],
  'float': ['float([x])', 'Convert to a floating point number.'],
  'format': ['format(value[, format_spec])', 'Format a value, e.g. format(3.14159, ".2f").'],
  'frozenset': ['frozenset([iterable])', 'Immutable set.'],
  'getattr': ['getattr(object, name[, default])', 'Get an attribute by name.'],
  'globals': ['globals()', 'Dictionary of the current global symbol table.'],
  'hasattr': ['hasattr(object, name)', 'True if the object has that attribute.'],
  'hash': ['hash(object)', 'Hash value of an object.'],
  'help': ['help([object])', 'Interactive help.'],
  'hex': ['hex(x)', 'Hexadecimal string of an integer.'],
  'id': ['id(object)', 'Unique identity of an object.'],
  'input': ['input([prompt])', 'Python 2.7: reads text AND evaluates it as Python code (same as eval(raw_input(prompt))). Typing plain text or Greek raises NameError/SyntaxError. Use raw_input() for strings.'],
  'int': ['int([x[, base]])', 'Convert to integer. Python 2.7 has int and long (arbitrarily large).'],
  'intern': ['intern(string)', 'Intern a string. Python 2 only.'],
  'isinstance': ['isinstance(object, classinfo)', 'True if the object is an instance of the class (or tuple of classes).'],
  'issubclass': ['issubclass(class, classinfo)', 'True if class is a subclass.'],
  'iter': ['iter(object[, sentinel])', 'Get an iterator.'],
  'len': ['len(s)', 'Number of items. For a Python 2 byte string with Greek text this counts BYTES (2 per Greek letter); use len(s.decode("utf-8")) or a u"..." string.'],
  'list': ['list([iterable])', 'Create a list.'],
  'locals': ['locals()', 'Dictionary of the current local symbol table.'],
  'long': ['long([x[, base]])', 'Arbitrary-size integer (Python 2 only; 10L literals).'],
  'map': ['map(function, iterable, ...)', 'Python 2.7: returns a LIST.'],
  'max': ['max(iterable[, key]) / max(a, b, ...)', 'Largest item.'],
  'memoryview': ['memoryview(obj)', 'View on binary data.'],
  'min': ['min(iterable[, key]) / min(a, b, ...)', 'Smallest item.'],
  'next': ['next(iterator[, default])', 'Next item of an iterator.'],
  'object': ['object()', 'Base class of all new-style classes.'],
  'oct': ['oct(x)', 'Octal string of an integer.'],
  'open': ['open(name[, mode[, buffering]])', 'Open a file. Python 2.7: no encoding argument - use io.open(name, encoding="utf-8") or codecs.open() for Greek text files.'],
  'ord': ['ord(c)', 'Code of a character. A Greek letter in a byte string is 2 bytes - use ord(u"α") for the unicode code point.'],
  'pow': ['pow(x, y[, z])', 'x to the power y (modulo z).'],
  'print': ['print "text"', 'Python 2 print statement. With "from __future__ import print_function" it becomes the print(...) function.'],
  'property': ['property([fget[, fset[, fdel[, doc]]]])', 'Create a property.'],
  'range': ['range([start,] stop[, step])', 'Python 2.7: returns a LIST. For huge ranges use xrange().'],
  'raw_input': ['raw_input([prompt])', 'Read a line from the keyboard and return it as a string (the right way to read text in Python 2).'],
  'reduce': ['reduce(function, iterable[, initializer])', 'Fold an iterable to one value. Built in for Python 2.'],
  'reload': ['reload(module)', 'Reload a module. Python 2 builtin.'],
  'repr': ['repr(object)', 'Printable representation (Greek byte strings show as \\xce\\xb1 escapes).'],
  'reversed': ['reversed(seq)', 'Reverse iterator.'],
  'round': ['round(number[, ndigits])', 'Round to ndigits. Python 2.7 returns a float (round(2.5) == 3.0).'],
  'set': ['set([iterable])', 'Create a set.'],
  'setattr': ['setattr(object, name, value)', 'Set an attribute by name.'],
  'slice': ['slice(start, stop[, step])', 'Slice object.'],
  'sorted': ['sorted(iterable[, cmp[, key[, reverse]]])', 'Return a new sorted list.'],
  'staticmethod': ['staticmethod(function)', 'Decorator: static method.'],
  'str': ['str(object)', 'Python 2.7: a BYTE string. Greek text in a plain "..." literal is stored as UTF-8 bytes (2 per letter).'],
  'sum': ['sum(iterable[, start=0])', 'Sum of the items. sum(ints) / len(list) is integer division in Python 2.'],
  'super': ['super(type[, object])', 'Python 2.7: super(ClassName, self) - the argument-less form is Python 3 only.'],
  'tuple': ['tuple([iterable])', 'Create a tuple.'],
  'type': ['type(object)', 'The type of an object.'],
  'unichr': ['unichr(i)', 'Unicode character for code point i, e.g. unichr(945) == u"\\u03b1" (alpha).'],
  'unicode': ['unicode(object[, encoding[, errors]])', 'Unicode text type (Python 2 only). unicode("γεια", "utf-8") decodes UTF-8 bytes.'],
  'vars': ['vars([object])', 'The __dict__ of an object.'],
  'xrange': ['xrange([start,] stop[, step])', 'Lazy range (Python 2 only). Does not build a list.'],
  'zip': ['zip(iter1, iter2, ...)', 'Python 2.7: returns a LIST of tuples.'],
  '__import__': ['__import__(name)', 'Import hook used by the import statement.'],
  'Ellipsis': ['Ellipsis', 'The ... object used in slicing.'],
  'NotImplemented': ['NotImplemented', 'Returned by binary special methods for unsupported operands.']
};

const EXCEPTIONS = {
  'Exception': 'Base class for (almost) all errors.',
  'BaseException': 'Root of the exception hierarchy.',
  'ArithmeticError': 'Base of ZeroDivisionError, OverflowError, FloatingPointError.',
  'AssertionError': 'An assert statement failed.',
  'AttributeError': 'Attribute reference or assignment failed.',
  'EOFError': 'input()/raw_input() hit end of file (Ctrl+Z / Ctrl+D).',
  'EnvironmentError': 'Base of IOError and OSError.',
  'ImportError': 'An import statement failed.',
  'IndentationError': 'Wrong indentation.',
  'IndexError': 'Sequence index out of range.',
  'IOError': 'Input/output (file) error, e.g. file not found.',
  'KeyboardInterrupt': 'User pressed Ctrl+C.',
  'KeyError': 'Dictionary key not found.',
  'NameError': 'A name is not defined - also what input() raises when you type plain text such as hello.',
  'NotImplementedError': 'Method must be overridden.',
  'OSError': 'Operating system error.',
  'OverflowError': 'Result too large.',
  'RuntimeError': 'Generic runtime error.',
  'StopIteration': 'No more items in an iterator.',
  'SyntaxError': 'Invalid syntax - also raised by input() when you type text that is not valid Python.',
  'TabError': 'Inconsistent use of tabs and spaces.',
  'TypeError': 'Operation applied to the wrong type.',
  'UnboundLocalError': 'Local variable used before assignment.',
  'UnicodeDecodeError': 'Bytes could not be decoded - typical for Greek text mixed with str/unicode in Python 2.',
  'UnicodeEncodeError': 'Text could not be encoded - typical when printing Greek to an ASCII console.',
  'UnicodeError': 'Base of Unicode errors.',
  'ValueError': 'Right type but wrong value, e.g. int("abc").',
  'WindowsError': 'Windows-specific OS error.',
  'ZeroDivisionError': 'Division or modulo by zero.'
};

const MODULES = {
  'math': {
    '_doc': 'Mathematical functions. NOTE: in Python 2.7 math.floor() and math.ceil() return a float.',
    'pi': ['pi', '3.141592653589793'], 'e': ['e', '2.718281828459045'],
    'sqrt': ['sqrt(x)', 'Square root (always float).'], 'pow': ['pow(x, y)', 'x**y as a float.'],
    'ceil': ['ceil(x)', 'Smallest integer >= x, returned as a float in Python 2.7.'],
    'floor': ['floor(x)', 'Largest integer <= x, returned as a float in Python 2.7.'],
    'fabs': ['fabs(x)', 'Absolute value as float.'], 'factorial': ['factorial(x)', 'x! for integers >= 0.'],
    'sin': ['sin(x)', 'Sine (radians).'], 'cos': ['cos(x)', 'Cosine (radians).'], 'tan': ['tan(x)', 'Tangent (radians).'],
    'asin': ['asin(x)', 'Arc sine.'], 'acos': ['acos(x)', 'Arc cosine.'], 'atan': ['atan(x)', 'Arc tangent.'], 'atan2': ['atan2(y, x)', 'atan(y / x) with the correct quadrant.'],
    'log': ['log(x[, base])', 'Natural logarithm (or logarithm to base).'], 'log10': ['log10(x)', 'Base-10 logarithm.'], 'exp': ['exp(x)', 'e**x.'],
    'degrees': ['degrees(x)', 'Radians to degrees.'], 'radians': ['radians(x)', 'Degrees to radians.'], 'hypot': ['hypot(x, y)', 'sqrt(x*x + y*y).'],
    'trunc': ['trunc(x)', 'Truncate towards zero.'], 'fmod': ['fmod(x, y)', 'C-style modulo.'], 'isnan': ['isnan(x)', 'True if x is NaN.'], 'isinf': ['isinf(x)', 'True if x is infinite.'],
    'fsum': ['fsum(iterable)', 'Accurate floating point sum.'], 'modf': ['modf(x)', 'Returns (fractional, integer) parts.']
  },
  'random': {
    '_doc': 'Random numbers.',
    'random': ['random()', 'Float in [0.0, 1.0).'], 'randint': ['randint(a, b)', 'Integer N with a <= N <= b (both ends included).'],
    'randrange': ['randrange([start,] stop[, step])', 'Random item of range(start, stop, step).'], 'choice': ['choice(seq)', 'Random element of a non-empty sequence.'],
    'shuffle': ['shuffle(list)', 'Shuffle a list in place.'], 'sample': ['sample(population, k)', 'k unique random elements.'],
    'uniform': ['uniform(a, b)', 'Random float between a and b.'], 'seed': ['seed([x])', 'Initialise the generator.'], 'gauss': ['gauss(mu, sigma)', 'Gaussian distribution.']
  },
  'sys': {
    '_doc': 'System-specific parameters.',
    'argv': ['argv', 'List of command line arguments (argv[0] is the script).'], 'exit': ['exit([arg])', 'Exit the program.'], 'path': ['path', 'Module search path.'],
    'platform': ['platform', 'e.g. "win32", "darwin", "linux2".'], 'version': ['version', 'Python version string.'], 'version_info': ['version_info', 'Tuple like (2, 7, 16, "final", 0).'],
    'stdin': ['stdin', 'Standard input.'], 'stdout': ['stdout', 'Standard output.'], 'stderr': ['stderr', 'Standard error.'],
    'maxint': ['maxint', 'Largest plain int (Python 2 only).'], 'getdefaultencoding': ['getdefaultencoding()', 'Default str/unicode conversion encoding ("ascii" in Python 2 - the source of many Greek UnicodeDecodeErrors).'],
    'getfilesystemencoding': ['getfilesystemencoding()', 'Encoding used for file names.'], 'setrecursionlimit': ['setrecursionlimit(limit)', 'Change the recursion limit.'], 'modules': ['modules', 'Dictionary of loaded modules.']
  },
  'os': {
    '_doc': 'Operating system interfaces.',
    'getcwd': ['getcwd()', 'Current working directory.'], 'listdir': ['listdir(path)', 'List of names in a directory.'], 'path': ['path', 'Path helpers (os.path.join ...).'],
    'system': ['system(command)', 'Run a shell command.'], 'remove': ['remove(path)', 'Delete a file.'], 'rename': ['rename(src, dst)', 'Rename a file.'], 'mkdir': ['mkdir(path)', 'Create a directory.'],
    'makedirs': ['makedirs(path)', 'Create directories recursively.'], 'environ': ['environ', 'Environment variables.'], 'name': ['name', '"nt" on Windows, "posix" on Mac/Linux.'],
    'sep': ['sep', 'Path separator.'], 'getenv': ['getenv(key[, default])', 'Read an environment variable.'], 'chdir': ['chdir(path)', 'Change directory.'], 'walk': ['walk(top)', 'Walk a directory tree.'], 'linesep': ['linesep', 'Line separator of the platform.']
  },
  'os.path': {
    '_doc': 'Path helpers.',
    'join': ['join(a, *p)', 'Join path pieces.'], 'exists': ['exists(path)', 'True if the path exists.'], 'isfile': ['isfile(path)', 'True if a regular file.'], 'isdir': ['isdir(path)', 'True if a directory.'],
    'dirname': ['dirname(path)', 'Directory part.'], 'basename': ['basename(path)', 'File name part.'], 'abspath': ['abspath(path)', 'Absolute path.'], 'splitext': ['splitext(path)', 'Split off the extension.'], 'getsize': ['getsize(path)', 'Size in bytes.']
  },
  'time': {
    '_doc': 'Time access.',
    'time': ['time()', 'Seconds since the epoch (float).'], 'sleep': ['sleep(seconds)', 'Pause.'], 'clock': ['clock()', 'CPU time / wall time since start (removed in Python 3.8).'],
    'strftime': ['strftime(format[, t])', 'Format a time as text.'], 'localtime': ['localtime([secs])', 'Local time as struct_time.'], 'gmtime': ['gmtime([secs])', 'UTC time as struct_time.'],
    'ctime': ['ctime([secs])', 'Readable time string.'], 'asctime': ['asctime([t])', 'Readable time string.'], 'mktime': ['mktime(t)', 'struct_time to seconds.'], 'strptime': ['strptime(string, format)', 'Parse a time string.']
  },
  'csv': {
    '_doc': 'CSV files. In Python 2.7 open files in binary mode ("rb"/"wb") and encode Greek text as UTF-8 bytes yourself (the csv module does not handle unicode).',
    'reader': ['reader(csvfile, delimiter=",")', 'Iterate over rows (lists of byte strings).'], 'writer': ['writer(csvfile, delimiter=",")', 'Write rows.'],
    'DictReader': ['DictReader(f)', 'Rows as dictionaries.'], 'DictWriter': ['DictWriter(f, fieldnames)', 'Write dictionaries.'], 'QUOTE_ALL': ['QUOTE_ALL', 'Quote all fields.'], 'QUOTE_MINIMAL': ['QUOTE_MINIMAL', 'Quote only when needed.']
  },
  'json': {
    '_doc': 'JSON. json.dumps escapes Greek by default ("\\u03b3...") - pass ensure_ascii=False and encode the result as UTF-8.',
    'dumps': ['dumps(obj, ensure_ascii=True, indent=None)', 'Object to JSON text.'], 'loads': ['loads(s)', 'JSON text to object (strings become unicode).'],
    'dump': ['dump(obj, fp)', 'Write JSON to a file.'], 'load': ['load(fp)', 'Read JSON from a file.']
  }
};

const MODULE_NAMES = ['os', 'sys', 'math', 'random', 'time', 'datetime', 'csv', 'json', 're', 'string', 'collections', 'itertools', 'functools',
  'turtle', 'Tkinter', 'tkMessageBox', 'tkFileDialog', 'urllib', 'urllib2', 'socket', 'sqlite3', 'struct', 'copy', 'pickle', 'cPickle', 'StringIO', 'cStringIO',
  'ConfigParser', 'Queue', 'thread', 'threading', 'subprocess', 'shutil', 'glob', 'codecs', 'io', 'operator', 'decimal', 'fractions', 'heapq', 'bisect',
  'logging', 'argparse', 'getpass', 'hashlib', 'base64', 'zipfile', 'tempfile', 'unittest', 'platform', 'locale', 'unicodedata', 'pprint', 'textwrap', '__builtin__', '__future__'];

const STR_METHODS = {
  'upper': 'Uppercase (bytes str: Greek letters unchanged! use a unicode string u"..." for Greek).',
  'lower': 'Lowercase (bytes str: Greek letters unchanged! use a unicode string u"..." for Greek).',
  'split': 'split([sep]) - list of pieces.', 'join': 'join(iterable) - join strings with this separator.', 'strip': 'Remove surrounding whitespace.',
  'replace': 'replace(old, new) - copy with replacements.', 'find': 'find(sub) - index or -1.', 'startswith': 'startswith(prefix)', 'endswith': 'endswith(suffix)',
  'format': 'format(*args) - "{} {}".format(a, b)', 'encode': 'encode("utf-8") - unicode to bytes.', 'decode': 'decode("utf-8") - bytes to unicode.',
  'isdigit': 'True if all characters are digits.', 'isalpha': 'True if all characters are letters (bytes str: ASCII only).', 'title': 'Title Case.', 'capitalize': 'First letter uppercase.', 'count': 'count(sub) - occurrences.'
};
const LIST_METHODS = {
  'append': 'append(x) - add at the end.', 'extend': 'extend(iterable)', 'insert': 'insert(i, x)', 'remove': 'remove(x) - first occurrence.', 'pop': 'pop([i]) - remove and return.',
  'index': 'index(x)', 'sort': 'sort(cmp=None, key=None, reverse=False) - in place.', 'reverse': 'reverse() in place.'
};
const DICT_METHODS = {
  'iteritems': 'Python 2 only: iterator over (key, value) pairs. (Python 3: items())', 'iterkeys': 'Python 2 only: iterator over keys.', 'itervalues': 'Python 2 only: iterator over values.',
  'has_key': 'Python 2 only: d.has_key(k) - same as k in d.', 'items': 'Python 2.7: LIST of (key, value) pairs.', 'keys': 'Python 2.7: LIST of keys.', 'values': 'Python 2.7: LIST of values.',
  'viewitems': 'Python 2.7 dictionary view of (key, value) pairs.', 'viewkeys': 'Python 2.7 dictionary view of keys.', 'viewvalues': 'Python 2.7 dictionary view of values.',
  'get': 'get(key[, default])', 'setdefault': 'setdefault(key[, default])', 'update': 'update(other)', 'pop': 'pop(key[, default])', 'copy': 'Shallow copy.', 'clear': 'Remove all items.'
};

module.exports = { KEYWORDS, BUILTINS, EXCEPTIONS, MODULES, MODULE_NAMES, STR_METHODS, LIST_METHODS, DICT_METHODS };
