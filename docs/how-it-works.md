# How it works

This document explains the parts of the script and the emulator quirks that shaped them.

## The setting

The game runs inside pce.js, a Macintosh emulator that draws the Mac screen onto an HTML `<canvas>`. The canvas holds the real Mac resolution, 512 x 342 pixels, and the page scales it up for display. The script works in those Mac pixels throughout.

The script has no access to the game's memory. It reads what is drawn on the screen and sends mouse and keyboard events to the canvas.

## Reading the screen

The game's text is black on white in one bitmap font, and it never changes. So the script reads it the simple way:

1. Take one line of the speech bubble, 10 pixels tall.
2. Walk across it column by column. A column with any dark pixel is part of a character; an empty column separates characters.
3. Compare each character's bitmap to a table of known shapes.

Only the characters the script needs are in the table: the digits 0 to 9, the dollar sign, and the first letters of "oxen" and "sets of clothing."

Two shortcuts tell the screens apart:

- The trade dialog has radio button labels at a fixed spot.
- An offer has a Yes button at a fixed spot.

## Moving the mouse

This was the hardest part. The emulator does not jump the Mac pointer to where the browser mouse is. It moves the pointer by how far the browser mouse moved since the last event, and it moves gradually. A fast click lands where the pointer happens to be, not where you aimed.

The script handles this in three steps.

1. It calibrates by dragging the pointer up and to the left past the corner twice. The Mac stops it at (0, 0), so its position is known.
2. It keeps track of the pointer's position itself and moves by the difference, in small steps.
3. It holds each click for about a fifth of a second, which is long enough for the emulator to register it.

If you move the real mouse over the game while the script runs, the tracked position will be wrong. Press Stop, then Start again to recalibrate.

## Typing

Number fields and the Return key accept synthetic keyboard events sent to the page. The script types the number one digit at a time.

## The round

The runner is a small state machine with two phases.

- In the sell phase, it asks for cash and accepts only the configured offer.
- In the buy phase, it asks for the same item and count and accepts a price at or below the limit.

Skipping an offer is free: clicking the Trade icon again opens a new request at once. That is faster than pressing No or OK.

## Safety checks and why they exist

- **Confirmed clicks.** Early versions sped up the clicks and some Yes clicks were missed. The runner still counted those trades, and the herd shrank. Now every Yes is confirmed by checking that the offer closed.
- **Reserve fingerprint.** On the first sell offer, the script records how the "(You have ...)" line looks with full reserves. Before every later sale it checks the line still looks the same. The pointer can cover that line, so on a mismatch it moves the pointer away and looks again before pausing.
- **Item and count check.** The script reads the item and count from each sell offer and buys back exactly that count.
- **Stop between rounds only.** A stop request waits until the buy half is done.

## Things still unknown

- The game's cash cap.
- The food weight rule. The game limits food to 2,000 pounds but sometimes refuses smaller amounts as "too heavy." It may count total wagon weight; this has not been tested.
