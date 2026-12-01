const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MODULES = ['parser.js', 'algebra.js', 'circuit.js', 'truth-table.js', 'clipboard.js', 'questions.js', 'practice.js', 'main.js'];

function loadModules(files = MODULES, sandbox = {}) {
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of files) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');
    vm.runInContext(source, sandbox, { filename: `js/${file}` });
  }
  return sandbox;
}

module.exports = { loadModules, MODULES };
