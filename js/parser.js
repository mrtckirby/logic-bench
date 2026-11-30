window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

// 1. LEXER & RECURSIVE-DESCENT PARSER
// ============================================================================

/**
 * Tokenizes a raw Boolean expression string into structured tokens.
 * Supports optional assignment prefix like "Q = ..." or "Y = ...".
 */
function tokenize(rawInput) {
  let input = rawInput.trim();
  if (!input) {
    throw new Error('Please enter a Boolean expression (e.g. Q = A AND B).');
  }

  let outputName = 'Q';
  // Check for optional assignment prefix (e.g. "Q = ...", "OUT = ...")
  const eqIndex = input.indexOf('=');
  if (eqIndex !== -1) {
    const lhs = input.slice(0, eqIndex).trim();
    const rhs = input.slice(eqIndex + 1).trim();
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(lhs)) {
      throw new Error('Left-hand side of "=" must be a valid output label (e.g. Q or Y).');
    }
    if (!rhs) {
      throw new Error('Expression missing after "=".');
    }
    outputName = lhs.toUpperCase();
    input = rhs;
  }

  const tokens = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    // Skip whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Parentheses
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')' });
      i++;
      continue;
    }

    // Single-character symbol operators
    if (ch === '.' || ch === '*' || ch === '·' || ch === '∧') {
      tokens.push({ type: 'AND', value: 'AND' });
      i++;
      continue;
    }
    if (ch === '+' || ch === '∨') {
      tokens.push({ type: 'OR', value: 'OR' });
      i++;
      continue;
    }
    if (ch === '!' || ch === '~' || ch === '¬') {
      tokens.push({ type: 'NOT', value: 'NOT' });
      i++;
      continue;
    }
    if (ch === '^' || ch === '⊕') {
      tokens.push({ type: 'XOR', value: 'XOR' });
      i++;
      continue;
    }

    // Alphabetic words: Keywords (AND, OR, NOT, XOR) or single-letter variables
    if (/[A-Za-z]/.test(ch)) {
      let word = '';
      while (i < input.length && /[A-Za-z]/.test(input[i])) {
        word += input[i];
        i++;
      }
      const upper = word.toUpperCase();
      if (upper === 'AND' || upper === 'OR' || upper === 'NOT' || upper === 'XOR') {
        tokens.push({ type: upper, value: upper });
      } else if (word.length === 1) {
        tokens.push({ type: 'VAR', value: upper });
      } else {
        throw new Error(`Unknown keyword "${word}". Use single-letter variables (A, B, C, D) and operators (AND, OR, NOT, XOR).`);
      }
      continue;
    }

    throw new Error(`Unexpected character "${ch}" in expression.`);
  }

  if (tokens.length === 0) {
    throw new Error('Please enter a Boolean expression.');
  }

  return { outputName, tokens };
}

/**
 * Parses tokens into an Abstract Syntax Tree (AST).
 * Grammar (lowest to highest precedence):
 *   Expr     -> OrExpr
 *   OrExpr   -> XorExpr ( 'OR' XorExpr )*
 *   XorExpr  -> AndExpr ( 'XOR' AndExpr )*
 *   AndExpr  -> NotExpr ( 'AND' NotExpr )*
 *   NotExpr  -> 'NOT' NotExpr | Primary
 *   Primary  -> 'VAR' | '(' OrExpr ')'
 */
function parseExpression(rawInput) {
  const { outputName, tokens } = tokenize(rawInput);
  let pos = 0;

  function peek() {
    return tokens[pos] || null;
  }

  function consume(expectedType) {
    const tok = tokens[pos];
    if (!tok) {
      throw new Error('Unexpected end of expression.');
    }
    if (expectedType && tok.type !== expectedType) {
      throw new Error(`Expected ${expectedType} but found "${tok.value}".`);
    }
    pos++;
    return tok;
  }

  function parseOr() {
    let node = parseXor();
    while (peek() && peek().type === 'OR') {
      consume('OR');
      const right = parseXor();
      node = { type: 'OR', left: node, right };
    }
    return node;
  }

  function parseXor() {
    let node = parseAnd();
    while (peek() && peek().type === 'XOR') {
      consume('XOR');
      const right = parseAnd();
      node = { type: 'XOR', left: node, right };
    }
    return node;
  }

  function parseAnd() {
    let node = parseNot();
    while (peek() && peek().type === 'AND') {
      consume('AND');
      const right = parseNot();
      node = { type: 'AND', left: node, right };
    }
    return node;
  }

  function parseNot() {
    if (peek() && peek().type === 'NOT') {
      consume('NOT');
      const operand = parseNot();
      return { type: 'NOT', operand };
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) {
      throw new Error('Incomplete expression: expected a variable (A, B, C...) or "(" at the end.');
    }
    if (tok.type === 'VAR') {
      consume('VAR');
      return { type: 'VAR', name: tok.value };
    }
    if (tok.type === 'LPAREN') {
      consume('LPAREN');
      if (peek() && peek().type === 'RPAREN') {
        throw new Error('Empty parentheses "()" are not allowed.');
      }
      const inner = parseOr();
      if (!peek() || peek().type !== 'RPAREN') {
        throw new Error('Missing closing parenthesis ")".');
      }
      consume('RPAREN');
      return inner;
    }
    throw new Error(`Unexpected "${tok.value}". Expected a variable or "(".`);
  }

  const ast = parseOr();

  if (pos < tokens.length) {
    const leftover = tokens[pos];
    if (leftover.type === 'RPAREN') {
      throw new Error('Extra closing parenthesis ")" with no matching "(".');
    }
    throw new Error(`Unexpected "${leftover.value}" — did you miss an operator (AND, OR, XOR)?`);
  }

  return { outputName, ast };
}

// ============================================================================

  LB.parser = { tokenize, parseExpression };
})(window.LogicBench);
