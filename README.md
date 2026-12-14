# Oregon Trail Arbitrage

A browser userscript that plays the trading screen in *The Oregon Trail* (Macintosh, version 1.2). It sells goods to other travelers for cash, buys the same goods back for less, and repeats. Starting from a new wagon with $199.80, it reached $32,431 with every item at its cap in 80 minutes. Past the game's cash line, where money stops buying anything, it keeps making cash by swapping goods for goods; the score has no ceiling that we have found.

This is a hobby project, made for fun.

## How it works

One round has two halves.

1. Sell. The script asks the traders for a set amount of cash. It waits for an offer for the item it is trading, such as "$550 for 46 sets of clothing," and accepts.
2. Buy back. The script asks for the same number of that item. It accepts a cash price below what it was paid.

A round never stops between the two halves, so you end each round with the goods you started with.

The game runs in an emulator drawn on a web page canvas. The script reads each offer from the pixels, moves the pointer and types the way a person would, and then checks every trade against the game's own numbers in the emulated Macintosh's memory. It also keeps save copies of the whole emulated machine and can put one back. See [docs/how-it-works.md](docs/how-it-works.md) for the details.

## What the buttons do

| Button | What it does |
|---|---|
| **Build cash** | Runs sell-and-buy-back rounds until cash reaches the goal. It buys oxen up to 20 and clothing up to 50 as soon as it can afford them, then trades $550 for clothing. |
| **Fill items** | Buys every item up to its cap at the first price offered. |
| **Climb to the line** | With every item full, raises cash to just under $32,767. |
| **Rest until Good** | Rests five days at a time until all five people show Good on the Status screen. |
| **Learn Good** | Reteaches the script what the word "Good" looks like on the Status screen. You should not need it; it is there in case the health check misreads. |
| **Pump cash** | One-way. Runs above the cash line until you press Stop. It sells the food and bullets, then grows oxen by swapping goods and sells them one at a time for $35. Use it only at the last stop before the finish. |
| **Finish** | One-way. Turns the remaining clothing and parts into oxen and sells down to the number in the **Keep oxen** box (three by default) and a day of food. The last sale is priced so the cash lands on a multiple of $5. |
| **Stop** | Finishes the current round, then stops. |

## What the game taught us

- A trader values an ox at about $20, a set of clothing or a wagon part at $10, a bullet at 10 cents, and a pound of food at 20 cents. Each offer is 0.8 to 1.25 times that.
- The score pays one point for every $5 of cash, and the same for every $5 of goods at those values. Keeping an item and holding its value in cash score the same.
- The caps are 20 oxen, 50 sets of clothing, 1,980 bullets (99 boxes), 3 of each wagon part, and 2,000 pounds of food.
- Above $32,767 no trader will take cash, for any amount, so nothing can be bought back. Cash itself keeps counting above that line, and so does the score. 32,767 is the largest value a signed 16-bit number holds.
- A trader rounds the item count down, so a single item sells for well over its usual price. Measured above the line: a trader who wants oxen takes one ox for $34 about 9 times in 10, for $38 about 6 times in 10, for $45 about 1 time in 12, and never for $49 in 24 offers. $35 brings in the most cash per request.
- Goods still swap for goods above the line, and the same rounding applies: the trader takes the value owed in whole units of what you pay with, drops the fraction, and never takes fewer than one. One ox ($20) always buys three sets of clothing ($30) and often buys four. One set of clothing ($10) buys an ox about half the time; otherwise it takes two.
- That makes a pump with no cash in it. One ox becomes four sets of clothing; those become two or more oxen; the extra oxen are sold. In a test it made about $8,000 an hour, which is about 5,600 points an hour for a Teacher. There is no ceiling on the score that we have found; it grows for as long as the pump runs.
- Traders only ask for things you hold enough of. A wagon that holds little besides oxen and clothing gets offers in oxen and clothing, which is why the pump sells the food and bullets first.
- Three oxen pull the wagon five miles in a day. Two cover four miles. One covers one mile.
- One mystery is open. In one game the journal printed "Everyone in your wagon has died" on the 89th trade after a rest, with no days passing. The cause is not known. The script watches for that line and puts back its last save copy.

Best results so far, as a Teacher (3.5x bonus):

| Finish | Cash | Score |
|---|---|---|
| Every item full | $32,479 | 32,764 |
| After selling the wagon's contents (version 0.2.0) | $35,513 | 33,838 |

Both finishes were made before the pump existed. A finish after a long pump run has not been played yet.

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
- The game page: <https://jamesfriend.com.au/pce-js/mecc/oregon-trail.html>

## Install

There are two ways to load the script. Pick one.

### With a bookmark

This needs no extension. You click the bookmark once each time you open the game.

1. Show your browser's bookmarks bar, right-click it, and add a new bookmark. In Chrome the menu item is "Add page."
2. Give the bookmark any name, and paste this line as its URL:

   ```
   javascript:fetch('https://raw.githubusercontent.com/aaronsauers-collab/oregon-trail-arbitrage/main/oregon-trail-arbitrage.user.js').then(r=>r.text()).then(t=>(0,eval)(t))
   ```

3. Open the game page and click the bookmark once. The control box appears in the top-left corner of the page.

The bookmark always loads the newest version from this repository. Click it once per page load; a second click loads a second copy. If you reload the game page, click the bookmark again.

### With Tampermonkey

[Tampermonkey](https://www.tampermonkey.net/) is a free browser extension that runs scripts like this one. Its benefit is that the script loads by itself every time you open the game page, with nothing to click. The cost is an extension to install and a permission to turn on.

1. Install Tampermonkey from your browser's extension store.
2. In Chrome or Edge, right-click the Tampermonkey icon, choose **Manage Extension**, and turn on **Allow User Scripts**. Tampermonkey cannot run scripts in those browsers without it.
3. Open [oregon-trail-arbitrage.user.js](https://github.com/aaronsauers-collab/oregon-trail-arbitrage/raw/main/oregon-trail-arbitrage.user.js). Tampermonkey shows an install screen. Click **Install**.

## Use

1. Open the game page and click the **1.5x** scale button under the game, so the whole game screen fits in your browser window. If you installed with a bookmark, click it now.
2. Start a new game and go through the store until you reach the main trail screen with the round icons down both sides. Ten oxen and a few dollars are enough to start.
3. Press **Build cash** in the box in the top-left corner of the page. The first time, the script spends about two minutes getting ready: it pins the pointer, opens Status to find the game's numbers in memory, and asks for two and then one of each item to learn the item words.
4. When Build cash stops, press **Fill items**.
5. Travel the trail yourself. The script never presses Continue. Stop the wagon about 5 miles from the end.
6. Press **Rest until Good**, **Fill items**, and **Climb to the line**, in that order, waiting for each to finish.
7. Optionally type a cash target in **Pump stops at**. Press **Pump cash** and leave it running. Every hour adds about 6,000 points. It stops at your target, when you press **Stop**, or just below $21,474,836, whichever comes first. The status line shows elapsed time, dollars per hour, the running score, and time left to your target.
8. Set **Keep oxen** (3 if you stopped 5 miles out, 2 if within 4 miles, 1 if within 1 mile), press **Finish**, and then press Continue yourself.

Do not use the mouse or keyboard inside the game while the script runs. The game tab may sit in the background. Do not reload the page; the save copies live in the tab and a reload erases them.

## Long runs

- Keep the computer awake and plugged in. If it sleeps, the game pauses; it picks up again when the computer wakes.
- The game tab can sit behind other tabs and windows, but do not close or reload it.
- Each hour of pumping is worth about $8,600 in cash.
- The game cannot hold more than $21,474,836.47. One dollar more turns cash negative on the score screen, so the pump always stops at least $100 short of it.

## Safety checks

- Every trade is confirmed against the game's memory: cash and the item count must both change by the right amounts.
- A buy-back always asks for the same count that was sold, and the round does not end until the count is whole again.
- The script never presses Return and never clicks Continue, so it cannot move the wagon.
- It copies the emulated machine every five minutes. If the journal says the party died, it puts the last copy back and stops. The pump puts the copy back and carries on, up to five times.
- The pump never trades away its last ox, and both Pump cash and Finish keep a day of food.
- Finish checks the party's health when it is done and reports how many people show Good.
- The pump never lets cash pass $21,474,736.

## How it was tested

Version 0.3.0 was run on December 13, 2026 in a practice game on the page above, with its cash and supplies set by hand.

- About 950 requests measured how traders answer above and below the line. The swap rule and the ox prices in "What the game taught us" come from those.
- **Pump cash** started from a full wagon at $32,759. It sold the food and bullets, turned the clothing and parts into oxen, and then ran its cycle. Over the last five minutes it made $630 in 108 requests, which is about $8,000 an hour, with no missed clicks.
- **Finish** then took the wagon from 7 oxen to 3, sold the spare food and bullets, and ended on $35,830 with all five people showing Good. That was 15 minutes after the pump's first sale.
- **Build cash**, **Fill items**, **Climb to the line**, **Rest until Good**, and **Stop** are unchanged from version 0.2.0, which was run in a new game on December 11, 2026: from 10 oxen and $147 to every item at its cap and $2,036 in nine minutes, 198 requests, no missed clicks.
- The bookmark route was checked on December 12, 2026. The Tampermonkey route loads the same file but has not been tested.

Not yet tested: a real finish after a long pump run, and how the game's score screen behaves at cash far above what we have reached ($35,513). The automatic restore after "Everyone in your wagon has died" has not been triggered in a test.

## Known limits

- Screen positions, character shapes, and the memory layout were measured on one emulator build. If the page changes, they may need to be measured again.
- The script finds the game's numbers by matching the Status screen against memory. If two places in memory match, it uses the first.
- Each save copy takes about 128 MB of browser memory. The script keeps two.
- The health check compares each person's health word with the shape of "Good." If it reports fewer healthy people than the Status screen shows, press **Learn Good** while everyone shows Good.
- An item at its cap cannot be asked for, so its name cannot be learned at that moment. Start the script before the wagon is full.
- The score shown in the control box assumes a Teacher with all five people in good health.
- The pump's prices were measured in one game at Independence. If traders behave differently elsewhere, the pump still works but may earn less.

## Roadmap

- Record a full trip and play the trail itself, not only the trading screen.
- Play a real finish after a long pump run and see how the score screen handles it.
- Find what triggers "Everyone in your wagon has died."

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
