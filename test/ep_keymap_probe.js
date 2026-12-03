// Ep128web: measures the keyboard layout of Enterprise machines (for the
// CHARMAP_EP_* tables of web/shell/ep128.js): presses every printable key,
// unshifted and shifted, at the IS-BASIC prompt and records the character
// that appears. Usage (Playwright):
//   node test/ep_keymap_probe.js <page URL> <ep128emu_roms-2.0.11.bin> <out.json> <machine id>...
// e.g. ... ep128uk-exdos ep:ep128hun/EP_128k_EXDOS ep:ep128brd/EP_128k_EXDOS ep:ep128esp/EP_128k_EXDOS
const { chromium } = require('playwright');
const fs = require('fs');
const [url, roms, out, ...ids] = process.argv.slice(2);
const KEYS = {
  KeyN: 0x00, Backslash: 0x01, KeyB: 0x02, KeyC: 0x03, KeyV: 0x04, KeyX: 0x05, KeyZ: 0x06,
  KeyH: 0x08, KeyG: 0x0A, KeyD: 0x0B, KeyF: 0x0C, KeyS: 0x0D, KeyA: 0x0E,
  KeyU: 0x10, KeyQ: 0x11, KeyY: 0x12, KeyR: 0x13, KeyT: 0x14, KeyE: 0x15, KeyW: 0x16,
  Digit7: 0x18, Digit1: 0x19, Digit6: 0x1A, Digit4: 0x1B, Digit5: 0x1C, Digit3: 0x1D, Digit2: 0x1E,
  Digit8: 0x28, Digit9: 0x2A, Minus: 0x2B, Digit0: 0x2C, Equal: 0x2D,
  KeyJ: 0x30, KeyK: 0x32, Semicolon: 0x33, KeyL: 0x34, Quote: 0x35, BracketRight: 0x36,
  KeyM: 0x40, Comma: 0x42, Slash: 0x43, Period: 0x44,
  KeyI: 0x48, KeyO: 0x4A, Backquote: 0x4B, KeyP: 0x4C, BracketLeft: 0x4D
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext()).newPage();
  p.on('pageerror', e => console.error('PAGEERROR', e.message));
  await p.route('**/romsfortest.bin', (r) => r.fulfill({ path: roms }));
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => localStorage.clear());
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.ep);
  await p.evaluate(() => ep.load('romsfortest.bin', 'ep128emu_roms-2.0.11.bin'));
  const result = {};
  for (const id of ids) {
    const r = await p.evaluate(async ([id, KEYS]) => {
      await ep.machine(id, { timeout: 40000 });
      ep.manual(true);
      ep.runFrames(20);
      const lastLine = () => { const l = ep.screenText().split('\n').filter((x) => x.trim() && !/^\s*\d\d:\d\d:\d\d\s/.test(x)); return l[l.length - 1] || ''; };
      const tap = (name, shift) => {
        if (shift) { ep.keyDown('ShiftLeft'); ep.runFrames(2); }
        const pr = ep.press(name, 60);
        ep.runFrames(6);
        if (shift) ep.keyUp('ShiftLeft');
        ep.runFrames(6);
        return pr;
      };
      // a marker so that the line is never empty
      await tap('Period', false);
      const base = lastLine();
      const map = {};
      for (const [name, code] of Object.entries(KEYS)) {
        for (const shift of [false, true]) {
          await tap(name, shift);
          const l = lastLine();
          const ch = l.length === base.length + 1 && l.startsWith(base) ? l[l.length - 1] : (l === base ? '' : '?' + JSON.stringify(l.slice(base.length)));
          if (ch && ch !== ' ' && ch.length === 1 && !(ch in map)) map[ch] = [code, shift];
          if (l !== base) { await tap('Backspace', false); }
          if (lastLine() !== base) { return { error: 'line not restored after ' + name + (shift ? '+shift' : '') + ': ' + JSON.stringify(lastLine()) }; }
        }
      }
      ep.manual(false);
      return { map };
    }, [id, KEYS]);
    result[id] = r.map || r;
    console.error(id, r.error ? r.error : Object.keys(r.map).length + ' chars');
  }
  fs.writeFileSync(out, JSON.stringify(result, null, 1));
  await b.close();
})();
