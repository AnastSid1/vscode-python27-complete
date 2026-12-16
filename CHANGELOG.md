# Changelog

## 1.0.2
- Disabling or uninstalling the extension restores the Python language server and linter settings that Python 2.7 mode changed, so the Restore command is not required. The Run button also clears `PYTHONSTARTUP`, so the Python extension's `pythonrc.py` (Python 3 syntax) is not loaded by Python 2.7. (#9)

## 1.0.1
- Support any Python 2.7.x interpreter (for example 2.7.5, 2.7.13, 2.7.15, 2.7.18), not only 2.7.16. The version check is now a named, tested rule (`isPython27`), and Python 3 or 2.6 are rejected with a clear message saying Python 2.7.x is required. Docs and descriptions now say "2.7.x (tested on 2.7.16)". (#6)

## 1.0.0
- First release: Python 2.7 interpreter detection and picker, Python 2.7 mode (Python 3 squiggles off), real Python 2.7 syntax checker, static analyzer for school gotchas, quick fixes, auto UTF-8 header on save, Greek-safe runner (cp65001 alias, UTF-8 default encoding, Windows Unicode console, safe input()), completions, hovers and snippets.
