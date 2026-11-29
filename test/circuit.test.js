const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const canonicalKey = html.slice(
  html.indexOf('    function getCanonicalKey('),
  html.indexOf('    /**\n     * Extracts sorted unique variables')
);
const circuitRenderer = html.slice(
  html.indexOf('    function renderCircuitSvg('),
  html.indexOf('    // ============================================================================\n    // 5. INTERACTIVE')
);
const context = { currentState: {}, circuitContainer: {} };
vm.runInNewContext(`${canonicalKey}\n${circuitRenderer}`, context);

const variable = name => ({ type: 'VAR', name });
const and = { type: 'AND', left: variable('A'), right: variable('B') };

for (const [name, ast, variables] of [
  ['final output', and, ['A', 'B']],
  ['downstream gate', { type: 'OR', left: and, right: variable('C') }, ['A', 'B', 'C']]
]) {
  test(`AND gate connects to its ${name}`, () => {
    context.renderCircuitSvg('Q', ast, variables);
    const svg = context.currentState.lastGeneratedSvg;
    const gate = svg.match(/<g class="gate-and">\s*<path d="M ([\d.]+) ([\d.]+) L ([\d.]+) [\d.]+ A ([\d.]+) [\d.]+/);
    assert.ok(gate, 'AND gate path exists');
    const [, , top, arcStart, radius] = gate.map(Number);
    const tipX = arcStart + radius;
    const tipY = top + radius;
    assert.match(svg, new RegExp(`<path d="M ${tipX} ${tipY} L `));
  });
}
