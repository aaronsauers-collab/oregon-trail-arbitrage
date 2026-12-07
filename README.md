# Oregon Trail Arbitrage

A browser userscript that plays the trading game inside *The Oregon Trail* (Macintosh, version 1.2). It sells goods to other travelers for cash, buys the same goods back for less, and repeats. The difference builds your cash.

This is a hobby project, made for fun.

## How it works

One round has two halves.

1. Sell. The script asks the traders for a set amount of cash. It waits for the offer it wants, such as "$200 for 8 oxen," and accepts.
2. Buy back. The script asks for the same number of that item. It accepts the first cash price at or below a limit, such as $151.

The round never stops between the two halves; you always end with the goods you started with.

The game runs in an emulator drawn on a web page canvas. The script cannot see inside the game. It reads the screen pixel by pixel and moves the mouse and keyboard the way a person would. See [docs/how-it-works.md](docs/how-it-works.md) for the details.

## Strategies included

| Strategy | Sell | Buy back | Typical profit per round |
|---|---|---|---|
| `$200 oxen round` | $200 for 8 or 9 oxen | Same count for $151 or less | About $60 |
| `$500 clothing round` | $500 for 40 to 43 sets of clothing | Same count for $380 or less | About $145 |

The clothing round needs 50 sets of clothing in reserve before it starts.

## Compatibility

This script works only with *The Oregon Trail* for the Apple Macintosh, version 1.2, by MECC. Other versions draw different screens, so the script will not read them.

You can tell you have the right version by these signs:

- the game is in black and white;
- the trail screen has round icons down both sides (Map, Guide, Status, Rations, Buy on the left; Trade, Talk, Rest, Pace, Hunt on the right);
- Teacher is one of the jobs you can pick at the start.

The script was built and tested on the copy hosted at <https://jamesfriend.com.au/pce-js/mecc/oregon-trail.html>.

### About this version

The game's own About box (Apple menu, then About) confirms the version: "Oregon Trail, Version: 1.2, Copyright 1991, MECC."

![The Oregon Trail About box showing Version 1.2, Copyright 1991, MECC](docs/images/about-box-v1.2.png)

MECC first brought the 1985 *Oregon Trail* to the Macintosh in 1991, as a black-and-white release [1][2]. Version 1.2 is that Macintosh game; MECC later included "The Oregon Trail for Macintosh, version 1.2" in its *Oregon Trail II: 25th Anniversary Limited Edition* collection [3]. It is a different game from *Oregon Trail Deluxe* (1992) and from the later Windows releases [1].

## Requirements

- Google Chrome, Microsoft Edge, or Firefox on a desktop computer.
- The free [Tampermonkey](https://www.tampermonkey.net/) browser extension.
- The game page: <https://jamesfriend.com.au/pce-js/mecc/oregon-trail.html>

## Install

1. Install Tampermonkey from your browser's extension store.
2. Open the file `oregon-trail-arbitrage.user.js` in this repository.
3. Click **Raw**. Tampermonkey opens an install screen. Click **Install**.

## Use

1. Open the game page. Start a new game and go through the store until you reach the main trail screen with the round icons down both sides.
2. Make sure the whole game screen fits in your browser window. If it does not, click the **1.5x** scale button under the game.
3. Open **Status** in the game and note your cash and supplies. For the oxen round you need 10 oxen. For the clothing round you need 50 sets of clothing.
4. In the box in the top-left corner of the page, pick a strategy, type your current cash, and type a cash goal if you want one.
5. Press **Start**. Do not touch the mouse inside the game while it runs.
6. Press **Stop after round** to stop. The script finishes the current round first so your supplies stay whole.

The status line in the box shows the strategy, whether it is running, which half of the round it is on, cash, and rounds done. If something looks wrong, the script pauses and writes the reason there.

## Safety checks

- Before every sale, the script confirms the "(You have ...)" line in the offer still matches your full reserve. If you are short, it pauses.
- After every Yes click, it confirms the offer closed. A missed click is retried, then the script pauses.
- It reads the item and count from each offer, so it only buys back what it sold.

## Known limits

- Screen positions and character shapes were measured on one emulator build. If the page changes, they may need to be measured again.
- Cash is tracked from the trades, starting from the number you type in. Check the game's Status screen for the exact figure.
- The game's cash cap is not known yet.
- Food has a 2,000-pound limit, but the game sometimes refuses amounts below that with a "too heavy" message. The rule behind this is not known yet.

## Roadmap

- Read the Status screen directly to check all reserves.
- Chain strategies automatically: $200 rounds to $1,000, fill clothing to 50, $500 rounds to $30,000, fill the other supplies, then small rounds to the cash cap.
- Log tries and profit per round to choose the best switch points from data.

## Credits

- *The Oregon Trail*, version 1.2, is copyright 1991 MECC. Its About box credits Brian Bezanson, Sean Callahan, Craig Copley, Paul Davis, Mark Dostal, Charolyn Kapplinger, Mark Larson, Pam Rostal, Mark Schneider, Steve Splinter, Wayne Studer, Jim Thompson, and Paul Wenker. This project includes no game files or game code; the one screenshot of the About box is included to identify the version.
- The emulator is [pce.js](https://jamesfriend.com.au/pce-js/) by James Friend.
- This project is not affiliated with or endorsed by either.

## References

1. "The Oregon Trail (series)." *Wikipedia*. Release table listing The Oregon Trail, 1991, MECC, Macintosh (B&W), and The Oregon Trail Deluxe, 1992. <https://en.wikipedia.org/wiki/The_Oregon_Trail_(series)>. Accessed December 7, 2026.
2. "The Oregon Trail (1985 video game)." *Wikipedia*. Lists the Mac OS port in 1991. <https://en.wikipedia.org/wiki/The_Oregon_Trail_(1985_video_game)>. Accessed December 7, 2026.
3. "Oregon Trail II: 25th Anniversary Limited Edition." *MobyGames*. Lists "The Oregon Trail for Macintosh, version 1.2" among the included games. <https://www.mobygames.com/game/oregon-trail-ii-25th-anniversary-limited-edition>. Accessed December 7, 2026.

## License

Copyright © 2026 Aaron Sauers. Released under the [MIT License](LICENSE).
