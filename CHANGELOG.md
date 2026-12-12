# Changelog

All notable changes to this project are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- README install steps now offer two routes: a bookmark that needs no extension, and Tampermonkey with its Allow User Scripts step.
- README use steps shortened to one pass: Build cash, Fill items, travel, then Rest, Fill, Climb, and Sell off.

## [0.2.0] - 2026-12-11

### Added
- Reads cash and item counts from the emulated Macintosh's memory, and confirms every trade against them.
- Save copies of the whole emulated machine every five minutes, with automatic restore if the game's journal reports that the party died.
- Background timers, so the game keeps running when its tab is not in front.
- **Build cash**: picks the trade by what the wagon holds, buys oxen to 20 and clothing to 50 when affordable, and asks $550 for clothing.
- **Fill items**: buys every item to its cap and steps the amount down when the game refuses.
- **Climb to the line**: raises cash to just under $32,767 with every item full, using single-item trades near the line.
- **Sell off**: one-way sale of the wagon's contents at single-item prices, with health checks and save copies.
- **Rest until Good** and **Learn Good**.
- The script learns the item words from the game at first run and keeps them in the browser.
- The health check trims each health word before comparing it, and ships with the shape of "Good" built in.
- README section on how this version was tested.
- README sections on what the game taught us and the best scores so far.
- README section on compatibility with The Oregon Trail for Macintosh, version 1.2, with references, and a screenshot of the game's About box.

### Changed
- One request now takes about 2.5 seconds, down from about 4. The number is typed while the pointer travels.
- The script presses the dialog buttons with the mouse only. It no longer presses Return.
- The offer reader handles counts on the first line of an offer, five-digit cash, and numbers that contain "11" or "1,".
- Bullets cap corrected to 1,980. Food cap confirmed at 2,000 pounds.

### Removed
- The fixed "$200 oxen round" and "$500 clothing round" strategies, the typed-in starting cash, and the item fingerprints. Build cash replaces them.

## [0.1.0] - 2026-12-07

### Added
- Userscript with two strategies: the $200 oxen round and the $500 clothing round.
- Screen reader for offer text, prices, item names, and the trade dialog.
- Mouse calibration for the emulator's relative pointer.
- Reserve check before every sale, and a confirmed Yes click on every trade.
- Control panel with start, stop-after-round, cash goal, and live status.
