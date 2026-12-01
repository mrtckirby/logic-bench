window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

  // ============================================================================
  // PRACTICE MODE CONTROLLER
  // Generates curriculum-tiered questions and scores self-marking activities.
  // PR1 covers the truth-table activity; circuit and expression activities
  // build on this controller in later PRs.
  // ============================================================================

  function bank() {
    return LB.questions.BANK[state.tier];
  }

  // Each activity converts between two of expression, circuit and truth table,
  // so the six possible conversions are all covered.
  const ACTIVITIES = {
    truth: { info: 'question', answer: 'table', kind: 'table' },          // expression -> truth table
    circuitTruth: { info: 'circuit', answer: 'table', kind: 'table' },    // circuit -> truth table
    gates: { info: 'table', answer: 'circuit', kind: 'gates' },           // truth table -> circuit
    exprGates: { info: 'question', answer: 'circuit', kind: 'gates' },    // expression -> circuit
    choose: { info: 'circuit', answer: 'choices', kind: 'choice' },       // circuit -> expression
    tableChoose: { info: 'table', answer: 'choices', kind: 'choice' }     // truth table -> expression
  };
  const activities = Object.keys(ACTIVITIES);
  const HEADINGS = {
    question: 'Expression',
    table: 'Truth Table',
    circuit: 'Circuit Diagram',
    choices: 'Choose the Expression'
  };

  const state = {
    tier: 'gcse',
    activity: 'truth',
    question: null,
    guesses: {},
    gates: [],      // analyzeGates() output for the current question
    blanks: new Set(),
    gateGuesses: {},
    choices: [],    // choose-the-expression options [{ html, correct }]
    selected: null,
    topic: '',
    checked: false,
    lastIndex: -1,
    session: { correct: 0, total: 0, answered: 0 }
  };

  let activeBlank = null;

  let dom = null;

  function practiceCtx() {
    const q = state.question;
    return {
      state: {
        outputName: q.outputName,
        ast: q.ast,
        variables: q.variables,
        subExpressions: q.subExpressions
      },
      dom: { truthTable: dom.table, tableSummary: dom.summary }
    };
  }

  function renderExpression() {
    const q = state.question;
    dom.question.innerHTML =
      `<span class="bool-var">${q.outputName}</span><span class="bool-op">=</span>${LB.algebra.renderBooleanHtml(q.ast, 0, false)}`;
  }

  const INSTRUCTIONS = {
    truth: 'Click a blank cell (<span class="font-mono-code font-bold">?</span>) to toggle ' +
      '<span class="font-mono-code font-bold">0</span> / <span class="font-mono-code font-bold">1</span>, ' +
      'then check your answers. You earn one mark for each completely correct column.',
    circuitTruth: 'Trace the inputs through the circuit diagram. Click each output cell ' +
      '(<span class="font-mono-code font-bold">?</span>) to toggle <span class="font-mono-code font-bold">0</span> / ' +
      '<span class="font-mono-code font-bold">1</span>, then check your answer.',
    gates: 'Each dashed gate is missing its type. Select a gate and choose AND, OR, XOR or NOT. ' +
      'Use the truth table to work out which gate belongs in each space.',
    exprGates: 'Each dashed gate is missing its type. Select a gate and choose AND, OR, XOR or NOT ' +
      'so that the circuit implements the expression.',
    choose: 'Four expressions are shown for an unknown circuit. Study the circuit diagram ' +
      'and pick the expression that matches it, then check your answer.',
    tableChoose: 'Four expressions are shown for an unknown circuit. Study the truth table ' +
      'and pick the expression that produces it, then check your answer.'
  };

  function renderTable() {
    const circuitFirst = state.activity === 'circuitTruth';
    if (state.activity === 'truth' || circuitFirst) {
      LB.truthTable.render(practiceCtx(), {
        showIntermediate: !circuitFirst,
        blankIntermediate: !circuitFirst,
        blankOutput: true,
        guesses: state.guesses,
        checked: state.checked
      });
    } else {
      // Reference table: intermediate columns would disclose the answer.
      LB.truthTable.render(practiceCtx(), {
        showIntermediate: state.activity === 'gates',
        blankIntermediate: false,
        blankOutput: false,
        hideIntermediateHeaders: true,
        guesses: {},
        checked: false
      });
    }
  }

  function renderCircuit() {
    const options = { showNames: true, showShapes: true };
    if (ACTIVITIES[state.activity].kind === 'gates') {
      options.practice = { blanks: state.blanks, guesses: state.gateGuesses, checked: state.checked };
    }
    LB.circuit.render(gateCtx(), options);
  }

  function buildChoices(expression, outputName) {
    const { ast } = LB.parser.parseExpression(expression);
    const answerHtml = LB.algebra.renderBooleanHtml(ast, 0, false);
    const prefix = `<span class="bool-var">${outputName}</span><span class="bool-op">=</span>`;
    const options = [{ html: prefix + answerHtml, correct: true }];
    LB.questions.distractors(expression, 3).forEach(html => {
      options.push({ html: prefix + html, correct: false });
    });
    // Fisher-Yates shuffle
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    return options;
  }

  function renderChoices() {
    dom.choices.innerHTML = state.choices.map((choice, index) => {
      let classes = 'choice-btn';
      if (state.selected === index) classes += ' choice-btn--selected';
      if (state.checked) {
        if (choice.correct) classes += ' choice-btn--correct';
        else if (state.selected === index) classes += ' choice-btn--wrong';
      }
      return `<button type="button" class="${classes}" data-choice="${index}" ` +
        `data-correct="${choice.correct ? 1 : 0}" aria-pressed="${state.selected === index}">` +
        `<span class="bool-mini">${choice.html}</span></button>`;
    }).join('');
  }

  function render() {
    if (!state.question) return;
    const config = ACTIVITIES[state.activity];
    dom.instructions.innerHTML = INSTRUCTIONS[state.activity];
    const shown = [config.info, config.answer];
    if (shown.includes('question')) renderExpression();
    if (shown.includes('table')) renderTable();
    if (shown.includes('circuit')) renderCircuit();
    if (shown.includes('choices')) renderChoices();
  }

  function gateCtx() {
    const q = state.question;
    return {
      state: { outputName: q.outputName, ast: q.ast, variables: q.variables, lastGeneratedSvg: '' },
      dom: { circuitContainer: dom.circuit }
    };
  }

  function setActivity(activity) {
    closePalette();
    state.activity = activity;
    const config = ACTIVITIES[activity];
    const elements = {
      question: dom.question,
      table: dom.tablePanel,
      circuit: dom.circuit,
      choices: dom.choices
    };
    Object.entries(elements).forEach(([name, element]) => {
      element.hidden = name !== config.info && name !== config.answer;
    });
    dom.infoHeading.textContent = HEADINGS[config.info];
    dom.answerHeading.textContent = HEADINGS[config.answer];
    dom.infoPanel.appendChild(elements[config.info]);
    dom.answerPanel.appendChild(elements[config.answer]);
  }

  function chooseBlanks(gates) {
    const all = gates.map((_, index) => index);
    if (all.length <= 3) return new Set(all);
    // Random start with a fixed stride so the pick always terminates.
    const start = Math.floor(Math.random() * all.length);
    const picked = new Set();
    for (let k = 0; k < 3; k++) {
      picked.add(all[(start + k) % all.length]);
    }
    return picked;
  }

  function newQuestion() {
    setActivity(activities[Math.floor(Math.random() * activities.length)]);
    const pool = bank();
    let idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && idx === state.lastIndex) {
      idx = (idx + 1) % pool.length;
    }
    state.lastIndex = idx;
    const entry = pool[idx];
    const { outputName, ast } = LB.parser.parseExpression(entry.expression);
    const { variables, intermediateExprs } = LB.algebra.analyzeAst(ast);
    state.question = { expression: entry.expression, outputName, ast, variables, subExpressions: intermediateExprs };
    state.topic = entry.topic;
    state.choices = ACTIVITIES[state.activity].kind === 'choice' ? buildChoices(entry.expression, outputName) : [];
    state.selected = null;
    state.gates = LB.circuit.analyzeGates(ast).gateNodes;
    state.blanks = chooseBlanks(state.gates);
    state.guesses = {};
    state.gateGuesses = {};
    state.checked = false;
    dom.score.textContent = '';
    render();
  }

  // Mirrors the columns rendered as practice cells by the truth-table module.
  function blankedColumns() {
    const output = { key: 'output', node: state.question.ast };
    if (state.activity === 'circuitTruth') return [output];
    return [
      ...state.question.subExpressions.map((node, index) => ({ key: index, node })),
      output
    ];
  }

  function checkGateAnswers() {
    const blanks = [...state.blanks];
    const correctCount = blanks.filter(i => state.gateGuesses[i] === state.gates[i].type).length;
    state.checked = true;
    dom.score.textContent = `Score: ${correctCount} / ${blanks.length}`;
    dom.score.className = correctCount === blanks.length
      ? 'text-xs font-bold text-emerald-700'
      : 'text-xs font-bold text-amber-800';
    recordResult(correctCount, blanks.length);
    render();
  }

  function checkChooseAnswer() {
    const selected = state.selected === null ? null : state.choices[state.selected];
    const correct = Boolean(selected && selected.correct);
    state.checked = true;
    dom.score.textContent = correct ? 'Score: 1 / 1' : 'Score: 0 / 1';
    dom.score.className = correct
      ? 'text-xs font-bold text-emerald-700'
      : 'text-xs font-bold text-amber-800';
    recordResult(correct ? 1 : 0, 1);
    render();
  }

  function checkAnswers() {
    if (!state.question) return;
    const kind = ACTIVITIES[state.activity].kind;
    if (kind === 'choice') {
      checkChooseAnswer();
      return;
    }
    if (kind === 'gates') {
      checkGateAnswers();
      return;
    }
    const q = state.question;
    const columns = blankedColumns();
    const numVars = q.variables.length;
    const numRows = Math.pow(2, numVars);
    let correctCount = 0;

    // One mark for each column in which every row is correct.
    columns.forEach(({ key, node }) => {
      let allCorrect = true;
      for (let r = 0; r < numRows; r++) {
        const env = {};
        q.variables.forEach((v, idx) => {
          env[v] = (r >> (numVars - 1 - idx)) & 1;
        });
        if (state.guesses[`${r}:${key}`] !== LB.algebra.evaluateAst(node, env)) allCorrect = false;
      }
      if (allCorrect) correctCount++;
    });
    const totalCells = columns.length;

    state.checked = true;
    dom.score.textContent = `Score: ${correctCount} / ${totalCells}`;
    dom.score.className = correctCount === totalCells
      ? 'text-xs font-bold text-emerald-700'
      : 'text-xs font-bold text-amber-800';
    recordResult(correctCount, totalCells);
    render();
  }

  function recordResult(correct, total) {
    state.session.correct += correct;
    state.session.total += total;
    state.session.answered += 1;
    const entry = {
      tier: state.tier,
      activity: state.activity,
      topic: state.topic,
      correct,
      total,
      at: new Date().toISOString()
    };
    try {
      if (typeof localStorage !== 'undefined') {
        const key = 'logic-bench:practice-history';
        const history = JSON.parse(localStorage.getItem(key) || '[]');
        history.push(entry);
        localStorage.setItem(key, JSON.stringify(history.slice(-20)));
      }
    } catch (err) {
      // Storage unavailable (e.g. strict privacy mode); session score still works.
    }
    renderSession();
  }

  function renderSession() {
    const { correct, total, answered } = state.session;
    dom.history.textContent = answered
      ? `Session: ${correct} / ${total} marks across ${answered} question${answered === 1 ? '' : 's'}`
      : '';
  }

  function onTableClick(event) {
    const cell = event.target.closest('.practice-cell');
    if (!cell || !state.question) return;

    const rowIdx = Number(cell.getAttribute('data-row'));
    const key = `${rowIdx}:${cell.getAttribute('data-column')}`;
    const currentGuess = state.guesses[key];

    // Cycle: undefined/? -> 0 -> 1 -> 0
    state.guesses[key] = (currentGuess === undefined || currentGuess === null)
      ? 0
      : (currentGuess === 0 ? 1 : 0);
    state.checked = false;
    dom.score.textContent = '';
    render();
  }

  function openPalette(gateIndex, x, y) {
    closePalette();
    activeBlank = gateIndex;
    const blank = dom.circuit.querySelector(`.gate-blank[data-gate-index="${gateIndex}"]`);
    if (blank && blank.classList) blank.classList.add('gate-blank--open');
    dom.palette.classList.remove('hidden');
    const bounds = dom.palette.getBoundingClientRect();
    dom.palette.style.left = `${Math.max(0, Math.min(x, window.innerWidth - bounds.width))}px`;
    dom.palette.style.top = `${Math.max(0, Math.min(y, window.innerHeight - bounds.height))}px`;
    const first = dom.palette.querySelector('button');
    if (first && first.focus) first.focus();
  }

  function closePalette() {
    const open = dom.circuit && dom.circuit.querySelector('.gate-blank--open');
    if (open && open.classList) open.classList.remove('gate-blank--open');
    activeBlank = null;
    dom.palette.classList.add('hidden');
  }

  function onCircuitPick(event) {
    const gate = event.target.closest('.gate-blank');
    if (!gate || ACTIVITIES[state.activity].kind !== 'gates') return;
    event.preventDefault();
    const bounds = gate.getBoundingClientRect();
    openPalette(Number(gate.getAttribute('data-gate-index')),
      event.clientX || bounds.left, (event.clientY || bounds.bottom) + 8);
  }

  function onCircuitKeydown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    onCircuitPick(event);
  }

  function init() {
    dom = {
      advanced: document.getElementById('practice-advanced'),
      infoPanel: document.getElementById('practice-info-panel'),
      answerPanel: document.getElementById('practice-answer-panel'),
      infoHeading: document.getElementById('practice-info-heading'),
      answerHeading: document.getElementById('practice-answer-heading'),
      score: document.getElementById('practice-score'),
      history: document.getElementById('practice-history'),
      question: document.getElementById('practice-question'),
      choices: document.getElementById('practice-choices'),
      instructions: document.getElementById('practice-instructions'),
      circuit: document.getElementById('practice-circuit'),
      tablePanel: document.getElementById('practice-table-panel'),
      table: document.getElementById('practice-table'),
      summary: document.getElementById('practice-table-summary'),
      palette: document.getElementById('gate-palette')
    };

    setActivity(state.activity);
    dom.advanced.addEventListener('change', () => {
      state.tier = dom.advanced.checked ? 'alevel' : 'gcse';
      state.lastIndex = -1;
      newQuestion();
    });
    document.getElementById('btn-check-practice').addEventListener('click', () => {
      if (state.checked) newQuestion();
      else checkAnswers();
    });
    dom.table.addEventListener('click', onTableClick);

    dom.choices.addEventListener('click', event => {
      const button = event.target.closest('[data-choice]');
      if (!button || ACTIVITIES[state.activity].kind !== 'choice') return;
      state.selected = Number(button.getAttribute('data-choice'));
      state.checked = false;
      dom.score.textContent = '';
        render();
    });

    // Gate picking: palette popover, keyboard access and dismissal
    dom.circuit.addEventListener('click', onCircuitPick);
    dom.circuit.addEventListener('keydown', onCircuitKeydown);
    dom.palette.querySelectorAll('button').forEach(button => {
      button.addEventListener('click', () => {
        if (activeBlank === null) return;
        const index = activeBlank;
        state.gateGuesses[index] = button.getAttribute('data-gate');
        state.checked = false;
        dom.score.textContent = '';
        closePalette();
        render();
        const gate = dom.circuit.querySelector(`.gate-blank[data-gate-index="${index}"]`);
        if (gate) gate.focus();
      });
    });
    document.addEventListener('click', event => {
      if (activeBlank !== null &&
          !event.target.closest('#gate-palette') &&
          !event.target.closest('.gate-blank')) {
        closePalette();
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closePalette();
    });
  }

  LB.practice = { init, newQuestion, checkAnswers, state };
})(window.LogicBench);
