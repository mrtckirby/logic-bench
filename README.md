# logic-bench
A workbench for boolean logic expressions, gates and truth tables

Open `index.html` in a browser to use the workbench. The generated `style.css`
is committed so no build is needed to run it.

In Practice Mode, click intermediate and output cells to enter answers. The
score checks the currently visible cells; hiding intermediate steps preserves
their answers until you reset practice or change the expression.

Select and copy the Boolean Algebra Notation to paste it into Word as text.
NOT bars are copied as Unicode combining overlines, including nested bars;
their appearance can depend on the destination font.

Use either pane's **Copy** menu to copy a PNG or SVG rendering. Image copying
requires a secure context and clipboard permission. SVG clipboard support varies
by browser and destination; browsers using the web custom SVG format also place
the SVG source on the clipboard as plain text.

Truth tables with three to five inputs scroll vertically; their header stays
visible while scrolling.

Circuit wires use direct routes where clear and separate tracks around gates
otherwise. At a crossing, a gap means the wires are not connected; a filled dot
marks a branch of the same signal.

Use **Display style** below the circuit to toggle gate names and standard gate
shapes. Both are enabled by default; disabling shapes uses rounded rectangles.
The current display style is included when copying or exporting the SVG.

After changing Tailwind classes, use the [standalone Tailwind CSS CLI
v4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3)
from the repository directory to regenerate the stylesheet:

```sh
tailwindcss -i input.css -o style.css --minify
```

For development, add `--watch` to rebuild automatically. `input.css`
explicitly scans `index.html`, including its JavaScript-generated classes; no
`--content` argument or npm installation is needed. Deploy `index.html`,
`style.css`, and `app.css` together. Custom styles are in `app.css`.

Run `node --test` to check circuit rendering and practice mode.
