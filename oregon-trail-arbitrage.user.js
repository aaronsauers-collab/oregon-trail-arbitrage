// ==UserScript==
// @name         Oregon Trail Arbitrage
// @namespace    https://github.com/aaronsauers-collab/oregon-trail-arbitrage
// @version      0.1.0
// @description  Automates buy-low/sell-high trading cycles in the emulated Macintosh Oregon Trail (v1.2).
// @author       Aaron Sauers
// @license      MIT
// @match        https://jamesfriend.com.au/pce-js/mecc/oregon-trail.html
// @grant        none
// @run-at       document-idle
// ==/UserScript==

/*
 * Oregon Trail Arbitrage
 * Copyright (c) 2026 Aaron Sauers
 * Released under the MIT License. See LICENSE.
 *
 * HOW IT WORKS (short version; see docs/how-it-works.md for detail)
 *
 * The game runs inside a pce.js Macintosh emulator drawn on a <canvas>.
 * The script cannot read the game's memory. It works the way a person would:
 *   1. It reads the screen by sampling canvas pixels.
 *   2. It moves the mouse and clicks by sending synthetic mouse events.
 *   3. It types numbers and presses Return by sending synthetic key events.
 *
 * One trading round ("cycle") has two halves:
 *   SELL: ask for $X in cash; accept only the offer we want
 *         (for example "$200 for 8 or 9 oxen").
 *   BUY:  ask for the same number of that item back; accept only a cash
 *         price at or below a limit (for example $151).
 * The difference is profit. The round never ends between halves on purpose.
 *
 * All screen positions below are in Macintosh screen pixels (512 x 342),
 * which is the canvas's internal resolution, not browser pixels.
 */

(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1. STRATEGIES
  // Each strategy describes one arbitrage round. Edit these to experiment.
  // ---------------------------------------------------------------------------

  const STRATEGIES = {
    oxen200: {
      label: '$200 oxen round',
      askCash: '200',              // dollars to request on the sell half
      sellItem: 'ox',              // the item we must be offered for that cash
      sellCounts: [8, 9],          // accepted quantities on the sell half
      buyItem: 'ox',               // the item we buy back
      buyMax: 151,                 // accept a buy-back price at or below this
      reserveLine: 'oxen',         // which "(You have ...)" line to verify
    },
    clothing500: {
      label: '$500 clothing round',
      askCash: '500',
      sellItem: 'clothing',
      sellCounts: [40, 41, 42, 43],
      buyItem: 'clothing',
      buyMax: 380,
      reserveLine: 'clothing',
    },
  };

  // ---------------------------------------------------------------------------
  // 2. SCREEN LAYOUT (Macintosh pixel coordinates)
  // Measured on the jamesfriend.com.au build of Oregon Trail 1.2.
  // ---------------------------------------------------------------------------

  const LAYOUT = {
    tradeIcon: { x: 478, y: 52 },  // the round "Trade" icon on the right side
    yesButton: { x: 262, y: 130 }, // "Yes" in an offer bubble
    parkSpot: { x: 400, y: 300 },  // harmless place to rest the pointer

    // Radio buttons in the "What do you want to get by trading?" dialog.
    radioX: 184,
    radioY: { ox: 62, clothing: 78, cash: 180 },

    // Offer text: line 2 of the speech bubble holds the price or "$X for N item".
    textLineX: 209,
    textLineW: 112,
    textLineY: 57,
    textLineH: 10,

    // The "(You have ...)" line near the bottom of the bubble.
    haveLineY: { oxen: 181, clothing: 182 },
    haveLineH: 11,

    // Pixel boxes used to tell screens apart. [x, y, width, height]
    yesBox: [240, 120, 50, 25],    // dark pixels here mean a Yes button is shown
    dialogBox: [205, 88, 90, 25],  // radio labels; dark pixels mean the trade dialog
  };

  // ---------------------------------------------------------------------------
  // 3. GLYPHS
  // Column-by-column bitmaps of characters in the bubble font, 10 rows tall.
  // Each glyph is its columns joined by "|"; each column is top-to-bottom 0/1.
  // ---------------------------------------------------------------------------

  const DIGITS = {
    '0011111100|0100000010|0100000010|0100000010|0011111100': '0',
    '0010000010|0111111110|0000000010': '1',
    '0010000110|0100001010|0100010010|0100100010|0011000100': '2',
    '0010000100|0100000010|0100100010|0100100010|0011011100': '3',
    '0000011000|0000101000|0001001000|0010001000|0111111110': '4',
    '0111100100|0100100010|0100100010|0100100010|0100011100': '5',
    '0001111100|0010100010|0100100010|0100100010|0000011100': '6',
    '0110000000|0100000000|0100001110|0100110000|0111000000': '7',
    '0011011100|0100100010|0100100010|0100100010|0011011100': '8',
    '0011100000|0100010010|0100010010|0100010100|0011111000': '9',
  };

  // The first two glyphs of the item word that follows the count,
  // e.g. "o","x" of "oxen" and "s","e","t" of "sets of clothing".
  const ITEM_SIGNATURES = {
    ox: '0000111100|0001000010|0001000010|0001000010|0000111100/' +
        '0001000010|0001100110|0000011000|0001100110|0001000010',
    clothing: '0000100110|0001010010|0001010010|0001101100/' +
              '0000111100|0001010010|0001010010|0000110100',
  };

  // The dollar sign is 5 columns wide with a full-height middle stroke.
  function isDollarGlyph(glyph) {
    const cols = glyph.split('|');
    return cols.length === 5 && cols[2] === '1111111111';
  }

  // ---------------------------------------------------------------------------
  // 4. SMALL UTILITIES
  // ---------------------------------------------------------------------------

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function log(...args) {
    console.log('[OT-Arbitrage]', ...args);
  }

  // ---------------------------------------------------------------------------
  // 5. SCREEN READING
  // ---------------------------------------------------------------------------

  class Screen {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
    }

    /** Count dark pixels in a box. */
    darkCount(x, y, w, h) {
      const data = this.ctx.getImageData(x, y, w, h).data;
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 80) n++;
      return n;
    }

    isTradeDialog() {
      return this.darkCount(...LAYOUT.dialogBox) > 30;
    }

    isOffer() {
      return !this.isTradeDialog() && this.darkCount(...LAYOUT.yesBox) > 100;
    }

    /** Split one text line into glyph bitmaps, left to right. */
    glyphs(y, h = LAYOUT.textLineH) {
      const { textLineX: x, textLineW: w } = LAYOUT;
      const data = this.ctx.getImageData(x, y, w, h).data;
      const dark = (cx, cy) => data[(cy * w + cx) * 4] < 80;
      const glyphs = [];
      let current = [];
      for (let cx = 0; cx < w; cx++) {
        let col = '';
        for (let cy = 0; cy < h; cy++) col += dark(cx, cy) ? '1' : '0';
        if (col.includes('1')) {
          current.push(col);
        } else if (current.length) {
          glyphs.push(current.join('|'));
          current = [];
        }
      }
      if (current.length) glyphs.push(current.join('|'));
      return glyphs;
    }

    /** Read consecutive digits starting at glyph index i. Returns [text, nextIndex]. */
    readDigits(glyphs, i) {
      let text = '';
      while (i < glyphs.length && DIGITS[glyphs[i]] !== undefined) {
        text += DIGITS[glyphs[i]];
        i++;
      }
      return [text, i];
    }

    /**
     * Parse a sell offer: "$<amount> for <count> <item>".
     * Returns { amount, count, item } or null.
     */
    readSellOffer() {
      const g = this.glyphs(LAYOUT.textLineY);
      const d = g.findIndex(isDollarGlyph);
      if (d < 0) return null;
      const [amount, afterAmount] = this.readDigits(g, d + 1);
      // "for" renders as two glyphs ("fo" touch, then "r").
      const [count, afterCount] = this.readDigits(g, afterAmount + 2);
      const sig = `${g[afterCount]}/${g[afterCount + 1]}`;
      const item = Object.keys(ITEM_SIGNATURES).find((name) =>
        ITEM_SIGNATURES[name].startsWith(sig));
      if (!amount || !count) return null;
      return { amount: Number(amount), count: Number(count), item: item || 'other' };
    }

    /**
     * Parse a buy-back offer's cash price, checking lines 1 to 3 of the bubble.
     * Returns a number, or null for a non-cash offer.
     */
    readBuyPrice() {
      for (const y of [45, 57, 69]) {
        const g = this.glyphs(y);
        const d = g.findIndex(isDollarGlyph);
        if (d < 0) continue;
        const [price] = this.readDigits(g, d + 1);
        if (price) return Number(price);
      }
      return null;
    }

    /** Fingerprint of a bubble line, used to confirm reserves match a baseline. */
    lineFingerprint(y, h) {
      const data = this.ctx.getImageData(LAYOUT.textLineX, y, LAYOUT.textLineW, h).data;
      let hash = 0;
      for (let i = 0; i < data.length; i += 4) hash = (hash * 31 + (data[i] < 80 ? 1 : 0)) | 0;
      return hash;
    }
  }

  // ---------------------------------------------------------------------------
  // 6. INPUT (mouse and keyboard)
  //
  // The emulator moves the Mac pointer by how far the browser mouse moved,
  // not to where it is. One Mac pixel equals two browser pixels at 2x scale.
  // So we track where the Mac pointer is (macPos) and move by the difference.
  // ---------------------------------------------------------------------------

  class Input {
    constructor(canvas) {
      this.canvas = canvas;
      this.clientX = 0;
      this.clientY = 0;
      this.macPos = { x: 0, y: 0 };
    }

    scale() {
      const r = this.canvas.getBoundingClientRect();
      return r.width / this.canvas.width; // browser pixels per Mac pixel
    }

    mouseEvent(type, x, y, buttons = 0) {
      this.canvas.dispatchEvent(new MouseEvent(type, {
        clientX: x, clientY: y, bubbles: true, button: 0, buttons,
      }));
    }

    async walkTo(x, y, step = 16) {
      const dx = x - this.clientX;
      const dy = y - this.clientY;
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / step));
      for (let i = 1; i <= n; i++) {
        this.mouseEvent('mousemove', this.clientX + (dx * i) / n, this.clientY + (dy * i) / n);
        await sleep(12);
      }
      this.clientX = x;
      this.clientY = y;
    }

    /**
     * Pin the Mac pointer to the top-left corner (0,0) by dragging up-left
     * past the edge twice. The canvas must be fully visible on screen.
     */
    async calibrate() {
      this.canvas.scrollIntoView({ block: 'center' });
      await sleep(300);
      const r = this.canvas.getBoundingClientRect();
      for (let pass = 0; pass < 2; pass++) {
        this.clientX = r.right - 2;
        this.clientY = r.bottom - 2;
        this.mouseEvent('mousemove', this.clientX, this.clientY);
        await this.walkTo(r.left + 1, r.top + 1, 8);
      }
      this.macPos = { x: 0, y: 0 };
      await sleep(300);
    }

    async moveMac(x, y) {
      const s = this.scale();
      await this.walkTo(
        this.clientX + s * (x - this.macPos.x),
        this.clientY + s * (y - this.macPos.y),
      );
      this.macPos = { x, y };
      await sleep(200);
    }

    /** Move, then hold the button long enough for the emulator to notice. */
    async clickMac(x, y) {
      await this.moveMac(x, y);
      this.mouseEvent('mousedown', this.clientX, this.clientY, 1);
      await sleep(220);
      this.mouseEvent('mouseup', this.clientX, this.clientY, 0);
      await sleep(450);
    }

    async key(key, code) {
      for (const type of ['keydown', 'keypress', 'keyup']) {
        document.dispatchEvent(new KeyboardEvent(type, {
          key, keyCode: code, which: code,
          charCode: type === 'keypress' ? code : 0, bubbles: true,
        }));
        await sleep(40);
      }
      await sleep(80);
    }

    async typeNumber(text) {
      for (const ch of text) await this.key(ch, ch.charCodeAt(0));
    }

    async pressReturn() {
      await this.key('Enter', 13);
    }
  }

  // ---------------------------------------------------------------------------
  // 7. TRADER
  // One request = open Trade, choose an item, type a number, press Return.
  // Clicking the Trade icon again skips any bad offer or "nobody" reply.
  // ---------------------------------------------------------------------------

  class Trader {
    constructor(screen, input) {
      this.screen = screen;
      this.input = input;
    }

    /** Returns 'offer', 'nobody', or 'nodialog'. */
    async request(item, number) {
      await this.input.clickMac(LAYOUT.tradeIcon.x, LAYOUT.tradeIcon.y);
      for (let i = 0; i < 10 && !this.screen.isTradeDialog(); i++) await sleep(100);
      if (!this.screen.isTradeDialog()) return 'nodialog';

      await this.input.clickMac(LAYOUT.radioX, LAYOUT.radioY[item]);
      await this.input.typeNumber(String(number));
      await this.input.pressReturn();

      for (let i = 0; i < 12; i++) {
        await sleep(100);
        if (this.screen.isOffer()) return 'offer';
      }
      return 'nobody';
    }

    /** Click Yes and confirm the offer closed. Retries a missed click. */
    async accept() {
      for (let attempt = 0; attempt < 4; attempt++) {
        await this.input.clickMac(LAYOUT.yesButton.x, LAYOUT.yesButton.y);
        for (let i = 0; i < 10 && this.screen.isOffer(); i++) await sleep(150);
        if (!this.screen.isOffer()) return true;
      }
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // 8. RUNNER
  // Runs one strategy round after round. Stops cleanly only between rounds.
  // ---------------------------------------------------------------------------

  class Runner {
    constructor(screen, input, trader, ui) {
      this.screen = screen;
      this.input = input;
      this.trader = trader;
      this.ui = ui;
      this.reset();
    }

    reset() {
      this.state = {
        strategy: null,
        phase: 'sell',      // 'sell' or 'buy'
        owed: 0,            // how many items the buy half must return
        cash: 0,            // tracked from trades; seed it from the Status screen
        target: null,       // stop after a completed round at or above this
        rounds: 0,
        tries: 0,
        running: false,
        stopRequested: false,
        pauseReason: null,
        baseline: null,     // fingerprint of the full-reserve "(You have ...)" line
        history: [],
      };
    }

    /** Confirm reserves are full before selling. Moves the pointer off the text first. */
    async reservesFull(strategy) {
      const y = LAYOUT.haveLineY[strategy.reserveLine];
      const read = () => this.screen.lineFingerprint(y, LAYOUT.haveLineH);
      if (this.state.baseline === null) {
        await this.input.moveMac(LAYOUT.parkSpot.x, LAYOUT.parkSpot.y);
        this.state.baseline = read();   // first sell offer sets the baseline
        return true;
      }
      if (read() === this.state.baseline) return true;
      await this.input.moveMac(LAYOUT.parkSpot.x, LAYOUT.parkSpot.y);
      await sleep(250);
      return read() === this.state.baseline;
    }

    pause(reason) {
      this.state.pauseReason = reason;
      this.state.stopRequested = true;
      log('Paused:', reason);
    }

    async sellHalf(s) {
      const result = await this.trader.request('cash', s.askCash);
      if (result !== 'offer') return;
      const offer = this.screen.readSellOffer();
      if (!offer) return;
      const wanted = offer.amount === Number(s.askCash) &&
        offer.item === s.sellItem && s.sellCounts.includes(offer.count);
      if (!wanted) return;

      if (!(await this.reservesFull(s))) return this.pause(`${s.reserveLine} below full; check Status`);
      if (!(await this.trader.accept())) return this.pause('Yes click did not register (sell)');

      this.state.owed = offer.count;
      this.state.cash += offer.amount;
      this.state.phase = 'buy';
      this.state.history.push(`sold ${offer.count} ${s.sellItem} for $${offer.amount}`);
    }

    async buyHalf(s) {
      const result = await this.trader.request(s.buyItem, this.state.owed);
      if (result !== 'offer') return;
      const price = this.screen.readBuyPrice();
      if (price === null || price <= 0 || price > s.buyMax) return;

      if (!(await this.trader.accept())) return this.pause('Yes click did not register (buy)');

      this.state.cash -= price;
      this.state.phase = 'sell';
      this.state.rounds++;
      this.state.history.push(`bought ${this.state.owed} ${s.buyItem} for $${price}`);
    }

    async run(strategyName, { startCash, target } = {}) {
      const s = STRATEGIES[strategyName];
      if (!s) throw new Error(`Unknown strategy: ${strategyName}`);
      if (this.state.running) return;

      Object.assign(this.state, {
        strategy: strategyName, phase: 'sell', owed: 0,
        cash: Number(startCash) || 0, target: target ? Number(target) : null,
        running: true, stopRequested: false, pauseReason: null, baseline: null,
      });

      await this.input.calibrate();
      log(`Starting ${s.label}`);

      while (!this.state.stopRequested) {
        // Only ever stop between rounds, never between the sell and buy halves.
        if (this.state.phase === 'sell' && this.state.target !== null &&
            this.state.cash >= this.state.target) break;
        this.state.tries++;
        if (this.state.phase === 'sell') await this.sellHalf(s);
        else await this.buyHalf(s);
        this.ui.render(this.state);
      }

      // A stop request mid-round finishes the buy half first.
      while (this.state.phase === 'buy' && !this.state.pauseReason) {
        await this.buyHalf(s);
        this.ui.render(this.state);
      }

      this.state.running = false;
      this.ui.render(this.state);
      log('Stopped.', this.state);
    }

    requestStop() {
      this.state.stopRequested = true;
    }
  }

  // ---------------------------------------------------------------------------
  // 9. CONTROL PANEL
  // A small box in the top-left corner of the page.
  // ---------------------------------------------------------------------------

  class Panel {
    constructor() {
      this.box = document.createElement('div');
      this.box.style.cssText =
        'position:fixed;top:6px;left:6px;z-index:99999;background:#fff;' +
        'border:1px solid #000;padding:6px 8px;font:12px monospace;line-height:1.5';
      this.box.innerHTML = `
        <div><b>Oregon Trail Arbitrage</b></div>
        <label>Strategy
          <select id="ota-strategy">
            ${Object.entries(STRATEGIES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}
          </select>
        </label><br>
        <label>Cash now $<input id="ota-cash" size="7"></label>
        <label>Stop at $<input id="ota-target" size="7"></label><br>
        <button id="ota-start">Start</button>
        <button id="ota-stop">Stop after round</button>
        <div id="ota-status">Idle</div>`;
      document.body.appendChild(this.box);
    }

    render(state) {
      const s = STRATEGIES[state.strategy];
      const status = [
        s ? s.label : '',
        state.running ? 'RUNNING' : 'STOPPED',
        `phase ${state.phase}`,
        `cash ~$${state.cash.toFixed(2)}`,
        `rounds ${state.rounds}`,
        state.pauseReason ? `PAUSED: ${state.pauseReason}` : '',
      ].filter(Boolean).join(' | ');
      this.box.querySelector('#ota-status').textContent = status;
      try {
        localStorage.setItem('ota-status', JSON.stringify({
          time: Date.now(), status, history: state.history.slice(-20),
        }));
      } catch (e) { /* storage can be unavailable; the panel still works */ }
    }
  }

  // ---------------------------------------------------------------------------
  // 10. START-UP
  // ---------------------------------------------------------------------------

  async function main() {
    let canvas = null;
    for (let i = 0; i < 60 && !canvas; i++) {
      canvas = document.querySelector('canvas');
      if (!canvas) await sleep(500);
    }
    if (!canvas) return log('No emulator canvas found.');

    const screen = new Screen(canvas);
    const input = new Input(canvas);
    const trader = new Trader(screen, input);
    const panel = new Panel();
    const runner = new Runner(screen, input, trader, panel);

    panel.box.querySelector('#ota-start').onclick = () => {
      const strategy = panel.box.querySelector('#ota-strategy').value;
      const startCash = panel.box.querySelector('#ota-cash').value;
      const target = panel.box.querySelector('#ota-target').value;
      runner.run(strategy, { startCash, target }).catch((e) => log('Error', e));
    };
    panel.box.querySelector('#ota-stop').onclick = () => runner.requestStop();

    // Exposed for debugging in the browser console.
    window.OTArbitrage = { runner, screen, input, trader, STRATEGIES, LAYOUT };
    log('Ready. Reach the main trail screen, then press Start.');
  }

  main();
})();
