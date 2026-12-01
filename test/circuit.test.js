const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModules } = require('./helpers');

const context = loadModules(['parser.js', 'algebra.js', 'circuit.js']);
const LB = context.LogicBench;

function renderCircuitSvg(outputName, ast, variables, options) {
  const ctx = { state: { outputName, ast, variables }, dom: { circuitContainer: {} } };
  LB.circuit.render(ctx, options);
  context.currentState = ctx.state;
  return ctx.state.lastGeneratedSvg;
}
context.currentState = {};
context.parseExpression = LB.parser.parseExpression;
const variable = name => ({ type: 'VAR', name });
const and = { type: 'AND', left: variable('A'), right: variable('B') };

test('a chosen practice gate displays the guessed symbol rather than the answer', () => {
  const { ast, outputName } = context.parseExpression('Q = A AND B');
  for (const guess of ['AND', 'OR', 'XOR', 'NOT']) {
    const svg = renderCircuitSvg(outputName, ast, ['A', 'B'], {
      practice: { blanks: new Set([0]), guesses: { 0: guess }, checked: false }
    });
    assert.match(svg, new RegExp(`<g class="gate-${guess.toLowerCase()}">`));
    assert.match(svg, new RegExp(`aria-label="${guess} gate: change its type"`));
    assert.doesNotMatch(svg, /stroke-dasharray/);
    if (guess !== 'AND') assert.doesNotMatch(svg, /class="gate-and"/);
  }
});

test('larger gates use a compact layout for a short chain', () => {
  const { ast, outputName } = context.parseExpression('Q = NOT NOT A');
  renderCircuitSvg(outputName, ast, ['A']);
  const svg = context.currentState.lastGeneratedSvg;
  assert.equal((svg.match(/scale\(1\.5\)/g) || []).length, 2);
  const width = Number(svg.match(/viewBox="0 0 ([\d.]+)/)[1]);
  assert.ok(width < 514, `diagram width ${width} should be smaller than the previous layout`);
});

for (const showShapes of [true, false]) {
  test(`gate, wire and pad strokes match (${showShapes ? 'symbols' : 'rectangles'})`, () => {
    const { ast, outputName } = context.parseExpression('Q = (A AND B) OR (NOT C XOR D)');
    renderCircuitSvg(outputName, ast, ['A', 'B', 'C', 'D'], { showShapes });
    const svg = context.currentState.lastGeneratedSvg;
    const wireWidths = [...svg.matchAll(/<path[^>]+data-net="[^"]+"[^>]+stroke-width="([^"]+)"/g)];
    const padWidths = [...svg.matchAll(/<g class="(?:input|output)-pin">\s*<rect[^>]+stroke-width="([^"]+)"/g)];
    const gates = [...svg.matchAll(/<g transform="[^"]*scale\(([\d.]+)\)[^"]*">\s*<g class="gate-(?:and|or|not|xor)">([\s\S]*?)<\/g>/g)];
    assert.ok(wireWidths.length > 0);
    assert.equal(padWidths.length, 5);
    assert.equal(gates.length, 4);
    for (const width of [...wireWidths, ...padWidths]) assert.equal(Number(width[1]), 2);
    for (const [, scale, content] of gates) {
      const widths = [...content.matchAll(/stroke-width="([^"]+)"/g)];
      assert.ok(widths.length > 0);
      for (const width of widths) assert.equal(Number(width[1]) * Number(scale), 2);
    }
  });
}

for (const [name, ast, variables] of [
  ['final output', and, ['A', 'B']],
  ['downstream gate', { type: 'OR', left: and, right: variable('C') }, ['A', 'B', 'C']]
]) {
  test(`AND gate connects to its ${name}`, () => {
    renderCircuitSvg('Q', ast, variables);
    const svg = context.currentState.lastGeneratedSvg;
    const gate = svg.match(/<g class="gate-and">\s*<path d="M ([\d.]+) ([\d.]+) L ([\d.]+) [\d.]+ A ([\d.]+) [\d.]+/);
    assert.ok(gate, 'AND gate path exists');
    const [, left, top, arcStart, radius] = gate.map(Number);
    const tipX = left + (arcStart + radius - left) * 1.5;
    const tipY = top + radius;
    assert.match(svg, new RegExp(`<path d="M ${tipX} ${tipY} L `));
  });
}

function diagramGeometry(svg) {
  const segments = [];
  for (const match of svg.matchAll(/<path d="([^"]+)" data-net="([^"]+)"/g)) {
    let point;
    for (const command of match[1].matchAll(/([ML]) ([\d.]+) ([\d.]+)/g)) {
      const next = { x: Number(command[2]), y: Number(command[3]) };
      if (command[1] === 'L') segments.push({ net: match[2], from: point, to: next });
      point = next;
    }
  }
  const gates = [];
  for (const match of svg.matchAll(/<g class="gate-(and|or|xor|not)">\s*<(?:path d="M ([\d.]+) ([\d.]+)|polygon points="([\d.]+),([\d.]+)|rect x="([\d.]+)" y="([\d.]+)")/g)) {
    const type = match[1];
    const rectangular = match[6] !== undefined;
    gates.push({
      type,
      x: Number(match[2] ?? match[4] ?? match[6]) + (!rectangular && type === 'xor' ? 6 : 0),
      y: Number(match[3] ?? match[5] ?? match[7]) + (!rectangular && type === 'not' ? 18 : 22)
    });
  }
  return { segments, gates };
}

for (const [expression, variables] of [
  ['Q = ((A OR B) AND NOT (A AND B)) XOR C', ['A', 'B', 'C']],
  ['Q = ((A AND B) OR (A AND B)) XOR (C AND D)', ['A', 'B', 'C', 'D']],
  ['Q = A.B ^ C.!D', ['A', 'B', 'C', 'D']],
  ['Q = A OR (B AND (C XOR NOT D))', ['A', 'B', 'C', 'D']],
  ['Q = A AND A', ['A']]
]) {
  for (const showShapes of [true, false]) test(`routes distinct nets around gates (${showShapes ? 'symbols' : 'rectangles'}): ${expression}`, () => {
    const { ast, outputName } = context.parseExpression(expression);
    renderCircuitSvg(outputName, ast, variables, { showShapes });
    const { segments, gates } = diagramGeometry(context.currentState.lastGeneratedSvg);
    assert.ok(gates.length > 0);
    assert.ok(segments.length > 0);

    for (const segment of segments) {
      const { from, to } = segment;
      assert.ok(from.x === to.x || from.y === to.y, 'wires are orthogonal');
      for (const gate of gates) {
        const x1 = gate.x + 12, x2 = gate.x + 79.5, y1 = gate.y - 31.5, y2 = gate.y + 31.5;
        const crosses = from.y === to.y
          ? from.y > y1 && from.y < y2 && Math.max(from.x, to.x) > x1 && Math.min(from.x, to.x) < x2
          : from.x > x1 && from.x < x2 && Math.max(from.y, to.y) > y1 && Math.min(from.y, to.y) < y2;
        assert.equal(crosses, false, `${segment.net} runs through a gate`);
      }
    }

    for (let i = 0; i < segments.length; i++) {
      for (const b of segments.slice(i + 1)) {
        const a = segments[i];
        if (a.net === b.net) continue;
        const ah = a.from.y === a.to.y;
        const bh = b.from.y === b.to.y;
        if (ah === bh) {
          const sameLine = ah ? a.from.y === b.from.y : a.from.x === b.from.x;
          const ar = ah ? [a.from.x, a.to.x] : [a.from.y, a.to.y];
          const br = bh ? [b.from.x, b.to.x] : [b.from.y, b.to.y];
          assert.ok(!sameLine || Math.max(...ar) <= Math.min(...br) || Math.max(...br) <= Math.min(...ar),
            `${a.net} overlaps ${b.net}`);
        } else {
          const h = ah ? a : b;
          const v = ah ? b : a;
          assert.ok(v.from.x < Math.min(h.from.x, h.to.x) || v.from.x > Math.max(h.from.x, h.to.x) ||
            h.from.y < Math.min(v.from.y, v.to.y) || h.from.y > Math.max(v.from.y, v.to.y),
          `${a.net} crosses ${b.net} without a gap`);
        }
      }
    }
  });
}

for (const showShapes of [true, false]) {
  test(`separately sourced gates avoid crossings and lower detours (${showShapes ? 'symbols' : 'rectangles'})`, () => {
    const { ast, outputName } = context.parseExpression('Q = A.B ^ C.!D');
    const svg = renderCircuitSvg(outputName, ast, ['A', 'B', 'C', 'D'], { showShapes });
    const paths = [...svg.matchAll(/<path d="([^"]+)" data-net="[^"]+"/g)];
    assert.ok(paths.length > 0);
    assert.ok(paths.every(path => !path[1].includes(' M ')), 'no wire crossings');
    const height = Number(svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1]);
    assert.equal(height, 368, 'no lower routing detour');
  });
}

test('half-adder routes each signal to the correct gate pins', () => {
  const { ast, outputName } = context.parseExpression('Q = ((A OR B) AND NOT (A AND B)) XOR C');
  renderCircuitSvg(outputName, ast, ['A', 'B', 'C']);
  const { segments, gates } = diagramGeometry(context.currentState.lastGeneratedSvg);
  const expected = [
    ['or', ['input-A', 'input-B']],
    ['and', ['input-A', 'input-B']],
    ['not', ['G1']],
    ['and', ['G0', 'G2']],
    ['xor', ['G3', 'input-C']]
  ];
  assert.equal(gates.length, expected.length);
  gates.forEach((gate, index) => {
    const [type, nets] = expected[index];
    assert.equal(gate.type, type);
    nets.forEach((net, pin) => {
      const x = gate.x + (type === 'or' ? 7.5 : type === 'xor' ? -1.5 : 0);
      const y = gate.y + (type === 'not' ? 0 : pin === 0 ? -16.5 : 16.5);
      assert.ok(segments.some(s => s.net === net && s.to.x === x && s.to.y === y),
        `${net} must reach ${type} input ${pin}`);
    });
  });
});

test('aligned adjacent gates connect without a drop below the diagram', () => {
  const { ast, outputName } = context.parseExpression('Q = NOT NOT A');
  renderCircuitSvg(outputName, ast, ['A']);
  const { segments, gates } = diagramGeometry(context.currentState.lastGeneratedSvg);
  const wires = segments.filter(segment => segment.net === 'G0');
  assert.equal(gates[0].y, gates[1].y);
  assert.ok(wires.length > 0);
  assert.ok(wires.every(segment => segment.from.y === gates[0].y && segment.to.y === gates[0].y));
  assert.ok(wires.some(segment => segment.to.x === gates[1].x && segment.to.y === gates[1].y));
});

test('adjacent gates in the reported circuit avoid a lower detour', () => {
  const { ast, outputName } = context.parseExpression('Q = ((A OR B) AND NOT (A AND B)) XOR C');
  renderCircuitSvg(outputName, ast, ['A', 'B', 'C']);
  const { segments, gates } = diagramGeometry(context.currentState.lastGeneratedSvg);
  const andGate = gates[1], notGate = gates[2];
  assert.equal(andGate.y, notGate.y);
  assert.ok(segments.filter(segment => segment.net === 'G1').every(segment =>
    segment.from.y === andGate.y && segment.to.y === andGate.y));
});

test('shared signals have visible junctions and connect to each gate input', () => {
  const { ast, outputName } = context.parseExpression('Q = (A AND B) OR (A AND B)');
  renderCircuitSvg(outputName, ast, ['A', 'B']);
  const svg = context.currentState.lastGeneratedSvg;
  assert.equal((svg.match(/class="gate-and"/g) || []).length, 1);
  assert.equal((svg.match(/<circle cx="[^"]+" cy="[^"]+" r="3.8"/g) || []).length, 1);
  const { segments, gates } = diagramGeometry(svg);
  const orGate = gates[1];
  for (const offset of [-16.5, 16.5]) {
    assert.ok(segments.some(segment => segment.net === 'G0' &&
      segment.to.x === orGate.x + 7.5 && segment.to.y === orGate.y + offset));
  }
});

for (const showShapes of [true, false]) {
  for (const showNames of [true, false]) {
    test(`gate names ${showNames}, shapes ${showShapes}`, () => {
      const { ast, outputName } = context.parseExpression('Q = (A AND B) OR (NOT C XOR D)');
      renderCircuitSvg(outputName, ast, ['A', 'B', 'C', 'D'], { showNames, showShapes });
      const svg = context.currentState.lastGeneratedSvg;
      const { segments } = diagramGeometry(svg);

      for (const type of ['and', 'or', 'not', 'xor']) {
        const group = svg.match(new RegExp(`<g class="gate-${type}">([\\s\\S]*?)</g>`));
        assert.ok(group, `${type} gate exists`);
        assert.equal(/<text\b/.test(group[1]), showNames);
        assert.equal(/<rect\b/.test(group[1]), !showShapes);
        if (!showShapes) {
          const rect = group[1].match(/<rect x="([\d.]+)" y="([\d.]+)" width="64" height="44" rx="6"/);
          assert.ok(rect);
          const x = Number(rect[1]), y = Number(rect[2]) + 22;
          const inputYs = type === 'not' ? [y] : [y - 16.5, y + 16.5];
          for (const inputY of inputYs) {
            assert.ok(segments.some(s => s.to.x === x && s.to.y === inputY), `${type} input connected`);
          }
          assert.ok(segments.some(s => s.from.x === x + 96 && s.from.y === y), `${type} output connected`);
        }
      }
      assert.match(svg, /class="input-pin"/);
      assert.match(svg, /class="output-pin"/);
    });
  }
}

test('a blocked input is routed over the top of the gate, not below the diagram', () => {
  const { ast, outputName } = context.parseExpression('Q = A.!B + !A.B');
  const svg = renderCircuitSvg(outputName, ast, ['A', 'B']);
  const height = Number(svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1]);
  const { segments } = diagramGeometry(svg);
  const aTracks = segments.filter(s => s.net === 'input-A' && s.from.y === s.to.y);
  const topRowY = Math.min(...aTracks.map(s => s.from.y));
  assert.ok(topRowY < 40, 'A has a lane above the top gate row');
  assert.ok(segments.every(s => s.from.y > 0 && s.from.y < height), 'all lanes stay inside the canvas');
});
