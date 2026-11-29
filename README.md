# logic-bench
A workbench for boolean logic expressions, gates and truth tables

Open `index.html` in a browser to use the workbench. The generated `style.css`
is committed so no build is needed to run it.

In Practice Mode, click intermediate and output cells to enter answers. The
score checks the currently visible cells; hiding intermediate steps preserves
their answers until you reset practice or change the expression.

After changing Tailwind classes, run `npm ci` and `npm run build:css` to
regenerate the stylesheet. Custom styles are in `app.css`.

Run `npm test` to check circuit rendering.
