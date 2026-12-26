# AGENTS.md

- This package prints labels for Stockwire Rental and Stagewire. Keep out anything that knows about one app, calls an
  API, holds translations or shows a user interface. Buttons and dialogs belong in the app, or in
  [ui](https://github.com/sj-tech-sweden/ui) when both apps can use them.
- Data comes in through arguments. What goes wrong is thrown as a `LabelPrintError` with a `code`, which the app translates.
- The bytes for the oldest QL models are known to print on a QL-560. Don't change them, or
  `tests/fixtures/old-models.json`, without trying them on a printer.
- `@thermal-label/brother-ql-*` is locked to one version because `src/printer.js` uses private parts of it. After an
  update, run every check and try a printer.
- Never patch a dependency: a patch in a package doesn't reach the apps.
- Nothing may load from the internet: the apps run offline and on closed networks.
- Run `npm run check` and `npm run check:browser` before a change is done. Give a change a test, and update the README.
- The apps depend on the names. Removing or renaming one is a breaking change (`!` in the commit).
- Conventional Commits (`feat(printer): add a model`). Deliver changes as pull requests.
