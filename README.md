# Python 2.7 Complete for VS Code

Full Python 2.7.x (tested on 2.7.16) support for VS Code: real 2.7 diagnostics, Greek/UTF-8 safe running, and modern semantic colors. Works offline on Windows, macOS and Linux.

[![Download Extension (.vsix)](https://img.shields.io/badge/Download-python27--complete--1.0.0.vsix-2563EB?style=for-the-badge)](https://github.com/AnastSid1/vscode-python27-complete/releases/latest/download/python27-complete-1.0.0.vsix)
[All releases](https://github.com/AnastSid1/vscode-python27-complete/releases)

![Python](https://img.shields.io/badge/Python-2.7.x-3776AB?logo=python&logoColor=white)
![VS Code](https://img.shields.io/badge/VS%20Code-1.60%2B-007ACC?logo=visualstudiocode&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

## Background

Built as a school project at **Protypo EPAL Katerini** (Informatics / Πληροφορική). Our classes use Python 2.7.16 in VS Code, and the default setup works against that:

- Modern Pylance flags valid Python 2.7 syntax such as `print "γεια σου"`, `raw_input()` and `xrange()` as errors.
- Greek input like `x = input("γεια τι κανεις")` fails: without `# -*- coding: utf-8 -*-` the file raises a non-ASCII `SyntaxError`, and in Python 2 `input()` evaluates what you type, so plain text or Greek crashes it. Windows consoles add encoding problems (`cp65001`).
- Disabling Pylance to silence the false errors also removes semantic syntax colors, and VS Code draws yellow boxes around Greek letters that resemble Latin ones.

This extension fixes all of these, so it can be installed from a single `.vsix` on the school PCs.

## Screenshots

Python 2.7.16 running the test file with Greek input and output in the integrated terminal, with no false errors.

![Python 2.7.16 run with Greek input and output](docs/screenshot-vscode-clean-2716.png)

Semantic syntax colors on Python 2.7 code with Greek text. The single warning comes from the deliberate `print(1, 2)` test case on line 24.

![Semantic syntax colors on Python 2.7 code](docs/screenshot-vscode-colors-2716.png)

## Features

- **Python 2.7 Mode** disables the Python 3 language server diagnostics for the workspace and can restore them at any time.
- **Real Python 2.7 syntax checking** using the installed Python 2.7 interpreter, with exact error positions.
- **Automatic UTF-8 header**: `# -*- coding: utf-8 -*-` is added on save when a file contains Greek or other non-ASCII text.
- **Greek-safe Run button** with a UTF-8 wrapper, a safe `input()` fallback (numbers keep their type, text and Greek are returned as strings), Windows Unicode console I/O (`WriteConsoleW` / `ReadConsoleW`) and a `cp65001` codec fix.
- **Semantic syntax colors** for variables, parameters, functions, classes, modules and Python 2.7 builtins.
- **No ambiguous-character boxes** on Greek letters in Python files.
- **Quick fixes** for the `print(a, b)` tuple trap, integer division, mixed tabs and spaces, `input()` vs `raw_input()`, byte-string length traps such as `len("γεια")`, and Python 3-only syntax.
- **Completions, hover docs and 20 snippets** for Python 2.7, plus automatic interpreter detection on Windows and macOS.

## Installation

1. Install Python 2.7.x (any 2.7 release works; tested on 2.7.16) if it is not already installed. On Windows, run in PowerShell:

   ```powershell
   Invoke-WebRequest -Uri "https://www.python.org/ftp/python/2.7.16/python-2.7.16.amd64.msi" -OutFile "$env:TEMP\py27.msi"; msiexec /i "$env:TEMP\py27.msi" /qb ADDLOCAL=ALL
   ```

   On macOS, use the installer from [python.org](https://www.python.org/downloads/release/python-2716/).

2. Click the **Download** button at the top of this page to get `python27-complete-1.0.0.vsix`.

3. Install the extension from the downloaded file:
   - In VS Code open Extensions (`Ctrl+Shift+X`), choose **Install from VSIX...** from the `...` menu, and select the file.
   - Or run `code --install-extension python27-complete-1.0.0.vsix` in the folder where the file was saved.
   - Or, on Windows, download and install it with one command:

      ```bat
      cmd /c "curl -L https://github.com/AnastSid1/vscode-python27-complete/releases/download/v1.0.0/python27-complete-1.0.0.vsix -o %TEMP%\python27-complete-1.0.0.vsix && code --install-extension %TEMP%\python27-complete-1.0.0.vsix"
      ```

4. Open a `.py` file, choose **Enable Python 2.7 Mode** when prompted, confirm the status bar shows your Python 2.7 version (for example **Python 2.7.16**), and run the file with the play button at the top right.

## Notes

- On Greek keyboard layouts, `Ctrl+Alt+2` is the same as `AltGr+2`. Use the play button if the shortcut types a character.
- Windows-specific behavior is covered by unit tests; the live run was tested on Linux with Python 2.7.16.

## Source code

The full extension source is in this repository: `extension.js` is the entry point, `lib/` holds the analyzer, semantic colors, interpreter detection and run commands, `helpers/` holds the Python 2.7 runner and checker, and `snippets/` the snippets.

To build and test it yourself:

```bash
npm test                                   # unit, live Python 2.7 and mock VS Code tests (set PY27=/path/to/python2.7)
npx @vscode/vsce package --no-dependencies # builds python27-complete-1.0.0.vsix
```

See [TESTING.md](TESTING.md) for the real VS Code host test and the manual school test files. Contributions are welcome through pull requests.

## License

MIT
