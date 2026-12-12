# 🐍 Python 2.7 Complete for VS Code

> *Because school still runs Python 2.7.16, and Greek shouldn't crash your homework.*

![Python](https://img.shields.io/badge/Python-2.7.16-3776AB?logo=python&logoColor=white)
![VS Code](https://img.shields.io/badge/VS%20Code-1.60%2B-007ACC?logo=visualstudiocode&logoColor=white)
![Platforms](https://img.shields.io/badge/works%20on-Windows%20%7C%20macOS%20%7C%20Linux-success)
![Offline](https://img.shields.io/badge/offline-yes-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

---

## 📖 The Story (a school project)

We're students at **Protypo EPAL Katerini**, from the **Informatics (Πληροφορική)** and **Electrical (Ηλεκτρολογία)** departments. In our class we write **Python 2.7.16** in **VS Code**, for some reason. 🤷

Python 2 was retired in 2020, and modern VS Code has clearly moved on without telling us. So every lesson turns into a little boss fight:

- 🎄 **Pylance lights up valid code like a Christmas tree.** Perfectly fine `print "γεια σου"`, `raw_input()` and `xrange()` get red squiggles, because Pylance only speaks Python 3.
- 💥 **`x = input("γεια τι κανεις")` explodes three different ways.**
  1. Missing `# -*- coding: utf-8 -*-` → *SyntaxError: Non-ASCII character '\xce' ... no encoding declared*
  2. In Python 2, `input()` tries to **run** whatever you type as code, so typing `καλα` becomes a crash.
  3. Windows consoles choke on Greek encoding (`cp65001`, ASCII codec errors, weird symbols instead of letters).
- 🟨 **Yellow boxes around Greek letters** like `σου`, because VS Code thinks the Greek `ο` is a sneaky Latin `o`.
- 🎨 **Turning Pylance off takes the colors with it**, and code goes back to plain, boring highlighting.

So we built an extension that fixes **all of it**. You plug in a USB drive at school, install one `.vsix`, and actually code in peace. 😎

---

## 📸 Screenshots

**Live run on Python 2.7.16, with Greek input and output in the integrated terminal.** Valid 2.7 code, no false errors, and `input("γεια τι κανεις")` happily accepts `καλα`.

![Live Python 2.7.16 run with Greek input/output](docs/screenshot-vscode-clean-2716.png)

**Modern semantic colors on Python 2.7 Greek code.** `sys` and `ValueError` in teal, builtins like `input`, `raw_input`, `xrange` and `len` in yellow, variables in light blue, keywords in purple. It looks like the latest Python, just with 2.7 under the hood. *(The yellow "1" in the explorer is the test file's deliberate `print(1, 2)` trap on line 24, which is there so you can see the warning work.)*

![Modern semantic syntax colors on Python 2.7 code](docs/screenshot-vscode-colors-2716.png)

---

## ✨ What it fixes

- ✅ **Zero Pylance false errors.** "Enable Python 2.7 Mode" turns off the Python 3 checker for your workspace, and you can restore it any time.
- 🔍 **Real Python 2.7 syntax checking.** It runs *your own* Python 2.7 compiler, so errors are genuine 2.7 errors with exact positions.
- 🏷️ **Auto UTF-8 header on save.** Files with Greek text get `# -*- coding: utf-8 -*-` added for you.
- ▶️ **Greek-safe Run button.** It uses a UTF-8 wrapper, the Safe `input()` fallback (numbers stay numbers, Greek text doesn't crash), Windows `WriteConsoleW` / `ReadConsoleW` Unicode console I/O and the `cp65001` fix.
- 🎨 **Modern semantic syntax colors** for variables, parameters, functions, classes, modules and 2.7 builtins.
- 🟨 **No more yellow boxes on Greek letters.** Ambiguous-character highlighting is turned off for Python files.
- 🔧 **Quick fixes** for the `print(a, b)` tuple trap, integer division (`5 / 2`), mixed tabs/spaces, `input()` vs `raw_input()`, byte-string traps like `len("γεια") == 8`, and Python 3-only syntax.
- 💡 **Autocomplete, hover docs and 20 snippets** for Python 2.7, plus auto-detection of Python 2.7 on Windows and macOS.

---

## 🚀 Quick install (for classmates)

### 1. Get Python 2.7.16 (skip if it's already installed)

**Windows:** open PowerShell and paste this one line:

```powershell
Invoke-WebRequest -Uri "https://www.python.org/ftp/python/2.7.16/python-2.7.16.amd64.msi" -OutFile "$env:TEMP\py27.msi"; msiexec /i "$env:TEMP\py27.msi" /qb ADDLOCAL=ALL
```

Then reopen the terminal and check with `C:\Python27\python.exe --version`.

**Mac:** grab the macOS 64-bit installer from [python.org](https://www.python.org/downloads/release/python-2716/).

### 2. Install the extension from the `.vsix`

Build it yourself (see below) or grab `python27-complete-1.0.0.vsix` from the USB drive. Then either:

- In VS Code, open **Extensions** (`Ctrl+Shift+X` / `Cmd+Shift+X`), click the **`...`** menu, choose **Install from VSIX...** and pick the file.
- Or from a terminal: `code --install-extension python27-complete-1.0.0.vsix`

### 3. Turn on the mode and run

Open a `.py` file (try `test_all_py27_problems.py`), click **Enable Python 2.7 Mode** when asked, check that the status bar says **Python 2.7.16**, and press the **▶ play button** at the top right. More detail is in [`INSTALL.txt`](INSTALL.txt).

---

## 🛠️ Build & test from source

```bash
git clone https://github.com/AnastSid1/vscode-python27-complete.git
cd vscode-python27-complete
PY27=/path/to/python2.7 npm test          # unit + live Python 2.7 tests
npx @vscode/vsce package --no-dependencies  # builds python27-complete-1.0.0.vsix
```

See [`TESTING.md`](TESTING.md) for the full test setup, and [`CHANGELOG.md`](CHANGELOG.md) for release notes.

---

## ⚠️ Small notes

- The Windows shortcut `Ctrl+Alt+2` is the same as `AltGr+2` on a Greek keyboard. If it types a character instead, use the ▶ play button.
- The Windows-specific parts were unit-tested, and the live run was tested on Linux with Python 2.7.16. If something weird shows up on a school PC, open an issue!
- Works offline. No account needed.

---

Made with 💙 at **Protypo EPAL Katerini**. MIT License.
