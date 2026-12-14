// ==UserScript==
// @name         Oregon Trail Arbitrage
// @namespace    https://github.com/aaronsauers-collab/oregon-trail-arbitrage
// @version      0.4.0
// @description  Trades for you in the emulated Macintosh Oregon Trail (v1.2): builds cash, fills every reserve, climbs to the cash line, then pumps cash past it for as long as you let it run.
// @author       Aaron Sauers
// @license      MIT
// @match        https://jamesfriend.com.au/pce-js/mecc/oregon-trail.html*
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
 * The script plays the trading screen the way a person would, and checks its
 * work the way a person cannot:
 *   1. It reads each trader's offer by sampling canvas pixels (a small OCR).
 *   2. It moves the Mac pointer, clicks, and types with synthetic events.
 *   3. It reads cash and item counts straight from the emulated Mac's memory,
 *      so every trade is confirmed against the game's own numbers.
 *   4. It copies the whole emulated machine every few minutes and can put a
 *      copy back if something goes wrong.
 *
 * One trading round has two halves:
 *   SELL: ask for $X; accept an offer for the item we are trading.
 *   BUY:  ask for the same count back; accept a cash price below what we got.
 * The difference is profit. A round never stops between its halves.
 *
 * All screen positions are in Macintosh screen pixels (512 x 342), which is
 * the canvas's internal resolution, not browser pixels. Set the page's
 * scale to 1.5x so the whole canvas fits in the window.
 */

(function () {
  'use strict';

  const VERSION = '0.4.0';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------------------------------------------------------------------------
  // 1. WHAT WE KNOW ABOUT THE GAME
  // ---------------------------------------------------------------------------

  /** What a trader thinks each item is worth, in dollars. Offers range from 0.8x to 1.25x. */
  const BASE = { ox: 20, clothing: 10, bullets: 0.1, wheel: 10, axle: 10, tongue: 10, food: 0.2 };

  /** The most the wagon can hold. Bullets come in boxes of 20, and 99 boxes is the limit. */
  const CAPS = { ox: 20, clothing: 50, bullets: 1980, wheel: 3, axle: 3, tongue: 3, food: 2000 };

  /**
   * The cash line. Above $32,767 no trader will take cash, so nothing can be
   * bought back. 32,767 is the largest value a signed 16-bit number holds.
   */
  const CASH_LINE = 32767;

  /**
   * The game keeps cash as a signed 32-bit count of cents, so the most it can
   * hold is $21,474,836.47. One dollar more and cash turns negative on the
   * score screen. The pump always stops below this, leaving room for a sale.
   */
  const CASH_MAX = 21474836;
  const PUMP_LIMIT = CASH_MAX - 100;

  const ITEMS = ['ox', 'clothing', 'bullets', 'wheel', 'axle', 'tongue', 'food'];
  const PARTS = ['wheel', 'axle', 'tongue'];

  /**
   * What one unit is worth to us while the pump runs, in dollars. When goods
   * are swapped for goods, the trader works out how many of our units to take
   * and drops the fraction (never fewer than one). So one ox, valued at $20,
   * buys up to $39 of goods, and one $10 set of clothing can buy a whole ox.
   * Oxen and clothing are therefore worth more to us than their trade value.
   */
  const WORTH = { ox: 26, clothing: 11, wheel: 11, axle: 11, tongue: 11, food: 0.2, bullets: 0.1 };
  const worth = (item, count) => WORTH[item] * count;

  /**
   * The price asked for one ox above the cash line. Measured: a trader who
   * wants oxen takes a single ox for $38 about 6 times in 10, for $45 about
   * 1 time in 12, and never for $49. $35 sells fastest for the money.
   */
  const OX_PRICE = 35;

  /** Screen positions and boxes, in Mac pixels. Boxes are [x, y, width, height]. */
  const G = {
    trade: [478, 52], status: [33, 172], rest: [478, 172],
    yes: [262, 130], ok: [252, 208], cancel: [128, 208], alertOk: [194, 206],
    radioX: 184,
    radioY: { ox: 62, clothing: 78, bullets: 95, wheel: 112, axle: 129, tongue: 146, food: 163, cash: 180 },
    line1: [209, 45, 80, 11],      // "Sure, I'll trade you" or "Sorry, but nobody"
    title: [215, 33, 100, 10],     // title of the trade dialog
    textX: 209, textW: 108,        // text column inside the speech bubble
    mainLines: [57, 69, 81, 93, 105],
    haveLines: [182, 194],         // "(You have ...)"
    oxDot: [181, 59, 7, 7],        // the dot inside the "ox(en)" radio button
    bubble: [205, 44, 118, 165],
    field: [134, 103, 30, 13],     // the Number field in the trade dialog
    alertButton: [168, 198, 54, 18],
    statusText: [72, 40, 130, 172],
    healthText: [205, 76, 95, 72],
    restTitle: [75, 113, 200, 12], restField: [153, 154, 30, 12],
    restOk: [248, 206], restCancel: [136, 206],
    wagonState: [380, 264, 65, 13],
  };

  /** Fingerprints of fixed pieces of screen (see Screen.hash). */
  const FP = {
    sure: -338643455, sorry: 1720873444, tradeTitle: 163036057, alert: -1366491679,
    restTitle: -530660701, wagonStopped: -439285505,
  };

  /** The ten digits as column bitmaps, one string per pixel column. */
  const DIGIT_SHAPES = {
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

  /**
   * The word "Good" (with its leading dash) as it appears in the Current
   * Health column of the Status screen, with blank rows trimmed.
   */
  const GOOD_SHAPE = '00001000|00001000|00001000|00001000|00001000/' +
    '00111100|01000010|10000001|10000001|10000001|01001001|11101110|00001000/' +
    '00011110|00100001|00100001|00100001|00011110/' +
    '00011110|00100001|00100001|00100001|00011110/' +
    '00011110|00100001|10100001|11111111|00000001';

  // ---------------------------------------------------------------------------
  // 2. BACKGROUND TIMERS
  //
  // Browsers slow a tab's timers to a crawl when the tab is not in front, and
  // stop its animation frames. The emulator runs on animation frames, so the
  // game freezes. A web worker's timers are not slowed. We route the page's
  // timers and animation frames through a worker so the game keeps running.
  // ---------------------------------------------------------------------------

  function installBackgroundTimers() {
    if (window.__otaTimers) return;
    const source = 'const m=new Map();onmessage=e=>{const d=e.data;' +
      "if(d.c==='s'){m.set(d.id,setTimeout(()=>{m.delete(d.id);postMessage(d.id);},d.ms));}" +
      "else if(d.c==='i'){m.set(d.id,setInterval(()=>postMessage(d.id),d.ms));}" +
      "else if(d.c==='x'){const t=m.get(d.id);clearTimeout(t);clearInterval(t);m.delete(d.id);}};";
    let worker;
    try {
      worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    } catch (e) {
      console.warn('[OTA] background timers unavailable; keep the game tab in front', e);
      return;
    }
    const pending = new Map();
    let nextId = 1000000;
    const native = {
      setTimeout: window.setTimeout, clearTimeout: window.clearTimeout,
      setInterval: window.setInterval, clearInterval: window.clearInterval,
      cancelAnimationFrame: window.cancelAnimationFrame,
    };
    worker.onmessage = (e) => {
      const job = pending.get(e.data);
      if (!job) return;
      if (!job.repeat) pending.delete(e.data);
      try { job.fn.apply(window, job.args); } catch (err) { console.error('[OTA] timer callback', err); }
    };
    window.setTimeout = function (fn, ms, ...args) {
      if (typeof fn !== 'function') return native.setTimeout.call(window, fn, ms, ...args);
      const id = ++nextId;
      pending.set(id, { fn, args });
      worker.postMessage({ c: 's', id, ms: +ms || 0 });
      return id;
    };
    window.clearTimeout = function (id) {
      if (pending.has(id)) { pending.delete(id); worker.postMessage({ c: 'x', id }); } else native.clearTimeout.call(window, id);
    };
    window.setInterval = function (fn, ms, ...args) {
      if (typeof fn !== 'function') return native.setInterval.call(window, fn, ms, ...args);
      const id = ++nextId;
      pending.set(id, { fn, args, repeat: true });
      worker.postMessage({ c: 'i', id, ms: +ms || 0 });
      return id;
    };
    window.clearInterval = function (id) {
      if (pending.has(id)) { pending.delete(id); worker.postMessage({ c: 'x', id }); } else native.clearInterval.call(window, id);
    };
    window.requestAnimationFrame = function (fn) {
      return window.setTimeout(() => fn(performance.now()), 16);
    };
    window.cancelAnimationFrame = function (id) {
      if (pending.has(id)) window.clearTimeout(id); else native.cancelAnimationFrame.call(window, id);
    };
    window.__otaTimers = { worker, pending, native };
    // Holding a Web Lock tells the browser this tab is busy, so it is not frozen in the background.
    if (navigator.locks && navigator.locks.request) {
      navigator.locks.request('ota-keepalive', () => new Promise(() => {})).catch(() => {});
    }
  }

  // ---------------------------------------------------------------------------
  // 3. SCREEN READER
  //
  // The game is black and white, so a pixel is either ink or paper. Text is
  // read by cutting a line into glyphs at blank columns. Digits are matched
  // against DIGIT_SHAPES. Item words ("oxen", "sets", "pounds") are matched
  // against shapes the script learns once from the game itself (see
  // Trader.learnWords), so no font table for letters is needed.
  // ---------------------------------------------------------------------------

  const trimRows = (cols) => {
    const h = cols[0].length;
    const inked = (r) => cols.some((c) => c[r] === '1');
    let a = 0, b = h - 1;
    while (a < h && !inked(a)) a++;
    while (b > a && !inked(b)) b--;
    return cols.map((c) => c.slice(a, b + 1)).join('|');
  };
  const DIGITS = {};
  for (const shape of Object.keys(DIGIT_SHAPES)) DIGITS[trimRows(shape.split('|'))] = DIGIT_SHAPES[shape];

  /** "1p250p75" (p = a narrow mark such as a comma or period) -> 1250.75 */
  function parseNumber(ch) {
    const s = ch.replace(/p+$/, '');
    if (!/^[0-9p]+$/.test(s) || s[0] === 'p') return null;
    const parts = s.split('p');
    if (parts.some((p) => p === '')) return null;
    if (parts.length === 1) return +parts[0];
    let cents = '', whole = parts;
    if (parts[parts.length - 1].length === 2) { cents = parts[parts.length - 1]; whole = parts.slice(0, -1); }
    if (whole.slice(1).some((p) => p.length !== 3)) return null;
    return parseFloat(whole.join('') + (cents ? '.' + cents : ''));
  }
  function parseMoney(word) {
    if (word.ch[0] !== '$') return null;
    let s = word.ch.slice(1);
    const q = s.indexOf('?');
    if (q >= 0) { if (/[0-9]/.test(s.slice(q))) return null; s = s.slice(0, q); }
    return parseNumber(s);
  }
  function parseCount(word) {
    if (word.ch.includes('$') || word.ch.includes('?')) return null;
    const v = parseNumber(word.ch);
    return v != null && Number.isInteger(v) ? v : null;
  }
  /** Drop trailing punctuation glyphs from a word's shape key. */
  const stripKey = (key) => {
    const g = key.split('/');
    while (g.length > 1 && g[g.length - 1].split('|').length <= 2) g.pop();
    return g.join('/');
  };

  /**
   * Trim the blank rows above and below a whole word. A line of text is as
   * tall as its tallest letters, so the same word can sit in boxes of
   * different heights. Trimmed, it always has the same shape.
   */
  function normalizeKey(key) {
    if (!key) return '';
    const glyphs = key.split('/').map((g) => g.split('|'));
    let top = Infinity, bottom = -1;
    for (const g of glyphs) {
      for (const col of g) {
        const a = col.indexOf('1'), b = col.lastIndexOf('1');
        if (a >= 0 && a < top) top = a;
        if (b > bottom) bottom = b;
      }
    }
    if (bottom < 0) return key;
    return glyphs.map((g) => g.map((c) => c.slice(top, bottom + 1)).join('|')).join('/');
  }

  class Screen {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.wordShapes = []; // [shapeKey, itemName] pairs, longest first
    }

    darkCount(x, y, w, h) {
      const d = this.ctx.getImageData(x, y, w, h).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 80) n++;
      return n;
    }

    /** A fingerprint of a box of pixels. Equal pictures give equal numbers. */
    hash(x, y, w, h) {
      const d = this.ctx.getImageData(x, y, w, h).data;
      let s = 0;
      for (let i = 0; i < d.length; i += 4) s = (s * 31 + (d[i] < 80 ? 1 : 0)) | 0;
      return s;
    }

    isTradeDialog() { return this.hash(...G.title) === FP.tradeTitle; }
    isAlert() { return this.hash(...G.alertButton) === FP.alert; }
    line1() { return this.hash(...G.line1); }

    /** Wait until a box of pixels stops changing. */
    async settle(box = G.bubble) {
      let prev = this.hash(...box);
      for (let i = 0; i < 14; i++) {
        await sleep(70);
        const now = this.hash(...box);
        if (now === prev) return true;
        prev = now;
      }
      return false;
    }

    /** Cut a text line into glyphs: runs of inked columns separated by blank ones. */
    glyphRuns(x, y, w, h) {
      const d = this.ctx.getImageData(x, y, w, h).data;
      const out = [];
      let cur = null, gap = 99;
      for (let cx = 0; cx < w; cx++) {
        let col = '', ink = 0;
        for (let cy = 0; cy < h; cy++) {
          const dark = d[(cy * w + cx) * 4] < 80;
          col += dark ? '1' : '0';
          if (dark) ink++;
        }
        if (ink) {
          if (!cur) { cur = { gap, cols: [] }; out.push(cur); }
          cur.cols.push(col);
          gap = 0;
        } else { cur = null; gap++; }
      }
      return out;
    }

    /**
     * Group glyphs into words. A gap of three or more blank columns ends a
     * word, except inside a number: the digit 1 is narrow, so "11" and "1,"
     * leave a three-column gap that is not a space.
     */
    words(x, y, w, h) {
      const words = [];
      let cur = null;
      for (const g of this.glyphRuns(x, y, w, h)) {
        if (g.cols.length <= 2 && g.cols.every((c) => !c.includes('0'))) continue; // bubble border
        const digit = DIGITS[trimRows(g.cols)];
        const isOne = digit === '1';
        const narrow = g.cols.length <= 2;
        const join = cur && cur.hasDigit && g.gap === 3 && (digit !== undefined || narrow) && (cur.lastOne || isOne);
        if (!cur || (g.gap >= 3 && !join)) { cur = { g: [], hasDigit: false }; words.push(cur); }
        cur.g.push(g.cols);
        cur.lastOne = isOne;
        if (digit !== undefined) cur.hasDigit = true;
      }
      for (const word of words) {
        word.key = word.g.map((c) => c.join('|')).join('/');
        word.ch = word.g.map((c) => {
          const n = trimRows(c);
          if (DIGITS[n] !== undefined) return DIGITS[n];
          const cols = n.split('|');
          if (cols.length === 5 && cols[2].length >= 9 && !cols[2].includes('0')) return '$';
          return c.length <= 2 ? 'p' : '?';
        }).join('');
      }
      return words;
    }

    itemFor(key) {
      if (!key) return null;
      for (const [shape, item] of this.wordShapes) {
        if (key === shape) return item;
        if (key.startsWith(shape + '/') && key.slice(shape.length + 1).split('/').every((g) => g.split('|').length <= 3)) return item;
      }
      return null;
    }
    itemAt(words, i) {
      const w = words[i];
      if (!w) return null;
      let item = this.itemFor(w.key);
      if (item === 'wagon') item = this.itemFor(words[i + 1] && words[i + 1].key); // "wagon wheel"
      return item === 'wagon' ? null : item;
    }

    /** Turn words into the things an offer talks about: cash amounts and item counts. */
    entities(words) {
      const out = [];
      for (let i = 0; i < words.length; i++) {
        const cash = parseMoney(words[i]);
        if (cash != null) { out.push({ cash }); continue; }
        const count = parseCount(words[i]);
        if (count != null) out.push({ count, item: this.itemAt(words, i + 1), i });
      }
      return out;
    }

    bubbleWords(includeLine1Tail) {
      const words = includeLine1Tail ? this.words(G.textX, 45, G.textW, 11).slice(4) : [];
      for (const y of G.mainLines) for (const w of this.words(G.textX, y, G.textW, 11)) words.push(w);
      return words;
    }

    /** Read an offer: what the trader gives, what the trader wants, what we have. */
    readOffer() {
      const words = this.bubbleWords(true);
      const haveWords = [];
      for (const y of G.haveLines) for (const w of this.words(G.textX, y, G.textW, 11)) haveWords.push(w);
      const e = this.entities(words), h = this.entities(haveWords);
      return { give: e[0] || null, want: e[1] || null, have: h[0] || null, words };
    }

    /** Read the eight numbers on the Status screen: seven item counts and cash. */
    readStatusNumbers() {
      const [X, Y, W, H] = G.statusText;
      const d = this.ctx.getImageData(X, Y, W, H).data;
      const rows = [];
      let start = -1;
      for (let y = 0; y <= H; y++) {
        let ink = 0;
        if (y < H) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4] < 80) ink++;
        if (ink > 0 && start < 0) start = y;
        if (ink === 0 && start >= 0) { rows.push([start + Y, y - 1 + Y]); start = -1; }
      }
      const values = [];
      for (const [a, b] of rows) {
        if (b - a < 5 || b - a > 14) continue;
        const words = this.words(X, a - 1, W, b - a + 3);
        if (!words.length) continue;
        const cash = parseMoney(words[0]);
        const v = cash != null ? cash : parseCount(words[0]);
        if (v != null) values.push(v);
      }
      return values;
    }

    /** The last word of each line in the Current Health column, as shape keys. */
    healthKeys() {
      const [X, Y, W, H] = G.healthText;
      const d = this.ctx.getImageData(X, Y, W, H).data;
      const rows = [];
      let start = -1;
      for (let y = 0; y <= H; y++) {
        let ink = 0;
        if (y < H) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4] < 80) ink++;
        if (ink > 0 && start < 0) start = y;
        if (ink === 0 && start >= 0) { rows.push([start + Y, y - 1 + Y]); start = -1; }
      }
      return rows.filter((r) => r[1] - r[0] >= 5).map(([a, b]) => {
        const words = this.words(X, a - 1, W, b - a + 3);
        return words.length ? normalizeKey(words[words.length - 1].key) : '';
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 4. INPUT (mouse and keyboard)
  //
  // The emulator moves the Mac pointer by how far the browser mouse moved,
  // not to where it is. So we pin the pointer to the top-left corner once
  // (calibrate), remember where it is (macPos), and move by the difference.
  // ---------------------------------------------------------------------------

  class Input {
    constructor(canvas) {
      this.canvas = canvas;
      this.clientX = 0;
      this.clientY = 0;
      this.macPos = { x: 0, y: 0 };
      this.step = 40;      // browser pixels per mouse-move event
      this.keyHold = 30;   // ms between key down, press and up
      this.keyGap = 40;    // ms after each key
    }

    scale() {
      const r = this.canvas.getBoundingClientRect();
      return r.width / this.canvas.width; // browser pixels per Mac pixel
    }

    mouseEvent(type, x, y, buttons = 0) {
      this.canvas.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, buttons }));
    }

    async walkTo(x, y, step) {
      const dx = x - this.clientX, dy = y - this.clientY;
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (step || this.step)));
      for (let i = 1; i <= n; i++) {
        this.mouseEvent('mousemove', this.clientX + (dx * i) / n, this.clientY + (dy * i) / n);
        await sleep(12);
      }
      this.clientX = x;
      this.clientY = y;
    }

    /** Pin the Mac pointer to the top-left corner by dragging up and left past the edge. */
    async calibrate() {
      const r = this.canvas.getBoundingClientRect();
      const top = Math.max(r.top, 0) + 1, left = r.left + 1;
      this.clientX = r.right - 2;
      this.clientY = Math.min(r.bottom, window.innerHeight) - 2;
      this.mouseEvent('mousemove', this.clientX, this.clientY);
      await sleep(40);
      await this.walkTo(left, top, 12);
      await sleep(60);
      this.clientX = left + 240;
      this.clientY = top + 240;
      this.mouseEvent('mousemove', this.clientX, this.clientY);
      await sleep(40);
      await this.walkTo(left, top, 12);
      await sleep(120);
      this.macPos = { x: 0, y: Math.max(0, (top - r.top) / this.scale()) };
    }

    async moveTo(x, y) {
      const s = this.scale();
      await this.walkTo(this.clientX + s * (x - this.macPos.x), this.clientY + s * (y - this.macPos.y));
      this.macPos = { x, y };
      await sleep(110);
    }

    /** Move if needed, then hold the button long enough for the emulated Mac to notice. */
    async click(x, y, after = 40) {
      if (!(this.macPos.x === x && this.macPos.y === y)) await this.moveTo(x, y);
      this.mouseEvent('mousedown', this.clientX, this.clientY, 1);
      await sleep(170);
      this.mouseEvent('mouseup', this.clientX, this.clientY, 0);
      await sleep(after);
    }

    async key(ch) {
      const code = ch.charCodeAt(0);
      for (const type of ['keydown', 'keypress', 'keyup']) {
        document.dispatchEvent(new KeyboardEvent(type, {
          key: ch, keyCode: code, which: code, charCode: type === 'keypress' ? code : 0, bubbles: true,
        }));
        await sleep(this.keyHold);
      }
      await sleep(this.keyGap);
    }
  }

  // ---------------------------------------------------------------------------
  // 5. MEMORY
  //
  // The emulator keeps the whole Macintosh, including the running game, in
  // one large block of bytes (Module.HEAPU8). The game stores cash as a
  // 4-byte count of cents, with the item counts in the 2-byte slots just
  // before it. We find that spot by reading the Status screen and searching
  // memory for the same numbers. After that, cash and counts are exact.
  //
  // The numbers read as zero while the wagon is moving or resting, so read
  // them only when the wagon is stopped.
  // ---------------------------------------------------------------------------

  class Memory {
    constructor() { this.addr = null; }
    heap() { return window.Module && window.Module.HEAPU8; }
    word(a, k) { const h = this.heap(); return (h[a + k] << 8) | h[a + k + 1]; }
    long(a) { const h = this.heap(); return ((h[a] << 24) | (h[a + 1] << 16) | (h[a + 2] << 8) | h[a + 3]) >>> 0; }

    /** status: { ox, clothing, bullets, food, cash } as shown on the Status screen. */
    locate(status) {
      const h = this.heap();
      if (!h) return false;
      const lo = Math.round(status.cash * 100), hi = lo + 99;
      for (let a = 200; a < h.length - 4; a++) {
        if (h[a] !== ((lo >>> 24) & 255) && h[a] !== ((hi >>> 24) & 255)) continue;
        const v = this.long(a);
        if (v < lo || v > hi) continue;
        if (this.word(a, -12) !== status.clothing || this.word(a, -10) !== status.bullets || this.word(a, -2) !== status.food) continue;
        if (Math.ceil(this.word(a, -14) / 2) !== status.ox) continue;
        this.addr = a;
        return true;
      }
      return false;
    }

    /**
     * Oxen are stored in halves: a healthy ox counts 2 and an injured ox 1.
     * The Status screen and the score round up; traders round down.
     */
    read() {
      const a = this.addr;
      const halves = this.word(a, -14);
      return {
        cash: this.long(a) / 100,
        ox: Math.floor(halves / 2), oxShown: Math.ceil(halves / 2),
        clothing: this.word(a, -12), bullets: this.word(a, -10),
        wheel: this.word(a, -8), axle: this.word(a, -6), tongue: this.word(a, -4),
        food: this.word(a, -2),
      };
    }

    /** How many times the game's journal says the party died. Used as a tripwire. */
    deathLines() {
      const h = this.heap(), text = 'Everyone in your wagon has died';
      let n = 0;
      for (let i = 1; i < h.length - text.length; i++) {
        if (h[i] !== 69 || h[i + 1] !== 118 || h[i + 2] !== 101 || h[i - 1] !== 13) continue;
        let k = 3;
        while (k < text.length && h[i + k] === text.charCodeAt(k)) k++;
        if (k === text.length) n++;
      }
      return n;
    }
  }

  // ---------------------------------------------------------------------------
  // 6. SAVE COPIES
  //
  // A copy of Module.HEAPU8 is a copy of the whole emulated machine. Writing
  // it back returns the game to that moment. Copies live in this tab only and
  // are lost if the page is reloaded. Each one is 128 MB, so we keep two.
  // ---------------------------------------------------------------------------

  class SaveCopies {
    constructor(memory) { this.memory = memory; this.copies = []; this.keep = 2; }
    take(label) {
      const copy = { time: Date.now(), label: label || '', heap: this.memory.heap().slice(0), state: this.memory.read() };
      this.copies.push(copy);
      while (this.copies.length > this.keep) this.copies.shift();
      return copy;
    }
    latest() { return this.copies[this.copies.length - 1] || null; }
    putBack(copy) { this.memory.heap().set(copy.heap); }
  }

  // ---------------------------------------------------------------------------
  // 7. TRADER
  //
  // One request = click Trade, type a number, pick what we want, click OK.
  // Clicking the Trade icon again skips any offer we do not like.
  // The script never presses Return and never clicks Continue.
  // ---------------------------------------------------------------------------

  class Trader {
    constructor(screen, input, memory, log) {
      this.screen = screen;
      this.input = input;
      this.memory = memory;
      this.log = log;
      this.dotOn = 32;     // ink in the ox radio dot when it is selected
      this.fails = 0;      // input failures in a row
      this.tries = 0;
    }

    async waitFor(test, ms, step = 40) {
      const t0 = Date.now();
      for (;;) {
        if (test()) return true;
        if (Date.now() - t0 >= ms) return false;
        await sleep(step);
      }
    }

    oxSelected() { return this.screen.darkCount(...G.oxDot) >= this.dotOn - 3; }

    async dismissAlert() {
      for (let i = 0; i < 3; i++) {
        await this.input.click(...G.alertOk, 130);
        await this.input.moveTo(...G.trade);
        if (!this.screen.isAlert()) return true;
        if (i === 1) await this.input.calibrate();
      }
      return false;
    }

    async typeDigits(text) {
      for (const ch of text) {
        if (!/[0-9]/.test(ch) || !this.screen.isTradeDialog()) return false;
        await this.input.key(ch);
      }
      return true;
    }

    /**
     * Ask for `count` of `item` ('cash' for dollars). Returns
     * { kind: 'offer' | 'nobody' | 'alert' | 'failed', give, want, have, words }.
     */
    async request(item, count, wantWords) {
      const { screen, input } = this;
      this.tries++;
      if (this.tries % 15 === 0) await input.calibrate();
      const fail = () => { this.fails++; return { kind: 'failed' }; };

      let open = false;
      for (let attempt = 0; attempt < 3 && !open; attempt++) {
        if (attempt > 0) {
          if (screen.isAlert()) await this.dismissAlert();
          await input.calibrate();
        }
        await input.click(...G.trade);
        open = await this.waitFor(() => screen.isTradeDialog(), 1300, 30);
      }
      if (!open) return fail();
      await sleep(140);

      // The number field is active when the dialog opens. Type while the
      // pointer travels to the radio button, then click the button.
      const text = String(count);
      let typed = false;
      if (item === 'ox') {
        if (!this.oxSelected()) {
          await input.click(G.radioX, G.radioY.ox, 130);
          await input.moveTo(G.radioX + 70, G.radioY.ox);
          if (!this.oxSelected()) { await input.calibrate(); return fail(); }
          await sleep(250);
        }
        for (let attempt = 0; attempt < 2 && !typed; attempt++) {
          if (!(await this.typeDigits(text))) break;
          await sleep(120);
          const ink = screen.darkCount(...G.field);
          typed = ink >= 8 * text.length;
          if (!typed && ink > 5) break;
        }
      } else {
        const [typedOk] = await Promise.all([this.typeDigits(text), input.moveTo(G.radioX, G.radioY[item])]);
        let selected = false;
        for (let attempt = 0; attempt < 2 && !selected; attempt++) {
          if (attempt > 0) await input.calibrate();
          await input.click(G.radioX, G.radioY[item], 30);
          selected = await this.waitFor(() => !this.oxSelected(), 300, 30);
        }
        if (!selected) return fail();
        const ink = screen.darkCount(...G.field);
        typed = typedOk && ink >= 8 * text.length;
        if (!typed && ink <= 5) { // keys typed right after a click are lost; wait and retype
          await sleep(330);
          if (await this.typeDigits(text)) { await sleep(120); typed = screen.darkCount(...G.field) >= 8 * text.length; }
        }
      }
      if (!typed) {
        if (screen.isTradeDialog()) await input.click(...G.cancel, 130);
        return fail();
      }

      let closed = false;
      for (let attempt = 0; attempt < 2 && !closed; attempt++) {
        await input.click(...G.ok);
        closed = await this.waitFor(() => !screen.isTradeDialog(), 1200, 30);
      }
      if (!closed) return fail();
      this.fails = 0;

      let kind = null;
      const t0 = Date.now();
      while (Date.now() - t0 < 2800) {
        const h = screen.line1();
        if (h === FP.sure) { kind = 'offer'; break; }
        if (h === FP.sorry) { kind = 'nobody'; break; }
        if (screen.isAlert()) { kind = 'alert'; break; }
        await sleep(40);
      }
      if (!kind) return { kind: 'nobody' };
      if (kind === 'alert') { await this.dismissAlert(); return { kind }; }
      await screen.settle();
      if (kind === 'nobody') return wantWords ? { kind, words: screen.bubbleWords(false) } : { kind };
      const offer = screen.readOffer();
      offer.kind = 'offer';
      return offer;
    }

    /** Click Yes, then wait for the game's memory to show the trade happened. */
    async accept(expect) {
      const { screen, input, memory } = this;
      const before = memory.read();
      for (let attempt = 0; attempt < 4; attempt++) {
        if (attempt >= 2) await input.calibrate();
        if (screen.line1() !== FP.sure) break;
        await input.click(...G.yes);
        if (await this.waitFor(() => expect(before, memory.read()), 1600, 40)) return true;
      }
      return this.waitFor(() => expect(before, memory.read()), 600, 40);
    }

    /** Sell: ask for `ask` dollars; accept an offer for `item` of at most `maxCount`. */
    async sell(ask, item, maxCount) {
      const r = await this.request('cash', ask);
      if (r.kind !== 'offer') return r.kind;
      const { give, want } = r;
      if (!give || give.cash !== ask || !want || want.item !== item || !want.count || want.count > maxCount) return 'skip';
      const before = this.memory.read();
      const ok = await this.accept((b, a) => Math.abs(a.cash - (b.cash + ask)) < 0.005 && a[item] < b[item]);
      if (!ok) return 'miss';
      return { count: before[item] - this.memory.read()[item] };
    }

    /**
     * Buy back `count` of `item` for cash. limit(k) is the highest price to
     * accept on try k. `full` is the count we held before the sale.
     */
    async buyBack(item, count, limit, full, maxTries = 1500) {
      let alerts = 0;
      for (let k = 0; k < maxTries; k++) {
        if (this.fails >= 3) return { fail: 'input failing' };
        if (this.memory.read()[item] >= full) return { price: 0, tries: k };
        const r = await this.request(item, count);
        if (r.kind === 'alert') { if (++alerts >= 8) return { fail: 'the game refuses the buy-back' }; continue; }
        if (r.kind !== 'offer') continue;
        const { give, want } = r;
        if (!give || give.item !== item || give.count !== count || !want || want.cash == null) continue;
        const price = want.cash;
        if (price <= limit(k) && price <= this.memory.read().cash) {
          const ok = await this.accept((b, a) => Math.abs(a.cash - (b.cash - price)) < 0.005 && a[item] === b[item] + count);
          if (ok) return { price, tries: k + 1 };
        }
      }
      return { fail: 'no acceptable offer in ' + maxTries + ' tries' };
    }

    /** Buy `count` of `item` at the first cash price we can pay. */
    async tryBuy(item, count, shouldStop) {
      let misses = 0, alerts = 0;
      for (let t = 0; misses < 20 && t < 150; t++) {
        if (shouldStop() || this.fails >= 3) return 'stop';
        const r = await this.request(item, count);
        if (r.kind === 'alert') { if (++alerts >= 2) return 'cap'; continue; }
        if (r.kind === 'nobody') { misses++; continue; }
        if (r.kind !== 'offer') continue;
        const { give, want } = r;
        if (!give || give.item !== item || give.count !== count) { misses++; continue; }
        if (!want || want.cash == null) continue;
        const price = want.cash;
        if (price > this.memory.read().cash - 20) { misses++; continue; }
        const key = item === 'ox' ? 'oxShown' : item;
        if (await this.accept((b, a) => Math.abs(a.cash - (b.cash - price)) < 0.005 && a[key] === b[key] + count)) {
          this.log(`bought ${count} ${item} for $${price}`);
          return 'bought';
        }
      }
      return 'miss';
    }

    /**
     * Fill `item` up to `target`. Twenty refusals in a row, or a warning from
     * the game, means the amount is too large, so the amount is stepped down.
     */
    async fillTo(item, target, shouldStop) {
      const have = () => { const m = this.memory.read(); return item === 'ox' ? m.oxShown : m[item]; };
      const big = target > 100;
      let ceiling = Infinity, need = target - have(), n = need;
      while (need > 0 && n >= 1) {
        const result = await this.tryBuy(item, n, shouldStop);
        need = target - have();
        if (result === 'bought') {
          if (big) { if (ceiling !== Infinity) ceiling -= n; n = ceiling === Infinity ? need : Math.min(need, Math.max(1, Math.floor(ceiling / 2))); } else n = Math.min(n, need);
        } else if (result === 'miss' || result === 'cap') {
          ceiling = n;
          n = big && n > 100 ? n - 50 : Math.floor(n / 2);
        } else return false;
      }
      return true;
    }

    /**
     * Ask for `count` of `item` and take a goods-for-goods offer if judge()
     * approves it. judge(payItem, payCount, state) returns true to accept.
     * The swap is confirmed against the game's memory.
     */
    async barter(item, count, judge) {
      const r = await this.request(item, count);
      if (r.kind !== 'offer') return r.kind;
      const { give, want } = r;
      if (!give || give.item !== item || give.count !== count) return 'skip';
      if (!want || want.cash != null || !want.count || !(want.item in BASE) || want.item === item) return 'skip';
      const pay = want.item, payCount = want.count;
      const m = this.memory.read();
      if (payCount > m[pay] || !judge(pay, payCount, m)) return 'skip';
      const ok = await this.accept((b, a) => a[item] === b[item] + count && a[pay] === b[pay] - payCount);
      return ok ? { paid: pay, paidCount: payCount } : 'miss';
    }

    /**
     * Ask for `ask` dollars and take the offer if judge() approves what the
     * trader wants for it. judge(item, count, state) returns true to accept.
     */
    async sellFor(ask, judge) {
      const r = await this.request('cash', ask);
      if (r.kind !== 'offer') return r.kind;
      const { give, want } = r;
      if (!give || give.cash !== ask || !want || !want.count || !(want.item in BASE)) return 'skip';
      const item = want.item, count = want.count;
      const m = this.memory.read();
      if (count > m[item] || !judge(item, count, m)) return 'skip';
      const ok = await this.accept((b, a) => Math.abs(a.cash - (b.cash + ask)) < 0.005 && a[item] === b[item] - count);
      return ok ? { item, count } : 'miss';
    }

    /**
     * Learn what the item words look like. Asking to buy 2 and then 1 of each
     * item makes the game print the plural and the singular right after the
     * number, in the offer or in the refusal. Learned once, kept in the browser.
     */
    async learnWords() {
      const shapes = {};
      const missing = [];
      for (const item of ITEMS) {
        for (const n of [2, 1]) {
          let got = false;
          for (let attempt = 0; attempt < 8 && !got; attempt++) {
            const r = await this.request(item, n, true);
            if (!r.words) continue;
            const i = r.words.findIndex((w) => parseCount(w) === n);
            if (i < 0 || !r.words[i + 1]) continue;
            const first = stripKey(r.words[i + 1].key);
            if (PARTS.includes(item)) {
              if (!r.words[i + 2]) continue;
              shapes[first] = 'wagon';
              shapes[stripKey(r.words[i + 2].key)] = item;
            } else shapes[first] = item;
            got = true;
          }
          if (!got) missing.push(item + ' x' + n);
        }
      }
      this.screen.wordShapes = Object.entries(shapes).sort((a, b) => b[0].length - a[0].length);
      try { localStorage.setItem('ota-word-shapes', JSON.stringify(this.screen.wordShapes)); } catch (e) { /* storage is optional */ }
      return missing;
    }
  }

  // ---------------------------------------------------------------------------
  // 8. RUNNER AND STRATEGIES
  // ---------------------------------------------------------------------------

  class Runner {
    constructor(canvas) {
      this.screen = new Screen(canvas);
      this.input = new Input(canvas);
      this.memory = new Memory();
      this.saves = new SaveCopies(this.memory);
      this.logLines = [];
      this.trader = new Trader(this.screen, this.input, this.memory, (m) => this.log(m));
      this.running = false;
      this.stopRequested = false;
      this.ready = false;
      this.stage = 'idle';
      this.goodKey = GOOD_SHAPE; // what "Good" looks like on the Status screen
      this.copyEveryMs = 5 * 60 * 1000;
      this.lastCopy = 0;
      this.deathBase = 0;
      this.onUpdate = () => {};
      try {
        const saved = JSON.parse(localStorage.getItem('ota-word-shapes') || 'null');
        if (Array.isArray(saved)) this.screen.wordShapes = saved;
        const good = localStorage.getItem('ota-good-key');
        if (good) this.goodKey = normalizeKey(good);
      } catch (e) { /* storage is optional */ }
    }

    log(message) {
      this.logLines.push(new Date().toTimeString().slice(0, 8) + ' ' + message);
      if (this.logLines.length > 400) this.logLines.splice(0, 100);
      this.onUpdate();
    }
    state() { return this.memory.read(); }
    shouldStop() { return this.stopRequested; }
    stop() { this.stopRequested = true; this.log('stop requested; finishing the current round'); }

    /** Run a job with the usual guards. Only one job runs at a time. */
    async run(name, job) {
      if (this.running) { this.log('already running'); return; }
      this.running = true;
      this.stopRequested = false;
      this.stage = name;
      this.trader.fails = 0;
      try {
        if (!this.ready) await this.setup();
        const result = await job();
        this.log(`${name}: ${result || 'done'}`);
      } catch (e) {
        this.log(`${name}: stopped on an error: ${e && e.message ? e.message : e}`);
        console.error('[OTA]', e);
      } finally {
        this.running = false;
        this.stage = 'idle';
        this.onUpdate();
      }
    }

    /** Calibrate, find the game's numbers in memory, and learn the item words. */
    async setup() {
      const { screen, input, trader, memory } = this;
      await input.calibrate();
      if (screen.isAlert()) await trader.dismissAlert();

      await input.click(...G.trade);
      if (!(await trader.waitFor(() => screen.isTradeDialog(), 2500))) throw new Error('the Trade dialog did not open; set the scale to 1.5x and stop the wagon');
      trader.dotOn = screen.darkCount(...G.oxDot) || 32;
      await input.click(...G.cancel, 130);
      await trader.waitFor(() => !screen.isTradeDialog(), 1500);

      await input.click(...G.status, 130);
      await sleep(600);
      await screen.settle(G.statusText);
      await input.moveTo(33, 215);
      const v = screen.readStatusNumbers();
      if (v.length !== 8) throw new Error('could not read the Status screen');
      const [ox, clothing, bullets, , , , food, cash] = v;
      if (!memory.locate({ ox, clothing, bullets, food, cash })) throw new Error('could not find the game in memory');
      this.log('found the game: ' + JSON.stringify(memory.read()));

      const keys = screen.healthKeys();
      if (keys.length && keys.every((k) => k !== this.goodKey)) {
        this.log('nobody shows Good on the Status screen; if that is wrong, press Learn Good when everyone is Good');
      }

      if (screen.wordShapes.length < 12) {
        this.log('learning the item words (about two minutes)');
        const missing = await trader.learnWords();
        if (missing.length) this.log('could not learn: ' + missing.join(', ') + ' (items at their cap cannot be asked for)');
      }
      this.deathBase = memory.deathLines();
      this.saves.take('setup');
      this.lastCopy = Date.now();
      this.ready = true;
    }

    /** Between rounds: take a save copy now and then, and check the tripwire. */
    async guard() {
      if (this.trader.fails >= 3) {
        if (this.memory.deathLines() > this.deathBase) {
          const copy = this.saves.latest();
          if (!copy) throw new Error('the party died and there is no save copy');
          this.saves.putBack(copy);
          await sleep(2000);
          await this.redraw();
          this.trader.fails = 0;
          throw new Error('the party died; the last save copy was put back');
        }
        if (this.trader.fails >= 8) throw new Error('clicks and keys are not registering');
      }
      if (Date.now() - this.lastCopy > this.copyEveryMs) { this.saves.take('auto'); this.lastCopy = Date.now(); }
    }

    /** After a copy is put back the picture is stale; make the game redraw it. */
    async redraw() {
      const { screen, input, trader } = this;
      await input.calibrate();
      await input.click(...G.status, 130);
      await sleep(700);
      await input.click(...G.trade);
      if (await trader.waitFor(() => screen.isTradeDialog(), 2500)) {
        await input.click(...G.cancel, 130);
        await trader.waitFor(() => !screen.isTradeDialog(), 1500);
      }
    }

    /** One sell-and-buy-back round with clothing or oxen. Returns the profit or a word. */
    async round(item, ask, maxCount) {
      const before = this.state();
      const sold = await this.trader.sell(ask, item, maxCount);
      if (typeof sold === 'string') return sold;
      const count = sold.count, value = BASE[item] * count;
      const limit = (k) => Math.min(ask - 1, k < 40 ? Math.floor(1.04 * value) : k < 110 ? Math.floor(1.15 * value) : ask - 1);
      const back = await this.trader.buyBack(item, count, limit, before[item]);
      if (back.fail) throw new Error(`buy-back failed (${back.fail}); owed ${count} ${item}`);
      this.log(`sold ${count} ${item} for $${ask}, bought back for $${back.price}; cash $${this.state().cash}`);
      return ask - back.price;
    }

    /**
     * BUILD: grow cash from a small start. The trade vehicle is whichever of
     * clothing or oxen is worth more at once. Oxen are bought up to 20 and
     * clothing up to 50 as soon as cash allows. The best ask is 1.1 times the
     * value held: $550 for 50 sets of clothing, $440 for 20 oxen.
     */
    async build(target) {
      target = Math.min(target, CASH_LINE - 12);
      for (;;) {
        await this.guard();
        if (this.shouldStop()) return 'stopped';
        const m = this.state();
        if (m.cash >= target) return 'reached $' + m.cash;
        if (m.oxShown < CAPS.ox && m.cash >= (CAPS.ox - m.oxShown) * 25 + 60) { await this.trader.fillTo('ox', CAPS.ox, () => this.shouldStop()); continue; }
        if (m.oxShown >= CAPS.ox && m.clothing < CAPS.clothing && m.cash >= (CAPS.clothing - m.clothing) * 12.5 + 120) { await this.trader.fillTo('clothing', CAPS.clothing, () => this.shouldStop()); continue; }
        const vehicles = [['clothing', m.clothing], ['ox', m.ox]]
          .map(([item, n]) => ({ item, n, ask: Math.min(item === 'clothing' ? 550 : 1e9, Math.floor((n * BASE[item] * 1.1) / 10) * 10) }))
          .sort((a, b) => b.ask - a.ask);
        const v = vehicles[0];
        const ask = Math.min(v.ask, Math.floor((CASH_LINE - m.cash) / 10) * 10);
        if (ask < 20) return 'nothing left to trade with';
        await this.round(v.item, ask, Math.min(v.n, Math.floor(ask / (1.1 * BASE[v.item]) + 1e-9)));
      }
    }

    /** FILL: buy every item up to its cap, at any price. */
    async fill() {
      for (const item of ITEMS) {
        await this.guard();
        if (this.shouldStop()) return 'stopped';
        if (!(await this.trader.fillTo(item, CAPS[item], () => this.shouldStop()))) return 'stopped while filling ' + item;
      }
      this.saves.take('filled');
      return 'filled: ' + JSON.stringify(this.state());
    }

    /**
     * CLIMB: with every item full, raise cash to just under the cash line.
     * Far from the line it trades clothing in bulk. Near it, it sells one ox
     * or one set of clothing at a time. A single item sells for about twice
     * its usual price, because the trader rounds the count down.
     */
    async climb() {
      const startOxen = this.state().ox;
      let noGain = 0;
      for (;;) {
        await this.guard();
        if (this.shouldStop()) return 'stopped';
        const m = this.state();
        if (m.clothing < CAPS.clothing) { await this.trader.fillTo('clothing', CAPS.clothing, () => this.shouldStop()); continue; }
        if (m.ox < startOxen) { await this.trader.fillTo('ox', m.oxShown + (startOxen - m.ox), () => this.shouldStop()); continue; }
        const gap = Math.floor(CASH_LINE - m.cash);
        if (gap < 12 || noGain >= 3) return 'cash $' + m.cash;
        if (gap >= 60) {
          const ask = Math.min(550, Math.floor(gap / 10) * 10);
          await this.round('clothing', ask, Math.min(50, Math.floor(ask / 11 + 1e-9)));
        } else {
          const gain = await this.singleRound(Math.min(45, gap));
          if (typeof gain === 'number' && gain <= 0) noGain++;
        }
      }
    }

    /** Sell one ox or one set of clothing for `ask`, then buy it back for less. */
    async singleRound(ask) {
      const { trader } = this;
      const r = await trader.request('cash', ask);
      if (r.kind !== 'offer') return r.kind;
      const want = r.want;
      if (!r.give || r.give.cash !== ask || !want || want.count !== 1) return 'skip';
      const item = want.item;
      if (!((item === 'ox' && ask >= 26) || (item === 'clothing' && ask >= 10))) return 'skip';
      const before = this.state();
      if (!(await trader.accept((b, a) => Math.abs(a.cash - (b.cash + ask)) < 0.005 && a[item] === b[item] - 1))) return 'miss';
      const usual = item === 'ox' ? 22 : 10;
      const back = await trader.buyBack(item, 1, (k) => (k < 60 ? Math.min(ask - 1, usual) : k < 200 ? ask - 1 : ask), before[item], 700);
      if (back.fail) throw new Error(`buy-back failed (${back.fail}); owed 1 ${item}`);
      this.log(`sold 1 ${item} for $${ask}, bought back for $${back.price}; cash $${this.state().cash}`);
      return ask - back.price;
    }

    /** The score the game would show now for a Teacher with all five people in good health. */
    score(m = this.state()) {
      const base = 2550 + 4 * m.oxShown + 2 * (m.wheel + m.axle + m.tongue + m.clothing) +
        Math.floor(m.bullets / 50) + Math.floor(m.food / 25) + Math.floor(m.cash / 5);
      return Math.floor(base * 3.5 + 0.5);
    }

    /** How many oxen to ask for at once: as many as one kind of payer can cover, up to four. */
    oxenToAsk(m) {
      const most = Math.max(m.clothing, m.wheel, m.axle, m.tongue);
      return Math.max(1, Math.min(4, Math.floor(most / 2), CAPS.ox - m.oxShown));
    }

    /** Would we swap? Both sides are compared by WORTH, and the reserves are kept. */
    fairSwap(gotItem, gotCount, keepFood, keepOx) {
      return (payItem, payCount, m) => {
        if (payItem === 'food' && m.food - payCount < keepFood) return false;
        if (payItem === 'ox' && m.ox - payCount < keepOx) return false;
        return worth(gotItem, gotCount) - worth(payItem, payCount) >= 2;
      };
    }

    /** Would we sell? Food and bullets go as a lot; anything else must beat its WORTH by $8. */
    fairSale(ask, keepFood, keepOx) {
      return (item, count, m) => {
        if (item === 'food') return m.food - count >= keepFood;
        if (item === 'bullets') return true;
        if (item === 'ox' && m.ox - count < keepOx) return false;
        return ask - worth(item, count) >= 8;
      };
    }

    /**
     * PUMP: makes cash above the cash line for as long as it is left running.
     *
     * Cash cannot buy anything up there, but goods still swap for goods, and
     * the trader's rounding favors us. One ox buys four sets of clothing. One
     * or two sets of clothing buy an ox back. So the wagon can grow its own
     * oxen, and every ox sells for $35 in cash. The loop has three moves:
     *   refill: swap an ox for clothing;
     *   oxen:   swap clothing (and spare parts) for oxen;
     *   sell:   sell single oxen for cash.
     * Food and bullets only get in the way of those offers, so each is sold
     * as one lot at the start. Run Finish afterward.
     */
    async pump({ keepFood = 35, stopAt = PUMP_LIMIT } = {}) {
      stopAt = Math.min(stopAt || PUMP_LIMIT, PUMP_LIMIT);
      const { trader } = this;
      const SEED = 4, REFILL_TO = 12, ROOM = 14;
      const t0 = Date.now(), cash0 = this.state().cash;
      let mode = 'sell', idle = 0, sold = 0, restores = 0, lotTries = 0, lastNote = Date.now();
      let stuck = false; // true when nobody will take the payers we have left
      const summary = (why) => {
        const m = this.state(), hours = (Date.now() - t0) / 3600000;
        const gained = Math.round(m.cash - cash0);
        return `${why}: $${gained} in ${Math.round(hours * 60)} min ($${Math.round(gained / Math.max(hours, 1 / 60))} an hour), ${sold} oxen sold, score about ${this.score(m)}`;
      };
      for (;;) {
        try { await this.guard(); } catch (e) {
          if (/party died/.test(String(e && e.message)) && ++restores <= 5) { this.log('put a save copy back; pumping again'); continue; }
          throw e;
        }
        if (this.shouldStop()) return summary('stopped');
        if (this.state().cash >= stopAt) return summary(`reached $${stopAt}`);
        this.pumpInfo = { t0, cash0, stopAt };
        if (Date.now() - lastNote > 120000) { lastNote = Date.now(); this.log(summary('pumping')); }
        const m = this.state();
        const payers = m.clothing + m.wheel + m.axle + m.tongue;
        const spareFood = m.food - keepFood;

        if (spareFood >= 150 || m.bullets >= 300) {
          const rate = lotTries < 60 ? 1.05 : 1.0;
          const lot = spareFood >= 150 ? Math.floor(spareFood * 0.2 * rate) : Math.floor(m.bullets * 0.1 * rate);
          const r = await trader.sellFor(lot, this.fairSale(lot, keepFood, 1));
          if (r && r.item) { lotTries = 0; this.log(`sold ${r.count} ${r.item} for $${lot}; cash $${this.state().cash}`); } else lotTries++;
          continue;
        }

        let action = null;
        for (let pass = 0; pass < 4 && !action; pass++) {
          const burning = payers >= 3 && !stuck; // still payers to turn into oxen
          if (mode === 'sell') {
            if (m.ox > (burning ? ROOM : SEED)) action = 'sell';
            else { mode = burning ? 'oxen' : 'refill'; idle = 0; }
          } else if (mode === 'refill') {
            if (m.clothing < REFILL_TO && m.ox >= 2 && idle < 30) action = 'refill';
            else { mode = 'oxen'; idle = 0; }
          } else if (payers >= 1 && m.oxShown <= 19 && idle < 8) action = 'oxen';
          else { if (idle >= 8) stuck = true; mode = 'sell'; idle = 0; }
        }
        if (!action) {
          if (m.ox >= 2 && m.clothing <= 46) action = 'refill';
          else if (m.ox > 1) action = 'sell';
          else return summary('out of goods');
        }

        if (action === 'sell') {
          const r = await trader.sellFor(OX_PRICE, this.fairSale(OX_PRICE, keepFood, 1));
          if (r && r.item === 'ox') sold += r.count;
        } else if (action === 'refill') {
          const n = Math.min(4, CAPS.clothing - m.clothing);
          const r = await trader.barter('clothing', n, this.fairSwap('clothing', n, keepFood, 1));
          if (r && r.paid) { idle = 0; stuck = false; } else idle++;
        } else {
          const k = this.oxenToAsk(m);
          const r = await trader.barter('ox', k, this.fairSwap('ox', k, keepFood, 1));
          if (r && r.paid) { idle = 0; stuck = false; } else idle++;
        }
      }
    }

    /**
     * FINISH: the last step before the final day. It turns the clothing and
     * spare parts into oxen, sells the leftovers, and sells oxen down to the
     * few that must pull the wagon. The last ox is priced so the cash lands
     * on a multiple of $5, because the score counts whole fives.
     */
    async finish({ keepOxen = 3, keepFood = 35 } = {}) {
      const { trader } = this;
      const keepOx = () => { const m = this.state(); return Math.max(0, keepOxen - (m.oxShown - m.ox)); };
      const halt = async () => { await this.guard(); return this.shouldStop(); };

      let idle = 0;
      for (;;) {
        if (await halt()) return 'stopped';
        const m = this.state();
        const payers = m.clothing + m.wheel + m.axle + m.tongue;
        if (payers < 1 || idle >= 12) break;
        if (m.oxShown >= CAPS.ox) { await trader.sellFor(OX_PRICE, this.fairSale(OX_PRICE, keepFood, keepOx())); continue; }
        const k = this.oxenToAsk(m);
        const r = await trader.barter('ox', k, this.fairSwap('ox', k, keepFood, 0));
        idle = r && r.paid ? 0 : idle + 1;
      }

      const leftovers = [
        { left: (m) => m.clothing + m.wheel + m.axle + m.tongue >= 1, ask: () => 20 },
        { left: (m) => m.food - keepFood >= 25, ask: (m) => Math.max(1, Math.floor((m.food - keepFood) * 0.21)) },
        { left: (m) => m.bullets >= 50, ask: (m) => Math.max(1, Math.floor(m.bullets * 0.105)) },
      ];
      for (const lot of leftovers) {
        for (let tries = 0; tries < 60 && lot.left(this.state()); tries++) {
          if (await halt()) return 'stopped';
          const ask = lot.ask(this.state());
          await trader.sellFor(ask, this.fairSale(ask, keepFood, keepOx()));
        }
      }

      for (let tries = 0; tries < 2000; tries++) {
        if (await halt()) return 'stopped';
        const m = this.state(), keep = keepOx();
        if (m.ox <= keep) break;
        let ask = OX_PRICE;
        if (m.ox - keep === 1) ask = [33, 34, 35, 36, 37].find((a) => (Math.floor(m.cash + 1e-6) + a) % 5 === 0);
        await trader.sellFor(ask, (item, count) => item === 'ox' && count === 1);
      }
      const h = await this.health();
      const m = this.state();
      return `cash $${m.cash}, ${m.oxShown} oxen, ${m.food} pounds of food, ${h.good} of ${h.people} show Good, score about ${this.score(m)}`;
    }

    /** Open the Status screen and count how many people show the "Good" word. */
    async health() {
      const { screen, input } = this;
      await input.click(...G.status, 130);
      await sleep(600);
      await screen.settle(G.statusText);
      await input.moveTo(33, 215);
      await sleep(150);
      const keys = screen.healthKeys();
      return { people: keys.length, good: keys.filter((k) => k === this.goodKey).length, known: !!this.goodKey, keys };
    }

    /**
     * Relearn what "Good" looks like, in case the built-in shape does not
     * match this copy of the game. Use it when the Status screen shows everyone Good.
     */
    async learnGood() {
      const h = await this.health();
      if (!h.keys.length || !h.keys.every((k) => k === h.keys[0])) return 'the health words differ; open this when everyone shows Good';
      this.goodKey = h.keys[0];
      try { localStorage.setItem('ota-good-key', this.goodKey); } catch (e) { /* optional */ }
      return 'learned the Good word';
    }

    /** REST: rest `days` at a time until everyone shows Good, up to `rounds` times. */
    async rest(days = 5, rounds = 4) {
      const { screen, input, trader } = this;
      let h = await this.health();
      for (let i = 0; i < rounds && h.good < h.people; i++) {
        if (this.shouldStop()) return 'stopped';
        await input.click(...G.rest);
        if (!(await trader.waitFor(() => screen.hash(...G.restTitle) === FP.restTitle, 2500))) return 'the Rest dialog did not open';
        await sleep(200);
        for (const ch of String(days)) await input.key(ch);
        await sleep(250);
        const ink = screen.darkCount(...G.restField);
        if (ink < 20 || ink > 70 * String(days).length) { await input.click(...G.restCancel); return 'could not type the number of days'; }
        await input.click(...G.restOk);
        await trader.waitFor(() => screen.hash(...G.restTitle) !== FP.restTitle, 2500);
        await sleep(1500);
        let steady = 0;
        const t0 = Date.now();
        while (Date.now() - t0 < 150000 && steady < 8) {
          steady = screen.hash(...G.wagonState) === FP.wagonStopped ? steady + 1 : 0;
          await sleep(250);
        }
        h = await this.health();
        this.log(`rested ${days} days: ${h.good} of ${h.people} show Good`);
      }
      return h.good >= h.people ? 'everyone shows Good' : `${h.good} of ${h.people} show Good`;
    }
  }

  // ---------------------------------------------------------------------------
  // 9. CONTROL PANEL
  // ---------------------------------------------------------------------------

  class Panel {
    constructor(runner) {
      this.runner = runner;
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;top:4px;left:4px;z-index:9999;width:330px;padding:6px 8px;font:11px/1.35 sans-serif;background:#fff;border:1px solid #333;color:#000';
      box.innerHTML = `
        <b>Oregon Trail Arbitrage ${VERSION}</b>
        <div style="margin:4px 0">Cash goal $<input id="ota-goal" value="32400" size="6"> Keep oxen <input id="ota-keep" value="3" size="2"></div>
        <div style="margin:4px 0">Pump stops at $<input id="ota-stop-at" value="" size="10" placeholder="no limit"></div>
        <div>
          <button data-job="build">Build cash</button>
          <button data-job="fill">Fill items</button>
          <button data-job="climb">Climb to the line</button>
        </div>
        <div style="margin-top:3px">
          <button data-job="rest">Rest until Good</button>
          <button data-job="pump">Pump cash</button>
          <button data-job="finish">Finish</button>
          <button id="ota-stop">Stop</button>
        </div>
        <div style="margin-top:3px"><button data-job="learnGood">Learn Good</button></div>
        <div id="ota-status" style="margin-top:4px"></div>
        <div id="ota-log" style="margin-top:3px;max-height:90px;overflow:auto;font:10px/1.3 monospace;white-space:pre-wrap"></div>`;
      document.body.appendChild(box);
      this.status = box.querySelector('#ota-status');
      this.logBox = box.querySelector('#ota-log');
      const jobs = {
        build: () => runner.build(Number(box.querySelector('#ota-goal').value) || 32400),
        fill: () => runner.fill(),
        climb: () => runner.climb(),
        rest: () => runner.rest(),
        learnGood: () => runner.learnGood(),
        pump: () => {
          if (!window.confirm('Pump cash sells the food and bullets, then trades until you press Stop. Run it only at the last stop before the finish, after Fill items and Climb to the line. Continue?')) return 'cancelled';
          const stopAt = Number(String(box.querySelector('#ota-stop-at').value).replace(/[^0-9]/g, '')) || PUMP_LIMIT;
          return runner.pump({ stopAt });
        },
        finish: () => {
          const keepOxen = Math.max(0, Math.min(20, Number(box.querySelector('#ota-keep').value) || 0));
          if (!window.confirm(`Finish sells the wagon down to ${keepOxen} oxen and a day of food. It cannot be undone. Continue?`)) return 'cancelled';
          return runner.finish({ keepOxen });
        },
      };
      box.querySelectorAll('button[data-job]').forEach((b) => {
        b.addEventListener('click', () => runner.run(b.dataset.job, jobs[b.dataset.job]));
      });
      box.querySelector('#ota-stop').addEventListener('click', () => runner.stop());
      runner.onUpdate = () => this.render();
      setInterval(() => this.render(), 2000);
      this.render();
    }

    render() {
      const r = this.runner;
      let line = r.running ? `running: ${r.stage}` : 'idle';
      if (r.ready && !r.running) {
        const m = r.state();
        line += ` | $${m.cash} | oxen ${m.oxShown}, clothing ${m.clothing}, bullets ${m.bullets}, food ${m.food} | score about ${r.score(m)}`;
      }
      if (r.running && r.stage === 'pump' && r.pumpInfo && r.ready) {
        const m = r.state(), p = r.pumpInfo, hrs = (Date.now() - p.t0) / 3600000;
        const rate = hrs > 0.02 ? (m.cash - p.cash0) / hrs : 0;
        const left = rate > 0 ? (p.stopAt - m.cash) / rate : 0;
        line += ` | $${Math.floor(m.cash).toLocaleString()} | ${Math.round(hrs * 60)} min | $${Math.round(rate).toLocaleString()}/hr | score about ${r.score(m).toLocaleString()}`;
        if (p.stopAt < PUMP_LIMIT && rate > 0) line += ` | $${p.stopAt.toLocaleString()} in about ${left < 1 ? Math.round(left * 60) + ' min' : left.toFixed(1) + ' hr'}`;
      }
      this.status.textContent = line;
      this.logBox.textContent = r.logLines.slice(-6).join('\n');
      this.logBox.scrollTop = this.logBox.scrollHeight;
    }
  }

  // ---------------------------------------------------------------------------
  // 10. START
  // ---------------------------------------------------------------------------

  async function start() {
    let canvas = null;
    for (let i = 0; i < 120 && !canvas; i++) {
      canvas = (window.Module && window.Module.canvas) || document.querySelector('canvas');
      if (!canvas) await sleep(500);
    }
    if (!canvas) { console.warn('[OTA] no emulator canvas found'); return; }
    installBackgroundTimers();
    const runner = new Runner(canvas);
    const panel = new Panel(runner);
    window.OTArbitrage = { VERSION, runner, panel, G, FP, BASE, CAPS, CASH_LINE, CASH_MAX, WORTH, OX_PRICE };
  }

  start();
})();
