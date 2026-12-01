# logic-bench
A workbench for boolean logic expressions, gates and truth tables

Open `index.html` in a browser to use the workbench. The generated `style.css`
is committed so no build is needed to run it.

The **Explore** tab is the original workbench. Its circuit inputs start at 0;
click one (or press Enter/Space on it) to toggle 0/1. Wires carrying 1 glow
yellow and the matching truth-table row is highlighted. Changing the
expression resets the inputs to 0. The **Practice** tab generates
self-marking questions from curriculum-aligned pools (AQA GCSE 8525 3.2.7 and
A-Level 7517 4.1.3; no stateful logic):

Questions cover all six conversions between expression, circuit and truth table:

- *Expression → truth table* — toggle blank intermediate and output cells to
  0/1. One mark per completely correct column.
- *Circuit → truth table* — trace the circuit and fill in the output column.
- *Truth table → circuit* and *Expression → circuit* — pick the missing gate
  types from a palette. Intermediate column headers are hidden so they do not
  disclose the missing gates. Select a gate again to change it.
- *Circuit → expression* and *Truth table → expression* — choose the matching
  expression from up to four options (one correct, the rest functionally
  distinct generated distractors).

Session scores accumulate in the toolbar and
the last 20 results persist in `localStorage`.

Each new question randomly selects an activity. **Advanced mode** switches to
the A-Level question pool; leaving it unchecked uses the GCSE pool. Changing
the checkbox starts a new question.

The banner switches between Explore and Practice. In each practice activity the
instructions appear above the reference on the left and the answer area on the
right (stacked on smaller screens). The gate picker shows both names and shapes;
the shorter pane stretches to match the taller one. A single forward-arrow
button below the panes checks answers on the first click and loads a new
question on the second. The gate picker lists options vertically, and gate
selection/correctness is shown with borderless shaded overlays.

Select and copy the Boolean Algebra Notation to paste it into Word as text.
NOT bars are copied as Unicode combining overlines, including nested bars;
their appearance can depend on the destination font.

Use either pane's **Copy** menu to copy a PNG or SVG rendering. Image copying
requires a secure context and clipboard permission. SVG clipboard support varies
by browser and destination; browsers using the web custom SVG format also place
the SVG source on the clipboard as plain text.

Truth tables scroll vertically when they would otherwise make the page taller
than the available layout; their header stays visible while scrolling.

Circuit wires use direct routes where clear and separate tracks around gates
otherwise. At a crossing, a gap means the wires are not connected; a filled dot
marks a branch of the same signal.

Use **Display style** below the circuit to toggle gate names and standard gate
shapes. Both are enabled by default; disabling shapes uses rounded rectangles.
The current display style is included when copying the diagram.

After changing Tailwind classes, use the [standalone Tailwind CSS CLI
v4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3)
from the repository directory to regenerate the stylesheet:

```sh
tailwindcss -i input.css -o style.css --minify
```

For development, add `--watch` to rebuild automatically. `input.css`
explicitly scans `index.html`; no `--content` argument or npm installation is
needed. Styles used by the practice layout and truth-table states are in
`app.css`. Deploy `index.html`,
`style.css`, `app.css`, the `js/` modules, and the favicon and manifest files
together. Custom styles are in `app.css`.

The application logic is split into classic-script modules under `js/` (parser,
algebra, circuit, truth table, clipboard and the main controller), each
attaching to a shared `window.LogicBench` namespace. They load in dependency
order via plain `<script>` tags, so the app still works when opened straight
from the filesystem with no build step.

Run `node --test` to check circuit rendering and practice mode.
