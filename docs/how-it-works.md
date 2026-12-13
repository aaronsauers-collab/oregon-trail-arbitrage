# How it works

This page explains the script for a curious reader. No programming background is needed.

## The setting

*The Oregon Trail* 1.2 is a 1991 Macintosh program. On the game page it runs inside pce.js, a program that imitates a whole Macintosh and draws its screen on a web page canvas. The game does not know it is in a browser. It sees a mouse, a keyboard, and a black-and-white screen of 512 by 342 dots.

The script is a second program on the same page. It has four ways to deal with the game.

## 1. It reads the screen

The game is black and white, so every dot is ink or paper. The script reads boxes of dots from the canvas.

- **Fingerprints.** To know which screen is showing, the script reduces a small box of dots to one number. The words "Sure, I'll trade you" always give the same number; so do "Sorry, but nobody" and the title of the trade dialog.
- **Digits.** To read a number, the script cuts a line of text at its blank columns. Each piece is one character. It compares each piece with the ten digit shapes it carries.
- **Item words.** The script carries no alphabet. The first time it runs, it asks to buy two and then one of each item. The game answers with the plural and the singular right after the number: "2 oxen", "1 ox", "2 sets", "1 set". The script keeps those shapes and recognizes them afterward.

One trap: the digit 1 is narrow. In "$11,045" the gaps around it are as wide as a space, and an early version read the amount as $11. The reader now knows that a wide gap inside a number is not a space.

## 2. It moves the mouse and types

The emulated Macintosh does not accept "put the pointer here." It only accepts "the mouse moved this far." So the script first drags the pointer up and left past the corner, which pins it at the top-left. From then on it keeps track of where the pointer is and moves by the difference. It repeats the pinning every fifteen requests.

A click is a press, a short hold, and a release. The hold matters; the old Macintosh misses a press that is too short. Keys are typed the same way, one at a time.

The script only ever clicks the trading controls, the Status icon, and the Rest icon. It never presses Return and never clicks Continue.

## 3. It reads the game's memory

The emulator keeps the entire imitation Macintosh in one block of 128 million bytes. Somewhere in there the game keeps its numbers. Cash is stored as a count of cents. The item counts sit just before it.

The script finds the spot once. It opens the Status screen, reads the eight numbers there, and searches memory for the place where the same numbers appear together. After that it can read cash and every item count exactly, at any moment.

This is how a trade is checked. After clicking Yes, the script waits until memory shows cash and the item count both changed by the right amounts. If they do not, the trade did not happen, and the script does not pretend it did.

Oxen are stored in halves. A healthy ox counts as two and an injured ox as one. The Status screen rounds up; traders round down.

## 4. It keeps save copies

A copy of those 128 million bytes is a copy of the whole machine at that instant. Writing the copy back returns the game to that instant. The script takes a copy every five minutes and keeps the last two.

The copies exist because the game has at least one trap. In one run its journal printed "Everyone in your wagon has died" in the middle of a trade, with no days passing. The script watches memory for that line. If it appears, the script puts the last copy back and stops.

## It keeps the game awake

Browsers slow down a page that is not in front. The emulator draws on the browser's animation clock, and that clock stops in a background tab, so the game freezes. A web worker's clock is not slowed. The script hands the page's timers to a worker, and the game keeps running wherever the tab is.

## One request, step by step

1. Click the Trade icon and wait for the dialog's fingerprint.
2. Type the number. While typing, move the pointer to the item's radio button.
3. Click the radio button and confirm the selection changed.
4. Check that the number field holds as much ink as the digits should make.
5. Click OK and wait for the dialog to close.
6. Wait for one of three things: an offer, a refusal, or a warning box.
7. For an offer, wait for the text to stop changing, then read it: what the trader gives, what the trader wants, and what you have.

A request takes about 2.5 seconds. Most do not end in a trade. The script clicks Trade again, which throws the offer away.

## Why the trades make money

A trader values an ox at about $20 and a set of clothing at about $10, and each offer lands between 0.8 and 1.25 times that. Sell when the offer is high and buy back when it is low, and you keep the difference. Nothing else in the game changes while you trade; the calendar does not move.

The best ask is 1.1 times the value you hold of one item. For 50 sets of clothing that is $550. At that ask, every trader who can make the deal is offering a good price.

A trader also rounds the item count down. Ask for $45 and the trader works out 1.8 to 2.8 oxen, and offers the cash for one or two. When it is one, you sold an ox for more than twice its value.

## Why it stops at $32,767

The game counts your cash in a slot that holds millions. The trading code seems to copy the dollars into a smaller slot when it checks what you can pay. The smaller slot tops out at 32,767, the largest value a signed 16-bit number holds. Above that, the copy reads as a debt, and no trader will take your cash. Tested: 135 requests above the line, with and without goods in the wagon, and not one cash offer.

Selling still works above the line. So does swapping goods for goods, and that is what keeps the cash coming.

## The pump above the line

When you ask for goods and the trader wants goods in return, the trader works out what your request is worth, divides by the value of the thing you would pay with, and drops the fraction. The trader never takes fewer than one.

That rounding is worth a lot when you pay with something expensive.

- Ask for four sets of clothing, worth about $40. Paid in oxen at $20 each, that comes to between 1.6 and 2.3 oxen. Whenever it comes to less than 2, the trader drops the fraction and takes one ox.
- Ask for an ox, worth about $20. Paid in clothing at $10 a set, that comes to between 1.6 and 2.3 sets. About half the time the trader takes one set; the rest of the time, two.

So one ox becomes four sets of clothing, and four sets of clothing become two to four oxen. No cash changes hands, which is why it works above the line. The script runs that loop and sells the extra oxen one at a time.

The price of an ox was measured, not guessed. A trader who wants oxen takes a single ox for $34 about 9 times in 10, for $38 about 6 times in 10, for $45 about 1 time in 12, and never for $49. A lower price sells sooner, and a sold ox can be regrown in a few requests, so the script asks $35.

One more rule shapes the loop: a trader only asks for things you hold enough of. If the wagon holds food and bullets, many offers ask for food and bullets. The script sells both at the start, so that nearly every offer is about oxen or clothing.

## The last step

When you stop the pump, Finish turns the remaining clothing and spare parts into oxen and sells oxen down to the few that must pull the wagon on the last day. It keeps a day of food. The score counts cash in whole fives, so the last ox is priced to land the total on a multiple of $5.
