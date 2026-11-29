const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function createWorkbench() {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const listeners = {};
      elements.set(id, {
        value: '', checked: false, innerHTML: '', textContent: '', className: '',
        classList: { add() {}, remove() {}, toggle() {} },
        addEventListener(type, handler) { listeners[type] = handler; },
        dispatch(type, event = {}) { listeners[type](event); }
      });
    }
    return elements.get(id);
  }

  const context = {
    document: { getElementById: element, querySelectorAll: () => [] },
    window: { addEventListener() {} },
    console
  };
  const html = fs.readFileSync('index.html', 'utf8');
  const script = html.slice(html.indexOf('  <script>') + 10, html.indexOf('  </script>'));
  vm.createContext(context);
  vm.runInContext(script, context);

  element('expr-input').value = 'Q = (A AND B) OR NOT C';
  element('chk-intermediate').checked = true;
  vm.runInContext('processExpression()', context);
  return { element };
}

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

test('practice mode edits and checks intermediate cells independently', () => {
  const { element } = createWorkbench();
  const table = element('truth-table');
  const practice = element('chk-practice');
  const intermediate = element('chk-intermediate');
  practice.checked = true;
  practice.dispatch('change');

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
  assert.equal(cell(table, 1, 0).value, '?');

  element('btn-check-answers').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 2 / 24');
  assert.match(cell(table, 0, 0).classes, /bg-emerald-100/);
  assert.match(cell(table, 0, 1).classes, /bg-emerald-100/);
  assert.match(cell(table, 0, 'output').classes, /bg-rose-100/);
  assert.match(cell(table, 1, 0).classes, /bg-rose-100/);

  intermediate.checked = false;
  intermediate.dispatch('change');
  assert.equal(element('practice-score').textContent, '');
  assert.doesNotMatch(table.innerHTML, /data-column="0"/);
  element('btn-check-answers').dispatch('click');
  assert.equal(element('practice-score').textContent, 'Score: 0 / 8');

  intermediate.checked = true;
  intermediate.dispatch('change');
  assert.equal(element('practice-score').textContent, '');
  assert.equal(cell(table, 0, 0).value, '0');
  assert.equal(cell(table, 0, 1).value, '1');
  assert.equal(cell(table, 0, 'output').value, '0');
  element('btn-reset-practice').dispatch('click');
  assert.equal(cell(table, 0, 0).value, '?');
  assert.equal(cell(table, 0, 'output').value, '?');
});

test('changing expressions resets all practice answers', () => {
  const { element } = createWorkbench();
  const table = element('truth-table');
  element('chk-practice').checked = true;
  element('chk-practice').dispatch('change');
  clickCell(table, 0, 0);
  clickCell(table, 0, 'output');
  element('expr-input').value = 'Q = (A OR B) AND C';
  element('expr-input').dispatch('input');
  assert.equal(cell(table, 0, 0).value, '?');
  assert.equal(cell(table, 0, 'output').value, '?');
});

test('copying Boolean notation preserves operators and overbars as text', () => {
  const { element } = createWorkbench();
  const notation = element('notation-output');
  const copied = {};
  let prevented = false;

  element('expr-input').value = 'Q = NOT (A AND B) OR (C XOR D)';
  element('expr-input').dispatch('input');
  notation.dispatch('copy', {
    clipboardData: { setData: (type, value) => { copied[type] = value; } },
    preventDefault: () => { prevented = true; }
  });

  assert.equal(copied['text/plain'], 'Q=A\u0305·\u0305B\u0305+C⊕D');
  assert.equal(prevented, true);

  element('expr-input').value = 'Q = NOT NOT A';
  element('expr-input').dispatch('input');
  notation.dispatch('copy', {
    clipboardData: { setData: (type, value) => { copied[type] = value; } },
    preventDefault() {}
  });
  assert.equal(copied['text/plain'], 'Q=A\u0305\u0305');
});
