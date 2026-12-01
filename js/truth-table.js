window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

// 5. INTERACTIVE TRUTH TABLE ENGINE (WITH INTERMEDIATE & PRACTICE MODES)
// ============================================================================

function renderPracticeCell(practice, row, column, actual) {
  const guess = practice.guesses[`${row}:${column}`];
  let status = 'blank';
  let cellClasses = 'bg-amber-50/70 hover:bg-amber-100 text-amber-900 font-bold cursor-pointer select-none';

  if (practice.checked) {
    status = guess === actual ? 'correct' : 'wrong';
    cellClasses = guess === actual
      ? 'bg-emerald-100 text-emerald-900 font-bold cursor-pointer select-none'
      : 'bg-rose-100 text-rose-900 font-bold cursor-pointer select-none';
  } else if (guess === 1) {
    status = 'one';
    cellClasses = 'bg-indigo-100 hover:bg-indigo-200 text-indigo-900 font-bold cursor-pointer select-none';
  } else if (guess === 0) {
    status = 'zero';
    cellClasses = 'bg-slate-200/80 hover:bg-slate-300/80 text-slate-800 font-bold cursor-pointer select-none';
  }

  return `<td data-row="${row}" data-column="${column}" class="practice-cell practice-cell--${status} py-2 px-3 transition ${cellClasses}" title="Click to toggle 0 / 1">${guess ?? '?'}</td>`;
}

function render(ctx, practice = null) {
  const { outputName, ast, variables, subExpressions } = ctx.state;
  const { dom } = ctx;
  if (!ast) return;

  // In practice mode intermediate columns are present unless showIntermediate is
  // false; blankIntermediate controls whether they are question cells or revealed values.
  const showIntermediate = practice ? practice.showIntermediate !== false : dom.chkIntermediate.checked;
  const numVars = variables.length;
  const numRows = Math.pow(2, numVars);

  // Guardrail for massive expressions (> 5 variables -> > 32 rows)
  if (numVars > 5) {
    dom.truthTable.innerHTML = `
      <tbody>
        <tr>
          <td class="p-6 text-slate-600">
            Expression has <strong>${numVars} variables</strong> (${numRows} rows). Please use 1 to 4 variables (standard for GCSE Computer Science) to display the truth table.
          </td>
        </tr>
      </tbody>
    `;
    dom.tableSummary.innerHTML = `<span>${numVars} variables (${numRows} rows)</span>`;
    return;
  }

  // Build Table Header
  let theadHtml = '<thead class="truth-table-header bg-slate-800 text-white text-xs uppercase tracking-wider sticky top-0 z-10"><tr>';

  // Input Variable Columns
  variables.forEach(v => {
    theadHtml += `<th class="py-2.5 px-3 font-mono-code font-bold border-r border-slate-700 bg-slate-800">${v}</th>`;
  });

  // Intermediate Sub-Expression Columns
  if (showIntermediate && subExpressions.length > 0) {
    subExpressions.forEach((subNode, index) => {
      if (practice && practice.hideIntermediateHeaders) {
        theadHtml += `<th class="truth-table-intermediate" aria-label="Intermediate step ${index + 1}"></th>`;
        return;
      }
      const miniHtml = LB.algebra.renderBooleanHtml(subNode, 0, false);
      theadHtml += `<th class="truth-table-intermediate py-2 px-3 font-normal normal-case border-r border-slate-700 bg-slate-700/90 text-slate-100">
        <span class="inline-flex items-baseline bool-mini">${miniHtml}</span>
      </th>`;
    });
  }

  // Final Output Column
  theadHtml += `<th class="truth-table-output py-2.5 px-3 font-mono-code font-bold bg-indigo-900 text-indigo-100">${outputName}</th>`;
  theadHtml += '</tr></thead>';

  // Build Table Body (0..2^n - 1 in standard binary order)
  let tbodyHtml = '<tbody class="divide-y divide-slate-200 font-mono-code text-sm">';

  for (let r = 0; r < numRows; r++) {
    const env = {};
    variables.forEach((v, idx) => {
      const bit = (r >> (numVars - 1 - idx)) & 1;
      env[v] = bit;
    });

    const rowBg = r % 2 === 0 ? 'bg-white' : 'bg-slate-50/80';
    const activeRow = !practice && variables.every(v => env[v] === ctx.state.inputValues[v]);
    tbodyHtml += `<tr class="${rowBg} hover:bg-indigo-50/40 transition-colors${activeRow ? ' explore-active-row' : ''}"${activeRow ? ' aria-current="true"' : ''}>`;

    // Input bits
    variables.forEach(v => {
      const bit = env[v];
      const bitColor = bit === 1 ? 'text-slate-900 font-semibold' : 'text-slate-400';
      tbodyHtml += `<td class="py-2 px-3 border-r border-slate-200 ${bitColor}">${bit}</td>`;
    });

    // Intermediate columns
    if (showIntermediate && subExpressions.length > 0) {
      subExpressions.forEach((subNode, index) => {
        const val = LB.algebra.evaluateAst(subNode, env);
        if (practice && practice.blankIntermediate) {
          tbodyHtml += renderPracticeCell(practice, r, index, val);
        } else {
          const valStyle = val === 1 ? 'text-slate-700 font-medium' : 'text-slate-400';
          tbodyHtml += `<td class="py-2 px-3 border-r border-slate-200 bg-slate-50/50 ${valStyle}">${val}</td>`;
        }
      });
    }

    // Final Output Cell
    const actualOutput = LB.algebra.evaluateAst(ast, env);

    if (practice && practice.blankOutput) {
      tbodyHtml += renderPracticeCell(practice, r, 'output', actualOutput);
    } else {
      const outBadge = actualOutput === 1
        ? 'bg-indigo-100 text-indigo-900 font-bold'
        : 'text-slate-500 font-medium';
      tbodyHtml += `<td class="py-2 px-3 ${outBadge}">${actualOutput}</td>`;
    }

    tbodyHtml += '</tr>';
  }

  tbodyHtml += '</tbody>';
  dom.truthTable.innerHTML = theadHtml + tbodyHtml;

  // Update footer summary
  dom.tableSummary.innerHTML = `
    <span>Rows: <strong>${numRows}</strong> (${numVars} input${numVars === 1 ? '' : 's'})</span>
  `;
}

// ============================================================================

  LB.truthTable = { render };
})(window.LogicBench);
