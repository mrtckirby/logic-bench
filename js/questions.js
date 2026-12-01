window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

  // ============================================================================
  // QUESTION BANK & DISTRACTOR GENERATION
  // Curriculum-tagged expression pools plus functional distractor generation
  // for multiple-choice "choose the expression" questions.
  // ============================================================================

  const BANK = {
    // AQA GCSE (8525) 3.2.7: AND/OR/NOT/XOR, truth tables and circuits for
    // expressions of up to three input variables.
    gcse: [
      { expression: 'Q = (A AND B) OR NOT C', topic: 'Combining gates' },
      { expression: 'S = A XOR B', topic: 'XOR (half adder sum)' },
      { expression: 'Q = NOT (A OR B)', topic: 'De Morgan (NOR)' },
      { expression: 'Q = (A AND NOT B) OR (NOT A AND B)', topic: 'XOR from AND/OR/NOT' },
      { expression: 'Y = NOT ((A AND B) OR C)', topic: 'Nested NOT' },
      { expression: 'Q = NOT A AND NOT B', topic: 'De Morgan' },
      { expression: 'Q = (A OR B) AND NOT C', topic: 'Combining gates' },
      { expression: 'Q = NOT A OR (B AND C)', topic: 'Combining gates' },
      { expression: 'Q = (A XOR B) AND C', topic: 'XOR with an enable' },
      { expression: 'Q = (A AND B) OR (B AND C)', topic: 'Shared sub-expressions' }
    ],
    // AQA A-Level (7517) 4.1.3: larger circuits, more variables and
    // De Morgan-style manipulation. No stateful logic (flip-flops) yet.
    alevel: [
      { expression: 'Q = NOT (A AND B) OR (C AND NOT D)', topic: 'De Morgan, four variables' },
      { expression: 'Q = (A OR B) AND (C OR NOT D)', topic: 'Four-variable circuits' },
      { expression: 'Y = NOT ((A AND B) OR (C AND D))', topic: 'De Morgan' },
      { expression: 'Q = (A XOR B) XOR (C AND D)', topic: 'XOR chains' },
      { expression: 'Q = NOT (A OR B) AND (C OR D)', topic: 'De Morgan' },
      { expression: 'Y = (A AND NOT B) OR (NOT C AND D) OR E', topic: 'Five variables' },
      { expression: 'Q = NOT ((A OR B) AND (C OR D))', topic: 'De Morgan' },
      { expression: 'Q = (A AND B) XOR (C AND NOT D)', topic: 'Mixed operators' }
    ]
  };

  // Output column for every input combination, as a bit string. Used to prove a
  // distractor is functionally different from the answer.
  function truthVector(ast, variables) {
    const bits = [];
    const numRows = 1 << variables.length;
    for (let r = 0; r < numRows; r++) {
      const env = {};
      variables.forEach((v, i) => {
        env[v] = (r >> (variables.length - 1 - i)) & 1;
      });
      bits.push(LB.algebra.evaluateAst(ast, env));
    }
    return bits.join('');
  }

  const BINARY_OPS = ['AND', 'OR', 'XOR'];

  // Attempt-driven single-node mutation: each attempt targets a specific
  // non-variable node and applies one mutation kind, so generation stays
  // varied even when Math.random is constant (and is fully testable).
  function mutate(root, attempt) {
    const nodes = [];
    (function collect(node) {
      if (node.type === 'VAR') return;
      nodes.push(node);
      if (node.type === 'NOT') collect(node.operand);
      else { collect(node.left); collect(node.right); }
    })(root);

    const targetIndex = attempt % nodes.length;
    const mode = Math.floor(attempt / nodes.length) % 3;
    let counter = -1;

    function walk(node) {
      if (node.type === 'VAR') return node;
      counter++;
      const isTarget = counter === targetIndex;
      if (node.type === 'NOT') {
        if (isTarget) return node.operand; // drop the NOT
        return { ...node, operand: walk(node.operand) };
      }
      const left = walk(node.left);
      const right = walk(node.right);
      if (!isTarget) return { ...node, left, right };
      if (mode === 2) return { ...node, left: right, right: left }; // commute
      const others = BINARY_OPS.filter(op => op !== node.type);
      return { ...node, left, right, type: others[mode] };
    }

    return walk(root);
  }

  // Up to `count` unique, functionally distinct wrong expressions as notation HTML.
  function distractors(expression, count = 3) {
    const { ast } = LB.parser.parseExpression(expression);
    const { variables } = LB.algebra.analyzeAst(ast);
    const targetKey = LB.algebra.getCanonicalKey(ast);
    const targetVector = truthVector(ast, variables);
    const results = new Map(); // canonical key -> notation HTML
    const offset = Math.floor(Math.random() * 9);
    for (let i = 0; results.size < count && i < 300; i++) {
      const candidate = mutate(ast, offset + i);
      const key = LB.algebra.getCanonicalKey(candidate);
      if (key === targetKey || results.has(key)) continue;
      if (truthVector(candidate, variables) === targetVector) continue;
      results.set(key, LB.algebra.renderBooleanHtml(candidate, 0, false));
    }
    return [...results.values()];
  }

  LB.questions = { BANK, truthVector, distractors };
})(window.LogicBench);
