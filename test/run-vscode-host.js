'use strict';
/* Downloads nothing: uses a VS Code install given by VSCODE_DIR (default /workspace/vscode-test-env/VSCode-linux-x64). */
const cp = require('child_process');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const vscodeDir = process.env.VSCODE_DIR || '/workspace/vscode-test-env/VSCode-linux-x64';
const data = fs.mkdtempSync('/tmp/py27-vscode-');
const result = path.join(data, 'result.txt');
const args = ['-a', path.join(vscodeDir, 'code'), '--no-sandbox', '--disable-gpu', '--disable-workspace-trust',
  '--user-data-dir=' + path.join(data, 'ud'), '--extensions-dir=' + path.join(data, 'ext'),
  '--extensionDevelopmentPath=' + root, '--extensionTestsPath=' + path.join(root, 'test', 'vscode-host', 'index.js'), path.join(data)];
const r = cp.spawnSync('xvfb-run', args, { encoding: 'utf8', timeout: 180000, env: Object.assign({}, process.env, { PY27_HOST_RESULT: result }) });
if (fs.existsSync(result)) console.log(fs.readFileSync(result, 'utf8'));
else console.log((r.stdout || '') + (r.stderr || ''));
process.exit(r.status === 0 ? 0 : 1);
