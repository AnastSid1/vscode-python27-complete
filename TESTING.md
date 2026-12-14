# Testing (not shipped in the .vsix)

- `npm test` runs unit tests (analyzer, shell commands, interpreter candidates), live Python 2.7 tests (helpers/runner/checker; set PY27=/path/to/python2.7) and a mock-VS-Code integration test.
- `PY27=/path/to/python2.7 node test/run-vscode-host.js` starts a real VS Code (default /workspace/vscode-test-env/VSCode-linux-x64, override with VSCODE_DIR) under xvfb and runs test/vscode-host/index.js inside the extension host.
- `test_all_py27_problems.py` and `test_no_header_greek.py` are the manual school test files: open them in VS Code and press the play button (type: καλα, 5, Μαρία).
- Package: `npx @vscode/vsce package --no-dependencies --allow-missing-repository`
