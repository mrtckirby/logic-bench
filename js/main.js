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
    diagramColumn: document.getElementById('diagram-column'),
    truthTablePanel: document.getElementById('truth-table-panel'),
    tabExplore: document.getElementById('tab-explore'),
    tabPractice: document.getElementById('tab-practice'),
    exploreView: document.getElementById('explore-view'),
    practiceView: document.getElementById('practice-view')
  };

  // --- Application State ---
  const state = {
    outputName: 'Q',
    ast: null,
    variables: [],
    subExpressions: [], // Ordered bottom-up list of unique non-leaf AST nodes
    inputValues: {}, // Explore mode: current 0/1 value of each input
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
      showShapes: dom.chkGateShapes.checked,
      explore: { inputs: state.inputValues }
    });
  }

  function toggleInput(event) {
    const pin = event.target.closest('[data-input]');
    if (!pin) return;
    const name = pin.getAttribute('data-input');
    if (!state.variables.includes(name)) return;
    state.inputValues[name] = state.inputValues[name] === 1 ? 0 : 1;
    updateCircuit();
    LB.truthTable.render(ctx);
    if (event.type === 'keydown') {
      dom.circuitContainer.querySelector(`[data-input="${name}"]`).focus();
    }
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

      state.outputName = outputName;
      state.ast = ast;
      state.variables = variables;
      state.subExpressions = intermediateExprs;
      state.inputValues = Object.fromEntries(variables.map(v => [v, 0]));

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

  dom.circuitContainer.addEventListener('click', toggleInput);
  dom.circuitContainer.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (!event.target.closest('[data-input]')) return;
    event.preventDefault();
    toggleInput(event);
  });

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

  // Truth Table Toggle
  dom.chkIntermediate.addEventListener('change', () => {
    LB.truthTable.render(ctx);
  });

  // Mode Tabs
  function setMode(mode) {
    dom.exploreView.classList.toggle('hidden', mode !== 'explore');
    dom.practiceView.classList.toggle('hidden', mode !== 'practice');
    dom.tabExplore.setAttribute('aria-selected', mode === 'explore');
    dom.tabPractice.setAttribute('aria-selected', mode === 'practice');
    if (mode === 'practice' && !LB.practice.state.question) {
      LB.practice.newQuestion();
    }
  }

  dom.tabExplore.addEventListener('click', () => setMode('explore'));
  dom.tabPractice.addEventListener('click', () => setMode('practice'));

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
    LB.practice.init();
    const observer = new ResizeObserver(updateTruthTableHeight);
    observer.observe(dom.diagramColumn);
    observer.observe(dom.truthTablePanel);
    observer.observe(dom.truthTable);
    window.addEventListener('resize', updateTruthTableHeight);
    updateTruthTableHeight();
  });

  // Exposed for tests and practice-mode modules.
  LB.app = { ctx, processExpression, updateTruthTableHeight, setMode };
})(window.LogicBench);
