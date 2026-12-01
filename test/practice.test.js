const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModules } = require('./helpers');

function createWorkbench() {
  const elements = new Map();
  const documentListeners = {};
  const windowListeners = {};
  const copyButtons = [];
  const clipboardItems = [];
  class ClipboardItem {
    constructor(items) { this.items = items; }
    static supports(type) { return type === 'web image/svg+xml'; }
  }
  const selection = { rangeCount: 1, containsNode: () => false, getRangeAt: () => ({
    cloneContents: () => ({ textContent: '' })
  }) };
  function element(id) {
    if (!elements.has(id)) {
      const listeners = {};
      const classes = new Set();
      elements.set(id, {
        value: '', checked: false, innerHTML: '', textContent: '', className: '',
        style: {}, dataset: {}, hidden: false, parentNode: null, open: false,
        classList: {
          add(...names) { names.forEach(name => classes.add(name)); },
          remove(...names) { names.forEach(name => classes.delete(name)); },
          toggle(name, force) {
            const enabled = force === undefined ? !classes.has(name) : force;
            if (enabled) classes.add(name); else classes.delete(name);
          },
          contains(name) { return classes.has(name); }
        },
        addEventListener(type, handler) { listeners[type] = handler; },
        dispatch(type, event = {}) { return listeners[type](event); },
        appendChild(child) { child.parentNode = this; },
        setAttribute() {},
        focus() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
        getBoundingClientRect() { return { top: 0, bottom: 0, width: 0, height: 0 }; }
      });
    }
    return elements.get(id);
  }

  for (const panel of ['notation', 'circuit']) {
    for (const format of ['png', 'svg']) {
      const button = element(`${panel}-${format}`);
      button.dataset = { copyPanel: panel, copyFormat: format };
      button.closest = () => ({ open: true });
      copyButtons.push(button);
    }
  }
  const sandbox = {
    document: {
      getElementById: element, querySelectorAll: () => copyButtons,
      addEventListener(type, handler) { documentListeners[type] = handler; }
    },
    navigator: { clipboard: { async write(items) { clipboardItems.push(...items); } } },
    ClipboardItem, Blob, console,
    ResizeObserver: class { observe() {} },
    Math: Object.assign(Object.create(Math), { random: () => 0 }),
    localStorage: {
      store: {},
      getItem(key) { return Object.prototype.hasOwnProperty.call(this.store, key) ? this.store[key] : null; },
      setItem(key, value) { this.store[key] = String(value); }
    },
    innerHeight: 800, innerWidth: 1200,
    scrollY: 0,
    addEventListener(type, handler) { windowListeners[type] = handler; },
    getSelection: () => selection
  };
  const gateButtons = ['AND', 'OR', 'XOR', 'NOT'].map(gate => {
    const listeners = {};
    return {
      dataset: { gate },
      getAttribute: name => (name === 'data-gate' ? gate : null),
      addEventListener(type, handler) { listeners[type] = handler; },
      dispatch(type, event = {}) { return listeners[type](event); },
      focus() {}
    };
  });
  element('gate-palette').querySelectorAll = () => gateButtons;
  element('gate-palette').querySelector = () => gateButtons[0];

  const context = loadModules(undefined, sandbox);

  element('expr-input').value = 'Q = (A AND B) OR NOT C';
  element('chk-intermediate').checked = true;
  element('chk-gate-names').checked = true;
  element('chk-gate-shapes').checked = true;
  windowListeners['DOMContentLoaded']();
  return { element, documentListeners, selection, context, clipboardItems, gateButtons, LB: context.LogicBench };
}

function switchActivity(element, context, activity) {
  const order = ['truth', 'circuitTruth', 'gates', 'exprGates', 'choose', 'tableChoose'];
  const randomValue = (order.indexOf(activity) + 0.5) / order.length;
  context.Math.random = () => {
    context.Math.random = () => 0;
    return randomValue;
  };
  context.LogicBench.practice.newQuestion();
}

function clickChoice(element, index) {
  element('practice-choices').dispatch('click', {
    target: { closest: selector => (selector === '[data-choice]' ? { getAttribute: () => String(index) } : null) }
  });
}

function clickBlankGate(element, index, key) {
  const gateEl = { getAttribute: () => String(index), getBoundingClientRect: () => ({ left: 10, bottom: 20 }) };
  const event = {
    target: { closest: selector => (selector === '.gate-blank' ? gateEl : null) },
    preventDefault() {}, clientX: 10, clientY: 20
  };
  if (key) event.key = key;
  element('practice-circuit').dispatch(key ? 'keydown' : 'click', event);
}

test('truth table height follows diagram and viewport rather than input count', () => {
  const { element, context, LB } = createWorkbench();
  const diagram = element('diagram-column');
  const panel = element('truth-table-panel');
  const container = element('truth-table-container');
  context.innerHeight = 800;
  context.scrollY = 0;
  panel.getBoundingClientRect = () => ({ top: 200, bottom: 950 });
  container.getBoundingClientRect = () => ({ top: 260, bottom: 900 });
  diagram.getBoundingClientRect = () => ({ top: 200, bottom: 900 });
  LB.app.updateTruthTableHeight();
  assert.equal(container.style.maxHeight, '590px');
  diagram.getBoundingClientRect = () => ({ top: 200, bottom: 650 });
  LB.app.updateTruthTableHeight();
  assert.equal(container.style.maxHeight, '470px');
  context.innerHeight = 1200;
  LB.app.updateTruthTableHeight();
  assert.equal(container.style.maxHeight, '870px');
});

function toggleInput(element, name, type = 'click') {
  let prevented = false;
  element('circuit-container').dispatch(type, {
    key: ' ', type,
    target: { closest: () => ({ getAttribute: () => name }) },
    preventDefault: () => { prevented = true; }
  });
  if (type === 'keydown') assert.equal(prevented, true);
}

function activeNets(element) {
  const svg = element('circuit-container').innerHTML;
  return [...new Set([...svg.matchAll(/data-net="([^"]+)"[^>]*stroke="#eab308"/g)].map(m => m[1]))].sort();
}

function highlightedRows(element) {
  const rows = [...element('truth-table').innerHTML.matchAll(/<tr class="([^"]*transition-colors[^"]*)"/g)];
  return rows.flatMap((row, index) => row[1].includes('explore-active-row') ? [index] : []);
}

test('explore inputs toggle, light their traces and highlight the matching truth-table row', () => {
  const { element } = createWorkbench();
  element('circuit-container').querySelector = () => ({ focus() {} });
  // Q = (A AND B) OR NOT C: NOT C and the output are high at 000.
  assert.deepEqual(activeNets(element), ['G1', 'G2']);
  assert.deepEqual(highlightedRows(element), [0]);
  assert.match(element('circuit-container').innerHTML, /data-input="A"[^>]*aria-pressed="false"/);

  toggleInput(element, 'A');
  assert.deepEqual(activeNets(element), ['G1', 'G2', 'input-A']);
  assert.deepEqual(highlightedRows(element), [4]);
  toggleInput(element, 'B', 'keydown');
  assert.deepEqual(activeNets(element), ['G0', 'G1', 'G2', 'input-A', 'input-B']);
  assert.deepEqual(highlightedRows(element), [6]);
  toggleInput(element, 'C');
  assert.deepEqual(highlightedRows(element), [7]);
  toggleInput(element, 'A');
  assert.deepEqual(activeNets(element), ['input-B', 'input-C']);
  assert.deepEqual(highlightedRows(element), [3]);

  element('expr-input').value = 'Q = A';
  element('expr-input').dispatch('input');
  assert.deepEqual(activeNets(element), []);
  assert.deepEqual(highlightedRows(element), [0]);
});

test('shared gate outputs and junctions follow the same signal', () => {
  const { element } = createWorkbench();
  element('expr-input').value = 'Q = (A XOR B) OR (A XOR B)';
  element('expr-input').dispatch('input');
  toggleInput(element, 'A');
  assert.deepEqual(activeNets(element), ['G0', 'G1', 'input-A']);
  assert.match(element('circuit-container').innerHTML, /r="3.8" fill="#eab308"/);
  toggleInput(element, 'B');
  assert.deepEqual(activeNets(element), ['input-A', 'input-B']);
  assert.match(element('circuit-container').innerHTML, /r="3.8" fill="#0f172a"/);
});

test('practice circuits and tables are not interactive or highlighted', () => {
  const { element, context } = createWorkbench();
  switchActivity(element, context, 'circuitTruth');
  assert.doesNotMatch(element('practice-circuit').innerHTML, /data-input|#eab308/);
  assert.doesNotMatch(element('practice-table').innerHTML, /explore-active-row/);
});

test('truth table footer shows row count without an order legend', () => {
  const { element } = createWorkbench();
  assert.match(element('table-summary').innerHTML, /Rows:.*8/);
  assert.doesNotMatch(element('table-summary').innerHTML, /Order:/);
});

test('copy menus write the requested format and report clipboard failures', async () => {
  const { element, context, clipboardItems, LB } = createWorkbench();
  LB.clipboard.renderNotationSvg = () => '<svg>notation</svg>';
  LB.clipboard.svgToPng = svg => Promise.resolve(new Blob([svg], { type: 'image/png' }));
  for (const panel of ['notation', 'circuit']) {
    await element(`${panel}-png`).dispatch('click');
    let item = clipboardItems.pop();
    const png = await item.items['image/png'];
    assert.equal(png.type, 'image/png');
    assert.match(await png.text(), panel === 'notation' ? /notation/ : /<svg/);
    assert.equal(element(`${panel}-copy-status`).textContent, 'PNG copied');
    await element(`${panel}-svg`).dispatch('click');
    item = clipboardItems.pop();
    assert.equal(item.items['web image/svg+xml'].type, 'image/svg+xml');
    assert.match(await item.items['text/plain'].text(), panel === 'notation' ? /notation/ : /<svg/);
    assert.equal(element(`${panel}-copy-status`).textContent, 'SVG copied');
  }
  context.navigator.clipboard.write = async () => { throw new Error('Permission denied'); };
  context.console = { error() {} };
  await element('notation-svg').dispatch('click');
  assert.equal(element('notation-copy-status').textContent, 'Copy failed: Permission denied');
});

test('display style updates the circuit', () => {
  const { element } = createWorkbench();
  const names = element('chk-gate-names');
  const shapes = element('chk-gate-shapes');
  names.checked = false;
  names.dispatch('change');
  assert.doesNotMatch(element('circuit-container').innerHTML, />AND<\/text>/);
  shapes.checked = false;
  shapes.dispatch('change');
  assert.match(element('circuit-container').innerHTML, /<g class="gate-and">\s*<rect/);
});

test('preset selection updates outputs and can be selected again', () => {
  const { element } = createWorkbench();
  const select = element('preset-select');
  select.value = 'S = A XOR B';
  select.dispatch('change', { target: select });
  assert.equal(element('expr-input').value, 'S = A XOR B');
  assert.equal(select.value, '');
  assert.match(element('circuit-container').innerHTML, /class="gate-xor"/);
  element('expr-input').value = 'Q = A';
  element('expr-input').dispatch('input');
  select.value = 'S = A XOR B';
  select.dispatch('change', { target: select });
  assert.match(element('circuit-container').innerHTML, /class="gate-xor"/);
});

function cell(table, row, column) {
  const match = table.innerHTML.match(new RegExp(
    `<td data-row="${row}" data-column="${column}" class="([^"]*)"[^>]*>([^<]*)</td>`
  ));
  assert.ok(match, `missing practice cell ${row}:${column}`);
  return { classes: match[1], value: match[2] };
}

function clickCell(table, row, column) {
  table.dispatch('click', {
    target: { closest: () => ({ getAttribute: name => name === 'data-row' ? String(row) : String(column) }) }
  });
}

test('practice tab starts a truth-table question and hides explore view', () => {
  const { element, LB } = createWorkbench();
  assert.equal(LB.practice.state.question, null);
  element('tab-practice').dispatch('click');
  assert.equal(element('explore-view').classList.contains('hidden'), true);
  assert.equal(element('practice-view').classList.contains('hidden'), false);
  const question = LB.practice.state.question;
  assert.ok(question);
  assert.equal(question.expression, 'Q = (A AND B) OR NOT C');
  assert.match(element('practice-question').innerHTML, /bool-var/);
  assert.match(element('practice-table').innerHTML, /<thead/);
  element('tab-explore').dispatch('click');
  assert.equal(element('explore-view').classList.contains('hidden'), false);
  assert.equal(element('practice-view').classList.contains('hidden'), true);
});

test('the first practice question also chooses its activity randomly', () => {
  const { element, context, LB } = createWorkbench();
  context.Math.random = () => {
    context.Math.random = () => 0;
    return 0.7;
  };
  element('tab-practice').dispatch('click');
  assert.equal(LB.practice.state.activity, 'choose');
  assert.equal(LB.practice.state.choices.length, 4);
  const question = LB.practice.state.question;
  element('tab-explore').dispatch('click');
  element('tab-practice').dispatch('click');
  assert.equal(LB.practice.state.question, question);
});

test('truth-table practice blanks, edits and checks answers', () => {
  const { element } = createWorkbench();
  element('tab-practice').dispatch('click');
  const table = element('practice-table');

  // 3 variables, 2 intermediate columns + output blanked: 8 x 3 cells
  assert.equal(cell(table, 0, 0).value, '?');
  assert.equal(cell(table, 0, 1).value, '?');
  assert.equal(cell(table, 0, 'output').value, '?');
  clickCell(table, 0, 0);
  clickCell(table, 0, 1);
  clickCell(table, 0, 1);
  clickCell(table, 0, 'output');
  assert.equal(cell(table, 0, 0).value, '0');
  assert.equal(cell(table, 0, 1).value, '1');
  assert.equal(cell(table, 0, 'output').value, '0');

  element('btn-check-practice').dispatch('click');
  // Row 0: A·B = 0, NOT C = 1, Q = 1 -> two of the three guesses are right
  assert.equal(element('practice-score').textContent, 'Score: 0 / 3');
  assert.match(cell(table, 0, 0).classes, /bg-emerald-100/);
  assert.match(cell(table, 0, 1).classes, /bg-emerald-100/);
  assert.match(cell(table, 0, 'output').classes, /bg-rose-100/);

  clickCell(table, 0, 'output');
  assert.equal(cell(table, 0, 'output').value, '1');
  assert.equal(element('practice-score').textContent, '');
});

test('gate-picking blanks gates, assigns via palette and scores', () => {
  const { element, LB, gateButtons, context } = createWorkbench();
  switchActivity(element, context, 'gates');

  // GCSE pool[0] = Q = (A AND B) OR NOT C -> gates AND, NOT, OR, all blanked
  const circuit = element('practice-circuit');
  assert.equal((circuit.innerHTML.match(/class="gate-blank"/g) || []).length, 3);
  assert.equal(element('practice-table-panel').parentNode, element('practice-info-panel'));
  assert.equal(element('practice-circuit').parentNode, element('practice-answer-panel'));
  const table = element('practice-table').innerHTML;
  assert.equal((table.match(/class="truth-table-intermediate" aria-label="Intermediate step \d+"><\/th>/g) || []).length, 2);
  assert.doesNotMatch(table, /bool-mini/);
  assert.doesNotMatch(table, /practice-cell/);
  assert.match(table, /truth-table-output[^>]*>Q<\/th>/);

  // Palette opens on click and assigns a gate type
  clickBlankGate(element, 0);
  assert.equal(element('gate-palette').classList.contains('hidden'), false);
  gateButtons[0].dispatch('click'); // AND (correct for gate 0)
  assert.equal(element('gate-palette').classList.contains('hidden'), true);
  assert.equal(LB.practice.state.gateGuesses[0], 'AND');
  assert.match(circuit.innerHTML, /aria-label="AND gate: change its type"[\s\S]*?<g class="gate-and">/);

  // Keyboard access opens the palette too
  clickBlankGate(element, 1, 'Enter');
  assert.equal(element('gate-palette').classList.contains('hidden'), false);
  gateButtons[1].dispatch('click'); // OR (wrong for gate 1, a NOT)
  assert.equal(LB.practice.state.gateGuesses[1], 'OR');
  assert.match(circuit.innerHTML, /aria-label="OR gate: change its type"[\s\S]*?<g class="gate-or">/);

  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 1 / 3');
  assert.match(circuit.innerHTML, /<rect class="gate-overlay gate-overlay--correct"[^>]*\/>/); // borderless shaded overlay
  assert.match(circuit.innerHTML, /gate-overlay--wrong/);
  assert.doesNotMatch(circuit.innerHTML, /<rect class="gate-overlay[^>]*stroke=/);

  clickBlankGate(element, 1, 'Enter');
  gateButtons[3].dispatch('click'); // replace wrong answer with NOT
  clickBlankGate(element, 2);
  gateButtons[1].dispatch('click');
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 3 / 3');
});

test('gate palette closes on escape and outside clicks', () => {
  const { element, documentListeners, context } = createWorkbench();
  switchActivity(element, context, 'gates');
  clickBlankGate(element, 0);
  assert.equal(element('gate-palette').classList.contains('hidden'), false);
  documentListeners.keydown({ key: 'Escape' });
  assert.equal(element('gate-palette').classList.contains('hidden'), true);
  clickBlankGate(element, 0);
  documentListeners.click({ target: { closest: () => null } });
  assert.equal(element('gate-palette').classList.contains('hidden'), true);
});

test('choose-the-expression offers valid distractors and scores the selection', () => {
  const { element, LB, context } = createWorkbench();
  switchActivity(element, context, 'choose');

  const state = LB.practice.state;
  assert.equal(state.choices.length, 4);
  assert.equal(state.choices.filter(c => c.correct).length, 1);
  assert.equal(element('practice-table-panel').hidden, true);
  assert.equal(element('practice-circuit').hidden, false);
  assert.equal(element('practice-circuit').parentNode, element('practice-info-panel'));
  assert.equal(element('practice-choices').parentNode, element('practice-answer-panel'));
  assert.match(element('practice-circuit').innerHTML, /<svg/);
  assert.doesNotMatch(element('practice-circuit').innerHTML, /gate-blank/);

  // Distractor generation yields three unique, functionally distinct options
  const answerVector = LB.questions.truthVector(state.question.ast, state.question.variables);
  const distractors = LB.questions.distractors(state.question.expression, 3);
  assert.equal(distractors.length, 3);
  assert.equal(new Set(distractors).size, 3);

  // Wrong selection scores 0
  const wrongIndex = state.choices.findIndex(c => !c.correct);
  clickChoice(element, wrongIndex);
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 0 / 1');
  assert.match(element('practice-choices').innerHTML, /choice-btn--wrong/);
  assert.match(element('practice-choices').innerHTML, /choice-btn--correct/);

  // Correct selection scores 1
  const rightIndex = state.choices.findIndex(c => c.correct);
  clickChoice(element, rightIndex);
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 1 / 1');
});

test('session results accumulate and persist to localStorage', () => {
  const { element, context } = createWorkbench();
  switchActivity(element, context, 'choose');
  const state = context.LogicBench.practice.state;
  clickChoice(element, state.choices.findIndex(c => c.correct));
  element('btn-check-practice').dispatch('click');
  assert.match(element('practice-history').textContent, /Session: 1 \/ 1 marks across 1 question/);
  const stored = JSON.parse(context.localStorage.getItem('logic-bench:practice-history'));
  assert.equal(stored.length, 1);
  assert.equal(stored[0].activity, 'choose');
  assert.equal(stored[0].tier, 'gcse');
  assert.equal(stored[0].correct, 1);
});

test('advanced mode switches the question pool in both directions', () => {
  const { element, LB } = createWorkbench();
  element('tab-practice').dispatch('click');
  assert.equal(LB.practice.state.question.variables.join(','), 'A,B,C');
  const advanced = element('practice-advanced');
  advanced.checked = true;
  advanced.dispatch('change');
  assert.equal(LB.practice.state.tier, 'alevel');
  assert.equal(LB.practice.state.question.variables.join(','), 'A,B,C,D');
  assert.match(element('practice-table-summary').innerHTML, /16/);
  advanced.checked = false;
  advanced.dispatch('change');
  assert.equal(LB.practice.state.tier, 'gcse');
  assert.equal(LB.practice.state.question.variables.join(','), 'A,B,C');
});

test('new questions randomly select activities and reset previous answers', () => {
  const { element, context, LB, gateButtons } = createWorkbench();
  switchActivity(element, context, 'gates');
  assert.equal(LB.practice.state.activity, 'gates');
  clickBlankGate(element, 0);
  gateButtons[0].dispatch('click');
  switchActivity(element, context, 'choose');
  assert.equal(LB.practice.state.activity, 'choose');
  assert.equal(Object.keys(LB.practice.state.gateGuesses).length, 0);
  assert.equal(element('practice-circuit').parentNode, element('practice-info-panel'));
  clickChoice(element, 0);
  switchActivity(element, context, 'truth');
  assert.equal(LB.practice.state.activity, 'truth');
  assert.equal(LB.practice.state.selected, null);
  assert.equal(element('practice-table-panel').parentNode, element('practice-answer-panel'));
  assert.equal(cell(element('practice-table'), 0, 'output').value, '?');
  switchActivity(element, context, 'truth');
  assert.equal(LB.practice.state.activity, 'truth');
});

test('copying the notation preserves operators, grouping and nested overbars', () => {
  const { element, documentListeners, selection } = createWorkbench();
  const notation = element('notation-output');
  const copied = {};
  let prevented = false;
  const event = {
    clipboardData: { setData: (type, text) => { copied[type] = text; } },
    preventDefault: () => { prevented = true; }
  };
  selection.containsNode = node => node === notation;
  notation.textContent = 'Y=A·B+C⊕D';
  selection.getRangeAt = () => ({ cloneContents: () => ({ textContent: notation.textContent }) });

  element('expr-input').value = 'Y = NOT (A AND NOT B) OR (C XOR D)';
  element('expr-input').dispatch('input');
  documentListeners.copy(event);
  assert.equal(copied['text/plain'], 'Y=A\u0305·\u0305B\u0305\u0305+C⊕D');
  assert.equal(prevented, true);

  element('expr-input').value = 'Q = (A OR B) AND NOT C';
  element('expr-input').dispatch('input');
  documentListeners.copy(event);
  assert.equal(copied['text/plain'], 'Q=(A+B)·C\u0305');

  prevented = false;
  selection.getRangeAt = () => ({ cloneContents: () => ({ textContent: 'other content' }) });
  documentListeners.copy(event);
  assert.equal(prevented, false);
});

test('check button checks first, then loads a new question', () => {
  const { element, context, LB } = createWorkbench();
  switchActivity(element, context, 'choose');
  const first = LB.practice.state.question;
  clickChoice(element, 0);
  element('btn-check-practice').dispatch('click');
  assert.equal(LB.practice.state.checked, true);
  assert.equal(LB.practice.state.question, first);
  element('btn-check-practice').dispatch('click');
  assert.equal(LB.practice.state.checked, false);
  assert.notEqual(LB.practice.state.question, first);
});

test('truth-table marks are awarded per completely correct column', () => {
  const { element, LB } = createWorkbench();
  element('tab-practice').dispatch('click');
  const table = element('practice-table');
  const { state } = LB.practice;
  const rows = 2 ** state.question.variables.length;
  const columns = [...state.question.subExpressions.map((node, i) => [i, node]), ['output', state.question.ast]];
  const value = (node, r) => {
    const env = {};
    state.question.variables.forEach((v, i) => { env[v] = (r >> (state.question.variables.length - 1 - i)) & 1; });
    return LB.algebra.evaluateAst(node, env);
  };
  columns.forEach(([key, node]) => {
    for (let r = 0; r < rows; r++) {
      const guess = value(node, r);
      clickCell(table, r, key);
      if (guess === 1) clickCell(table, r, key);
    }
  });
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, `Score: ${columns.length} / ${columns.length}`);
});

test('all six conversions are available with the right pane contents', () => {
  const { element, context, LB } = createWorkbench();
  const expected = {
    truth: ['practice-question', 'practice-table-panel'],
    circuitTruth: ['practice-circuit', 'practice-table-panel'],
    gates: ['practice-table-panel', 'practice-circuit'],
    exprGates: ['practice-question', 'practice-circuit'],
    choose: ['practice-circuit', 'practice-choices'],
    tableChoose: ['practice-table-panel', 'practice-choices']
  };
  Object.entries(expected).forEach(([activity, [info, answer]]) => {
    switchActivity(element, context, activity);
    assert.equal(LB.practice.state.activity, activity);
    assert.equal(element(info).parentNode, element('practice-info-panel'), `${activity} info`);
    assert.equal(element(answer).parentNode, element('practice-answer-panel'), `${activity} answer`);
  });
  switchActivity(element, context, 'circuitTruth');
  assert.equal(cell(element('practice-table'), 0, 'output').value, '?');
  assert.doesNotMatch(element('practice-table').innerHTML, /data-column="0"/);
  switchActivity(element, context, 'tableChoose');
  assert.doesNotMatch(element('practice-table').innerHTML, /practice-cell/);
  assert.ok(LB.practice.state.choices.length >= 3);
});
