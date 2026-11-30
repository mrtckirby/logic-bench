window.LogicBench = window.LogicBench || {};

(function (LB) {
  'use strict';

  // ============================================================================
  // CLIPBOARD: UNICODE TEXT COPY + PNG/SVG IMAGE COPY MENUS
  // ============================================================================

  function renderNotationSvg(notationOutput) {
    const clone = notationOutput.cloneNode(true);
    clone.removeAttribute('id');
    clone.style.cssText = 'position:fixed;left:-100000px;top:0;width:max-content;flex-wrap:nowrap';
    document.body.appendChild(clone);
    try {
      const bounds = clone.getBoundingClientRect();
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      const padding = 8;
      svg.setAttribute('xmlns', ns);
      svg.setAttribute('viewBox', `0 0 ${bounds.width + padding * 2} ${bounds.height + padding * 2}`);
      svg.setAttribute('width', bounds.width + padding * 2);
      svg.setAttribute('height', bounds.height + padding * 2);
      clone.querySelectorAll('.bool-not').forEach(bar => {
        const rect = bar.getBoundingClientRect();
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', rect.left - bounds.left + padding);
        line.setAttribute('x2', rect.right - bounds.left + padding);
        line.setAttribute('y1', rect.top - bounds.top + padding + 1);
        line.setAttribute('y2', rect.top - bounds.top + padding + 1);
        line.setAttribute('stroke', getComputedStyle(bar).borderTopColor);
        line.setAttribute('stroke-width', '2');
        svg.appendChild(line);
      });
      clone.querySelectorAll('.bool-var, .bool-op').forEach(span => {
        const range = document.createRange();
        range.selectNodeContents(span);
        const rect = range.getBoundingClientRect();
        const style = getComputedStyle(span);
        const text = document.createElementNS(ns, 'text');
        text.setAttribute('x', rect.left - bounds.left + padding);
        text.setAttribute('y', rect.top - bounds.top + padding);
        text.setAttribute('dominant-baseline', 'text-before-edge');
        text.setAttribute('font-family', style.fontFamily);
        text.setAttribute('font-size', style.fontSize);
        text.setAttribute('font-style', style.fontStyle);
        text.setAttribute('font-weight', style.fontWeight);
        text.setAttribute('fill', style.color);
        text.textContent = span.textContent;
        svg.appendChild(text);
      });
      return new XMLSerializer().serializeToString(svg);
    } finally {
      clone.remove();
    }
  }

  function svgToPng(svgMarkup) {
    return new Promise((resolve, reject) => {
      const svg = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml').documentElement;
      const viewBox = svg.getAttribute('viewBox').split(/\s+/).map(Number);
      const width = viewBox[2], height = viewBox[3];
      svg.setAttribute('width', width);
      svg.setAttribute('height', height);
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(width * 2);
          canvas.height = Math.ceil(height * 2);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Could not create an image canvas.');
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode PNG.')), 'image/png');
        } catch (error) {
          reject(error);
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not render the SVG image.'));
      };
      image.src = url;
    });
  }

  function init(ctx) {
    const { state, dom } = ctx;

    // Selecting the whole notation and copying (Ctrl+C / right-click) produces
    // Unicode text with combining overlines instead of the rendered HTML.
    document.addEventListener('copy', event => {
      const selection = window.getSelection();
      if (!state.ast || !event.clipboardData || !selection ||
          selection.rangeCount !== 1 ||
          !selection.containsNode(dom.notationOutput, true) ||
          selection.getRangeAt(0).cloneContents().textContent !== dom.notationOutput.textContent) return;

      event.clipboardData.setData('text/plain',
        `${state.outputName}=${LB.algebra.renderBooleanText(state.ast)}`);
      event.preventDefault();
    });

    document.querySelectorAll('[data-copy-panel]').forEach(button => {
      button.addEventListener('click', async () => {
        const panel = button.dataset.copyPanel;
        const format = button.dataset.copyFormat;
        const status = document.getElementById(`${panel}-copy-status`);
        button.closest('details').open = false;
        try {
          if (!state.ast) throw new Error('Enter a valid expression first.');
          if (!navigator.clipboard || !window.ClipboardItem) {
            throw new Error('Image copying is not supported in this browser or context.');
          }
          const svg = panel === 'notation'
            ? LB.clipboard.renderNotationSvg(dom.notationOutput)
            : state.lastGeneratedSvg;
          if (format === 'png') {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': LB.clipboard.svgToPng(svg) })]);
          } else {
            const svgType = ClipboardItem.supports && ClipboardItem.supports('image/svg+xml')
              ? 'image/svg+xml' : 'web image/svg+xml';
            if (ClipboardItem.supports && !ClipboardItem.supports(svgType)) {
              throw new Error('SVG copying is not supported in this browser.');
            }
            await navigator.clipboard.write([new ClipboardItem({
              [svgType]: new Blob([svg], { type: 'image/svg+xml' }),
              'text/plain': new Blob([svg], { type: 'text/plain' })
            })]);
          }
          status.textContent = `${format.toUpperCase()} copied`;
        } catch (error) {
          status.textContent = `Copy failed: ${error.message}`;
          console.error('Copy failed', error);
        }
      });
    });
  }

  LB.clipboard = { init, renderNotationSvg, svgToPng };
})(window.LogicBench);
