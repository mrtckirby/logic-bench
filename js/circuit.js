window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

// 4. IEEE / ANSI LOGIC GATE SCHEMATIC ENGINE (CUSTOM SVG LAYOUT)
// ============================================================================

/**
 * Converts AST into a layered DAG of gates and shared input rails, computes
 * orthogonal wire routing with junction dots, and generates clean SVG markup.
 */
function analyzeGates(ast) {
  // Collect all gate nodes (bottom-up) and assign depth levels
  const gateNodes = []; // { id, type, inputs: [ref], level, x, y }
  const nodeMap = new Map(); // canonicalKey -> ref { kind: 'INPUT'|'GATE', name?, gateIndex? }

  function buildDag(node) {
    if (node.type === 'VAR') {
      return { kind: 'INPUT', name: node.name, level: 0 };
    }

    // Reuse existing gate if identical sub-expression already exists
    const key = LB.algebra.getCanonicalKey(node);
    if (nodeMap.has(key)) {
      return nodeMap.get(key);
    }

    let inputs = [];
    let maxChildLevel = 0;

    if (node.type === 'NOT') {
      const childRef = buildDag(node.operand);
      inputs = [childRef];
      maxChildLevel = childRef.level;
    } else {
      const leftRef = buildDag(node.left);
      const rightRef = buildDag(node.right);
      inputs = [leftRef, rightRef];
      maxChildLevel = Math.max(leftRef.level, rightRef.level);
    }

    const level = maxChildLevel + 1;
    const gateObj = {
      id: `G${gateNodes.length}`,
      type: node.type,
      node,
      inputs,
      level,
      x: 0,
      y: 0
    };
    const gateIndex = gateNodes.length;
    gateNodes.push(gateObj);

    const ref = { kind: 'GATE', gateIndex, level };
    nodeMap.set(key, ref);
    return ref;
  }

  const rootRef = buildDag(ast);
  return { gateNodes, rootRef };
}

function buildCircuitSvg(outputName, ast, variables, { showNames = true, showShapes = true, practice = null, explore = null } = {}) {
  const { gateNodes, rootRef } = analyzeGates(ast);
  const netValues = new Map();
  if (explore) {
    variables.forEach(v => netValues.set(`input-${v}`, explore.inputs[v]));
    gateNodes.forEach(gate => netValues.set(gate.id, LB.algebra.evaluateAst(gate.node, explore.inputs)));
  }

  // 2. Layout Geometry Constants
  const GATE_SCALE = 1.5;
  const STROKE_WIDTH = 2;
  const GATE_W = 64 * GATE_SCALE;
  const GATE_H = 44 * GATE_SCALE;
  const BUS_START_X = 60;
  const BUS_SPACING = 14;
  const ROW_GAP_Y = 88;
  const TOP_MARGIN = 52;
  const BOTTOM_MARGIN = 52;
  const RIGHT_MARGIN = 54;
  const TRACK_SPACING = 12;

  const numVars = variables.length;
  const busAreaWidth = Math.max(1, numVars) * BUS_SPACING;
  const firstTrackX = BUS_START_X + busAreaWidth + 8;

  // Group gates by column level (1 .. maxLevel)
  const maxLevel = gateNodes.reduce((m, g) => Math.max(m, g.level), 0);
  const columns = Array.from({ length: maxLevel + 1 }, () => []);
  gateNodes.forEach(g => columns[g.level].push(g));

  // Sort gates within each column by average Y of their inputs to minimize wire crossings
  const varYMap = {};
  const maxRows = Math.max(numVars, ...columns.map(c => c.length), 1);
  const layoutHeight = TOP_MARGIN + (maxRows - 1) * ROW_GAP_Y + BOTTOM_MARGIN;

  // Vertically center the input labels along the left edge
  const totalVarHeight = (numVars - 1) * ROW_GAP_Y;
  const varStartY = (layoutHeight - totalVarHeight) / 2;
  variables.forEach((v, idx) => {
    varYMap[v] = varStartY + idx * ROW_GAP_Y;
  });

  // Reserve separate tracks for every input pin and gate output in each gap.
  const inputTrackX = new Map();
  const outputTrackX = new Map();
  const usedGates = new Set(gateNodes.flatMap(gate =>
    gate.inputs.filter(input => input.kind === 'GATE').map(input => gateNodes[input.gateIndex])
  ));
  let nextColumnX = firstTrackX;

  // Position gates level by level
  for (let lvl = 1; lvl <= maxLevel; lvl++) {
    const col = columns[lvl];

    // Compute desired Y for each gate based on its inputs' Y coordinates
    col.forEach(gate => {
      const inputYs = gate.inputs.map(inp =>
        inp.kind === 'INPUT' ? varYMap[inp.name] : gateNodes[inp.gateIndex].y
      );
      gate.desiredY = inputYs.reduce((a, b) => a + b, 0) / inputYs.length;
    });

    // Sort by desiredY so wires stay untangled
    col.sort((a, b) => a.desiredY - b.desiredY);

    // Keep gates near their inputs, separating only those that would overlap.
    const positions = [];
    col.forEach((gate, index) => {
      positions.push(Math.max(TOP_MARGIN, gate.desiredY,
        index ? positions[index - 1] + ROW_GAP_Y : TOP_MARGIN));
    });
    for (let i = positions.length - 1; i >= 0; i--) {
      positions[i] = Math.min(positions[i], i === positions.length - 1
        ? layoutHeight - BOTTOM_MARGIN : positions[i + 1] - ROW_GAP_Y);
    }

    col.forEach(gate => {
      inputTrackX.set(gate, gate.inputs.map(() => {
        const x = nextColumnX;
        nextColumnX += TRACK_SPACING;
        return x;
      }));
    });
    const gateX = nextColumnX + 8;
    col.forEach((gate, idx) => {
      gate.x = gateX;
      gate.y = positions[idx];
    });
    nextColumnX = gateX + GATE_W + 12;
    col.forEach(gate => {
      if (usedGates.has(gate)) {
        outputTrackX.set(gate, nextColumnX);
        nextColumnX += TRACK_SPACING;
      }
    });
  }

  // Handle edge case where expression is just a single variable (e.g. "Q = A")
  const finalOutputX = maxLevel === 0
    ? firstTrackX + 20
    : gateNodes[rootRef.gateIndex].x + GATE_W + 20;
  const canvasWidth = finalOutputX + RIGHT_MARGIN;

  // 3. Build SVG Elements
  const svgParts = [];
  const wires = [];
  const junctionDots = [];

  // Assign each input variable its own vertical bus X coordinate
  const varBusX = {};
  variables.forEach((v, idx) => {
    varBusX[v] = BUS_START_X + idx * BUS_SPACING;
  });

  // Each source has a vertical trunk shared by its outgoing connections.
  const sources = new Map();
  variables.forEach(v => {
    sources.set(`input-${v}`, { x: varBusX[v], y: varYMap[v], taps: [] });
  });
  gateNodes.forEach(gate => {
    sources.set(gate.id, { x: outputTrackX.get(gate), y: gate.y, taps: [] });
  });

  function addWire(net, x1, y1, x2, y2) {
    if (x1 !== x2 || y1 !== y2) wires.push({ net, x1, y1, x2, y2 });
  }

  function displayedType(gate) {
    const index = gateNodes.indexOf(gate);
    return practice && practice.blanks.has(index) ? practice.guesses[index] : gate.type;
  }

  // Pin offsets are scaled to match the SVG gate symbols below.
  function getGateInputPin(gate, pinIndex) {
    const type = displayedType(gate);
    const offsetY = gate.type === 'NOT' ? 0 : (pinIndex === 0 ? -11 : 11) * GATE_SCALE;
    // Slight inset for OR/XOR curved back edge so wire touches symbol cleanly
    const insetX = showShapes
      ? (type === 'OR' ? (offsetY === 0 ? 8.25 : 5) : type === 'XOR' ? (offsetY === 0 ? 2.25 : -1) : 0) * GATE_SCALE
      : 0;
    return { x: gate.x + insetX, y: gate.y + offsetY };
  }

  // Helper to get output pin coordinates of a gate
  function getGateOutputPin(gate) {
    const type = displayedType(gate);
    if (!showShapes) return { x: gate.x + GATE_W, y: gate.y };
    if (type === 'NOT') {
      return { x: gate.x + 56 * GATE_SCALE, y: gate.y };
    }
    if (type === 'AND') {
      return { x: gate.x + 54 * GATE_SCALE, y: gate.y };
    }
    return { x: gate.x + GATE_W, y: gate.y };
  }

  // Reserve pin stubs before routing, so direct tracks cannot overlap them.
  const connections = [];
  gateNodes.forEach(gate => {
    gate.inputs.forEach((inp, pinIdx) => {
      const dst = getGateInputPin(gate, pinIdx);
      const net = inp.kind === 'INPUT' ? `input-${inp.name}` : gateNodes[inp.gateIndex].id;
      const source = sources.get(net);
      const trackX = inputTrackX.get(gate)[pinIdx];
      addWire(net, trackX, dst.y, dst.x, dst.y);
      connections.push({ net, source, trackX, dst });
    });
  });

  // Draw input labels, horizontal feed wires, vertical bus rails, and junction dots
  variables.forEach(v => {
    const y0 = varYMap[v];
    const bx = varBusX[v];

    // Input pin badge & label on far left
    svgParts.push(`
      <g class="input-pin"${explore ? ` data-input="${v}" role="button" tabindex="0" aria-label="Input ${v}: ${explore.inputs[v]}" aria-pressed="${explore.inputs[v] === 1}"` : ''}>
        <rect x="12" y="${y0 - 14}" width="32" height="28" rx="6" fill="#f1f5f9" stroke="#334155" stroke-width="${STROKE_WIDTH}"/>
        <text x="28" y="${y0 + 5}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="14" fill="#0f172a">${v}</text>
      </g>
    `);
    addWire(`input-${v}`, 44, y0, bx, y0);
  });

  // Route final output wire to output label
  let outY = layoutHeight / 2;
  if (rootRef.kind === 'INPUT') {
    const bx = varBusX[rootRef.name];
    outY = varYMap[rootRef.name];
    addWire(`input-${rootRef.name}`, bx, outY, finalOutputX, outY);
  } else {
    const lastGate = gateNodes[rootRef.gateIndex];
    const src = getGateOutputPin(lastGate);
    outY = src.y;
    addWire(lastGate.id, src.x, src.y, finalOutputX, outY);
  }

  gateNodes.forEach(gate => {
    const source = sources.get(gate.id);
    if (connections.some(connection => connection.net === gate.id)) {
      const pin = getGateOutputPin(gate);
      addWire(gate.id, pin.x, pin.y, source.x, source.y);
    }
  });

  // Prefer a short horizontal connection; use a lower track only if it
  // would pass through a gate or overlap another horizontal wire.
  let lowerTracks = 0;
  connections.forEach(({ net, source, trackX, dst }) => {
    const minX = Math.min(source.x, trackX);
    const maxX = Math.max(source.x, trackX);
    const crossesGate = gateNodes.some(gate =>
      maxX > gate.x - 8 && minX < gate.x + GATE_W + 2 &&
      dst.y > gate.y - GATE_H / 2 - 4 && dst.y < gate.y + GATE_H / 2 + 4
    );
    const overlapsWire = wires.some(wire =>
      wire.y1 === wire.y2 && wire.y1 === dst.y &&
      maxX > Math.min(wire.x1, wire.x2) && minX < Math.max(wire.x1, wire.x2)
    );
    let trackY = dst.y;
    if (crossesGate || overlapsWire) {
      // Route through a free lane just above or below a gate row, preferring
      // the shortest path with the fewest crossings; fall back to a lower lane.
      const lanes = new Set();
      gateNodes.forEach(gate => {
        [6, 16].forEach(offset => {
          lanes.add(gate.y - GATE_H / 2 - offset);
          lanes.add(gate.y + GATE_H / 2 + offset);
        });
      });
      const isFree = y => y > 4 && y < layoutHeight - 4 &&
        !gateNodes.some(gate =>
          maxX > gate.x - 8 && minX < gate.x + GATE_W + 2 &&
          y > gate.y - GATE_H / 2 - 4 && y < gate.y + GATE_H / 2 + 4) &&
        !wires.some(wire =>
          wire.y1 === wire.y2 && wire.net !== net && Math.abs(wire.y1 - y) < 5 &&
          maxX > Math.min(wire.x1, wire.x2) && minX < Math.max(wire.x1, wire.x2));
      const cost = y => Math.abs(y - source.y) + Math.abs(y - dst.y) +
        20 * wires.filter(wire => wire.net !== net && wire.x1 === wire.x2 &&
          wire.x1 > minX && wire.x1 < maxX &&
          y >= Math.min(wire.y1, wire.y2) && y <= Math.max(wire.y1, wire.y2)).length;
      const best = [...lanes].filter(isFree).sort((a, b) => cost(a) - cost(b))[0];
      trackY = best !== undefined ? best : layoutHeight + 24 + lowerTracks++ * TRACK_SPACING;
    }
    source.taps.push(trackY);
    addWire(net, source.x, trackY, trackX, trackY);
    addWire(net, trackX, trackY, trackX, dst.y);
  });
  const canvasHeight = layoutHeight + (lowerTracks ? 24 + lowerTracks * TRACK_SPACING : 0);

  sources.forEach((source, net) => {
    if (!source.taps.length) return;
    const ys = [source.y, ...source.taps];
    addWire(net, source.x, Math.min(...ys), source.x, Math.max(...ys));
  });

  // Mark every point where a signal branches in three or more directions.
  const candidates = new Map();
  wires.forEach(wire => {
    [ [wire.x1, wire.y1], [wire.x2, wire.y2] ].forEach(([x, y]) => {
      candidates.set(`${wire.net}:${x}:${y}`, { net: wire.net, x, y });
    });
  });
  candidates.forEach(({ net, x, y }) => {
    const directions = new Set();
    wires.filter(wire => wire.net === net).forEach(wire => {
      if (wire.y1 === wire.y2 && wire.y1 === y && x >= Math.min(wire.x1, wire.x2) && x <= Math.max(wire.x1, wire.x2)) {
        if (x > Math.min(wire.x1, wire.x2)) directions.add('left');
        if (x < Math.max(wire.x1, wire.x2)) directions.add('right');
      } else if (wire.x1 === wire.x2 && wire.x1 === x && y >= Math.min(wire.y1, wire.y2) && y <= Math.max(wire.y1, wire.y2)) {
        if (y > Math.min(wire.y1, wire.y2)) directions.add('up');
        if (y < Math.max(wire.y1, wire.y2)) directions.add('down');
      }
    });
    if (directions.size >= 3) junctionDots.push({ net, x, y });
  });

  // Break horizontal wires at crossings with unrelated vertical wires.
  wires.forEach(wire => {
    let d = `M ${wire.x1} ${wire.y1}`;
    if (wire.y1 === wire.y2) {
      const minX = Math.min(wire.x1, wire.x2);
      const maxX = Math.max(wire.x1, wire.x2);
      const crossings = wires.filter(other => other.net !== wire.net &&
        other.x1 === other.x2 && other.x1 > minX && other.x1 < maxX &&
        wire.y1 >= Math.min(other.y1, other.y2) && wire.y1 <= Math.max(other.y1, other.y2))
        .map(other => other.x1).sort((a, b) => wire.x1 < wire.x2 ? a - b : b - a);
      const direction = Math.sign(wire.x2 - wire.x1);
      crossings.forEach(x => {
        d += ` L ${x - direction * 4} ${wire.y1} M ${x + direction * 4} ${wire.y1}`;
      });
    }
    d += ` L ${wire.x2} ${wire.y2}`;
    const active = netValues.get(wire.net) === 1;
    svgParts.push(`<path d="${d}" data-net="${wire.net}" fill="none" stroke="${active ? '#eab308' : '#1e293b'}" stroke-width="${active ? STROKE_WIDTH + 1 : STROKE_WIDTH}"${active ? ' filter="url(#signal-glow)"' : ''} stroke-linecap="round" stroke-linejoin="round"/>`);
  });

  // Render junction dots
  junctionDots.forEach(pt => {
    const active = netValues.get(pt.net) === 1;
    svgParts.push(`<circle cx="${pt.x}" cy="${pt.y}" r="3.8" fill="${active ? '#eab308' : '#0f172a'}"${active ? ' filter="url(#signal-glow)"' : ''}/>`);
  });

  // Render authentic IEEE Logic Gate symbols
  gateNodes.forEach((gate, gateIndex) => {
    const { x, y } = gate;
    const top = y - 22;
    const blank = practice && practice.blanks.has(gateIndex);
    const guess = blank ? practice.guesses[gateIndex] : null;
    const type = blank ? guess : gate.type;
    const blankAttrs = blank
      ? ` class="gate-blank" data-gate-index="${gateIndex}" tabindex="0" role="button" aria-label="${guess ? `${guess} gate: change its type` : 'Missing gate: choose its type'}${practice.checked ? (guess === gate.type ? ', correct' : ', incorrect') : ''}"`
      : '';
    svgParts.push(`<g transform="translate(${x} ${y}) scale(${GATE_SCALE}) translate(${-x} ${-y})"${blankAttrs}>`);

    if (blank && guess) {
      const state = practice.checked ? (guess === gate.type ? ' gate-overlay--correct' : ' gate-overlay--wrong') : '';
      svgParts.push(`<rect class="gate-overlay${state}" x="${x - 8}" y="${top - 4}" width="80" height="52" rx="6"/>`);
    }

    if (blank && !guess) {
      let fill = '#ffffff', stroke = '#64748b', textColor = '#475569';
      if (practice.checked) {
        fill = '#ffe4e6';
        stroke = '#e11d48';
        textColor = '#9f1239';
      }
      svgParts.push(`
        <rect x="${x}" y="${top}" width="64" height="44" rx="6"
              fill="${fill}" stroke="${stroke}" stroke-width="${STROKE_WIDTH / GATE_SCALE}" stroke-dasharray="5 3"/>
        <text x="${x + 32}" y="${y + 4}" text-anchor="middle" font-family="Inter, sans-serif" font-weight="700" font-size="11" fill="${textColor}">?</text>
      `);
    } else if (!showShapes) {
      const colors = {
        AND: ['#eff6ff', '#1e3a8a'], OR: ['#ecfdf5', '#065f46'],
        XOR: ['#faf5ff', '#581c87'], NOT: ['#fff1f2', '#881337']
      };
      const [fill, textColor] = colors[type];
      svgParts.push(`
        <g class="gate-${type.toLowerCase()}">
          <rect x="${x}" y="${top}" width="64" height="44" rx="6"
                fill="${fill}" stroke="#1e293b" stroke-width="${STROKE_WIDTH / GATE_SCALE}"/>
          ${showNames ? `<text x="${x + 32}" y="${y + 4}" text-anchor="middle" font-family="Inter, sans-serif" font-weight="700" font-size="11" fill="${textColor}">${type}</text>` : ''}
        </g>
      `);
    } else if (type === 'AND') {
      // IEEE D-shaped AND gate
      svgParts.push(`
        <g class="gate-and">
          <path d="M ${x} ${top} L ${x + 32} ${top} A 22 22 0 0 1 ${x + 32} ${top + 44} L ${x} ${top + 44} Z"
                fill="#eff6ff" stroke="#1e293b" stroke-width="${STROKE_WIDTH / GATE_SCALE}" stroke-linejoin="round"/>
          ${showNames ? `<text x="${x + 25}" y="${y + 4}" text-anchor="middle" font-family="Inter, sans-serif" font-weight="700" font-size="11" fill="#1e3a8a">AND</text>` : ''}
        </g>
      `);
    } else if (type === 'OR') {
      // IEEE curved OR gate
      svgParts.push(`
        <g class="gate-or">
          <path d="M ${x} ${top} C ${x + 22} ${top}, ${x + 46} ${top + 5}, ${x + 64} ${y} C ${x + 46} ${top + 39}, ${x + 22} ${top + 44}, ${x} ${top + 44} C ${x + 11} ${y + 10}, ${x + 11} ${y - 10}, ${x} ${top} Z"
                fill="#ecfdf5" stroke="#1e293b" stroke-width="${STROKE_WIDTH / GATE_SCALE}" stroke-linejoin="round"/>
          ${showNames ? `<text x="${x + 29}" y="${y + 4}" text-anchor="middle" font-family="Inter, sans-serif" font-weight="700" font-size="11" fill="#065f46">OR</text>` : ''}
        </g>
      `);
    } else if (type === 'XOR') {
      // IEEE XOR gate with double curved input arc
      svgParts.push(`
        <g class="gate-xor">
          <path d="M ${x - 6} ${top} C ${x + 5} ${y - 10}, ${x + 5} ${y + 10}, ${x - 6} ${top + 44}"
                fill="none" stroke="#1e293b" stroke-width="${STROKE_WIDTH / GATE_SCALE}" stroke-linecap="round"/>
          <path d="M ${x + 1} ${top} C ${x + 23} ${top}, ${x + 46} ${top + 5}, ${x + 64} ${y} C ${x + 46} ${top + 39}, ${x + 23} ${top + 44}, ${x + 1} ${top + 44} C ${x + 12} ${y + 10}, ${x + 12} ${y - 10}, ${x + 1} ${top} Z"
                fill="#faf5ff" stroke="#1e293b" stroke-width="${STROKE_WIDTH / GATE_SCALE}" stroke-linejoin="round"/>
          ${showNames ? `<text x="${x + 30}" y="${y + 4}" text-anchor="middle" font-family="Inter, sans-serif" font-weight="700" font-size="10.5" fill="#581c87">XOR</text>` : ''}
        </g>
      `);
    } else if (type === 'NOT') {
      // IEEE Triangle + Inversion Bubble NOT gate
      svgParts.push(`
        <g class="gate-not">
          <polygon points="${x},${top + 4} ${x},${top + 40} ${x + 46},${y}"
                   fill="#fff1f2" stroke="#1e293b" stroke-width="${STROKE_WIDTH / GATE_SCALE}" stroke-linejoin="round"/>
          <circle cx="${x + 51}" cy="${y}" r="5" fill="#ffffff" stroke="#1e293b" stroke-width="${STROKE_WIDTH / GATE_SCALE}"/>
          ${showNames ? `<text x="${x + 16}" y="${y + 3.5}" text-anchor="middle" font-family="Inter, sans-serif" font-weight="700" font-size="9.5" fill="#881337">NOT</text>` : ''}
        </g>
      `);
    }
    svgParts.push('</g>');
  });

  // Output badge on far right
  svgParts.push(`
    <g class="output-pin">
      <rect x="${finalOutputX}" y="${outY - 15}" width="42" height="30" rx="6" fill="#eef2ff" stroke="#4338ca" stroke-width="${STROKE_WIDTH}"/>
      <text x="${finalOutputX + 21}" y="${outY + 5}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="14" fill="#312e81">${outputName}</text>
    </g>
  `);

  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvasWidth} ${canvasHeight}" width="${Math.max(canvasWidth, 420)}">
    ${explore ? `<defs><filter id="signal-glow" filterUnits="userSpaceOnUse" x="-20" y="-20" width="${canvasWidth + 40}" height="${canvasHeight + 40}"><feGaussianBlur stdDeviation="2" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>` : ''}
    ${svgParts.join('\n')}
  </svg>`;

  return svgMarkup;
}

// ============================================================================

  function render(ctx, options) {
    const { state, dom } = ctx;
    if (!state.ast) return;
    const svg = buildCircuitSvg(state.outputName, state.ast, state.variables, options);
    state.lastGeneratedSvg = svg;
    dom.circuitContainer.innerHTML = svg;
  }

  LB.circuit = { analyzeGates, buildCircuitSvg, render };
})(window.LogicBench);
