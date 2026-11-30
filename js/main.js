window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

  // ============================================================================
  // MAIN CONTROLLER & EVENT LISTENERS
  // ============================================================================

  // --- DOM Elements ---
  const dom = {
    exprInput: document.getElementById('expr-input'),
    errorBanner: document.getElementById('error-banner'),
    errorMessage: document.getElementById('error-message'),
    notationOutput: document.getElementById('notation-output'),
    circuitContainer: document.getElementById('circuit-container'),
    chkGateNames: document.getElementById('chk-gate-names'),
    chkGateShapes: document.getElementById('chk-gate-shapes'),
    truthTable: document.getElementById('truth-table'),
    truthTableContainer: document.getElementById('truth-table-container'),
    tableSummary: document.getElementById('table-summary'),
    chkIntermediate: document.getElementById('chk-intermediate'),
    chkPractice: document.getElementById('chk-practice'),
    practiceBar: document.getElementById('practice-bar'),
    practiceScore: document.getElementById('practice-score'),
    diagramColumn: document.getElementById('diagram-column'),
    truthTablePanel: document.getElementById('truth-table-panel')
  };

  // --- Application State ---
  const state = {
    outputName: 'Q',
    ast: null,
    variables: [],
    subExpressions: [], // Ordered bottom-up list of unique non-leaf AST nodes
    practiceGuesses: {}, // Map of row and column keys to 0 or 1
    practiceChecked: false,
    lastGeneratedSvg: ''
  };

  const ctx = { state, dom };

  function updateNotationPanel(outputName, ast) {
    const exprHtml = LB.algebra.renderBooleanHtml(ast, 0, false);
    dom.notationOutput.innerHTML = `<span class="bool-var">${outputName}</span><span class="bool-op">=</span>${exprHtml}`;
  }

  function updateCircuit() {
    LB.circuit.render(ctx, {
      showNames: dom.chkGateNames.checked,
      showShapes: dom.chkGateShapes.checked
    });
  }

  function processExpression() {
    const raw = dom.exprInput.value;

    try {
      const { outputName, ast } = LB.parser.parseExpression(raw);
      const { variables, intermediateExprs } = LB.algebra.analyzeAst(ast);

      // Hide error banner
      dom.errorBanner.classList.add('hidden');
      dom.exprInput.classList.remove('border-rose-400', 'focus:border-rose-500');
      dom.exprInput.classList.add('border-slate-300', 'focus:border-indigo-600');

      // Reset practice guesses when expression changes
      state.outputName = outputName;
      state.ast = ast;
      state.variables = variables;
      state.subExpressions = intermediateExprs;
      state.practiceGuesses = {};
      state.practiceChecked = false;
      dom.practiceScore.textContent = '';

      // Update all 3 panels
      updateNotationPanel(outputName, ast);
      updateCircuit();
      LB.truthTable.render(ctx);
    } catch (err) {
      dom.errorBanner.classList.remove('hidden');
      dom.errorMessage.textContent = err.message;
      dom.exprInput.classList.remove('border-slate-300', 'focus:border-indigo-600');
      dom.exprInput.classList.add('border-rose-400', 'focus:border-rose-500');
    }
  }

  dom.chkGateNames.addEventListener('change', updateCircuit);
  dom.chkGateShapes.addEventListener('change', updateCircuit);

  // Live input listener
  dom.exprInput.addEventListener('input', processExpression);

  // Clear button
  document.getElementById('btn-clear').addEventListener('click', () => {
    dom.exprInput.value = '';
    dom.exprInput.focus();
    processExpression();
  });

  document.getElementById('preset-select').addEventListener('change', (event) => {
    if (!event.target.value) return;
    dom.exprInput.value = event.target.value;
    event.target.value = '';
    processExpression();
  });

  // Truth Table Toggles
  dom.chkIntermediate.addEventListener('change', () => {
    state.practiceChecked = false;
    dom.practiceScore.textContent = '';
    LB.truthTable.render(ctx);
  });

  dom.chkPractice.addEventListener('change', () => {
    const isPractice = dom.chkPractice.checked;
    dom.practiceBar.classList.toggle('hidden', !isPractice);
    state.practiceGuesses = {};
    state.practiceChecked = false;
    dom.practiceScore.textContent = '';
    LB.truthTable.render(ctx);
  });

  // Delegate clicks on Practice Mode cells
  dom.truthTable.addEventListener('click', (e) => {
    const cell = e.target.closest('.practice-cell');
    if (!cell) return;

    const rowIdx = Number(cell.getAttribute('data-row'));
    const key = `${rowIdx}:${cell.getAttribute('data-column')}`;
    const currentGuess = state.practiceGuesses[key];

    // Cycle: undefined/? -> 0 -> 1 -> 0
    const nextGuess = (currentGuess === undefined || currentGuess === null)
      ? 0
      : (currentGuess === 0 ? 1 : 0);

    state.practiceGuesses[key] = nextGuess;
    state.practiceChecked = false;
    dom.practiceScore.textContent = '';
    LB.truthTable.render(ctx);
  });

  // Reset Practice Mode
  document.getElementById('btn-reset-practice').addEventListener('click', () => {
    state.practiceGuesses = {};
    state.practiceChecked = false;
    dom.practiceScore.textContent = '';
    LB.truthTable.render(ctx);
  });

  // Check Answers in Practice Mode
  document.getElementById('btn-check-answers').addEventListener('click', () => {
    if (!state.ast) return;
    const numVars = state.variables.length;
    const numRows = Math.pow(2, numVars);
    const columns = dom.chkIntermediate.checked ? state.subExpressions : [];
    const totalCells = numRows * (columns.length + 1);
    let correctCount = 0;

    for (let r = 0; r < numRows; r++) {
      const env = {};
      state.variables.forEach((v, idx) => {
        env[v] = (r >> (numVars - 1 - idx)) & 1;
      });
      columns.forEach((node, index) => {
        if (state.practiceGuesses[`${r}:${index}`] === LB.algebra.evaluateAst(node, env)) {
          correctCount++;
        }
      });
      if (state.practiceGuesses[`${r}:output`] === LB.algebra.evaluateAst(state.ast, env)) {
        correctCount++;
      }
    }

    state.practiceChecked = true;
    dom.practiceScore.textContent = `Score: ${correctCount} / ${totalCells}`;
    dom.practiceScore.className = correctCount === totalCells
      ? 'text-xs font-bold text-emerald-700'
      : 'text-xs font-bold text-amber-800';

    LB.truthTable.render(ctx);
  });

  function updateTruthTableHeight() {
    const diagram = dom.diagramColumn.getBoundingClientRect();
    const panel = dom.truthTablePanel.getBoundingClientRect();
    const container = dom.truthTableContainer.getBoundingClientRect();
    const sideBySide = Math.abs(diagram.top - panel.top) < 1;
    const viewportBottom = window.innerHeight - 20;
    const baselineBottom = sideBySide
      ? Math.max(diagram.bottom + window.scrollY, viewportBottom)
      : Math.max(panel.top + window.scrollY + window.innerHeight, viewportBottom);
    const available = Math.max(120, baselineBottom - (container.top + window.scrollY) - (panel.bottom - container.bottom));
    dom.truthTableContainer.style.maxHeight = `${available}px`;
  }

  window.addEventListener('DOMContentLoaded', () => {
    processExpression();
    LB.clipboard.init(ctx);
    const observer = new ResizeObserver(updateTruthTableHeight);
    observer.observe(dom.diagramColumn);
    observer.observe(dom.truthTablePanel);
    observer.observe(dom.truthTable);
    window.addEventListener('resize', updateTruthTableHeight);
    updateTruthTableHeight();
  });

  // Exposed for tests and practice-mode modules.
  LB.app = { ctx, processExpression, updateTruthTableHeight };
})(window.LogicBench);
