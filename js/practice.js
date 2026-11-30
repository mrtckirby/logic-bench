window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

  // ============================================================================
  // PRACTICE MODE CONTROLLER
  // Generates curriculum-tiered questions and scores self-marking activities.
  // PR1 covers the truth-table activity; circuit and expression activities
  // build on this controller in later PRs.
  // ============================================================================

  const POOLS = {
    // AQA GCSE (8525) 3.2.7: AND/OR/NOT/XOR, up to three input variables.
    gcse: [
      'Q = (A AND B) OR NOT C',
      'S = A XOR B',
      'Q = NOT (A OR B)',
      'Q = (A AND NOT B) OR (NOT A AND B)',
      'Y = NOT ((A AND B) OR C)',
      'Q = NOT A AND NOT B',
      'Q = (A OR B) AND NOT C',
      'Q = NOT A OR (B AND C)',
      'Q = (A XOR B) AND C',
      'Q = (A AND B) OR (B AND C)'
    ],
    // AQA A-Level (7517) 4.1.3: larger circuits and De Morgan-style identities.
    alevel: [
      'Q = NOT (A AND B) OR (C AND NOT D)',
      'Q = (A OR B) AND (C OR NOT D)',
      'Y = NOT ((A AND B) OR (C AND D))',
      'Q = (A XOR B) XOR (C AND D)',
      'Q = NOT (A OR B) AND (C OR D)',
      'Y = (A AND NOT B) OR (NOT C AND D) OR E',
      'Q = NOT ((A OR B) AND (C OR D))',
      'Q = (A AND B) XOR (C AND NOT D)'
    ]
  };

  const state = {
    tier: 'gcse',
    activity: 'truth',
    question: null,
    blankIntermediate: true,
    blankOutput: true,
    guesses: {},
    checked: false,
    lastIndex: -1
  };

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

  function render() {
    if (!state.question) return;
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

  function newQuestion() {
    const pool = POOLS[state.tier];
    let idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && idx === state.lastIndex) {
      idx = (idx + 1) % pool.length;
    }
    state.lastIndex = idx;
    const { outputName, ast } = LB.parser.parseExpression(pool[idx]);
    const { variables, intermediateExprs } = LB.algebra.analyzeAst(ast);
    state.question = { expression: pool[idx], outputName, ast, variables, subExpressions: intermediateExprs };
    state.guesses = {};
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

  function checkAnswers() {
    if (!state.question) return;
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
    render();
  }

  function revealAnswers() {
    if (!state.question) return;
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

  function init() {
    dom = {
      tier: document.getElementById('practice-tier'),
      activity: document.getElementById('practice-activity'),
      blankIntermediate: document.getElementById('practice-blank-intermediate'),
      blankOutput: document.getElementById('practice-blank-output'),
      score: document.getElementById('practice-score'),
      question: document.getElementById('practice-question'),
      table: document.getElementById('practice-table'),
      summary: document.getElementById('practice-table-summary')
    };

    dom.tier.addEventListener('change', () => {
      state.tier = dom.tier.value;
      newQuestion();
    });
    dom.activity.addEventListener('change', () => {
      state.activity = dom.activity.value;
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
  }

  LB.practice = { init, newQuestion, checkAnswers, revealAnswers, state };
})(window.LogicBench);
