const assert = require('node:assert/strict');
const test = require('node:test');
const { loadModules } = require('./helpers');

const context = loadModules(['parser.js', 'algebra.js']);
const { parser, algebra } = context.LogicBench;

test('parser enforces operator precedence and parentheses', () => {
  const { ast } = parser.parseExpression('Q = A OR B AND NOT C XOR D');
  assert.equal(ast.type, 'OR');
  assert.equal(ast.left.name, 'A');
  assert.equal(ast.right.type, 'XOR');
  assert.equal(ast.right.left.type, 'AND');
  assert.equal(ast.right.left.right.type, 'NOT');
  assert.equal(ast.right.right.name, 'D');
});

test('parser accepts symbol operators and multi-letter output names', () => {
  const { outputName, ast } = parser.parseExpression('OUT_1 = A . B + !C ^ D');
  assert.equal(outputName, 'OUT_1');
  assert.equal(ast.type, 'OR');
  assert.equal(ast.right.type, 'XOR');
  assert.equal(ast.right.left.type, 'NOT');
});

test('parser rejects empty input, trailing operators and unknown words', () => {
  assert.throws(() => parser.parseExpression(''), /enter a Boolean expression/);
  assert.throws(() => parser.parseExpression('Q = A AND'), /\S/);
  assert.throws(() => parser.parseExpression('Q = A NAND B'), /\S/);
});

test('analysis deduplicates shared sub-expressions', () => {
  const { ast } = parser.parseExpression('Q = (A AND B) OR (A AND B)');
  const { variables, intermediateExprs } = algebra.analyzeAst(ast);
  assert.equal(variables.join(','), 'A,B');
  assert.equal(intermediateExprs.length, 1);
  assert.equal(intermediateExprs[0].type, 'AND');
});

test('evaluation matches operator semantics for all inputs', () => {
  const { ast } = parser.parseExpression('Q = A XOR B');
  const seen = [];
  for (const a of [0, 1]) for (const b of [0, 1]) {
    seen.push(algebra.evaluateAst(ast, { A: a, B: b }));
  }
  assert.equal(seen.join(''), '0110');
});
