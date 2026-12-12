# Contributing

Thanks for your interest. This is a hobby project, and ideas are welcome.

## Reporting a problem

Open an issue on GitHub. Please include:

- your browser and Tampermonkey version,
- the strategy you ran,
- the pause reason from the status box, if any,
- a screenshot of the game screen when it went wrong.

## Suggesting a change

1. Fork the repository and make a branch for your change.
2. Keep the code style plain: short functions, clear names, and a comment wherever the emulator behaves in a surprising way.
3. Test on the live game page with a fresh game before you open a pull request.
4. Add a line to `CHANGELOG.md` under an "Unreleased" heading.
5. Open a pull request that says what you changed and how you tested it.

## Measuring new screen positions or characters

All positions are in Macintosh pixels (512 x 342). The browser console exposes `window.OTArbitrage`, which holds the screen reader and the layout. `OTArbitrage.screen.glyphs(57)` returns the character bitmaps on the main offer line, which is how the digit table was built.
