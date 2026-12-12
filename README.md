# Oregon Trail Arbitrage

A browser userscript that plays the trading screen in *The Oregon Trail* (Macintosh, version 1.2). It sells goods to other travelers for cash, buys the same goods back for less, and repeats. Starting from a new wagon with $199.80, it reached $32,431 with every item at its cap in 80 minutes. It also knows how to cash out at the end for the highest score.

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
| **Sell off** | One-way. Sells the wagon's contents for cash at the best prices, keeping three oxen and a day of food. Use it only at the last stop before the finish. |
| **Stop** | Finishes the current round, then stops. |

## What the game taught us

- A trader values an ox at about $20, a set of clothing or a wagon part at $10, a bullet at 10 cents, and a pound of food at 20 cents. Each offer is 0.8 to 1.25 times that.
- The score pays one point for every $5 of cash, and the same for every $5 of goods at those values. Keeping an item and holding its value in cash score the same.
- The caps are 20 oxen, 50 sets of clothing, 1,980 bullets (99 boxes), 3 of each wagon part, and 2,000 pounds of food.
- Above $32,767 no trader will take cash, for any amount, so nothing can be bought back. Cash itself keeps counting above that line, and so does the score. 32,767 is the largest value a signed 16-bit number holds.
- A trader rounds the item count down. Ask for $45 and you may be offered that for one ox; ask for $22 and you may get it for one set of clothing. A single item sells for about twice its usual price.
- Three oxen pull the wagon five miles in a day. Two do not.
- One mystery is open. In one game the journal printed "Everyone in your wagon has died" on the 89th trade after a rest, with no days passing. The cause is not known. The script watches for that line and puts back its last save copy.

Best results so far, as a Teacher (3.5x bonus):

| Finish | Cash | Score |
|---|---|---|
| Every item full | $32,479 | 32,764 |
| After the sell-off | $35,513 | 33,838 |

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
6. Press **Rest until Good**, **Fill items**, **Climb to the line**, and **Sell off**, in that order, waiting for each to finish. Then press Continue yourself.

Do not use the mouse or keyboard inside the game while the script runs. The game tab may sit in the background. Do not reload the page; the save copies live in the tab and a reload erases them.

## Safety checks

- Every trade is confirmed against the game's memory: cash and the item count must both change by the right amounts.
- A buy-back always asks for the same count that was sold, and the round does not end until the count is whole again.
- The script never presses Return and never clicks Continue, so it cannot move the wagon.
- It copies the emulated machine every five minutes. If the journal says the party died, it puts the last copy back and stops.
- During the sell-off it checks the party's health every eight sales. If anyone is no longer Good, it puts the last healthy copy back and stops.

## How it was tested

Version 0.2.0 was run on December 11, 2026 in a new game on the page above.

- From 10 oxen and $147, **Build cash** and **Fill items** reached 20 oxen, 50 sets of clothing, 1,980 bullets, 9 wagon parts, 2,000 pounds of food, and $2,036 in nine minutes. That took 198 requests with no missed clicks.
- The practice game's cash was then set by hand to $32,600. **Climb to the line** took it to $32,759 with every item still full.
- **Sell off** then sold the food, the bullets, and nine oxen at $45 each, with a health check and a save copy along the way.
- **Rest until Good** and **Stop** were each run once.
- The bookmark route was checked on December 12, 2026; the control box loaded on the game page. The Tampermonkey route loads the same file but has not been tested.

The long run from $199.80 to $32,431 and the two scores above came from the same code before it was packaged into this one file. The automatic restore after "Everyone in your wagon has died" has not been triggered in a test.

## Known limits

- Screen positions, character shapes, and the memory layout were measured on one emulator build. If the page changes, they may need to be measured again.
- The script finds the game's numbers by matching the Status screen against memory. If two places in memory match, it uses the first.
- Each save copy takes about 128 MB of browser memory. The script keeps two.
- The health check compares each person's health word with the shape of "Good." If it reports fewer healthy people than the Status screen shows, press **Learn Good** while everyone shows Good.
- An item at its cap cannot be asked for, so its name cannot be learned at that moment. Start the script before the wagon is full.

## Roadmap

- Record a full trip and play the trail itself, not only the trading screen.
- Trade food and bullets for clothing before the sell-off, then sell the clothing one set at a time.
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
