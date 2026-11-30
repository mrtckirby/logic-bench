window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

// 2. AST ANALYSIS, CANONICAL KEYS & EVALUATION
// ============================================================================

/**
 * Generates a canonical string key for any AST subtree so identical
 * sub-expressions can be deduplicated in truth tables and gate diagrams.
 */
function getCanonicalKey(node) {
  if (node.type === 'VAR') return `VAR:${node.name}`;
  if (node.type === 'NOT') return `NOT(${getCanonicalKey(node.operand)})`;
  return `${node.type}(${getCanonicalKey(node.left)},${getCanonicalKey(node.right)})`;
}

/**
 * Extracts sorted unique variables and ordered bottom-up sub-expressions.
 */
function analyzeAst(ast) {
  const varSet = new Set();
  const subExprMap = new Map();

  function walk(node) {
    if (node.type === 'VAR') {
      varSet.add(node.name);
      return;
    }
    if (node.type === 'NOT') {
      walk(node.operand);
    } else {
      walk(node.left);
      walk(node.right);
    }
    const key = getCanonicalKey(node);
    if (!subExprMap.has(key)) {
      subExprMap.set(key, node);
    }
  }

  walk(ast);

  const variables = Array.from(varSet).sort();
  const allSubExprs = Array.from(subExprMap.values());
  // Intermediate sub-expressions exclude the root node itself
  const intermediateExprs = allSubExprs.slice(0, -1);

  return { variables, intermediateExprs };
}

/**
 * Evaluates an AST node given a variable truth assignment map { A: 0|1, ... }.
 */
function evaluateAst(node, env) {
  switch (node.type) {
    case 'VAR':
      return env[node.name];
    case 'NOT':
      return evaluateAst(node.operand, env) === 1 ? 0 : 1;
    case 'AND':
      return (evaluateAst(node.left, env) & evaluateAst(node.right, env));
    case 'OR':
      return (evaluateAst(node.left, env) | evaluateAst(node.right, env));
    case 'XOR':
      return (evaluateAst(node.left, env) ^ evaluateAst(node.right, env));
    default:
      return 0;
  }
}

// ============================================================================

// 3. PROPER BOOLEAN ALGEBRA NOTATION RENDERER (CSS OVERBARS & SYMBOLS)
// ============================================================================

const PRECEDENCE = {
  OR: 1,
  XOR: 2,
  AND: 3,
  NOT: 4,
  VAR: 5
};

/**
 * Recursively builds HTML string with continuous CSS overbars for NOT,
 * middle dots (·) for AND, plus (+) for OR, and circled plus (⊕) for XOR.
 */
function renderBooleanHtml(node, parentPrec = 0, underOverbar = false) {
  if (node.type === 'VAR') {
    return `<span class="bool-var">${node.name}</span>`;
  }

  if (node.type === 'NOT') {
    // Inside a continuous overbar, outer parentheses around the negated group
    // are redundant (e.g., overbar spanning A + B clearly groups A + B).
    const innerHtml = renderBooleanHtml(node.operand, 0, true);
    return `<span class="bool-not">${innerHtml}</span>`;
  }

  const myPrec = PRECEDENCE[node.type];
  const opSymbol = node.type === 'AND' ? '·' : node.type === 'OR' ? '+' : '⊕';

  const leftHtml = renderBooleanHtml(node.left, myPrec, false);
  // Right-associative parens check if needed
  const rightHtml = renderBooleanHtml(node.right, myPrec + 1, false);

  const combined = `${leftHtml}<span class="bool-op">${opSymbol}</span>${rightHtml}`;

  // Add parentheses if this binary operator has lower precedence than its parent
  // (unless it is directly beneath a continuous overbar which already acts as a grouping vinculum)
  if (!underOverbar && myPrec < parentPrec) {
    return `<span class="bool-op">(</span>${combined}<span class="bool-op">)</span>`;
  }

  return combined;
}

function renderBooleanText(node, parentPrec = 0) {
  if (node.type === 'VAR') return node.name;

  if (node.type === 'NOT') {
    return Array.from(renderBooleanText(node.operand), character =>
      character === '\u0305' ? character : `${character}\u0305`
    ).join('');
  }

  const myPrec = PRECEDENCE[node.type];
  const opSymbol = node.type === 'AND' ? '·' : node.type === 'OR' ? '+' : '⊕';
  const text = `${renderBooleanText(node.left, myPrec)}${opSymbol}${renderBooleanText(node.right, myPrec + 1)}`;
  return myPrec < parentPrec ? `(${text})` : text;
}

  LB.algebra = {
    PRECEDENCE, getCanonicalKey, analyzeAst, evaluateAst,
    renderBooleanHtml, renderBooleanText
  };
})(window.LogicBench);
