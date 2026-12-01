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
        showModal() { this.open = true; },
        close() { this.open = false; },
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

function switchToGates(element) {
  // Dispatching the activity change creates the question directly; clicking the
  // practice tab first would advance the deterministic question index.
  const activity = element('practice-activity');
  activity.value = 'gates';
  activity.dispatch('change');
}

function switchActivity(element, activity) {
  const select = element('practice-activity');
  select.value = activity;
  select.dispatch('change');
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

test('truth-table practice blanks, edits, checks and reveals answers', () => {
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
  assert.equal(element('practice-score').textContent, 'Score: 2 / 24');
  assert.match(cell(table, 0, 0).classes, /bg-emerald-100/);
  assert.match(cell(table, 0, 1).classes, /bg-emerald-100/);
  assert.match(cell(table, 0, 'output').classes, /bg-rose-100/);

  element('btn-reveal-answers').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Answers revealed');
  assert.equal(cell(table, 0, 'output').value, '1');
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 24 / 24');
});

test('blank column options change which cells are scored', () => {
  const { element } = createWorkbench();
  element('tab-practice').dispatch('click');
  const table = element('practice-table');

  const intermediate = element('practice-blank-intermediate');
  intermediate.checked = false;
  intermediate.dispatch('change');
  assert.doesNotMatch(table.innerHTML, /data-column="0"[^>]*class="practice-cell/);
  assert.match(table.innerHTML, /bool-mini/); // intermediate columns shown with values
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 0 / 8');

  const output = element('practice-blank-output');
  output.checked = false;
  output.dispatch('change');
  assert.doesNotMatch(table.innerHTML, /practice-cell/);
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 0 / 0');
});

test('settings preserve answers and change gate palette presentation', () => {
  const { element, LB, gateButtons } = createWorkbench();
  element('tab-practice').dispatch('click');
  clickCell(element('practice-table'), 0, 'output');
  element('btn-practice-settings').dispatch('click');
  assert.equal(element('practice-settings').open, true);
  const intermediate = element('practice-blank-intermediate');
  intermediate.checked = false;
  intermediate.dispatch('change');
  assert.equal(cell(element('practice-table'), 0, 'output').value, '0');
  element('btn-close-settings').dispatch('click');
  assert.equal(element('practice-settings').open, false);

  switchToGates(element);
  for (const display of ['names', 'shapes', 'both']) {
    element('practice-gate-options').value = display;
    element('practice-gate-options').dispatch('change');
    assert.equal(element('gate-palette').dataset.display, display);
    clickBlankGate(element, 0);
    gateButtons[0].dispatch('click');
    assert.equal(LB.practice.state.gateGuesses[0], 'AND');
  }
});

test('gate-picking blanks gates, assigns via palette and scores', () => {
  const { element, LB, gateButtons } = createWorkbench();
  switchToGates(element);

  // GCSE pool[0] = Q = (A AND B) OR NOT C -> gates AND, NOT, OR, all blanked
  const circuit = element('practice-circuit');
  assert.equal((circuit.innerHTML.match(/class="gate-blank"/g) || []).length, 3);
  assert.equal(element('practice-table-panel').parentNode, element('practice-info-panel'));
  assert.equal(element('practice-circuit').parentNode, element('practice-answer-panel'));
  assert.match(element('practice-table').innerHTML, /<thead/); // reference table shown

  // Palette opens on click and assigns a gate type
  clickBlankGate(element, 0);
  assert.equal(element('gate-palette').classList.contains('hidden'), false);
  gateButtons[0].dispatch('click'); // AND (correct for gate 0)
  assert.equal(element('gate-palette').classList.contains('hidden'), true);
  assert.equal(LB.practice.state.gateGuesses[0], 'AND');

  // Keyboard access opens the palette too
  clickBlankGate(element, 1, 'Enter');
  assert.equal(element('gate-palette').classList.contains('hidden'), false);
  gateButtons[1].dispatch('click'); // OR (wrong for gate 1, a NOT)
  assert.equal(LB.practice.state.gateGuesses[1], 'OR');

  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 1 / 3');
  assert.match(circuit.innerHTML, /fill="#d1fae5"/); // correct gate marked green
  assert.match(circuit.innerHTML, /fill="#ffe4e6"/); // wrong/unanswered marked red

  element('btn-reveal-answers').dispatch('click');
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 3 / 3');
});

test('gate palette closes on escape and outside clicks', () => {
  const { element, documentListeners } = createWorkbench();
  switchToGates(element);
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
  switchActivity(element, 'choose');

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

  // Wrong selection scores 0 and shows the topic hint
  const wrongIndex = state.choices.findIndex(c => !c.correct);
  clickChoice(element, wrongIndex);
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 0 / 1');
  assert.ok(element('practice-hint').textContent.length > 0);
  assert.match(element('practice-choices').innerHTML, /choice-btn--wrong/);
  assert.match(element('practice-choices').innerHTML, /choice-btn--correct/);

  // Correct selection scores 1
  const rightIndex = state.choices.findIndex(c => c.correct);
  clickChoice(element, rightIndex);
  element('btn-check-practice').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 1 / 1');
  assert.equal(element('practice-hint').textContent, '');
});

test('session results accumulate and persist to localStorage', () => {
  const { element, context } = createWorkbench();
  switchActivity(element, 'choose');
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

test('tier selection switches the question pool', () => {
  const { element, LB } = createWorkbench();
  element('tab-practice').dispatch('click');
  assert.equal(LB.practice.state.question.variables.join(','), 'A,B,C');
  const tier = element('practice-tier');
  tier.value = 'alevel';
  tier.dispatch('change');
  assert.equal(LB.practice.state.question.variables.join(','), 'A,B,C,D');
  assert.match(element('practice-table-summary').innerHTML, /16/);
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
