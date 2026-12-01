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

  const state = {
    tier: 'gcse',
    activity: 'truth',
    question: null,
    blankIntermediate: true,
    blankOutput: true,
    guesses: {},
    gates: [],      // analyzeGates() output for the current question
    blanks: new Set(),
    gateGuesses: {},
    choices: [],    // choose-the-expression options [{ html, correct }]
    selected: null,
    topic: '',
    hint: '',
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

  function renderTruthActivity() {
    dom.instructions.innerHTML =
      'Click a blank cell (<span class="font-mono-code font-bold">?</span>) to toggle ' +
      '<span class="font-mono-code font-bold">0</span> / <span class="font-mono-code font-bold">1</span>, then check your answers.';
    const q = state.question;
    dom.question.innerHTML =
      `<span class="bool-var">${q.outputName}</span><span class="bool-op">=</span>${LB.algebra.renderBooleanHtml(q.ast, 0, false)}`;
    LB.truthTable.render(practiceCtx(), {
      blankIntermediate: state.blankIntermediate,
      blankOutput: state.blankOutput,
      guesses: state.guesses,
      checked: state.checked
    });
  }

  function renderGatesActivity() {
    dom.instructions.textContent =
      'Each dashed gate is missing its type. Select a gate and choose AND, OR, XOR or NOT. ' +
      'Use the truth table to work out which gate belongs in each space.';
    // The full truth table (intermediate steps revealed) is the reference for
    // deducing the missing gates.
    LB.truthTable.render(practiceCtx(), {
      blankIntermediate: false,
      blankOutput: false,
      guesses: {},
      checked: false
    });
    LB.circuit.render(gateCtx(), {
      showNames: true,
      showShapes: true,
      practice: { blanks: state.blanks, guesses: state.gateGuesses, checked: state.checked }
    });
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

  function renderChooseActivity() {
    dom.instructions.textContent =
      'Four expressions are shown for an unknown circuit. Study the circuit diagram ' +
      'and pick the expression that matches it, then check your answer.';
    LB.circuit.render(gateCtx(), { showNames: true, showShapes: true });
    renderChoices();
  }

  function render() {
    if (!state.question) return;
    if (state.activity === 'gates') {
      renderGatesActivity();
    } else if (state.activity === 'choose') {
      renderChooseActivity();
    } else {
      renderTruthActivity();
    }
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
    const isGates = activity === 'gates';
    const isChoose = activity === 'choose';
    dom.question.hidden = activity !== 'truth';
    dom.tablePanel.hidden = isChoose;
    dom.circuit.hidden = activity === 'truth';
    dom.choices.hidden = !isChoose;
    dom.infoHeading.textContent = isGates ? 'Truth Table' : isChoose ? 'Circuit Diagram' : 'Expression';
    dom.answerHeading.textContent = isGates ? 'Circuit Diagram' : isChoose ? 'Choose the Expression' : 'Truth Table';
    (isGates ? dom.infoPanel : dom.answerPanel).appendChild(dom.tablePanel);
    (isChoose ? dom.infoPanel : dom.answerPanel).appendChild(dom.circuit);
    dom.answerPanel.appendChild(dom.choices);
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
    closePalette();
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
    state.hint = entry.hint;
    state.choices = state.activity === 'choose' ? buildChoices(entry.expression, outputName) : [];
    state.selected = null;
    dom.hint.textContent = '';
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
    const columns = [];
    if (state.blankIntermediate) {
      state.question.subExpressions.forEach((node, index) => columns.push({ key: index, node }));
    }
    if (state.blankOutput) {
      columns.push({ key: 'output', node: state.question.ast });
    }
    return columns;
  }

  function checkGateAnswers() {
    const blanks = [...state.blanks];
    const correctCount = blanks.filter(i => state.gateGuesses[i] === state.gates[i].type).length;
    state.checked = true;
    dom.score.textContent = `Score: ${correctCount} / ${blanks.length}`;
    dom.score.className = correctCount === blanks.length
      ? 'text-xs font-bold text-emerald-700'
      : 'text-xs font-bold text-amber-800';
    if (correctCount < blanks.length) dom.hint.textContent = state.hint;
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
    if (!correct) dom.hint.textContent = state.hint;
    recordResult(correct ? 1 : 0, 1);
    render();
  }

  function checkAnswers() {
    if (!state.question) return;
    if (state.activity === 'choose') {
      checkChooseAnswer();
      return;
    }
    if (state.activity === 'gates') {
      checkGateAnswers();
      return;
    }
    const q = state.question;
    const columns = blankedColumns();
    const numVars = q.variables.length;
    const numRows = Math.pow(2, numVars);
    const totalCells = numRows * columns.length;
    let correctCount = 0;

    for (let r = 0; r < numRows; r++) {
      const env = {};
      q.variables.forEach((v, idx) => {
        env[v] = (r >> (numVars - 1 - idx)) & 1;
      });
      columns.forEach(({ key, node }) => {
        if (state.guesses[`${r}:${key}`] === LB.algebra.evaluateAst(node, env)) {
          correctCount++;
        }
      });
    }

    state.checked = true;
    dom.score.textContent = `Score: ${correctCount} / ${totalCells}`;
    dom.score.className = correctCount === totalCells
      ? 'text-xs font-bold text-emerald-700'
      : 'text-xs font-bold text-amber-800';
    if (correctCount < totalCells) dom.hint.textContent = state.hint;
    recordResult(correctCount, totalCells);
    render();
  }

  function revealAnswers() {
    if (!state.question) return;
    if (state.activity === 'choose') {
      state.selected = state.choices.findIndex(choice => choice.correct);
      state.checked = true;
      dom.score.textContent = 'Answer revealed';
      dom.score.className = 'text-xs font-bold text-slate-700';
      render();
      return;
    }
    if (state.activity === 'gates') {
      state.blanks.forEach(i => {
        state.gateGuesses[i] = state.gates[i].type;
      });
      state.checked = true;
      dom.score.textContent = 'Answers revealed';
      dom.score.className = 'text-xs font-bold text-slate-700';
      render();
      return;
    }
    const q = state.question;
    const columns = blankedColumns();
    const numVars = q.variables.length;
    const numRows = Math.pow(2, numVars);
    for (let r = 0; r < numRows; r++) {
      const env = {};
      q.variables.forEach((v, idx) => {
        env[v] = (r >> (numVars - 1 - idx)) & 1;
      });
      columns.forEach(({ key, node }) => {
        state.guesses[`${r}:${key}`] = LB.algebra.evaluateAst(node, env);
      });
    }
    state.checked = true;
    dom.score.textContent = 'Answers revealed';
    dom.score.className = 'text-xs font-bold text-slate-700';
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
    activeBlank = gateIndex;
    dom.palette.classList.remove('hidden');
    const bounds = dom.palette.getBoundingClientRect();
    dom.palette.style.left = `${Math.max(0, Math.min(x, window.innerWidth - bounds.width))}px`;
    dom.palette.style.top = `${Math.max(0, Math.min(y, window.innerHeight - bounds.height))}px`;
    const first = dom.palette.querySelector('button');
    if (first && first.focus) first.focus();
  }

  function closePalette() {
    activeBlank = null;
    dom.palette.classList.add('hidden');
  }

  function onCircuitPick(event) {
    const gate = event.target.closest('.gate-blank');
    if (!gate || state.activity !== 'gates') return;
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
      tier: document.getElementById('practice-tier'),
      activity: document.getElementById('practice-activity'),
      blankIntermediate: document.getElementById('practice-blank-intermediate'),
      blankOutput: document.getElementById('practice-blank-output'),
      gateOptions: document.getElementById('practice-gate-options'),
      settings: document.getElementById('practice-settings'),
      infoPanel: document.getElementById('practice-info-panel'),
      answerPanel: document.getElementById('practice-answer-panel'),
      infoHeading: document.getElementById('practice-info-heading'),
      answerHeading: document.getElementById('practice-answer-heading'),
      score: document.getElementById('practice-score'),
      hint: document.getElementById('practice-hint'),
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
    document.getElementById('btn-practice-settings').addEventListener('click', () => dom.settings.showModal());
    document.getElementById('btn-close-settings').addEventListener('click', () => dom.settings.close());
    dom.gateOptions.addEventListener('change', () => {
      dom.palette.dataset.display = dom.gateOptions.value;
    });
    dom.tier.addEventListener('change', () => {
      state.tier = dom.tier.value;
      newQuestion();
    });
    dom.activity.addEventListener('change', () => {
      setActivity(dom.activity.value);
      newQuestion();
    });
    dom.blankIntermediate.addEventListener('change', () => {
      state.blankIntermediate = dom.blankIntermediate.checked;
      state.checked = false;
      dom.score.textContent = '';
      render();
    });
    dom.blankOutput.addEventListener('change', () => {
      state.blankOutput = dom.blankOutput.checked;
      state.checked = false;
      dom.score.textContent = '';
      render();
    });
    document.getElementById('btn-new-question').addEventListener('click', newQuestion);
    document.getElementById('btn-check-practice').addEventListener('click', checkAnswers);
    document.getElementById('btn-reveal-answers').addEventListener('click', revealAnswers);
    dom.table.addEventListener('click', onTableClick);

    dom.choices.addEventListener('click', event => {
      const button = event.target.closest('[data-choice]');
      if (!button || state.activity !== 'choose') return;
      state.selected = Number(button.getAttribute('data-choice'));
      state.checked = false;
      dom.score.textContent = '';
      dom.hint.textContent = '';
      render();
    });

    // Gate picking: palette popover, keyboard access and dismissal
    dom.circuit.addEventListener('click', onCircuitPick);
    dom.circuit.addEventListener('keydown', onCircuitKeydown);
    dom.palette.querySelectorAll('button').forEach(button => {
      button.addEventListener('click', () => {
        if (activeBlank === null) return;
        state.gateGuesses[activeBlank] = button.getAttribute('data-gate');
        state.checked = false;
        dom.score.textContent = '';
        closePalette();
        render();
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

  LB.practice = { init, newQuestion, checkAnswers, revealAnswers, state };
})(window.LogicBench);
