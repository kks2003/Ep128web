// ep128web front end: drives the WebAssembly build of ep128emu
// (see web/src/main.cpp for the C API used here).
(() => {
  'use strict';

  // the translation of a Hungarian text (i18n.js); F(): with {0}, {1}…
  const T = window.I18N ? window.I18N.T : (s) => s;
  const LOCALE = { hu: 'hu-HU', en: 'en-GB', de: 'de-DE', uk: 'uk-UA' }[window.I18N ? window.I18N.lang : 'hu'];
  const Tlines = window.I18N ? window.I18N.Tlines : (s) => s;
  const F = window.I18N ? window.I18N.F : (s, ...a) => s.replace(/\{(\d+)\}/g, (x, i) => a[+i]);

  // --------------------------------------------------------------------------
  // Machine configurations (subset of the ones created by ep128emu's
  // epmakecfg); ROM file names are those in ep128emu_roms-2.0.11.bin

  // type 0: Enterprise, 1: Videoton TVC. For the TVC, tvcfileio.rom is added
  // automatically when FILE: is in use (it replaces the cassette device).
  const MACHINES = [
    {
      id: 'ep128uk-exdos', name: 'EP128 (UK) · EXDOS · 128K', ram: 128,
      roms: [['exos21.rom', [0x00, 0x01]], ['basic21.rom', [0x04]],
             ['epfileio.rom', [0x10]], ['exdos14isdos10uk.rom', [0x20, 0x21]]]
    },
    {
      id: 'ep128hu-exdos', name: T('EP128 (magyar) · EXDOS · 128K'), ram: 128,
      roms: [['exos21.rom', [0x00, 0x01]], ['hun.rom', [0x04]],
             ['basic21.rom', [0x05]], ['epfileio.rom', [0x10]],
             ['exdos14isdos10uk-hfont.rom', [0x20, 0x21]]]
    },
    {
      id: 'ep128uk-tape', name: T('EP128 (UK) · csak magnó · 128K'), ram: 128,
      roms: [['exos21.rom', [0x00, 0x01]], ['basic21.rom', [0x04]],
             ['epfileio.rom', [0x10]]]
    },
    {
      id: 'ep640uk', name: 'EP 640K · EXOS 2.32 (UK) · EXDOS', ram: 640,
      roms: [['exos232uk.rom', [0x00, 0x01, 0x02, 0x03]],
             ['epfileio.rom', [0x10]], ['exdos14isdos10uk.rom', [0x20, 0x21]]]
    },
    {
      id: 'ep640hu', name: T('EP 640K · EXOS 2.32 (magyar) · EXDOS'), ram: 640,
      roms: [['exos232hun.rom', [0x00, 0x01, 0x02, 0x03]],
             ['epfileio.rom', [0x10]],
             ['exdos14isdos10uk-hfont.rom', [0x20, 0x21]]]
    },
    {
      id: 'ep2048uk', name: 'EP 2048K · EXOS 2.4 (UK) · EXDOS', ram: 2048,
      roms: [['exos24uk.rom', [0x00, 0x01, 0x02, 0x03]],
             ['epfileio.rom', [0x10]], ['exdos14isdos10uk.rom', [0x20, 0x21]]]
    },
    {
      id: 'ep2048uk-tape', name: T('EP 2048K · EXOS 2.4 (UK) · csak magnó'), ram: 2048,
      roms: [['exos24uk.rom', [0x00, 0x01, 0x02, 0x03]],
             ['epfileio.rom', [0x10]]]
    },
    {
      id: 'tvc64p-22', type: 1, name: 'TVC 64k+ · BASIC 2.2', ram: 128,
      roms: [['tvc22_sys.rom', [0x00]], ['tvc22_ext.rom', [0x02]]]
    },
    {
      id: 'tvc64-12', type: 1, name: 'TVC 64k · BASIC 1.2', ram: 80,
      roms: [['tvc12_sys.rom', [0x00]], ['tvc12_ext.rom', [0x02]]]
    },
    {
      id: 'tvc32-12', type: 1, name: 'TVC 32k · BASIC 1.2', ram: 48,
      roms: [['tvc12_sys.rom', [0x00]], ['tvc12_ext.rom', [0x02]]]
    },
    // with a system cartridge (segment 1) and the disk card it needs, which
    // the page puts into a slot (as ep128emu's TVC_64k+_V22_VTDOS_CART and
    // TVC_64k+_V12_UPM configurations)
    {
      id: 'tvc64p-22-vtdoscart', type: 1, name: 'TVC 64k+ · BASIC 2.2 · VT-DOS (cartridge)', ram: 128,
      roms: [['tvc22_sys.rom', [0x00]], ['tvc22_ext.rom', [0x02]], ['tvc_dos12c.rom', [0x01]]],
      diskCard: 1, cart: 'vtdos'
    },
    {
      id: 'tvc64p-12-upm', type: 1, name: 'TVC 64k+ · BASIC 1.2 · UPM (cartridge)', ram: 128,
      roms: [['tvc12_sys.rom', [0x00]], ['tvc12_ext.rom', [0x02]], ['tvcupm_c.rom', [0x01]]],
      diskCard: 6, cart: 'upm'
    }
  ];
  for (const m of MACHINES) m.type = m.type || 0;
  // machine ids of earlier versions (VT-DOS is a card in a slot now)
  const DEFAULT_TVC = 'tvc64-12';   // the default machine, and the TVC switched to for TVC files
  let lastPlainTvc = DEFAULT_TVC;    // the last TVC without a system cartridge
  const MACHINE_ALIASES = { 'tvc64p-22-vtdos': 'tvc64p-22', 'tvc64-12-vtdos': 'tvc64-12' };

  // --- the Enterprise configurations of ep128emu (ep-configs.js, generated
  // from its makecfg.cpp), for the "Enterprise setup" window. Their machine
  // id: "ep:" + the configuration's path (e.g. ep:ep128hun/EP_128k_Tape_TASMON).
  // FILE: is in every machine of the page (dropped programs start from it),
  // so a configuration and its _FileIO pair are one machine here (the other
  // id is an alias).
  const EP_LANGS = [['ep128uk', T('angol (UK)')], ['ep128hun', T('magyar')],
                    ['ep128esp', T('spanyol')], ['ep128brd', T('német')]];
  const EP_MODELS = [
    ['64', 'EP64 · 64K · EXOS 2.0'], ['128', 'EP128 · 128K · EXOS 2.1'],
    ['640-22', 'EP 640K · EXOS 2.2'], ['640-23', 'EP 640K · EXOS 2.3'],
    ['640-232', 'EP 640K · EXOS 2.32'], ['640-232-ide', 'EP 640K · EXOS 2.32 · IDE'],
    ['640-24-sdext', 'EP 640K · EXOS 2.4 · SDEXT'], ['2048-24', 'EP 2048K · EXOS 2.4']];
  const EP_EXTRAS = [['TASMON', T('TASMON (assembler, monitor)')], ['EP-PLUS', 'EP-PLUS'],
                     ['SpectrumEmulator', T('Spectrum-emulátor')],
                     ['NoCartridge', T('BASIC cartridge nélkül')], ['utils', T('bővítő ROM-ok (utils)')]];
  function epCfgParts(path) {
    const [dir, name] = path.split('/');
    const words = name.split('_');
    let model = '128';
    if (/^EP_64k/.test(name)) model = '64';
    else if (/^EP2048k/.test(name)) model = '2048-24';
    else if (/^EP_640k/.test(name)) {
      const m = /^EP_640k_EXOS(\d+)(?:_(SDEXT|IDE))?/.exec(name);
      model = '640-' + m[1] + (m[2] ? '-' + m[2].toLowerCase() : '');
    }
    return {
      lang: dir === 'ep64' ? 'ep128uk' : dir, model,
      storage: words.includes('Tape') ? 'tape' : 'exdos',
      extras: EP_EXTRAS.map((x) => x[0]).filter((x) => words.includes(x)),
      fileio: words.includes('FileIO')
    };
  }
  const epCfgKey = (p) => [p.lang, p.model, p.storage].concat(p.extras).join('|');
  function epCfgName(p) {
    const model = { '64': 'EP64', '128': 'EP128' }[p.model] || EP_MODELS.find((x) => x[0] === p.model)[1];
    const lang = { ep128uk: 'UK', ep128hun: T('magyar'), ep128esp: T('spanyol'), ep128brd: T('német') }[p.lang];
    return [model + ' (' + lang + ')', p.storage === 'tape' ? T('csak magnó') : 'EXDOS']
      .concat(p.extras.map((x) => EP_EXTRAS.find((e) => e[0] === x)[1])).join(' · ');
  }
  const EP_CUSTOM = [];
  {
    const byKey = new Map();
    // the configuration without _FileIO first, if there is one
    const cfgs = (window.EP_CONFIGS || []).slice().sort((a, b) =>
      epCfgParts(a.path).fileio - epCfgParts(b.path).fileio);
    for (const c of cfgs) {
      const p = epCfgParts(c.path);
      const key = epCfgKey(p);
      const id = 'ep:' + c.path;
      if (byKey.has(key)) {
        MACHINE_ALIASES[id] = byKey.get(key).id;
        continue;
      }
      const roms = c.roms.slice();
      if (!roms.some((r) => r[0] === 'epfileio.rom')) roms.push(['epfileio.rom', [0x10]]);
      const m = { id, type: 0, custom: true, cfg: c.path, parts: p, name: epCfgName(p),
                  ram: c.ram, roms, sdext: c.sdext };
      byKey.set(key, m);
      EP_CUSTOM.push(m);
      MACHINES.push(m);
    }
  }

  // TVC expansion cards; the ids are those of ep_set_tvc_slot(), except for
  // the UPM disk card, which is the VT-DOS card's hardware (hw) with the
  // ROM of the UPM compatible floppy interface
  const SLOT_EMPTY = 0, SLOT_VTDOS = 1, SLOT_FILEIO = 2, SLOT_CARD256 = 5, SLOT_UPM = 6, SLOT_NANOSD = 7;
  // the 2dfx card: in a port of the TVC (its own F8h/F9h, FCh/FDh ports
  // and the external colour inputs; nothing in the port's I/O range)
  const SLOT_2DFX = 8;
  const TVC_CARDS = [
    { id: SLOT_EMPTY, name: T('— üres —') },
    { id: SLOT_VTDOS, name: T('VT-DOS (lemez)'), rom: 'tvc_dos12d.rom', seg: 0x03 },
    { id: SLOT_UPM, name: T('UPM (lemez)'), rom: 'tvcupm_d.rom', seg: 0x03, hw: SLOT_VTDOS },
    { id: SLOT_FILEIO, name: T('FILE: (.cas fájlok)'), rom: 'tvcfileio.rom', seg: 0x04 },
    { id: 3, name: 'GameCard (SN76489 + Joy 3-4)' },
    { id: 4, name: 'Multichip Soundcard (SN, SAA, OPL2)' },
    { id: SLOT_CARD256, name: 'TVC256k++' },
    { id: SLOT_NANOSD, name: T('NanoSD (SD kártya)') },
    { id: SLOT_2DFX, name: T('2dfx (grafika + SID)'), hw: SLOT_EMPTY }
  ];
  // the card initialized last (highest slot) of VT-DOS, FILE: and TVC256k++
  // becomes the default storage device, so VT-DOS comes after FILE:
  const TVC_DEFAULT_SLOTS = [SLOT_FILEIO, SLOT_VTDOS, 3, SLOT_EMPTY];

  // KeyboardEvent.code -> Enterprise keyboard matrix position (row * 8 + col),
  // following ep128emu's default config/ep_keys.cfg
  const KEYMAP = {
    KeyN: 0x00, Backslash: 0x01, IntlBackslash: 0x01, KeyB: 0x02, KeyC: 0x03,
    KeyV: 0x04, KeyX: 0x05, KeyZ: 0x06, ShiftLeft: 0x07,
    KeyH: 0x08, CapsLock: 0x09, KeyG: 0x0A, KeyD: 0x0B, KeyF: 0x0C,
    KeyS: 0x0D, KeyA: 0x0E, ControlLeft: 0x0F, ControlRight: 0x0F,
    KeyU: 0x10, KeyQ: 0x11, KeyY: 0x12, KeyR: 0x13, KeyT: 0x14, KeyE: 0x15,
    KeyW: 0x16, Tab: 0x17,
    Digit7: 0x18, Digit1: 0x19, Digit6: 0x1A, Digit4: 0x1B, Digit5: 0x1C,
    Digit3: 0x1D, Digit2: 0x1E, Escape: 0x1F,
    F4: 0x20, F8: 0x21, F3: 0x22, F6: 0x23, F5: 0x24, F7: 0x25, F2: 0x26,
    F1: 0x27,
    Digit8: 0x28, Digit9: 0x2A, Minus: 0x2B, Digit0: 0x2C, Equal: 0x2D,
    Backspace: 0x2E,
    KeyJ: 0x30, KeyK: 0x32, Semicolon: 0x33, KeyL: 0x34, Quote: 0x35,
    BracketRight: 0x36,
    End: 0x38, ArrowDown: 0x39, ArrowRight: 0x3A, ArrowUp: 0x3B,
    Home: 0x3C, ArrowLeft: 0x3D, Enter: 0x3E, NumpadEnter: 0x3E,
    AltLeft: 0x3F, AltRight: 0x3F,
    KeyM: 0x40, Delete: 0x41, Comma: 0x42, Slash: 0x43, Period: 0x44,
    ShiftRight: 0x45, Space: 0x46, Insert: 0x47,
    KeyI: 0x48, KeyO: 0x4A, Backquote: 0x4B, KeyP: 0x4C, BracketLeft: 0x4D,
  };
  const KEYMAP_TVC = Object.assign({}, KEYMAP, {
    Escape: 0x38, IntlBackslash: 0x1F, End: undefined
  });
  // TVC: End presses CTRL+ESC, the STOP of the TVC (Ctrl+Esc itself
  // is taken by Windows for the Start menu)
  const TVC_STOP_KEYS = new Set(['End']);
  const TVC_STOP = [0x0F, 0x38];

  // --------------------------------------------------------------------------
  // Joysticks: each input (key set, gamepad, touch joystick) drives one of the
  // joysticks chosen on the Joystick panel. State bits: 0..4 = right, left,
  // down, up, fire.
  // TVC: 1 = port 1 (the same as the built-in cursor joystick), 2 = port 2,
  // 3 and 4 = the GameCard's joysticks; Enterprise: 1 and 2 = external.
  const JOY_SOURCES = [
    { id: 'numpad', name: 'Num 8/4/6/2 + 0',
      keys: { Numpad6: 1, Numpad4: 2, Numpad2: 4, Numpad5: 4, Numpad8: 8, Numpad0: 16 } },
    { id: 'arrows', name: T('Nyilak + j.Ctrl'),
      keys: { ArrowRight: 1, ArrowLeft: 2, ArrowDown: 4, ArrowUp: 8, ControlRight: 16 } },
    { id: 'wasd', name: 'WASD + Space',
      keys: { KeyD: 1, KeyA: 2, KeyS: 4, KeyW: 8, Space: 16 } },
    { id: 'gp1', name: 'Gamepad 1' }, { id: 'gp2', name: 'Gamepad 2' },
    { id: 'gp3', name: 'Gamepad 3' }, { id: 'gp4', name: 'Gamepad 4' },
    { id: 'touch', name: T('Érintős') }
  ];
  const JOY_DEFAULT = { numpad: 1, arrows: 0, wasd: 0, gp1: 1, gp2: 2, gp3: 3, gp4: 4, touch: 1 };
  let joyTarget = Object.assign({}, JOY_DEFAULT);
  try {
    const v = JSON.parse(localStorage.getItem('ep128web.joymap'));
    if (v && typeof v === 'object') Object.assign(joyTarget, v);
  } catch (e) { }
  const joySource = {};             // current state of each input
  const joyOut = [0, 0, 0, 0, 0];   // state sent to joystick 1..4

  function joyCount() { return machine && machine.type === 1 ? 4 : 2; }

  function joyName(t) {
    if (machine && machine.type === 1)
      return [T('nincs'), T('1. port'), T('2. port'), 'GameCard 3', 'GameCard 4'][t];
    return [T('nincs'), T('külső 1'), T('külső 2')][t];
  }

  // sends the changes of the joystick states to the machine
  function updateJoysticks() {
    for (let t = 1; t <= 4; t++) {
      let state = 0;
      if (t <= joyCount()) {
        for (const src of JOY_SOURCES)
          if (joyTarget[src.id] === t) state |= joySource[src.id] || 0;
      }
      const old = joyOut[t];
      if (state === old) continue;
      joyOut[t] = state;
      if (t <= 2) {
        const base = t === 1 ? 0x70 : 0x78;
        for (let i = 0; i < 5; i++) {
          const bit = 1 << i;
          if ((state & bit) && !(old & bit)) keyDown(base + i);
          else if (!(state & bit) && (old & bit)) keyUp(base + i);
        }
      } else if (api && api.setTvcExtJoy) {
        // GameCard: active low, bits up, down, left, right, fire
        let b = 0xFF;
        if (state & 8) b &= ~1;
        if (state & 4) b &= ~2;
        if (state & 2) b &= ~4;
        if (state & 1) b &= ~8;
        if (state & 16) b &= ~16;
        api.setTvcExtJoy(t - 3, b);
      }
    }
  }

  // the key-set input a key belongs to, if that input drives a joystick
  function joyKeySource(code) {
    for (const src of JOY_SOURCES) {
      if (src.keys && src.keys[code] !== undefined) {
        const t = joyTarget[src.id];
        return (t > 0 && t <= joyCount()) ? src : null;
      }
    }
    return null;
  }

  function setJoySource(id, state) {
    if ((joySource[id] || 0) === state) return;
    joySource[id] = state;
    updateJoysticks();
  }

  function renderJoyMap() {
    const box = $('joy-map');
    if (!box) return;
    box.textContent = '';
    for (const src of JOY_SOURCES) {
      const row = document.createElement('label');
      row.className = 'slot';
      const name = document.createElement('span');
      name.textContent = src.name;
      const sel = document.createElement('select');
      for (let t = 0; t <= joyCount(); t++) {
        const o = document.createElement('option');
        o.value = String(t);
        o.textContent = joyName(t);
        sel.appendChild(o);
      }
      sel.value = String(Math.min(joyTarget[src.id] || 0, joyCount()));
      sel.onchange = () => {
        joyTarget[src.id] = Number(sel.value);
        try { localStorage.setItem('ep128web.joymap', JSON.stringify(joyTarget)); } catch (e) { }
        for (const k of Object.keys(joySource)) joySource[k] = 0;
        updateJoysticks();
        canvas.focus({ preventScroll: true });
      };
      row.appendChild(name);
      row.appendChild(sel);
      box.appendChild(row);
    }
  }
  const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'Space',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  const KEY_SHIFT = 0x07;
  const KEY_ENTER = 0x3E;
  const KEY_SPACE = 0x46;

  // characters that can be typed automatically: [matrix code, shift]
  // (CHARMAP[0]: Enterprise UK layout, CHARMAP[1]: TVC Hungarian layout as
  // mapped by ep128emu: QWERTZ, '0' left of '1', ':' = Shift + '.')
  const CHARMAP_EP = (() => {
    const m = {};
    const letters = { a: 0x0E, b: 0x02, c: 0x03, d: 0x0B, e: 0x15, f: 0x0C,
      g: 0x0A, h: 0x08, i: 0x48, j: 0x30, k: 0x32, l: 0x34, m: 0x40, n: 0x00,
      o: 0x4A, p: 0x4C, q: 0x11, r: 0x13, s: 0x0D, t: 0x14, u: 0x10, v: 0x04,
      w: 0x16, x: 0x05, y: 0x12, z: 0x06 };
    for (const c in letters) {
      m[c] = [letters[c], false];
      m[c.toUpperCase()] = [letters[c], true];
    }
    const digits = [0x2C, 0x19, 0x1E, 0x1D, 0x1B, 0x1C, 0x1A, 0x18, 0x28, 0x2A];
    digits.forEach((code, i) => { m[String(i)] = [code, false]; });
    m[' '] = [KEY_SPACE, false];
    m['\n'] = [KEY_ENTER, false];
    m['.'] = [0x44, false];
    m[','] = [0x42, false];
    m['/'] = [0x43, false];
    m[':'] = [0x35, false];
    m[';'] = [0x33, false];
    m['-'] = [0x2B, false];
    m['"'] = [0x1E, true];
    // shifted symbols of the EP (UK) keyboard
    const shifted = { '!': 0x19, '£': 0x1D, '$': 0x1B, '%': 0x1C, '&': 0x1A,
      "'": 0x18, '(': 0x28, ')': 0x2A, '=': 0x2B, '~': 0x2D, '+': 0x33,
      '*': 0x35, '}': 0x36, '`': 0x4B, '{': 0x4D, '|': 0x01, '<': 0x42,
      '>': 0x44, '?': 0x43 };
    for (const c in shifted) m[c] = [shifted[c], true];
    Object.assign(m, { '^': [0x2D, false], '@': [0x4B, false], '[': [0x4D, false],
                       ']': [0x36, false], '\\': [0x01, false] });
    return m;
  })();
  const CHARMAP_TVC = (() => {
    const m = Object.assign({}, CHARMAP_EP);
    m.y = [0x06, false]; m.Y = [0x06, true];
    m.z = [0x12, false]; m.Z = [0x12, true];
    m['0'] = [0x4B, false];
    m[':'] = [0x44, true];
    m['-'] = [0x43, false];
    for (const c of ['£', '~', '*', '}', '{', '|', '<', '>', '^', '[', ']', '\\', '&'])
      delete m[c];
    m['*'] = [0x24, false];
    const shifted = { "'": 0x19, '+': 0x1D, '!': 0x1B, '%': 0x1C, '/': 0x1A,
      '=': 0x18, '(': 0x28, ')': 0x2A, '?': 0x42, '$': 0x17, '`': 0x27 };
    for (const c in shifted) m[c] = [shifted[c], true];
    Object.assign(m, { ';': [0x17, false], '@': [0x27, false] });
    // the keys of the TVC that the PC layout has elsewhere (found by typing
    // every key through the TVC BASIC 1.2 ROM): < > beside Y, [ { ] } \ |
    // ^ ~ on the right, # and & shifted
    Object.assign(m, {
      '<': [0x22, false], '>': [0x22, true], '[': [0x25, false], '{': [0x25, true],
      ']': [0x21, false], '}': [0x21, true], '\\': [0x20, false], '|': [0x20, true],
      '^': [0x23, false], '~': [0x23, true], '#': [0x24, true], '&': [0x4B, true] });
    // Hungarian letters
    // (í: the key left of Y, the PC's IntlBackslash)
    const hu = { 'ö': 0x2C, 'ü': 0x2B, 'ó': 0x2D, 'ő': 0x4D, 'ú': 0x36,
      'é': 0x33, 'á': 0x35, 'ű': 0x01, 'í': 0x1F };
    for (const c in hu) {
      m[c] = [hu[c], false];
      m[c.toUpperCase()] = [hu[c], true];
    }
    return m;
  })();
  CHARMAP_EP._ = [0x2C, true];
  CHARMAP_TVC._ = [0x43, true];
  CHARMAP_EP['#'] = [0x1D, true];   // the UK EXOS shows it as £
  // the Hungarian Enterprise with hun.rom: the keys that differ from the UK
  // layout, found by typing every key through its IS-BASIC (EXOS 2.32 HU
  // keeps the UK layout)
  const CHARMAP_EP_HU = Object.assign({}, CHARMAP_EP, {
    "#": [0x36, false], "'": [0x2B, false], "*": [0x4D, true], "+": [0x4D, false], "-": [0x43, false],
    "/": [0x18, true], ":": [0x44, true], ";": [0x42, true], "<": [0x01, true], "=": [0x2C, true],
    ">": [0x01, false], "?": [0x2B, true], "@": [0x2D, true], "Y": [0x06, true], "Z": [0x12, true],
    "[": [0x35, true], "\\": [0x33, true], "]": [0x4B, true], "^": [0x36, true], "_": [0x43, true],
    "`": [0x2D, false], "y": [0x06, false], "z": [0x12, false], "{": [0x35, false], "|": [0x33, false],
    "}": [0x4B, false], "~": [0x1D, true] });
  // the German (brd.rom) and Spanish (esp.rom) Enterprise, found the same way
  // (the keyboard layout depends only on the language ROM, not on the EXOS
  // version: every combination of ep128emu's configurations was typed)
  const CHARMAP_EP_DE = Object.assign({}, CHARMAP_EP, {
    "#": [0x36, false], "'": [0x2D, false], "*": [0x4D, true], "+": [0x4D, false], "-": [0x43, false], "/": [0x18, true], ":": [0x44, true], ";": [0x42, true], "<": [0x01, true], "=": [0x2C, true], ">": [0x01, false], "?": [0x2B, true], "@": [0x1D, true], "Y": [0x06, true], "Z": [0x12, true], "[": [0x35, true], "\\": [0x33, true], "]": [0x4B, true], "^": [0x36, true], "_": [0x43, true], "`": [0x2D, true], "y": [0x06, false], "z": [0x12, false], "{": [0x35, false], "|": [0x33, false], "}": [0x4B, false], "~": [0x2B, false] });
  const CHARMAP_EP_ES = Object.assign({}, CHARMAP_EP, {
    "[": [0x4D, true], "\\": [0x01, true], "]": [0x36, true], "`": [0x2D, true], "{": [0x4D, false], "|": [0x01, false], "}": [0x36, false], "~": [0x4B, true] });
  const CHARMAP = [CHARMAP_EP, CHARMAP_TVC];

  // the character map of the current machine: by its language ROM
  function charMap() {
    if (machine && machine.type === 1) return CHARMAP_TVC;
    const has = (f) => machine && machine.roms.some((r) => r[0] === f);
    return has('hun.rom') ? CHARMAP_EP_HU : has('brd.rom') ? CHARMAP_EP_DE
         : has('esp.rom') ? CHARMAP_EP_ES : CHARMAP_EP;
  }
  const PAUSE = '\u0001';      // in autotyped text: wait 2.5 seconds
  const PRESS_ESC = '\u0002';  // in autotyped text: press the TVC ESC key

  // can a file name be typed in a LOAD command? Only plain ASCII: accented
  // letters are typable, but the FILE: devices would not match them with
  // the host file name
  function isTypable(text, type) {
    const map = type === 1 ? CHARMAP_TVC : charMap();
    return /^[\x20-\x7e]*$/.test(text) && Array.from(text).every((ch) => map[ch]);
  }

  // --------------------------------------------------------------------------

  const $ = (id) => document.getElementById(id);
  const canvas = $('screen');
  const ctx = canvas.getContext('2d', { alpha: false });
  const overlay = $('overlay');
  const statusMsg = $('st-msg');

  let M = null;                 // Emscripten module
  let api = null;
  let imageData = null;
  // TVC: the 48 pixels on both sides of the 768 pixel line are horizontal
  // blanking (always black, a TV hides them), so they are not shown
  const TVC_CROP_X = 48;
  let cropX = 0;
  function updateScreenCrop() {
    if (!imageData) return;
    cropX = (machine && machine.type === 1) ? TVC_CROP_X : 0;
    const w = imageData.width - 2 * cropX;
    if (canvas.width !== w) {
      canvas.width = w;
      ctx.putImageData(imageData, -cropX, 0);
    }
    // 768 pixels are 4:3 wide
    const wrap = $('screen-wrap');
    wrap.style.setProperty('--screen-ar', String(w / imageData.width * 4 / 3));
  }
  let ready = false;            // ROMs loaded, machine running
  let paused = false;
  let turbo = false;
  let machine = null;
  let lastFrameCount = -1;
  let emulatedUs = 0;
  let audioCtx = null;
  let audioNode = null;
  let audioLevel = 0;           // frames buffered in the AudioWorklet
  let audioRunning = false;
  let sampleRate = 48000;
  let audioStreamDest = null;    // MediaStream of the sound, for video recording
  let audioRec = null;           // WAV recording: { chunks: [Float32Array], frames }
  const pressedKeys = new Set();
  let tapeName = '';
  let diskName = '';
  let diskNameB = '';           // drive B: (image in /diskb)
  let autoTask = null;          // automatic typing / autostart state
  let tvcSlots = TVC_DEFAULT_SLOTS.slice();   // TVC: card in expansion slots 0..3
  let cartridgeName = '';       // TVC: cartridge ROM image name
  try {
    const v = JSON.parse(localStorage.getItem('ep128web.tvcSlots'));
    if (validTvcSlots(v)) tvcSlots = v;
  } catch (e) {}

  function validTvcSlots(v) {
    if (!Array.isArray(v) || v.length !== 4) return false;
    if (!v.every((c) => TVC_CARDS.some((x) => x.id === c))) return false;
    // a card can only be in one slot, and only one floppy interface works
    if (v.includes(SLOT_VTDOS) && v.includes(SLOT_UPM)) return false;
    // the 2dfx and the TVC256k++ must never be in the machine together: on a
    // real TVC the two cards can destroy the machine
    if (v.includes(SLOT_2DFX) && v.includes(SLOT_CARD256)) return false;
    return v.every((c, i) => c === SLOT_EMPTY || v.indexOf(c) === i);
  }

  // the disk card in a slot (VT-DOS or UPM), or -1
  function tvcDiskCard() {
    return tvcSlotOf(SLOT_UPM) >= 0 ? SLOT_UPM : (tvcSlotOf(SLOT_VTDOS) >= 0 ? SLOT_VTDOS : -1);
  }

  // "a" or "az" before a word or number (Hungarian article)
  function az(w) {
    return /^([aeiouáéíóöőúüű]|1(\D|$)|5)/i.test(String(w)) ? 'az' : 'a';
  }

  function tvcCardName(id) {
    const c = TVC_CARDS.find((x) => x.id === id);
    return c ? c.name : String(id);
  }

  function tvcCardMoved(card, slot) {
    const n = tvcCardName(card);
    if (window.I18N && window.I18N.lang !== 'hu') return F('A(z) {0} kártya a(z) {1}. portba került', n, slot);
    return az(n).replace(/^a/, 'A') + ' ' + n + ' kártya ' + az(slot) + ' ' + slot + '. portba került';
  }

  let refreshTvcSlotsUI = () => { };

  // puts a disk card into a slot if it is not there: in place of the other
  // disk card, else into the first empty slot (else slot 1); returns the
  // slot if the slots changed (the machine must be restarted), else -1
  function ensureTvcDiskCard(card) {
    if (tvcSlotOf(card) >= 0) return -1;
    let slot = tvcSlotOf(card === SLOT_UPM ? SLOT_VTDOS : SLOT_UPM);
    if (slot < 0) slot = tvcSlots.indexOf(SLOT_EMPTY);
    if (slot < 0) slot = 1;
    tvcSlots = tvcSlots.slice();
    tvcSlots[slot] = card;
    try { localStorage.setItem('ep128web.tvcSlots', JSON.stringify(tvcSlots)); } catch (e) { }
    refreshTvcSlotsUI();
    return slot;
  }

  function tvcSlotOf(card) {
    return tvcSlots.indexOf(card);
  }

  // value of the cassette device redirect ($0B05/$0B0D) that points at the
  // slot of a card, or 0 if the card is not installed
  // device for the LOAD / RUN buttons: the tape if one is loaded, else the
  // card the last loaded program or disk was started from (e.g. VT-DOS after
  // a disk image), else the TVC256k++ card if present, else FILE:
  let tvcLastLoadCard = -1;

  // TVC: the default storage chosen by the user (a card id, or -1: as the
  // machine chooses it, the card in the highest numbered slot). It is set
  // after each boot, when the ROM and the cards have set theirs.
  let tvcDefDev = -1;
  // the TVC256k++ firmware version emulated (24 or 25)
  let card256Fw = 25;
  try { if (localStorage.getItem('ep128web.card256Fw') === '24') card256Fw = 24; } catch (e) { }
  // sets it (v: 24 / 25); a TVC with the card restarts (cold) unless noReset
  function setCard256Fw(v, noReset) {
    v = Number(v) <= 24 ? 24 : 25;
    const changed = v !== card256Fw;
    card256Fw = v;
    try { localStorage.setItem('ep128web.card256Fw', String(v)); } catch (e) { }
    if ($('card256-fw')) $('card256-fw').value = String(v);
    if (api && api.cardFw) api.cardFw(v);
    if (changed && !noReset && ready && machine && machine.type === 1 && tvcSlots.includes(SLOT_CARD256)) {
      reset(true);
      setMessage(F('TVC256k++ firmware 0.{0}: a gép újraindult', v));
    }
    return v;
  }
  // the card's built-in functions take time, as on the real card (or not)
  let card256Timing = true;
  try { card256Timing = localStorage.getItem('ep128web.card256Timing') !== '0'; } catch (e) { }
  function setCard256Timing(on) {
    card256Timing = !!on;
    try { localStorage.setItem('ep128web.card256Timing', on ? '1' : '0'); } catch (e) { }
    if ($('card256-timing')) $('card256-timing').checked = card256Timing;
    if (api && api.cardTiming) api.cardTiming(on ? 1 : 0);
    return card256Timing;
  }
  // a program that does not wait for the end of a card function: one message
  // after a start of the machine
  let card256Early = 0;
  function checkCard256Early() {
    if (!api || !api.cardEarly || !machine || machine.type !== 1) return;
    const n = api.cardEarly(0);
    if (n && !card256Early) {
      setMessage(F('TVC256k++: a program nem várta meg egy kártyafüggvény végét (regiszter: {0}, PC: {1}); valódi kártyán is hibázhat',
                   hex(api.cardEarly(1), 2), hex(api.cardEarly(2), 4)), true);
    }
    card256Early = n;
  }
  // the GameCard's real EPROM: its boot menu and games (Expansions tab)
  const SLOT_GAMECARD = 3;
  let gameCardRom = false;
  try { gameCardRom = localStorage.getItem('ep128web.gameCardRom') === '1'; } catch (e) { }
  function setGameCardRom(on, noReset) {
    on = !!on;
    const changed = on !== gameCardRom;
    gameCardRom = on;
    try { localStorage.setItem('ep128web.gameCardRom', on ? '1' : '0'); } catch (e) { }
    if ($('gamecard-rom')) $('gamecard-rom').checked = on;
    if (api && api.gamecardRom) api.gamecardRom(on ? 1 : 0);
    if (changed && !noReset && ready && machine && machine.type === 1 && tvcSlotOf(SLOT_GAMECARD) >= 0) {
      autoTask = null;
      reset(true);
      setMessage(on ? T('GameCard: valódi ROM, a menüből 1–4 indít egy játékot, ESC: tovább a BASIC-be')
                    : T('GameCard: csak a hangchip és a joystickok'));
    }
    return on;
  }
  // the GameCard's menu waits for a key at a cold start
  const gameCardMenu = () => gameCardRom && machine && machine.type === 1 && tvcSlotOf(SLOT_GAMECARD) >= 0;
  // after a loaded state: the version it brought
  function syncCard256Fw() {
    if (!api || !api.cardFw) return;
    const v = api.cardFw(-1);
    if (v !== card256Fw) setCard256Fw(v, true);
  }
  try { tvcDefDev = Number(localStorage.getItem('ep128web.tvcDefDev') ?? -1); } catch (e) { }
  if (![-1, SLOT_VTDOS, SLOT_FILEIO, SLOT_CARD256, SLOT_NANOSD].includes(tvcDefDev)) tvcDefDev = -1;
  // after a reset: waits until the ROM and the cards have set the redirect
  // ($0B05 in U0 got a new value, a card's, at least 1 s after the reset,
  // and it does not change for 0.1 s), then sets the chosen one (in U0)
  let tvcDefDevWatch = null;            // { start, until, last, since, changed }
  function tvcDefDevRedirect() {
    return tvcDefDev >= 0 ? tvcRedirectFor(tvcDefDev) : 0;
  }
  const u0 = (a) => 0xF8 * 16384 + a;
  // called after a reset (not by an autostart, which sets its own)
  function scheduleTvcDefDev() {
    tvcDefDevWatch = (machine && machine.type === 1 && tvcDefDevRedirect())
      ? { start: emulatedUs, until: emulatedUs + 20e6, last: -1, since: emulatedUs, changed: false } : null;
  }
  // called by the main loop
  function tvcDefDevTick() {
    const w = tvcDefDevWatch;
    if (!w) return;
    if (autoTask || emulatedUs > w.until || machine.type !== 1) { tvcDefDevWatch = null; return; }
    const v = M.HEAPU8[api.dbgMem(u0(2821), 1, 1)];
    if (v !== w.last) {
      if (w.last >= 0) w.changed = true;
      w.last = v;
      w.since = emulatedUs;
      return;
    }
    if (w.changed && (v & 0x80) && emulatedUs - w.start >= 1e6 && emulatedUs - w.since >= 100000) {
      tvcDefDevWatch = null;
      const r = tvcDefDevRedirect();
      if (v !== r) { api.dbgPoke(u0(2821), r, 1); api.dbgPoke(u0(2829), r, 1); }
    }
  }

  function defaultTvcLoadRedirect() {
    if (tapeName) return 5;
    if (tvcDefDevRedirect()) return tvcDefDevRedirect();
    if (tvcLastLoadCard >= 0 && tvcSlotOf(tvcLastLoadCard) >= 0) return tvcRedirectFor(tvcLastLoadCard);
    if (tvcSlotOf(SLOT_CARD256) >= 0) return tvcRedirectFor(SLOT_CARD256);
    return nanoSdPreferred() ? tvcRedirectFor(SLOT_NANOSD) : tvcRedirectFor(SLOT_FILEIO);
  }
  // programs go through the NanoSD card (when there is no TVC256k++): it is
  // in a slot, and FILE: is not chosen as the default storage
  function nanoSdPreferred() {
    return tvcSlotOf(SLOT_NANOSD) >= 0 && tvcSlotOf(SLOT_CARD256) < 0 && tvcDefDev !== SLOT_FILEIO;
  }

  function tvcRedirectFor(card) {
    const slot = tvcSlotOf(card);
    return slot >= 0 ? (0x80 | slot) : 0;
  }

  function setTvcRedirect(value) {
    if (machine.type !== 1 || !value) return;
    writeMemory(2821, value);
    writeMemory(2829, value);
  }

  // --- 2dfx graphics card (Enterprise and TVC, ports F8h/F9h) ---
  // Enterprise: the checkbox under the cartridge (fxOn); TVC: a card in one
  // of the expansion ports (SLOT_2DFX), with a SID on ports FCh/FDh
  let fxOn = false;
  try { fxOn = localStorage.getItem('ep128web.2dfx') === '1'; } catch (e) { }
  // the 2dfx used to be one switch for both machines: a TVC user's card goes
  // into a free port once
  try {
    if (fxOn && !localStorage.getItem('ep128web.2dfxSlot')) {
      if (!tvcSlots.includes(SLOT_2DFX) && !tvcSlots.includes(SLOT_CARD256) &&
          tvcSlots.includes(SLOT_EMPTY)) {
        tvcSlots = tvcSlots.slice();
        tvcSlots[tvcSlots.indexOf(SLOT_EMPTY)] = SLOT_2DFX;
        localStorage.setItem('ep128web.tvcSlots', JSON.stringify(tvcSlots));
      }
    }
    localStorage.setItem('ep128web.2dfxSlot', '1');
  } catch (e) { }

  // the card is in the running machine
  function fxActive() {
    if (machine && machine.type === 1) return tvcSlotOf(SLOT_2DFX) >= 0;
    return fxOn;
  }
  // a TVC card into a free port (else port 3) if it is not in one; the 2dfx
  // and the TVC256k++ take each other's place (never together: on a real
  // TVC the two cards can destroy the machine); returns true if the ports
  // changed (the machine must be restarted)
  function putTvcCard(card) {
    if (tvcSlotOf(card) >= 0) return false;
    const other = card === SLOT_2DFX ? SLOT_CARD256 : (card === SLOT_CARD256 ? SLOT_2DFX : -1);
    let slot = other >= 0 ? tvcSlotOf(other) : -1;
    if (slot < 0) slot = tvcSlots.indexOf(SLOT_EMPTY);
    if (slot < 0) slot = 3;
    tvcSlots = tvcSlots.slice();
    tvcSlots[slot] = card;
    try { localStorage.setItem('ep128web.tvcSlots', JSON.stringify(tvcSlots)); } catch (e) { }
    refreshTvcSlotsUI();
    return true;
  }
  // the 2dfx wanted on a machine (a link, a saved state, ep.machine): on the
  // TVC it goes into a port (it is not taken out: the ports tell that);
  // returns true if the TVC ports changed
  function setFxFor(m, on) {
    // (not in place of a TVC256k++: the two cannot be in the machine together)
    if (m && m.type === 1) return on && tvcSlotOf(SLOT_CARD256) < 0 ? putTvcCard(SLOT_2DFX) : false;
    fxOn = !!on;
    try { localStorage.setItem('ep128web.2dfx', fxOn ? '1' : '0'); } catch (e) { }
    return false;
  }
  // the SID of the 2dfx card on the TVC: 0 = MOS 6581, 1 = MOS 8580
  let fxSidModel = 0;
  try { fxSidModel = localStorage.getItem('ep128web.2dfxSid') === '8580' ? 1 : 0; } catch (e) { }
  function setFxSidModel(v) {
    fxSidModel = (v === 1 || v === '1' || String(v) === '8580') ? 1 : 0;
    try { localStorage.setItem('ep128web.2dfxSid', fxSidModel ? '8580' : '6581'); } catch (e) { }
    if ($('fx-sid')) $('fx-sid').value = String(fxSidModel);
    if (api && api.set2dfxSid) api.set2dfxSid(fxSidModel);
    return fxSidModel ? 8580 : 6581;
  }
  function apply2dfx() {
    if (api && api.set2dfx) api.set2dfx(fxActive() ? 1 : 0);
    if (api && api.set2dfxSid) api.set2dfxSid(fxSidModel);
    const cb = $('fx-on');
    if (cb) cb.checked = fxOn;
  }
  function setup2dfx() {
    const cb = $('fx-on');
    if (!cb) return;
    cb.onchange = () => {
      fxOn = cb.checked;
      try { localStorage.setItem('ep128web.2dfx', fxOn ? '1' : '0'); } catch (e) { }
      apply2dfx();
      setMessage(fxOn ? T('2dfx kártya bekapcsolva (F8h/F9h)') : T('2dfx kártya kikapcsolva'));
      canvas.focus({ preventScroll: true });
    };
    const sid = $('fx-sid');
    if (sid) {
      sid.value = String(fxSidModel);
      sid.onchange = () => { setFxSidModel(sid.value); canvas.focus({ preventScroll: true }); };
    }
    apply2dfx();
  }

  function applyTvcSlots() {
    if (api && api.setTvcSlot) tvcSlots.forEach((card, slot) => {
      const c = TVC_CARDS.find((x) => x.id === card);
      api.setTvcSlot(slot, c && c.hw !== undefined ? c.hw : card);
    });
    applyTvcUsb();
    applySd();
    apply2dfx();
    if (tvcSlotOf(SLOT_CARD256) >= 0) fetchDefaultCardFlash();
  }

  // The TVC256k++ flash drive: unless the user loaded an image, the one
  // published in the card's repository (GPL-3.0, with the TVC programs on it)
  // is downloaded from there once, like a real card shipping with it
  const CARD_FLASH_URL = 'https://raw.githubusercontent.com/dikdom/tvc256kplusplus/main/binaries/flash-root-1.3-bin.zip';
  let cardFlashLoaded = false, cardFlashFetching = false;

  async function fetchDefaultCardFlash() {
    if (cardFlashLoaded || cardFlashFetching) return;
    cardFlashFetching = true;
    try {
      const r = await fetch(CARD_FLASH_URL);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const f = (await unzip(new Uint8Array(await r.arrayBuffer())))
        .find((e) => fileKind(e) === 'cardflash');
      if (!f) throw new Error(T('nincs benne flash-kép'));
      if (!cardFlashLoaded) loadCardFlash(f);
    } catch (e) {
      console.warn(e);
      setMessage(T('A TVC256k++ flash drive képe nem tölthető le (') + T(T(String(e.message || e))) + T('); ráhúzhatod a flash-root-*-bin.zip fájlt'), true);
    }
    cardFlashFetching = false;
  }

  // --------------------------------------------------------------------------
  // USB pendrive of the TVC256k++ card: a FAT volume in the emulator; the
  // page shows and edits its files, and keeps them in IndexedDB (key
  // 'usbfiles': [{p: path, b: bytes} or {p: path, d: 1}])

  let usbOn = false, usbSize = 128, usbPlugged = false, usbCwd = '';
  let usbSaved = null;            // the stored files, read at start-up
  let usbSavedWrites = -1;        // sector write count at the last save
  try {
    usbOn = localStorage.getItem('ep128web.usbOn') === '1';
    usbSize = Number(localStorage.getItem('ep128web.usbSize')) || 128;
  } catch (e) { }

  function applyTvcUsb() {
    if (!api || !api.cardUsb) return;
    if (usbOn && !usbPlugged) {
      usbPlugged = (api.cardUsb(usbSize) === 0);
      if (usbPlugged && usbSaved) restoreUsb(usbSaved);
      usbSavedWrites = api.usbInfo(2);
    }
    else if (!usbOn && usbPlugged) { api.cardUsb(0); usbPlugged = false; }
    renderUsb();
    updateMouseButton();
  }

  // pendrive / SD lists: directories, then the .cas programs, then the rest,
  // each by name
  const isCasName = (n) => extOf(n) === 'cas';
  function casFirst(a, b) {
    return (b.d - a.d) || (isCasName(b.n) - isCasName(a.n)) || a.n.localeCompare(b.n);
  }
  // the order files are written to a card: the .cas programs first, so that
  // they come first in the TVC's directory listing too
  const casFirstNames = (names) => names.slice().sort((a, b) => isCasName(b) - isCasName(a));

  // the number of files on a card, in every directory (list: api.usbList /
  // api.sdList; only the directory entries are read)
  function countFiles(list, dir) {
    let n = 0;
    for (const e of JSON.parse(list(dir) || 'null') || []) n += e.d ? countFiles(list, usbJoin(dir, e.n)) : 1;
    return n;
  }

  function usbJoin(dir, name) { return dir ? dir + '/' + name : name; }

  // every file and directory of the pendrive, depth first
  function usbWalk(dir, out) {
    const list = JSON.parse(api.usbList(dir) || 'null') || [];
    for (const e of list) {
      const p = usbJoin(dir, e.n);
      if (e.d) { out.push({ p, d: 1 }); usbWalk(p, out); }
      else if (api.usbGet(p, '/tmp/usbfile') === 0) out.push({ p, b: M.FS.readFile('/tmp/usbfile') });
    }
    return out;
  }

  function saveUsb() {
    if (!usbPlugged) return;
    try { M.FS.mkdir('/tmp'); } catch (e) { }
    usbSaved = usbWalk('', []);
    usbSavedWrites = api.usbInfo(2);
    return db.put('usbfiles', usbSaved);
  }

  function restoreUsb(entries) {
    const failed = [];
    for (const e of entries) {
      if (e.d) api.usbMkdir(e.p);
      else if (!usbPutBytes(e.p, e.b)) failed.push(e.p);
    }
    if (failed.length) warnFull(false, failed);
  }

  // formats the pendrive to a new size; its files are put back
  function resizeUsb(size) {
    if (usbPlugged) {
      saveUsb();
      api.cardUsb(0);
      usbPlugged = false;
    }
    usbSize = size;
    try { localStorage.setItem('ep128web.usbSize', String(usbSize)); } catch (e) { }
    if ($('usb-size')) $('usb-size').value = String(size);
    applyTvcUsb();
  }

  function usbPutBytes(path, bytes) {
    try { M.FS.mkdir('/tmp'); } catch (e) { }
    M.FS.writeFile('/tmp/usbput', bytes);
    const ok = api.usbPut(path, '/tmp/usbput') === 0;
    M.FS.unlink('/tmp/usbput');
    return ok;
  }

  // adds files to the current directory; entries: {path (relative), bytes}
  async function addUsbFiles(fileList, useRelativePath) {
    if (!usbPlugged) { setMessage(T('Előbb dugd be a pendrive-ot (Bedugva)'), true); return; }
    const entries = [];
    for (const file of Array.from(fileList)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const rel = (useRelativePath && file.webkitRelativePath) || file.name;
      if (extOf(file.name) === 'zip') {
        for (const z of await unzip(bytes)) entries.push({ path: z.path || z.name, bytes: z.bytes });
      } else {
        entries.push({ path: rel, bytes });
      }
    }
    const failed = entries.filter((e) => !usbPutBytes(usbJoin(usbCwd, e.path), e.bytes)).map((e) => e.path);
    if (failed.length)
      warnFull(false, failed);
    else
      setMessage(entries.length + T(' fájl a pendrive-ra került'));
    saveUsb();
    renderUsb();
  }

  function fmtSize(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(1) + ' kB';
    return n + ' B';
  }

  function renderUsb() {
    const grp = $('usb-group');
    if (!grp) return;
    grp.hidden = !(machine && machine.type === 1);
    $('usb-on').checked = usbOn;
    $('usb-size').value = String(usbSize);
    const list = $('usb-list'), path = $('usb-path');
    list.textContent = '';
    path.textContent = '';
    $('usb-note').textContent = (usbOn && tvcSlotOf(SLOT_CARD256) < 0)
      ? T('A TVC256k++ kártya nincs egyik portban sem (Bővítőportok).') : '';
    if (!usbPlugged) {
      $('usb-space').textContent = T('nincs bedugva');
      return;
    }
    const total = api.usbInfo(0), free = api.usbInfo(1);
    $('usb-space').textContent = T('szabad: ') + fmtSize(free * 1024) + ' / ' + fmtSize(total * 1024) +
      ' · ' + F('{0} fájl', countFiles(api.usbList, ''));
    // path: clickable parts
    const parts = usbCwd ? usbCwd.split('/') : [];
    const link = (text, to) => {
      const a = document.createElement('a');
      a.textContent = text;
      a.onclick = () => { usbCwd = to; renderUsb(); };
      path.appendChild(a);
    };
    link('USB:/', '');
    parts.forEach((p, i) => { link(p + '/', parts.slice(0, i + 1).join('/')); });
    let entries = JSON.parse(api.usbList(usbCwd) || 'null');
    if (!entries) { usbCwd = ''; entries = JSON.parse(api.usbList('') || '[]'); }
    entries.sort(casFirst);
    const row = (name, cls, size, onOpen, actions) => {
      const li = document.createElement('li');
      const n = document.createElement('span');
      n.className = 'n' + (cls ? ' ' + cls : '');
      n.textContent = name;
      if (onOpen) n.onclick = onOpen;
      li.appendChild(n);
      const s = document.createElement('span');
      s.className = 's';
      s.textContent = size;
      li.appendChild(s);
      for (const [label, title, fn] of actions) {
        const b = document.createElement('button');
        b.textContent = label;
        b.title = title;
        b.onclick = fn;
        li.appendChild(b);
      }
      list.appendChild(li);
    };
    if (usbCwd) row('..', 'dir', '', () => { usbCwd = parts.slice(0, -1).join('/'); renderUsb(); }, []);
    for (const e of entries) {
      const p = usbJoin(usbCwd, e.n);
      const del = ['✕', T('Törlés'), () => {
        if (!confirm(T('Törlöd: ') + p + (e.d ? T(' (a mappa teljes tartalmával)') : '') + '?')) return;
        api.usbDelete(p);
        saveUsb();
        renderUsb();
      }];
      if (e.d) {
        row(e.n + '/', 'dir', '', () => { usbCwd = p; renderUsb(); }, [del]);
      } else {
        const runnable = extOf(e.n) === 'cas';
        const run = () => runFromUsb(usbCwd, e.n);
        row(e.n, runnable ? 'run' : '', fmtSize(e.s), runnable ? run : null, [
          ...(runnable ? [['▶', T('Indítás a pendrive-ról (a kártyán keresztül)'), run]] : []),
          ['⬇', T('Letöltés'), () => {
          try { M.FS.mkdir('/tmp'); } catch (err) { }
          if (api.usbGet(p, '/tmp/usbfile') === 0) download(M.FS.readFile('/tmp/usbfile'), e.n);
        }], del]);
      }
    }
    if (!entries.length) row(T('(üres)'), '', '', null, []);
  }

  // starts a .cas program of the pendrive: the machine restarts, then the
  // card loads it from its directory (as LOAD after CD on the card)
  function runFromUsb(dir, name) {
    if (!machine || machine.type !== 1) return;
    if (tvcSlotOf(SLOT_CARD256) < 0) {
      setMessage(T('A pendrive-ról indításhoz tedd a TVC256k++ kártyát egy portba (Bővítőportok)'), true);
      return;
    }
    let base = name.replace(/\.cas$/i, '');
    if (!isTypable(base, 1)) {
      // a copy with a name that can be typed, next to the original
      const simple = sanitizeName(base).replace(/\./g, '-') || 'program';
      if (api.usbGet(usbJoin(dir, name), '/tmp/usbfile') !== 0 ||
          !usbPutBytes(usbJoin(dir, simple + '.cas'), M.FS.readFile('/tmp/usbfile'))) {
        setMessage(T('Nem sikerült elindítani: ') + name, true);
        return;
      }
      base = simple;
      saveUsb();
      renderUsb();
    }
    if (tapeName) {
      api.setTape('');
      tapeName = '';
      $('tape-name').textContent = T('nincs kazetta');
    }
    startAutostart('load "' + base + '"\n', null, false, tvcRedirectFor(SLOT_CARD256), () => {
      api.cardSelectDrive(0);
      api.usbChdir(dir);
    });
    canvas.focus({ preventScroll: true });
  }

  // deletes everything from the pendrive (it is formatted again)
  function clearUsb() {
    if (!usbPlugged) return;
    if (!confirm(T('Törlöd a pendrive teljes tartalmát?'))) return;
    api.cardUsb(0);
    usbPlugged = false;
    usbSaved = [];
    db.put('usbfiles', usbSaved);
    usbCwd = '';
    applyTvcUsb();
    saveUsb();
    setMessage(T('A pendrive üres'));
  }

  function setupUsbUI() {
    if (!$('usb-group')) return;
    $('usb-on').onchange = () => {
      usbOn = $('usb-on').checked;
      try { localStorage.setItem('ep128web.usbOn', usbOn ? '1' : '0'); } catch (e) { }
      if (!usbOn && usbPlugged) saveUsb();
      applyTvcUsb();
      setMessage(usbOn ? T('Pendrive bedugva') : T('Pendrive kihúzva (a tartalma megmarad)'));
    };
    $('usb-size').onchange = () => {
      const size = Number($('usb-size').value);
      if (usbPlugged) {
        saveUsb();
        if (!confirm(F('A pendrive újraformázódik {0} MB-ra, a fájlok visszakerülnek rá. Mehet?', size))) {
          $('usb-size').value = String(usbSize);
          return;
        }
        api.cardUsb(0);
        usbPlugged = false;
      }
      resizeUsb(size);
    };
    $('usb-add').onclick = () => $('usb-file').click();
    $('usb-clear').onclick = clearUsb;
    $('usb-add-dir').onclick = () => $('usb-folder').click();
    $('usb-file').onchange = (e) => { addUsbFiles(e.target.files, false); e.target.value = ''; };
    $('usb-folder').onchange = (e) => { addUsbFiles(e.target.files, true); e.target.value = ''; };
    $('usb-mkdir').onclick = () => {
      if (!usbPlugged) return;
      const name = prompt(T('Az új mappa neve:'));
      if (!name) return;
      if (api.usbMkdir(usbJoin(usbCwd, name.replace(/[\\/]/g, '_'))) !== 0) setMessage(T('Nem sikerült a mappát létrehozni'), true);
      saveUsb();
      renderUsb();
    };
    const box = $('usb-group');
    box.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); $('usb-browser').classList.add('drag'); });
    box.addEventListener('dragleave', () => $('usb-browser').classList.remove('drag'));
    box.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      $('usb-browser').classList.remove('drag');
      if (e.dataTransfer && e.dataTransfer.files.length) addUsbFiles(e.dataTransfer.files, false);
    });
    // what TVC programs write to the pendrive is saved too
    setInterval(() => {
      if (usbPlugged && ready && api.usbInfo(2) !== usbSavedWrites) {
        saveUsb();
        if (!$('usb-group').hidden) renderUsb();
      }
    }, 5000);
  }

  // --------------------------------------------------------------------------
  // SD card of the TVC-NanoSD card: a FAT volume in the emulator, like the
  // pendrive (IndexedDB key 'sdfiles'). The card's Nano sees the 8.3 names.

  let sdOn = true, sdSize = 32, sdIn = false, sdCwd = '';
  let sdSaved = null, sdSavedWrites = -1;
  let nanoParams = '';            // the Nano's EEPROM settings, as stored
  try {
    sdOn = localStorage.getItem('ep128web.sdOn') !== '0';
    sdSize = Number(localStorage.getItem('ep128web.sdSize')) || 32;
  } catch (e) { }

  function applySd() {
    if (!api || !api.sdInsert) return;
    if (sdOn && !sdIn) {
      sdIn = (api.sdInsert(sdSize) === 0);
      if (sdIn && sdSaved) restoreSd(sdSaved);
      sdSavedWrites = api.sdInfo(2);
    } else if (!sdOn && sdIn) { api.sdInsert(0); sdIn = false; }
    renderSd();
  }

  // the Nano's settings (0: menu at boot, 1: sort order): restored at the
  // start (default: no menu, so that LOAD typed by the page reaches BASIC),
  // stored when the card's menu changes them
  function loadNanoParams() {
    if (!api || !api.nanosdParam) return;
    let v = [0, 0];
    try { const s = JSON.parse(localStorage.getItem('ep128web.nanosdParams')); if (Array.isArray(s)) v = s; } catch (e) { }
    api.nanosdParam(0, v[0] & 255);
    api.nanosdParam(1, v[1] & 255);
    nanoParams = JSON.stringify([api.nanosdParam(0, -1), api.nanosdParam(1, -1)]);
  }
  function saveNanoParams() {
    if (!api || !api.nanosdParam) return;
    const s = JSON.stringify([api.nanosdParam(0, -1), api.nanosdParam(1, -1)]);
    if (s === nanoParams) return;
    nanoParams = s;
    try { localStorage.setItem('ep128web.nanosdParams', s); } catch (e) { }
  }

  function sdWalk(dir, out) {
    const list = JSON.parse(api.sdList(dir) || 'null') || [];
    for (const e of list) {
      const p = usbJoin(dir, e.n);
      if (e.d) { out.push({ p, d: 1 }); sdWalk(p, out); }
      else if (api.sdGet(p, '/tmp/sdfile') === 0) out.push({ p, b: M.FS.readFile('/tmp/sdfile') });
    }
    return out;
  }

  function saveSd() {
    if (!sdIn) return;
    try { M.FS.mkdir('/tmp'); } catch (e) { }
    sdSaved = sdWalk('', []);
    sdSavedWrites = api.sdInfo(2);
    return db.put('sdfiles', sdSaved);
  }

  function restoreSd(entries) {
    const failed = [];
    for (const e of entries) {
      if (e.d) api.sdMkdir(e.p);
      else if (!sdPutBytes(e.p, e.b)) failed.push(e.p);
    }
    if (failed.length) warnFull(true, failed);
  }

  // formats the SD card to a new size; its files are put back
  function resizeSd(size) {
    if (sdIn) {
      saveSd();
      api.sdInsert(0);
      sdIn = false;
    }
    sdSize = size;
    try { localStorage.setItem('ep128web.sdSize', String(sdSize)); } catch (e) { }
    if ($('sd-size')) $('sd-size').value = String(size);
    applySd();
  }

  function sdPutBytes(path, bytes) {
    try { M.FS.mkdir('/tmp'); } catch (e) { }
    M.FS.writeFile('/tmp/sdput', bytes);
    const ok = api.sdPut(path, '/tmp/sdput') === 0;
    M.FS.unlink('/tmp/sdput');
    return ok;
  }

  // inserts the card if needed (for files dropped on the screen)
  function ensureSd() {
    if (!sdIn) {
      sdOn = true;
      try { localStorage.setItem('ep128web.sdOn', '1'); } catch (e) { }
      applySd();
    }
    return sdIn;
  }

  async function addSdFiles(fileList, useRelativePath) {
    if (!sdIn) { setMessage(T('Előbb tedd be az SD kártyát (Behelyezve)'), true); return; }
    const entries = [];
    for (const file of Array.from(fileList)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const rel = (useRelativePath && file.webkitRelativePath) || file.name;
      if (extOf(file.name) === 'zip') {
        for (const z of await unzip(bytes)) entries.push({ path: z.path || z.name, bytes: z.bytes });
      } else {
        entries.push({ path: rel, bytes });
      }
    }
    const failed = entries.filter((e) => !sdPutBytes(usbJoin(sdCwd, e.path), e.bytes)).map((e) => e.path);
    if (failed.length)
      warnFull(true, failed);
    else
      setMessage(entries.length + T(' fájl az SD kártyára került'));
    saveSd();
    renderSd();
  }

  function renderSd() {
    const grp = $('sd-group');
    if (!grp) return;
    grp.hidden = !(machine && machine.type === 1);
    $('sd-on').checked = sdOn;
    $('sd-size').value = String(sdSize);
    const list = $('sd-list'), path = $('sd-path');
    list.textContent = '';
    path.textContent = '';
    $('sd-note').textContent = (sdOn && tvcSlotOf(SLOT_NANOSD) < 0)
      ? T('A NanoSD kártya nincs egyik portban sem (Bővítőportok).') : '';
    if (!sdIn) {
      $('sd-space').textContent = T('nincs behelyezve');
      return;
    }
    const total = api.sdInfo(0), free = api.sdInfo(1);
    $('sd-space').textContent = T('szabad: ') + fmtSize(free * 1024) + ' / ' + fmtSize(total * 1024) +
      ' · ' + F('{0} fájl', countFiles(api.sdList, ''));
    const parts = sdCwd ? sdCwd.split('/') : [];
    const link = (text, to) => {
      const a = document.createElement('a');
      a.textContent = text;
      a.onclick = () => { sdCwd = to; renderSd(); };
      path.appendChild(a);
    };
    link('SD:/', '');
    parts.forEach((p, i) => { link(p + '/', parts.slice(0, i + 1).join('/')); });
    let entries = JSON.parse(api.sdList(sdCwd) || 'null');
    if (!entries) { sdCwd = ''; entries = JSON.parse(api.sdList('') || '[]'); }
    entries.sort(casFirst);
    const row = (name, title, cls, size, onOpen, actions) => {
      const li = document.createElement('li');
      const n = document.createElement('span');
      n.className = 'n' + (cls ? ' ' + cls : '');
      n.textContent = name;
      if (title) n.title = title;
      if (onOpen) n.onclick = onOpen;
      li.appendChild(n);
      const s = document.createElement('span');
      s.className = 's';
      s.textContent = size;
      li.appendChild(s);
      for (const [label, t, fn] of actions) {
        const b = document.createElement('button');
        b.textContent = label;
        b.title = t;
        b.onclick = fn;
        li.appendChild(b);
      }
      list.appendChild(li);
    };
    if (sdCwd) row('..', '', 'dir', '', () => { sdCwd = parts.slice(0, -1).join('/'); renderSd(); }, []);
    for (const e of entries) {
      const p = usbJoin(sdCwd, e.n);
      // the long name with the 8.3 name the TVC sees
      const shown = e.a && e.a.toUpperCase() !== e.n.toUpperCase() ? e.n + '  (' + e.a + ')' : e.n;
      const title = T('A TVC-n: ') + (e.a || e.n);
      const del = ['✕', T('Törlés'), () => {
        if (!confirm(T('Törlöd: ') + p + (e.d ? T(' (a mappa teljes tartalmával)') : '') + '?')) return;
        api.sdDelete(p);
        saveSd();
        renderSd();
      }];
      if (e.d) {
        row(shown + '/', title, 'dir', '', () => { sdCwd = p; renderSd(); }, [del]);
      } else {
        const runnable = extOf(e.n) === 'cas';
        const run = () => runFromSd(sdCwd, e.a || e.n);
        row(shown, title, runnable ? 'run' : '', fmtSize(e.s), runnable ? run : null, [
          ...(runnable ? [['▶', T('Indítás az SD kártyáról (a NanoSD kártyán keresztül)'), run]] : []),
          ['⬇', T('Letöltés'), () => {
            try { M.FS.mkdir('/tmp'); } catch (err) { }
            if (api.sdGet(p, '/tmp/sdfile') === 0) download(M.FS.readFile('/tmp/sdfile'), e.n);
          }], del]);
      }
    }
    if (!entries.length) row(T('(üres)'), '', '', '', null, []);
  }

  // starts a .cas program of the SD card: LOAD through the NanoSD card from
  // that directory (name: the 8.3 name the TVC sees)
  function runFromSd(dir, name) {
    if (!machine || machine.type !== 1) return;
    if (tvcSlotOf(SLOT_NANOSD) < 0) {
      setMessage(T('Az SD kártyáról indításhoz tedd a NanoSD kártyát egy portba (Bővítőportok)'), true);
      return;
    }
    const base = name.replace(/\.cas$/i, '');
    if (tapeName) {
      api.setTape('');
      tapeName = '';
      $('tape-name').textContent = T('nincs kazetta');
    }
    startAutostart('load "' + base + '"\n', null, false, tvcRedirectFor(SLOT_NANOSD), () => api.sdChdir(dir));
    canvas.focus({ preventScroll: true });
  }

  // TVC with the NanoSD card (and no TVC256k++): the program and the files
  // dropped with it go to the root of the SD card, LOAD runs through the card
  function startProgramOnNanoSd(name) {
    let base = name.replace(/\.cas$/i, '');
    const retry = () => startProgramOnNanoSd(name);
    setRetry(true, null);
    const files = lastStoredFiles.includes(name) ? casFirstNames(lastStoredFiles) : [name];
    if (!ensureSd()) { setMessage(T('Az SD kártya nem tehető be'), true); return; }
    if (!/^[A-Za-z0-9_\-]{1,8}$/.test(base)) {
      // the Nano knows 8.3 names only: a copy with one
      base = (sanitizeName(base).replace(/[^A-Za-z0-9_\-]/g, '') || 'program').slice(0, 8);
      files.unshift(base + '.cas');
      M.FS.writeFile('/files/' + base + '.cas', M.FS.readFile('/files/' + name));
      listFiles();
    }
    const failed = files.filter((f) => !sdPutBytes(f, M.FS.readFile('/files/' + f)));
    saveSd();
    renderSd();
    if (failed.includes(name) || failed.includes(base + '.cas')) {
      warnFull(true, failed, retry);
      return;
    }
    if (failed.length) {
      warnFull(true, failed, retry);
      startAutostart('load "' + base + '"\n', () => setMessage(fullWarning(true, failed), true), false,
                     tvcRedirectFor(SLOT_NANOSD), () => api.sdChdir(''));
      return;
    }
    startAutostart('load "' + base + '"\n', null, false, tvcRedirectFor(SLOT_NANOSD), () => api.sdChdir(''));
  }

  // data files onto the SD card's root
  function putFilesOnSd(names) {
    if (!ensureSd()) { setMessage(T('Az SD kártya nem tehető be'), true); return; }
    const failed = names.filter((f) => !sdPutBytes(f, M.FS.readFile('/files/' + f)));
    saveSd();
    renderSd();
    if (failed.length) warnFull(true, failed, () => putFilesOnSd(names));
    else setMessage(T('Az SD kártyára került: ') + names.join(', '));
  }

  function clearSd() {
    if (!sdIn) return;
    if (!confirm(T('Törlöd az SD kártya teljes tartalmát?'))) return;
    api.sdInsert(0);
    sdIn = false;
    sdSaved = [];
    db.put('sdfiles', sdSaved);
    sdCwd = '';
    applySd();
    saveSd();
    setMessage(T('Az SD kártya üres'));
  }

  function setupSdUI() {
    if (!$('sd-group')) return;
    $('sd-on').onchange = () => {
      sdOn = $('sd-on').checked;
      try { localStorage.setItem('ep128web.sdOn', sdOn ? '1' : '0'); } catch (e) { }
      if (!sdOn && sdIn) saveSd();
      applySd();
      setMessage(sdOn ? T('SD kártya behelyezve') : T('SD kártya kivéve (a tartalma megmarad)'));
    };
    $('sd-size').onchange = () => {
      const size = Number($('sd-size').value);
      if (sdIn) {
        saveSd();
        if (!confirm(F('Az SD kártya újraformázódik {0} MB-ra, a fájlok visszakerülnek rá. Mehet?', size))) {
          $('sd-size').value = String(sdSize);
          return;
        }
        api.sdInsert(0);
        sdIn = false;
      }
      resizeSd(size);
    };
    $('sd-add').onclick = () => $('sd-file').click();
    $('sd-clear').onclick = clearSd;
    $('sd-add-dir').onclick = () => $('sd-folder').click();
    $('sd-file').onchange = (e) => { addSdFiles(e.target.files, false); e.target.value = ''; };
    $('sd-folder').onchange = (e) => { addSdFiles(e.target.files, true); e.target.value = ''; };
    $('sd-mkdir').onclick = () => {
      if (!sdIn) return;
      const name = prompt(T('Az új mappa neve:'));
      if (!name) return;
      if (api.sdMkdir(usbJoin(sdCwd, name.replace(/[\\/]/g, '_'))) !== 0) setMessage(T('Nem sikerült a mappát létrehozni'), true);
      saveSd();
      renderSd();
    };
    const box = $('sd-group');
    box.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); $('sd-browser').classList.add('drag'); });
    box.addEventListener('dragleave', () => $('sd-browser').classList.remove('drag'));
    box.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      $('sd-browser').classList.remove('drag');
      if (e.dataTransfer && e.dataTransfer.files.length) addSdFiles(e.dataTransfer.files, false);
    });
    // what TVC programs write to the SD card (and the card's settings) is saved too
    setInterval(() => {
      if (!ready || !api || !api.sdInfo) return;
      saveNanoParams();
      if (sdIn && api.sdInfo(2) !== sdSavedWrites) {
        saveSd();
        if (!$('sd-group').hidden) renderSd();
      }
    }, 5000);
  }

  // The status line. A message goes when the next one comes. Otherwise a
  // normal message stays 5 s, an error 1 minute: an error is not cleared
  // by setMessage('') (e.g. the end of an autostart) before that.
  const MSG_TIME = 5000, ERROR_TIME = 60000;
  let errorUntil = 0;
  function setMessage(text, isError) {
    if (!text && Date.now() < errorUntil) return;
    clearTimeout(setMessage.t);
    statusMsg.textContent = text || '';
    statusMsg.style.color = isError ? '' : 'var(--muted)';
    errorUntil = text && isError ? Date.now() + ERROR_TIME : 0;
    if (text) {
      setMessage.t = setTimeout(() => {
        statusMsg.textContent = '';
        errorUntil = 0;
      }, isError ? ERROR_TIME : MSG_TIME);
    }
  }

  function lastError() {
    return M.UTF8ToString(api.lastError());
  }

  function check(result, what) {
    if (result < 0) {
      const msg = what + ': ' + lastError();
      setMessage(msg, true);
      throw new Error(msg);
    }
    return result;
  }

  function writeMemory(addr, val) {
    if (api && api.writeMemory) api.writeMemory(addr, val);
  }

  // --------------------------------------------------------------------------
  // IndexedDB storage for ROM images

  const db = (() => {
    let dbp = null;
    function open() {
      if (!dbp) {
        dbp = new Promise((resolve, reject) => {
          const r = indexedDB.open('ep128web', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('files');
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
      }
      return dbp;
    }
    async function tx(mode, fn) {
      const d = await open();
      return new Promise((resolve, reject) => {
        const t = d.transaction('files', mode);
        const req = fn(t.objectStore('files'));
        t.oncomplete = () => resolve(req && req.result);
        t.onerror = () => reject(t.error);
      });
    }
    let frozen = false;
    return {
      put: (key, value) => frozen ? Promise.resolve() : tx('readwrite', (s) => s.put(value, key)).catch(() => {}),
      del: (key) => frozen ? Promise.resolve() : tx('readwrite', (s) => s.delete(key)).catch(() => {}),
      // no more writes: the page is about to reload after an import
      freeze: () => { frozen = true; },
      getAll: async () => {
        try {
          const d = await open();
          return await new Promise((resolve, reject) => {
            const out = [];
            const t = d.transaction('files', 'readonly');
            const req = t.objectStore('files').openCursor();
            req.onsuccess = () => {
              const c = req.result;
              if (c) { out.push([c.key, c.value]); c.continue(); }
              else resolve(out);
            };
            req.onerror = () => reject(req.error);
          });
        } catch (e) {
          return [];
        }
      }
    };
  })();

  // --------------------------------------------------------------------------
  // ROMs

  function fileExists(path) {
    try { M.FS.stat(path); return true; } catch (e) { return false; }
  }

  function installROMPackage(bytes) {
    M.FS.writeFile('/tmp/roms.bin', bytes);
    const n = api.unpackRoms('/tmp/roms.bin', '/roms');
    M.FS.unlink('/tmp/roms.bin');
    return n;
  }

  // the "Missing ROMs" window: why the automatic download did not work
  function showRomDownloadFail(fails) {
    const el = $('rom-dl-fail');
    if (!el) return;
    el.textContent = T('Az automatikus letöltés nem sikerült') + ' (' + fails.join('; ') + '). ' +
      T('Lehet, hogy nincs internetkapcsolat, vagy a böngésző nem engedi (egyes beépített böngészők, pl. a Facebook alkalmazásé, nem fogadják el a letöltő szerver tanúsítványát). Próbáld meg egy teljes böngészőben (Chrome, Firefox, Safari) megnyitni az oldalt, vagy töltsd le a csomagot az alábbi linkek egyikéről, és add meg itt.');
    el.hidden = false;
  }

  function machineROMs(m) {
    let roms = m.roms;
    if (m.type === 1) {
      for (const card of TVC_CARDS) {
        if (card.rom && tvcSlots.includes(card.id))
          roms = roms.concat([[card.rom, [card.seg]]]);
      }
    }
    if (m.type === 1 && !m.cart && cartridgeName && fileExists('/roms/' + cartridgeName))
      roms = roms.concat([[cartridgeName, [0x01]]]);
    return roms;
  }

  function missingROMs(m) {
    return machineROMs(m).map((r) => r[0]).filter((f) => !fileExists('/roms/' + f));
  }

  let machineType = 0;

  function updateLoadButton() {
    const b = $('btn-load');
    if (b) b.hidden = !(machine && machine.type === 1);
  }

  function updateCatalogVisibility() {
    const cat = $('catalog');
    if (cat) cat.hidden = !(machine && machine.type === 1);
  }

  function updateCartridgeUI() {
    const grp = $('cart-group');
    const nameEl = $('cart-name');
    if (grp) grp.hidden = !(machine && machine.type === 1);
    // the machines with a system cartridge show it, else the loaded .crt
    const sys = machine && machine.cart && machine.roms.find((r) => r[1][0] === 0x01);
    if (nameEl) nameEl.textContent = sys
      ? (machine.cart === 'upm' ? 'UPM' : 'VT-DOS') + T(' rendszer (') + sys[0] + ')'
      : (cartridgeName || T('nincs modul'));
    updateTvcCardsUI();
  }

  function updateTvcCardsUI() {
    const grp = $('tvc-cards-group');
    const tvc = !!(machine && machine.type === 1);
    if (grp) grp.hidden = !tvc;
    // the 2dfx switch: on the Enterprise only (under the cartridge); on the
    // TVC the card is chosen in a port
    const fx = $('fx-group');
    if (fx) fx.hidden = tvc;
    renderUsb();
    renderSd();
  }

  // a TVC without a system cartridge (the last one used)
  // switching the machine to suit a loaded file (Machine menu); a snapshot
  // always goes to its own machine
  function autoMachine() {
    try { return localStorage.getItem('ep128web.autoMachine') !== '0'; } catch (e) { return true; }
  }
  const AUTO_OFF = () => T(' (az automatikus gépváltás ki van kapcsolva, Gép menü)');

  function plainTvc() {
    return MACHINES.find((x) => x.id === lastPlainTvc) || MACHINES.find((x) => x.id === DEFAULT_TVC);
  }

  function ejectCartridge() {
    if (machine && machine.cart) {
      // the system cartridge goes with its machine
      autoTask = null;
      releaseAllKeys();
      applyMachine(plainTvc());
      setMessage(T('Cartridge eltávolítva'));
      canvas.focus({ preventScroll: true });
      return;
    }
    if (!cartridgeName) return;
    cartridgeName = '';
    if (machine && machine.type === 1) {
      check(api.loadRom(1, '', 0), 'cartridge');
      api.reset(1);
      keyedSinceReset = false;
    }
    updateCartridgeUI();
    setMessage(T('Cartridge eltávolítva'));
    canvas.focus({ preventScroll: true });
  }

  function loadCartridgeFile(f) {
    if (machine.type !== 1 || machine.cart) applyMachine(plainTvc());
    cartridgeName = sanitizeName(f.name) || 'cartridge.crt';
    M.FS.writeFile('/roms/' + cartridgeName, f.bytes);
    check(api.loadRom(1, '/roms/' + cartridgeName, 0), 'cartridge');
    api.reset(1);
    keyedSinceReset = false;
    updateCartridgeUI();
    setMessage(T('TVC Cartridge (bővítő modul) betöltve: ') + f.name);
  }

  // the Z80 clock of the Enterprise (turbo machines): 0 = the standard
  // 4 MHz; DAVE and NICK keep their clocks (ep128emu: above 5 MHz the memory
  // accesses take 2 wait cycles, as on the turbo boards). The TVC keeps its
  // 3.125 MHz.
  let cpuClock = 0;
  try { cpuClock = Number(localStorage.getItem('ep128web.cpuClock')) || 0; } catch (e) { }
  const cpuClockHz = () => (machine && machine.type === 1 ? 3125000 : (cpuClock || 4000000));
  function applyCpuClock() {
    if (api && api.setCpuFrequency && machine && machine.type === 0) api.setCpuFrequency(cpuClock || 4000000);
  }
  function setCpuClock(hz) {
    hz = Math.round(Number(hz) || 0);
    if (hz === 4000000) hz = 0;
    if (hz && (hz < 2000000 || hz > 50000000)) throw new Error('Z80 clock: 2 to 50 MHz (or 0: the standard 4 MHz)');
    cpuClock = hz;
    try { localStorage.setItem('ep128web.cpuClock', String(cpuClock)); } catch (e) { }
    const el = $('cpu-clock');
    if (el) {
      if (![...el.options].some((o) => Number(o.value) === cpuClock)) {
        const o = document.createElement('option');
        o.value = String(cpuClock);
        o.textContent = (cpuClock / 1e6).toLocaleString(LOCALE) + ' MHz';
        el.appendChild(o);
      }
      el.value = String(cpuClock);
    }
    applyCpuClock();
    return cpuClockHz();
  }

  function applyMachine(m, coldReset) {
    machine = m;
    if (api && api.cardFw) api.cardFw(card256Fw);
    if (api && api.cardTiming) api.cardTiming(card256Timing ? 1 : 0);
    if (api && api.gamecardRom) api.gamecardRom(gameCardRom ? 1 : 0);
    if (api && api.setTvcBw) api.setTvcBw(tvcBw ? 1 : 0);
    if (m.type === 1 && !m.cart) lastPlainTvc = m.id;
    if (m.custom && m.id !== epCustomId) {
      epCustomId = m.id;
      try { localStorage.setItem('ep128web.epCustom', m.id); } catch (e) { }
      fillMachineSelect();
    }
    const sel = $('machine');
    if (sel && sel.value !== m.id) sel.value = m.id;
    updateLoadButton();
    updateCatalogVisibility();
    if (m.type !== 1) {
      cartridgeName = '';
    }
    updateCartridgeUI();
    updateMouseButton();
    renderJoyMap();               // the TVC has the GameCard joysticks too
    apply2dfx();
    try { listFiles(); } catch (e) { }   // startable files depend on the machine
    updateScreenCrop();
    if (vkbdType >= 0) renderKeyboard();
    const diskSlot = (m.type === 1 && m.diskCard) ? ensureTvcDiskCard(m.diskCard) : -1;
    const missing = missingROMs(m);
    if (missing.length) {
      ready = false;
      overlay.hidden = false;
      setMessage(T('Hiányzó ROM: ') + missing.join(', '), true);
      return false;
    }
    overlay.hidden = true;
    if (m.type !== machineType) {
      // a different emulated machine: the VM object is recreated
      check(api.setMachineType(m.type), T('gép'));
      machineType = m.type;
      applyVolume();
      applyCpuClock();
      if (tapeName && fileExists('/tape/' + tapeName))
        api.setTape('/tape/' + tapeName);
    }
    check(api.resetMemory(m.ram), T('memória'));
    for (const [file, segments] of machineROMs(m)) {
      segments.forEach((seg, i) => {
        check(api.loadRom(seg, '/roms/' + file, i * 16384), file);
      });
    }
    // the SDEXT card of ep128emu's EXOS 2.4 SDEXT configurations (off on
    // the other Enterprise machines)
    if (m.type === 0 && api.epSdext) check(api.epSdext(m.sdext ? 1 : 0, m.sdext ? '/roms/' + m.sdext : ''), 'SDEXT');
    if (diskName)
      api.setDisk(0, '/disk/' + diskName);
    if (diskNameB)
      api.setDisk(1, '/diskb/' + diskNameB);
    if (m.type === 1) applyTvcSlots();   // before the reset: the TVC OS detects the cards at boot
    if (coldReset !== false) {
      api.reset(1);
      keyedSinceReset = false;
    }
    ready = true;
    try { localStorage.setItem('ep128web.machine', m.id); } catch (e) { }
    setMessage(diskSlot >= 0 ? tvcCardMoved(m.diskCard, diskSlot) : '');
    return true;
  }

  // --------------------------------------------------------------------------
  // Audio

  const WORKLET_SRC = `
class EPOutput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.cap = sampleRate;              // 1 second ring buffer
    this.buf = new Float32Array(this.cap * 2);
    this.r = 0; this.w = 0; this.n = 0; this.cnt = 0;
    this.lastL = 0; this.lastR = 0;
    this.port.onmessage = (e) => {
      const d = e.data;
      const frames = d.length >> 1;
      for (let i = 0; i < frames; i++) {
        if (this.n >= this.cap) break;
        this.buf[this.w * 2] = d[i * 2];
        this.buf[this.w * 2 + 1] = d[i * 2 + 1];
        this.w = (this.w + 1) % this.cap;
        this.n++;
      }
      // keep latency bounded
      const maxN = (this.cap * 0.25) | 0;
      if (this.n > maxN) {
        const drop = this.n - ((this.cap * 0.08) | 0);
        this.r = (this.r + drop) % this.cap;
        this.n -= drop;
      }
    };
  }
  process(inputs, outputs) {
    const out = outputs[0];
    const L = out[0], R = out[1] || out[0];
    for (let i = 0; i < L.length; i++) {
      if (this.n > 0) {
        this.lastL = this.buf[this.r * 2];
        this.lastR = this.buf[this.r * 2 + 1];
        this.r = (this.r + 1) % this.cap;
        this.n--;
      } else {
        this.lastL *= 0.995; this.lastR *= 0.995;
      }
      L[i] = this.lastL; R[i] = this.lastR;
    }
    if (++this.cnt >= 4) { this.cnt = 0; this.port.postMessage(this.n); }
    return true;
  }
}
registerProcessor('ep-output', EPOutput);
`;

  async function setupAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      audioCtx = new AC({ latencyHint: 'interactive' });
      sampleRate = audioCtx.sampleRate;
      const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
      await audioCtx.audioWorklet.addModule(url);
      audioNode = new AudioWorkletNode(audioCtx, 'ep-output', {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2]
      });
      audioNode.port.onmessage = (e) => { audioLevel = e.data; };
      audioNode.connect(audioCtx.destination);
      // the sound track of the video recording
      if (audioCtx.createMediaStreamDestination) {
        audioStreamDest = audioCtx.createMediaStreamDestination();
        audioNode.connect(audioStreamDest);
      }
    } catch (e) {
      console.warn('Web Audio unavailable', e);
      audioCtx = null;
    }
  }

  function resumeAudio() {
    if (audioCtx && audioCtx.state !== 'running') {
      audioCtx.resume().then(() => {
        audioRunning = true;
        $('click-hint').hidden = true;
      }).catch(() => {});
    } else if (audioCtx) {
      audioRunning = true;
      $('click-hint').hidden = true;
    }
  }

  // --------------------------------------------------------------------------
  // Keyboard, joystick

  // Key events are queued and applied with minimum timing in emulated time,
  // so that the machine sees every key even if the browser reports the press
  // and release in the same frame, or several keys at once while typing fast.
  // keyups wait a moment (see the keydown handler): a keydown of the same key
  // at once cancels them
  const pendingUp = new Map();
  const KEYUP_WAIT_MS = 25;
  function cancelPendingUps() {
    for (const t of pendingUp.values()) clearTimeout(t);
    pendingUp.clear();
  }

  const MIN_KEY_HOLD_US = 50000;
  const KEY_GAP_US = 20000;
  const keyQueue = [];
  const keyPressTime = new Map();
  let nextKeyEventUs = 0;
  let keyedSinceReset = false;  // TVC BASIC ignores the first key after reset
  // Shift, Ctrl, Alt: they do not count as that first key (e.g. the Alt of
  // Alt+R, which then types RUN)
  const MODIFIER_KEYS = new Set([0x07, 0x45, 0x0F, 0x3F]);

  function keyDown(code) {
    if (!MODIFIER_KEYS.has(code)) keyedSinceReset = true;
    keyQueue.push([code, 1]);
    processKeyQueue();
  }

  function keyUp(code) {
    keyQueue.push([code, 0]);
    processKeyQueue();
  }

  function processKeyQueue() {
    while (keyQueue.length && emulatedUs >= nextKeyEventUs) {
      const [code, down] = keyQueue[0];
      if (down) {
        if (!pressedKeys.has(code)) {
          pressedKeys.add(code);
          keyPressTime.set(code, emulatedUs);
          api.setKey(code, 1);
          nextKeyEventUs = emulatedUs + KEY_GAP_US / 2;
        }
      } else if (pressedKeys.has(code)) {
        const t = keyPressTime.get(code) + MIN_KEY_HOLD_US;
        if (emulatedUs < t) {
          nextKeyEventUs = t;
          return;
        }
        pressedKeys.delete(code);
        api.setKey(code, 0);
        nextKeyEventUs = emulatedUs + KEY_GAP_US;
      }
      keyQueue.shift();
    }
  }

  function releaseAllKeys() {
    cancelPendingUps();
    for (const k of Object.keys(joySource)) joySource[k] = 0;
    joyOut.fill(0);
    if (api && api.setTvcExtJoy) { api.setTvcExtJoy(0, 0xFF); api.setTvcExtJoy(1, 0xFF); }
    keyQueue.length = 0;
    for (const code of Array.from(pressedKeys)) {
      pressedKeys.delete(code);
      if (api) api.setKey(code, 0);
    }
  }

  function isTextInput(el) {
    return el && (el.tagName === 'INPUT' && el.type !== 'checkbox' && el.type !== 'range'
                  || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
  }

  // macOS reports two keys of an ISO keyboard (e.g. the Hungarian Mac
  // keyboard) swapped: the key left of 1 (§ / 0) comes as IntlBackslash, the
  // key beside the left Shift (í, <) as Backquote. On a Mac they are swapped
  // back. An ANSI keyboard (US) has no key beside the left Shift: its
  // Backquote (left of 1) stays, until an IntlBackslash shows it is ISO.
  const IS_MAC = /Mac/i.test(navigator.platform || '') || (/Macintosh/.test(navigator.userAgent) && !('ontouchend' in document));
  let macIso = false;
  try { macIso = localStorage.getItem('ep128web.macIso') === '1'; } catch (e) { }
  function keyCode(e) {
    const c = e.code;
    if (!IS_MAC || (c !== 'Backquote' && c !== 'IntlBackslash')) return c;
    if (c === 'IntlBackslash') {
      if (!macIso) {
        macIso = true;
        try { localStorage.setItem('ep128web.macIso', '1'); } catch (err) { }
      }
      return 'Backquote';
    }
    return (macIso || /^[íÍ<>]$/.test(e.key || '')) ? 'IntlBackslash' : c;
  }

  function mapKey(e) {
    return (machine && machine.type === 1 ? KEYMAP_TVC : KEYMAP)[keyCode(e)];
  }

  // shortcuts of the page (the machine's own keys stay with the machine):
  // Pause / F9 pause, F10 / Alt+Enter full screen, Alt+L load, Alt+S save
  // state, Alt+P picture, Alt+V video, Alt+M mute, Alt+B rewind 5 s, Alt+R
  // RUN, Alt+T load"*" (TVC), Alt+1..4 quick save to slot 1..4, Alt+5..8
  // load slot 1..4 (not in text fields; the debugger has its own F keys)
  const ALT_ACTIONS = {
    Enter: () => toggleFullscreen(),
    KeyL: () => $('file-any').click(),
    KeyS: () => $('btn-snap').click(),
    KeyP: () => $('btn-shot').click(),
    KeyV: () => $('btn-video').click(),
    KeyR: () => $('btn-run').click(),
    KeyT: () => { if (machine && machine.type === 1) $('btn-load').click(); },
    KeyM: () => toggleMute(),
    KeyB: () => $('rw-back').click()
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || isTextInput(e.target)) return;
    let act = null;
    if (!e.altKey && !e.shiftKey && (e.code === 'F9' || e.code === 'F10' || e.code === 'Pause')) {
      if (e.code !== 'Pause' && e.target.closest && e.target.closest('#debugger')) return;
      act = e.code === 'F10' ? () => toggleFullscreen() : () => $('btn-pause').click();
    } else if (e.altKey) {
      const d = /^Digit([1-8])$/.exec(e.code);
      if (d) act = +d[1] <= QS_SLOTS ? () => qsSave(+d[1] - 1) : () => qsLoad(+d[1] - 1 - QS_SLOTS);
      else act = ALT_ACTIONS[e.code];
    }
    if (!act) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    swallowKeyUp(e);
    if (e.altKey) releaseAllKeys();     // the Alt key went to the machine
    if (!e.repeat) act();
  }, true);
  // the release of a shortcut's keys must not reach the machine: it would
  // release the keys of a text being typed (e.g. Alt+R: RUN)
  const swallowedUp = new Set();
  function swallowKeyUp(e) {
    swallowedUp.add(e.code);
    if (e.altKey) { swallowedUp.add('AltLeft'); swallowedUp.add('AltRight'); }
  }
  window.addEventListener('keyup', (e) => {
    if (!swallowedUp.has(e.code)) return;
    swallowedUp.delete(e.code);
    e.stopImmediatePropagation();
  }, true);

  // Alt+D: to the debugger, Alt+E: to the emulator screen (also from the
  // debugger's input fields; AltGr, which is Ctrl+Alt, is left alone)
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || (e.code !== 'KeyD' && e.code !== 'KeyE')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    swallowKeyUp(e);
    releaseAllKeys();                   // the Alt key went to the machine
    if (e.repeat) return;
    if (e.code === 'KeyD') {
      if (!dbgOpen) dbgShow(true);
      const d = $('debugger');
      d.scrollIntoView({ block: 'start', behavior: 'smooth' });
      d.focus({ preventScroll: true });
    } else {
      $('screen-wrap').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      canvas.focus({ preventScroll: true });
    }
  }, true);

  // a left Ctrl held back for AltGr (see below): pressed now
  let ctrlWait = 0;
  function flushCtrl() {
    if (!ctrlWait) return;
    clearTimeout(ctrlWait);
    ctrlWait = 0;
    if (!autoTask) keyDown(KEYMAP.ControlLeft);
  }

  document.addEventListener('keydown', (e) => {
    if (isTextInput(e.target)) return;
    // a keyup just before: the auto-repeat of some systems (remote desktop,
    // some Linux / Mac set-ups) comes as keyup + keydown pairs; the key is
    // still held, so the keyup is dropped
    if (pendingUp.has(e.code)) {
      clearTimeout(pendingUp.get(e.code));
      pendingUp.delete(e.code);
      e.preventDefault();
      return;
    }
    if (e.code === 'F11') {
      e.preventDefault();
      if (!e.repeat) reset(e.shiftKey);
      return;
    }
    if (e.code === 'F12') {
      e.preventDefault();
      if (!e.repeat) toggleTurbo();
      return;
    }
    if (e.metaKey) return;      // leave Cmd+... shortcuts to the browser
    const joySrc = joyKeySource(e.code);
    if (joySrc) {
      e.preventDefault();
      resumeAudio();
      if (!autoTask) setJoySource(joySrc.id, (joySource[joySrc.id] || 0) | joySrc.keys[e.code]);
      return;
    }
    if (machine && machine.type === 1 && TVC_STOP_KEYS.has(e.code)) {
      e.preventDefault();
      resumeAudio();
      if (!autoTask && !e.repeat) TVC_STOP.forEach(keyDown);
      return;
    }
    const code = mapKey(e);
    if (code === undefined) {
      // keys without an emulated key that would scroll the page away from
      // the screen (e.g. End on the TVC)
      if (SCROLL_KEYS.has(e.code)) e.preventDefault();
      return;
    }
    e.preventDefault();
    resumeAudio();
    if (autoTask || e.repeat) return;   // the EP has its own auto-repeat
    // AltGr on Windows: a left Ctrl, then at once the right Alt. The left
    // Ctrl waits a moment; if the right Alt comes, it is dropped, so AltGr
    // presses only ALT
    if (e.code === 'ControlLeft') {
      flushCtrl();
      ctrlWait = setTimeout(flushCtrl, 30);
      return;
    }
    if (e.code === 'AltRight' && ctrlWait) {
      clearTimeout(ctrlWait);
      ctrlWait = 0;
    } else {
      flushCtrl();
    }
    keyDown(code);
  });

  document.addEventListener('keyup', (e) => {
    if (isTextInput(e.target)) return;
    const joySrc = joyKeySource(e.code);
    const mapped = joySrc || (machine && machine.type === 1 && TVC_STOP_KEYS.has(e.code))
      || mapKey(e) !== undefined;
    if (!mapped) return;
    e.preventDefault();
    const ev = { code: e.code, key: e.key };
    clearTimeout(pendingUp.get(e.code));
    pendingUp.set(e.code, setTimeout(() => {
      pendingUp.delete(ev.code);
      handleKeyUp(ev);
    }, KEYUP_WAIT_MS));
  });

  function handleKeyUp(e) {
    const joySrc = joyKeySource(e.code);
    if (joySrc) {
      setJoySource(joySrc.id, (joySource[joySrc.id] || 0) & ~joySrc.keys[e.code]);
      return;
    }
    if (machine && machine.type === 1 && TVC_STOP_KEYS.has(e.code)) {
      TVC_STOP.forEach(keyUp);
      return;
    }
    const code = mapKey(e);
    if (code === undefined) return;
    flushCtrl();
    keyUp(code);
    // the browser may swallow some keyup events (e.g. Shift+key combos)
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      keyUp(KEYMAP.ShiftLeft);
      keyUp(KEYMAP.ShiftRight);
    }
  }

  window.addEventListener('blur', releaseAllKeys);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAllKeys();
  });

  let padState = [0, 0, 0, 0];
  function pollGamepads() {
    if (!navigator.getGamepads) return;
    let names = [];
    const pads = navigator.getGamepads();
    for (let pIdx = 0; pIdx < Math.min(pads.length, 4); pIdx++) {
      const gp = pads[pIdx];
      if (!gp) continue;
      names.push(gp.id);
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
      let state = 0;
      if (ax > 0.5 || b(15)) state |= 1;      // right
      if (ax < -0.5 || b(14)) state |= 2;     // left
      if (ay > 0.5 || b(13)) state |= 4;      // down
      if (ay < -0.5 || b(12)) state |= 8;     // up
      if (b(0) || b(1) || b(2) || b(3)) state |= 16;

      if (state !== padState[pIdx]) {
        padState[pIdx] = state;
        setJoySource('gp' + (pIdx + 1), state);
      }
    }
    $('pad-status').textContent = names.length ? 'Gamepad: ' + names[0] + (names.length > 1 ? ' (+' + (names.length - 1) + ')' : '') : '';
  }

  // --------------------------------------------------------------------------
  // Automatic typing and program autostart
  //
  // Autostart does a cold reset, runs the machine at full speed until the
  // ENTERPRISE logo appears (the end of the memory test), presses a key to
  // enter BASIC, then types the command.

  function screenActivity(row0, row1) {
    // number of non-black pixels (sampled) in rows row0 to row1 - 1
    const w = api.frameWidth();
    const base = api.frameBuffer() >> 2;
    const px = M.HEAPU32.subarray(base + w * row0, base + w * row1);
    let n = 0;
    for (let i = 0; i < px.length; i += 3)
      if (px[i] !== 0xFF000000) n++;
    return n;
  }

  function buildKeyEvents(text) {
    const ev = [];
    for (const ch of text) {
      if (ch === PAUSE) {
        ev.push([-1, 0, 2500000]);
        continue;
      }
      if (ch === PRESS_ESC) {
        ev.push([KEYMAP_TVC.Escape, 1, 60000], [KEYMAP_TVC.Escape, 0, 30000],
                [-1, 0, 50000]);
        continue;
      }
      const k = charMap()[ch];
      if (!k) continue;
      if (k[1]) ev.push([KEY_SHIFT, 1, 30000]);
      ev.push([k[0], 1, 60000]);
      ev.push([k[0], 0, 30000]);
      if (k[1]) ev.push([KEY_SHIFT, 0, 30000]);
      ev.push([-1, 0, ch === '\n' ? 600000 : 50000]);
    }
    return ev;
  }

  function startAutostart(command, onTyped, isTvcTape = false, tvcRedirect, prepare) {
    releaseAllKeys();
    api.reset(1);
    tvcDefDevWatch = null;              // the task sets the redirect it needs
    keyedSinceReset = false;
    autoTask = {
      // the TVC starts BASIC directly, the Enterprise shows a logo first
      phase: machine.type === 1 ? 'basic' : 'boot',
      t: 0, phaseT: 0, dark: false, logo: 0, stable: 0,
      command, onTyped, events: null, wait: 0,
      // called once after the reset, when BASIC is ready, before typing
      prepare,
      isTvcTape: !!isTvcTape,
      // TVC: the cassette device redirect the loading command must use
      // (5: TAPE, 129: FILE: in slot 1), forced while the task types
      tvcRedirect: tvcRedirect !== undefined ? tvcRedirect
        : (isTvcTape ? 5 : tvcRedirectFor(SLOT_FILEIO))
    };
    if (machine.type === 1 && (autoTask.tvcRedirect & 0x80))
      tvcLastLoadCard = tvcSlots[autoTask.tvcRedirect & 3];
    setMessage(T('Indítás…'));
  }

  // TVC: forces the cassette device redirect (system variables $0B05/$0B0D)
  // for an autostart task. Plain text typing does not set one, so that it
  // does not take the redirect away from e.g. the TVC256k++ card's commands.
  function applyTvcRedirect(a) {
    if (machine.type !== 1 || !a.tvcRedirect) return;
    writeMemory(2821, a.tvcRedirect);
    writeMemory(2829, a.tvcRedirect);
  }

  // returns the number of microseconds to emulate before calling again,
  // or 0 when the task is finished
  function stepAutoTask() {
    const a = autoTask;
    const phaseTime = a.t - a.phaseT;
    if (a.phase === 'waitok') {
      // a.then is typed once BASIC shows "ok" again (e.g. RUN after the LOAD
      // of a program from a disk); a program that starts by itself never
      // gets there: then nothing more is typed
      if (phaseTime > 500000 && screenPrompt()) {
        a.phase = 'type';
        a.events = buildKeyEvents(a.then);
        a.then = null;
      } else if (phaseTime > 60e6) {
        a.then = null;
        a.events = [];
        a.phase = 'type';
      }
      return 20000;
    }
    if (a.phase === 'boot') {
      // wait for the end of the memory test: the ENTERPRISE logo appears in
      // the middle of the (previously black) screen
      // (power-on RAM garbage can look similar for a frame, so the top of
      // the screen must also be black, for at least 10 frames in a row)
      const v = screenActivity(120, 200);
      if (v < 100) a.dark = true;
      if (a.dark && v > 300 && v < 4000 && screenActivity(0, 100) < 50) a.logo++;
      else a.logo = 0;
      if (a.logo >= 10 || phaseTime > 40e6) {
        a.phase = 'logo';
        a.phaseT = a.t;
        a.events = [[-1, 0, 300000], [KEY_SPACE, 1, 80000], [KEY_SPACE, 0, 20000]];
      }
      return 20000;
    }
    if (a.phase === 'basic') {
      // wait until the IS-BASIC banner has been displayed and the screen has
      // not changed for a while (EXDOS without a disk can take seconds)
      const v = screenActivity(20, 60);
      if (v > 300 && v === a.last) a.stable++;
      else a.stable = 0;
      a.last = v;
      // the NanoSD card shows its banner for 2 s at boot (a stable screen
      // too): with it, wait for BASIC's "ok"
      const nano = machine.type === 1 && tvcSlotOf(SLOT_NANOSD) >= 0;
      // the GameCard's menu (its real ROM): ESC goes on to BASIC
      // (the menu reads the keys only once it is drawn: ESC once a second
      // until BASIC's "ok")
      const gcMenu = gameCardMenu();
      if (gcMenu && !(a.esc > 0) && phaseTime > 1.5e6 && !atPrompt() &&
          a.t - (a.escLast || 0) > 1e6) {
        api.setKey(KEYMAP_TVC.Escape, 1);
        a.esc = a.escLast = a.t;
      } else if (a.esc > 0 && a.t - a.esc > 150000) {
        api.setKey(KEYMAP_TVC.Escape, 0);
        a.esc = -1;
      }
      let basicUp;
      if (nano || gcMenu)               // BASIC's "ok" (the ESC released)
        basicUp = (phaseTime > 1e6 && atPrompt() && !(a.esc > 0)) || phaseTime > 30e6;
      else
        basicUp = a.stable >= 25 || phaseTime > 15e6;
      if (a.bootWait ? phaseTime > a.bootWait : basicUp) {
        a.phase = 'type';
        if (a.prepare) a.prepare();
        applyTvcRedirect(a);
        // TVC BASIC ignores keys for about a second after the banner appears,
        // and then the first key: wait, and send an Enter first
        a.events = machine.type === 1
          ? [[-1, 0, 2000000]].concat(buildKeyEvents('\n' + a.command))
          : buildKeyEvents(a.command);
        a.downsLeft = a.events.filter((e) => e[0] >= 0 && e[1]).length;
      }
      return 20000;
    }
    if (a.events.length) {
      const [code, down, delay] = a.events.shift();
      // TVC: the redirect is kept until the last key goes down (the Enter
      // that starts the command), not after: a program loaded quickly (e.g.
      // from the TVC256k++ card) can already be running and have put its
      // own code over $0B05 / $0B0D while the Enter is still held
      if (a.downsLeft === undefined || a.downsLeft > 0) applyTvcRedirect(a);
      if (code >= 0) {
        api.setKey(code, down);
        if (down && a.downsLeft) a.downsLeft--;
      }
      return delay;
    }
    if (a.phase === 'logo') {
      a.phase = 'basic';
      a.phaseT = a.t;
      return 20000;
    }
    if (a.then) {
      a.phase = 'waitok';
      a.phaseT = a.t;
      return 20000;
    }
    if (a.downsLeft === undefined) applyTvcRedirect(a);
    autoTask = null;
    setMessage('');
    if (a.onTyped) a.onTyped();
    return 0;
  }

  function runAutoTask(budgetUs) {
    // runs at most budgetUs of emulated time while the task is active
    let spent = 0;
    while (autoTask && spent < budgetUs) {
      if (api.dbgState()) break;        // stopped in the debugger: wait
      if (autoTask.wait <= 0) {
        autoTask.wait = stepAutoTask();
        if (!autoTask) break;
      }
      const us = Math.min(autoTask.wait, 20000);
      check(api.run(us), T('emuláció'));
      autoTask.t += us;
      autoTask.wait -= us;
      spent += us;
    }
    return spent;
  }

  // --------------------------------------------------------------------------
  // Files

  function sanitizeName(name) {
    // lower case, only characters that can be typed with the autostart code
    // (accented letters lose their accents: ÁTTÖRÉS -> attores)
    let base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9.\-]/g, '');
    if (!base || base[0] === '.') base = 'file' + base;
    return base.slice(0, 28);
  }

  function ensureDir(path) {
    try { M.FS.mkdir(path); } catch (e) { }
  }

  // the FILE: directory; the programs can be started with a click, every
  // file can be downloaded (⤓), e.g. what a program saved there
  let filesListKey = '';
  function listFiles() {
    const names = M.FS.readdir('/files').filter((n) => n !== '.' && n !== '..').sort();
    filesListKey = names.join('/');
    const list = $('files-list');
    list.textContent = names.length ? '' : T('üres');
    names.forEach((n, i) => {
      if (i) list.append(', ');
      if (!isStartable(n)) {
        list.append(n);
      } else {
        const b = document.createElement('a');
        b.href = '#';
        b.className = 'file-start';
        b.textContent = n;
        b.title = T('Indítás');
        b.onclick = (e) => {
          e.preventDefault();
          if (!ready) return;
          resumeAudio();
          // every file in FILE: goes along (e.g. to the TVC256k++ PSRAM drive)
          lastStoredFiles = names.slice();
          startProgram(n);
          canvas.focus({ preventScroll: true });
        };
        list.append(b);
      }
      const d = document.createElement('a');
      d.href = '#';
      d.className = 'file-get';
      d.textContent = '⤓';
      d.title = T('Letöltés') + ': ' + n;
      d.setAttribute('aria-label', d.title);
      d.onclick = (e) => {
        e.preventDefault();
        try { download(M.FS.readFile('/files/' + n), n); } catch (err) { listFiles(); }
      };
      list.append('\u00a0', d);
    });
  }

  // the listing follows what the running program writes to FILE:
  function refreshFilesList() {
    if (!M) return;
    let names;
    try { names = M.FS.readdir('/files').filter((n) => n !== '.' && n !== '..').sort(); } catch (e) { return; }
    if (names.join('/') !== filesListKey) listFiles();
  }

  // files dropped together with a program, but not startable themselves
  // (e.g. a .pt3 with PT3PLAY.COM): the first FILE: open with an empty name
  // gets them, one by one, without asking
  let pickQueue = [];

  // a program opens a file on FILE: with an empty name (ep128emu's desktop
  // version shows a file selector then, e.g. for PT3PLAY.COM): the next
  // dropped data file, else the user names one (the machine waits meanwhile)
  function pickFileForMachine() {
    let names = [];
    try { names = M.FS.readdir('/files').filter((n) => n !== '.' && n !== '..').sort(); } catch (e) { }
    let name = '';
    while (pickQueue.length && !name) {
      const q = pickQueue.shift();
      if (names.includes(q)) name = q;
    }
    if (!name) {
      releaseAllKeys();
      const data = names.filter((n) => !isStartable(n));
      const answer = window.prompt(
        T('A program egy fájlt kér a FILE: eszközről. Add meg a nevét (Mégse: nem ad fájlt):') +
        (names.length ? '\n\n' + names.join(', ') : ''),
        data.length === 1 ? data[0] : '');
      releaseAllKeys();
      const a = (answer || '').trim();
      if (a) name = names.find((n) => n.toLowerCase() === a.toLowerCase()) || hostName(a);
    }
    if (name) setMessage(T('FILE: fájl a programnak: ') + name);
    M.ccall('ep_file_pick_result', null, ['string'], [name]);
    setTimeout(refreshFilesList, 0);
  }

  function download(bytes, name) {
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // --- ZIP archives (stored and deflated entries) ---

  const CP852_HIGH =
    'ÇüéâäůćçłëŐőîŹÄĆÉĹĺôöĽľŚśÖÜŤťŁ×čáíóúĄąŽžĘę¬źČş«»░▒▓│┤ÁÂĚŞ╣║╗╝Żż┐' +
    '└┴┬├─┼Ăă╚╔╩╦╠═╬¤đĐĎËďŇÍÎě┘┌█▄ŢŮ▀ÓßÔŃńňŠšŔÚŕŰýÝţ´\u00AD˝˛ˇ˘§÷¸°¨˙űŘř■\u00A0';

  function decodeCp852(raw) {
    // plain ASCII or valid UTF-8 (many tools leave the flag unset) as is
    if (raw.every((b) => b < 0x80)) return String.fromCharCode(...raw);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch (e) { }
    let out = '';
    for (const b of raw) out += b < 0x80 ? String.fromCharCode(b) : CP852_HIGH[b - 0x80];
    return out;
  }

  async function unzip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // find the end of central directory record
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054B50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error(T('hibás ZIP fájl'));
    const n = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = [];
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014B50) throw new Error(T('hibás ZIP fájl'));
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      // names are UTF-8 if flag bit 11 is set, else in the DOS code page
      // (Hungarian archives: CP852)
      const rawName = bytes.subarray(p + 46, p + 46 + nameLen);
      const name = (dv.getUint16(p + 8, true) & 0x800) ? new TextDecoder().decode(rawName) : decodeCp852(rawName);
      p += 46 + nameLen + extraLen + commentLen;
      if (name.endsWith('/')) continue;
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + csize);
      let content;
      if (method === 0) {
        content = data.slice();
      } else if (method === 8 && window.DecompressionStream) {
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        content = new Uint8Array(await new Response(stream).arrayBuffer());
      } else {
        throw new Error(T('nem támogatott ZIP tömörítés: ') + name);
      }
      out.push({ name: name.split('/').pop(), path: name, bytes: content });
    }
    return out;
  }

  // --- classification of loaded files ---

  function extOf(name) {
    const e = (name.match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
    return e === 'zi' ? 'zip' : e;     // .zi: a ZIP file too (as some TVC sites name them)
  }

  function fileKind(f) {
    const ext = extOf(f.name);
    if (ext === 'crt') return 'cartridge';
    // TVC256k++ flash drive image (15 MB littlefs), e.g. flash-root-1.3.bin
    if (ext === 'bin' && (/^flash-root/i.test(f.name) || f.bytes.length === 15728640)) return 'cardflash';
    if (ext === 'rom' || (ext === 'bin' && f.bytes.length > 100000 && /rom/i.test(f.name)))
      return 'rom';
    if (ext === 'ep128s' || ext === 'ep128d' || ext === 'ep128s2') return 'snapshot';
    if (['tap', 'wav', 'tzx', 'cdt'].includes(ext)) return 'tape';
    if (['img', 'dsk'].includes(ext)) return 'disk';
    return 'program';
  }

  // file name as stored in the FILE: directory: the original name without
  // directories (the FILE: devices look up names case-insensitively)
  function hostName(name) {
    const n = name.replace(/[\/\\:*?"<>|]/g, '_').slice(-60);
    return n || 'file';
  }

  function isStartable(name) {
    const ext = extOf(name);
    if (machine.type === 1) return ext === 'cas';
    return ['com', 'bas', 'prg', 'ep', 'exe', 'app', ''].includes(ext);
  }

  function loadCardFlash(f) {
    try { M.FS.mkdir('/card'); } catch (e) { }
    M.FS.writeFile('/card/flash.bin', f.bytes);
    check(api.loadTvcCardFlash('/card/flash.bin'), T('TVC256k++ flash drive kép'));
    cardFlashLoaded = true;
    db.put('cardflash', f.bytes);
    setMessage(T('TVC256k++ flash drive kép betöltve') + (tvcSlotOf(SLOT_CARD256) >= 0 ? '' : T(' – tedd a kártyát egy bővítőportba')));
  }

  function loadROMFile(f) {
    if (extOf(f.name) === 'rom') {
      const romName = f.name.toLowerCase();
      M.FS.writeFile('/roms/' + romName, f.bytes);
      db.put('rom:' + romName, f.bytes);
      setMessage(T('ROM betöltve: ') + romName);
    } else {
      const n = check(installROMPackage(f.bytes), 'ROM-csomag');
      db.put('pkg', f.bytes);
      setMessage(n + T(' ROM kicsomagolva'));
    }
    if (machine && (!ready || missingROMs(machine).length === 0))
      applyMachine(machine);
    if (ready && pendingShare) {
      const q = pendingShare;
      pendingShare = null;
      runShare(q);
    }
  }

  function loadSnapshotFile(f) {
    const ext = extOf(f.name);
    // saved by this page: its machine, TVC slots and cards come back too
    const web = ext === 'ep128s' ? readWebChunk(f.bytes) : null;
    if (web && MACHINES.some((x) => x.id === web.machine)) {
      autoTask = null;
      loadSavedState(Object.assign(web, { bytes: f.bytes }));
      setMessage(T('Pillanatkép: ') + f.name);
      return;
    }
    M.FS.writeFile('/tmp/snapshot', f.bytes);
    // switch to the machine type the snapshot was saved from
    const type = api.fileMachineType('/tmp/snapshot');
    if (type >= 0 && type !== machineType) {
      const m = MACHINES.find((x) => x.type === type);
      if (missingROMs(m).length === 0) {
        applyMachine(m);
      } else {
        check(api.setMachineType(type), T('gép'));
        machineType = type;
        machine = m;
        applyCpuClock();
        updateLoadButton();
        applyVolume();
        renderKeyboard();
      }
      $('machine').value = m.id;
    }
    check(api.loadSnapshot('/tmp/snapshot'), T('pillanatkép'));
    setMessage((ext === 'ep128d' ? T('Demó: ') : T('Pillanatkép: ')) + f.name);
  }

  function loadTapeFile(f) {
    ensureDir('/tape');
    tapeName = sanitizeName(f.name);
    M.FS.writeFile('/tape/' + tapeName, f.bytes);
    setTvcRedirect(5);
    check(api.setTape('/tape/' + tapeName), T('kazetta'));
    $('tape-name').textContent = f.name;
    setMessage(T('Kazetta betöltve – indítás…'));
    // the default device is set to TAPE: so that multi-part programs load
    // their further parts from the tape as well
    startAutostart(machine.type === 1 ? 'load\n' : ':def_dev_tape\nload\n',
                   () => {
                     if (machine.type === 1) {
                       writeMemory(2821, 5);
                       writeMemory(2829, 5);
                     }
                     api.tapeCommand(1);
                   },
                   machine.type === 1);
  }

  // TVC disk image format: 'fat' (VT-DOS, with a boot sector), 'upm' (UPM:
  // 4 unused tracks, then a CP/M directory), or '' if neither
  function tvcDiskFormat(b) {
    if (b.length >= 512 && b[11] === 0 && b[12] === 2 && b[21] >= 0xF0) return 'fat';
    const dir = 4 * 9 * 512;
    if (b.length < dir + 2048) return '';
    for (let p = dir; p < dir + 2048; p += 32) {
      if (b[p] === 0xE5) continue;
      if (b[p] > 15) return '';
      for (let i = 1; i < 12; i++) {
        const c = b[p + i] & 0x7F;
        if (c < 0x20 || c > 0x7E) return '';
      }
    }
    return 'upm';
  }

  // the .CAS files in the directory of a UPM disk image
  function upmCasFiles(b) {
    const dir = 4 * 9 * 512, names = new Set();
    for (let p = dir; p < dir + 2048; p += 32) {
      if (b[p] > 15) continue;
      const str = (from, n) => String.fromCharCode(...Array.from(b.subarray(p + from, p + from + n), (c) => c & 0x7F)).trim();
      if (str(9, 3) === 'CAS' && str(1, 8)) names.add(str(1, 8));
    }
    return Array.from(names).sort();
  }

  // a disk image in the TVC's drive A:, with the disk card its format needs:
  // VT-DOS lists it, UPM (BASIC) offers its programs, the cartridge
  // machines boot from it
  function loadTvcDisk(bytes) {
    const fmt = tvcDiskFormat(bytes);
    const card = machine.diskCard || (fmt === 'upm' ? SLOT_UPM : fmt === 'fat' ? SLOT_VTDOS
      : (tvcDiskCard() >= 0 ? tvcDiskCard() : SLOT_VTDOS));
    const slot = ensureTvcDiskCard(card);
    if (slot >= 0) {
      autoTask = null;
      applyMachine(machine);          // loads the card's ROM, cold reset
    }
    check(api.setDisk(0, '/disk/' + diskName), T('lemez'));
    const moved = slot >= 0 ? ' (' + tvcCardMoved(card, slot) + ')' : '';
    const wrong = machine.diskCard && fmt && fmt !== (machine.diskCard === SLOT_UPM ? 'upm' : 'fat')
      ? T(' – figyelem: ez ') + (fmt === 'upm' ? 'UPM' : 'VT-DOS') + T(' lemez') : '';
    if (machine.cart === 'upm') {
      // the cartridge waits for RETURN after its "*", then UPM starts (a
      // second RETURN in case the first one came too early: at the A>
      // prompt it does nothing)
      setMessage(T('UPM indítása a lemezről…') + moved + wrong);
      startAutostart(PAUSE + '\n' + PAUSE + 'dir\n', null, false, 0);
      autoTask.bootWait = 3e6;
    } else if (machine.cart) {
      api.reset(1);
      keyedSinceReset = false;
      setMessage(T('VT-DOS indítása a lemezről…') + moved + wrong);
    } else if (card === SLOT_UPM) {
      const names = upmCasFiles(bytes);
      setMessage(T('UPM lemez az A: meghajtóban') + moved);
      if (names.length) chooseUpmProgram(names);
    } else if (diskStart) {
      // the link's start=NAME: LOAD "NAME", then RUN at BASIC's "ok"
      const name = diskStart.replace(/\.cas$/i, '');
      setMessage(F(T('Lemez az A: meghajtóban – LOAD "{0}", RUN…'), name) + moved + wrong);
      startAutostart('load "' + name + '"\n', null, false, tvcRedirectFor(SLOT_VTDOS));
      autoTask.then = 'run\n';
    } else {
      // what to do with it (Machine menu): the directory, LOAD "*" or nothing
      let act = 'dir';
      try { act = localStorage.getItem('ep128web.tvcDiskAction') || 'dir'; } catch (e) { }
      // a link with ar=1 starts the disk's first program, whatever the setting
      if (linkAutorun === true) {
        setMessage(T('Lemez az A: meghajtóban – LOAD "*", RUN…') + moved + wrong);
        startAutostart('load "*"\n', null, false, tvcRedirectFor(SLOT_VTDOS));
        autoTask.then = 'run\n';
      } else if (act === 'none') {
        setMessage(T('Lemez az A: meghajtóban') + moved + wrong);
      } else if (act === 'load') {
        setMessage(T('Lemez az A: meghajtóban – LOAD "*"…') + moved + wrong);
        startAutostart('load "*"\n', null, false, tvcRedirectFor(SLOT_VTDOS));
      } else {
        setMessage(T('Lemez az A: meghajtóban – VT-DOS indítása…') + moved);
        // the VT-DOS commands (EXT 2) need the default device to be the DOS
        startAutostart('ext 2\n' + PAUSE + 'dir\n' + PAUSE + PRESS_ESC, null, false,
                       tvcRedirectFor(SLOT_VTDOS));
      }
    }
  }

  // the programs of a UPM disk: BASIC loads them with the UPM card
  function chooseUpmProgram(names) {
    const box = $('chooser');
    $('chooser-title').textContent = T('Melyik programot töltsem be?');
    $('chooser-desc').textContent = T('A lemezen lévő programok (BASIC: LOAD "NÉV" az UPM kártyáról).');
    const list = $('chooser-list');
    list.textContent = '';
    for (const n of names) {
      const b = document.createElement('button');
      b.textContent = n;
      b.onclick = () => {
        box.hidden = true;
        startAutostart('load "' + n + '"\n', null, false, tvcRedirectFor(SLOT_UPM));
        canvas.focus({ preventScroll: true });
      };
      list.appendChild(b);
    }
    showChooser(box);
  }

  // --- disk drives A: and B:, three slots each ---
  // The active slot is the disk in the drive; the images (and the active
  // slots) are kept in the browser (IndexedDB, localStorage).

  const DISK_SLOTS = 3;
  const drives = [0, 1].map((d) => ({
    dir: d ? '/diskb' : '/disk', active: 0, slots: new Array(DISK_SLOTS).fill(null)
  }));

  function slotRel(d, i) {
    const s = drives[d].slots[i];
    return s ? 's' + i + '/' + s.file : '';
  }
  function slotPath(d, i) {
    return slotRel(d, i) ? drives[d].dir + '/' + slotRel(d, i) : '';
  }
  // diskName / diskNameB: the active image (relative to /disk, /diskb)
  function syncDiskNames() {
    diskName = slotRel(0, drives[0].active);
    diskNameB = slotRel(1, drives[1].active);
  }
  function saveDiskActive() {
    try {
      localStorage.setItem('ep128web.diskActive', drives.map((x) => x.active).join(','));
    } catch (e) { }
  }
  // a quick checksum, to save only changed images
  function sumOf(b) {
    let h = 2166136261 ^ b.length;
    for (let k = 0; k < b.length; k += 4) h = Math.imul(h ^ (b[k] | (b[k + 1] << 8) | (b[k + 2] << 16) | (b[k + 3] << 24)), 16777619);
    return h >>> 0;
  }
  function putSlot(d, i, bytes) {
    const s = drives[d].slots[i];
    const sum = sumOf(bytes);
    if (s.sum === sum) return;
    s.sum = sum;
    db.put('disk:' + d + i, { name: s.name, bytes });
  }

  function storeSlot(d, i, f) {
    const old = slotPath(d, i);
    if (old && drives[d].active === i) api.setDisk(d, '');
    if (old) { try { M.FS.unlink(old); } catch (e) { } }
    ensureDir(drives[d].dir);
    ensureDir(drives[d].dir + '/s' + i);
    drives[d].slots[i] = { name: f.name, file: sanitizeName(f.name) };
    M.FS.writeFile(slotPath(d, i), f.bytes);
    putSlot(d, i, f.bytes);
  }
  // keeps what the machine wrote to the disk (image not in the drive)
  function persistSlot(d, i) {
    const p = slotPath(d, i);
    if (!p) return;
    try { putSlot(d, i, M.FS.readFile(p)); } catch (e) { }
  }
  // the content of a slot; the disk in the drive is closed and reopened, so
  // that everything written is in the file
  function slotBytes(d, i) {
    const p = slotPath(d, i);
    if (drives[d].active === i && ready) {
      api.setDisk(d, '');
      const b = M.FS.readFile(p);
      api.setDisk(d, p);
      return b;
    }
    return M.FS.readFile(p);
  }
  function mountDrive(d) {
    syncDiskNames();
    if (!ready) return;
    const p = slotPath(d, drives[d].active);
    check(api.setDisk(d, p), d ? T('lemez (B:)') : T('lemez'));
  }
  // selecting a slot puts its disk in the drive at once
  function selectSlot(d, i) {
    const old = drives[d].active;
    if (old === i) return;
    drives[d].active = i;
    mountDrive(d);                      // closes the old image
    persistSlot(d, old);
    saveDiskActive();
    renderDrives();
    const s = drives[d].slots[i];
    setMessage((d ? 'B:' : 'A:') + ' ' + F('{0}. lemez: ', i + 1) + (s ? s.name : T('üres')));
  }
  function clearSlot(d, i) {
    const p = slotPath(d, i);
    if (!p) return;
    if (drives[d].active === i) api.setDisk(d, '');
    try { M.FS.unlink(p); } catch (e) { }
    drives[d].slots[i] = null;
    db.del('disk:' + d + i);
    syncDiskNames();
    renderDrives();
  }
  // --- disk manager: the files of a disk image (VT-DOS / EXDOS FAT12, UPM) ---
  // The disk code is from TVC-DiskManager (web/shell/diskmgr, a copy); the
  // changes are written back to the slot (and the drive) at once.
  let DMLIB = null;
  let TAPELIB = null;
  async function tapeLib() {
    if (!TAPELIB) TAPELIB = await import('./tapewav.js?v=' + encodeURIComponent((document.querySelector('meta[name="build"]') || {}).content || ''));
    return TAPELIB;
  }
  async function dmLib() {
    if (DMLIB) return DMLIB;
    const v = '?v=' + encodeURIComponent((document.querySelector('meta[name="build"]') || {}).content || '');
    const [types, fat, upm, zip, cas] = await Promise.all(['types', 'fat_disk', 'upm_disk', 'zip_writer', 'cas_parser']
      .map((n) => import('./diskmgr/' + n + '.js' + v)));
    DMLIB = { DISK_FORMATS: types.DISK_FORMATS, FatDisk: fat.FatDisk, UpmDisk: upm.UpmDisk, SimpleZip: zip.SimpleZip, CasParser: cas.CasParser };
    return DMLIB;
  }
  const dm = { d: 0, i: 0, disk: null, sys: '', user: -1, sel: new Set() };

  // the slot's image as a disk object (null: empty slot); throws for an
  // unknown format
  function dmOpenDisk(bytes, name) {
    const L = DMLIB;
    if (L.FatDisk.isFatImage(bytes)) {
      const disk = new L.FatDisk();
      disk.load(bytes, name);
      return { disk, sys: 'DOS' };
    }
    const disk = new L.UpmDisk();
    disk.load(bytes, name);                       // throws if not a UPM size
    return { disk, sys: 'UPM' };
  }

  async function dmShow(d, i) {
    await dmLib();
    Object.assign(dm, { d, i, disk: null, sys: '', user: -1 });
    dm.sel.clear();
    const s = drives[d].slots[i];
    if (s) {
      try {
        Object.assign(dm, dmOpenDisk(slotBytes(d, i), s.name));
      } catch (e) {
        setMessage(T('A lemezkép formátuma nem ismert (VT-DOS/EXDOS FAT12 vagy UPM): ') + T(T(String(e.message || e))), true);
        return;
      }
    }
    dmRender();
    const dlg = $('dm');
    if (!dlg.open) dlg.showModal();
  }

  // writes the changed image back to the slot (and to the drive)
  function dmCommit() {
    const { d, i } = dm;
    const bytes = dm.disk.saveImage();
    const p = slotPath(d, i);
    const inDrive = drives[d].active === i && ready;
    if (inDrive) api.setDisk(d, '');
    M.FS.writeFile(p, bytes);
    if (inDrive) api.setDisk(d, p);
    putSlot(d, i, bytes);
    dm.sel.clear();
    dmRender();
  }
  function dmTry(fn) {
    try {
      if (fn() !== false) dmCommit();
    } catch (e) {
      setMessage(T(e.message || String(e)), true);
      dmRender();
    }
  }

  // the files shown: [{ name, size, dir, info, user }]
  function dmFiles() {
    if (dm.sys === 'DOS') {
      return dm.disk.listCurrentDirectory().map((f) => ({ name: f.fullName, size: f.size, dir: f.isDirectory, info: f, user: 0,
        attrs: (f.isReadOnly ? 'R' : '') + (f.isHidden ? 'H' : '') + (f.isSystem ? 'S' : ''), date: f.dateTime || '' }));
    }
    return dm.disk.getFiles().filter((f) => dm.user < 0 || f.user === dm.user).map((f) => ({ name: f.fullName, size: f.exactBytes,
      dir: false, info: f, user: f.user, attrs: (f.isReadOnly ? 'R/O ' : '') + (f.isSystem ? 'SYS' : ''), date: String(f.user) }));
  }
  function dmRead(f) {
    return dm.sys === 'DOS' ? dm.disk.readFile(f.name) : dm.disk.readFile(f.name, f.user);
  }
  const dmFree = () => dm.sys === 'DOS' ? dm.disk.getFreeClustersCount() * dm.disk.getClusterSize()
    : dm.disk.getFreeBlockIndices().length * dm.disk.getFormat().blockSize;

  // a program the machine can start from this disk
  function dmStartable(f) {
    if (f.dir) return false;
    const ext = extOf(f.name);
    if (machine.type === 1) return ext === 'cas' && (dm.sys === 'UPM' ? f.user === 0 : dm.disk.getCurrentPath() === '\\');
    if (dm.sys !== 'DOS' || dm.disk.getCurrentPath() !== '\\') return false;
    if (['bas', 'com', 'prg'].includes(ext)) return true;
    try { const b = dmRead(f); return b[0] === 0 && (b[1] === 4 || b[1] === 5); } catch (e) { return false; }
  }
  function dmStart(f) {
    const { d, i } = dm;
    $('dm').close();
    if (drives[d].active !== i) selectSlot(d, i);
    const base = f.name.replace(/\.[^.]*$/, '');
    if (machine.type === 1) {
      const card = dm.sys === 'UPM' ? SLOT_UPM : SLOT_VTDOS;
      const slot = ensureTvcDiskCard(card);
      if (slot >= 0) {
        autoTask = null;
        applyMachine(machine);          // loads the card's ROM, cold reset
        mountDrive(0); mountDrive(1);
        setMessage(tvcCardMoved(card, slot));
      }
      startAutostart('load "' + (d ? 'B:' : '') + base + '"\n', null, false, tvcRedirectFor(card));
    } else {
      if (!machine.roms.some((r) => r[0].startsWith('exdos'))) {
        if (!autoMachine()) {
          setMessage(T('A lemezhez EXDOS-os gép kell') + AUTO_OFF(), true);
          canvas.focus({ preventScroll: true });
          return;
        }
        applyMachine(MACHINES.find((x) => x.id === 'ep128uk-exdos'));
        $('machine').value = machine.id;
        mountDrive(0); mountDrive(1);
      }
      const b = dmRead(f);
      const isBasic = extOf(f.name) === 'bas' || (b[0] === 0 && b[1] === 4);
      startAutostart(':def_dev_disk\n' + (isBasic ? 'run' : 'load') + ' "' + (d ? 'B:' : 'A:') + f.name + '"\n', null);
    }
    canvas.focus({ preventScroll: true });
  }

  function dmRender() {
    const { d, i } = dm;
    const s = drives[d].slots[i];
    $('dm-title').textContent = (d ? 'B:' : 'A:') + ' ' + F('{0}. lemez', i + 1) + (s ? ': ' + s.name : T(' (üres)'));
    const has = !!dm.disk;
    $('dm-new').hidden = has;
    $('dm-main').hidden = !has;
    if (!has) {
      // the Enterprise (EXDOS) only uses FAT disks
      const sel = $('dm-format');
      sel.textContent = '';
      for (const [id, f] of Object.entries(DMLIB.DISK_FORMATS)) {
        if (machine.type === 1 || f.system === 'DOS') sel.add(new Option(f.system === 'DOS' && machine.type !== 1 ? f.name.replace('VT-DOS', 'EXDOS') : f.name, id));
      }
      sel.value = 'vtdos_720k';
      return;
    }
    const fmt = dm.disk.getFormat();
    const dos = dm.sys === 'DOS';
    $('dm-info').textContent = (dos ? 'FAT12 (VT-DOS / EXDOS)' : 'UPM (CP/M 2.2)') + ' · ' + Math.round(fmt.totalSize / 1024) + T(' KB · szabad: ') +
      Math.round(dmFree() / 1024) + ' KB' + (dos && dm.disk.getVolumeLabel() ? T(' · kötetnév: ') + dm.disk.getVolumeLabel() : '');
    $('dm-note').hidden = !(drives[d].active === i);
    $('dm-path').textContent = dos ? (d ? 'B:' : 'A:') + dm.disk.getCurrentPath() : '';
    $('dm-mkdir').hidden = !dos;
    $('dm-label').hidden = !dos;
    const us = $('dm-user');
    us.hidden = dos;
    if (!dos && us.options.length !== 17) {
      us.textContent = '';
      us.add(new Option(T('minden user'), '-1'));
      for (let u = 0; u < 16; u++) us.add(new Option('user ' + u, String(u)));
    }
    us.value = String(dm.user);
    $('dm-th-date').textContent = dos ? T('Dátum') : 'User';
    const tb = $('dm-list');
    tb.textContent = '';
    if (dos && dm.disk.getCurrentPath() !== '\\') {
      const tr = document.createElement('tr');
      tr.className = 'dir';
      tr.innerHTML = '<td></td><td>📁 ..</td><td></td><td></td><td></td><td></td>';
      tr.onclick = () => { const p = dm.disk.getCurrentPath(); dm.disk.setCurrentPath(p.slice(0, p.lastIndexOf('\\')) || '\\'); dm.sel.clear(); dmRender(); };
      tb.append(tr);
    }
    const files = dmFiles();
    for (const f of files) {
      if (dos && f.dir && (f.name === '.' || f.name === '..')) continue;
      const key = f.user + ':' + f.name;
      const tr = document.createElement('tr');
      const td = (t, c) => { const e = document.createElement('td'); if (c) e.className = c; if (t !== undefined) e.textContent = t; tr.append(e); return e; };
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = dm.sel.has(key);
      cb.onchange = () => { if (cb.checked) dm.sel.add(key); else dm.sel.delete(key); };
      td().append(cb);
      const nm = td((f.dir ? '📁 ' : '') + f.name, 'nm');
      if (f.dir) {
        tr.className = 'dir';
        nm.onclick = () => { dm.disk.setCurrentPath((dm.disk.getCurrentPath() === '\\' ? '' : dm.disk.getCurrentPath()) + '\\' + f.name); dm.sel.clear(); dmRender(); };
      }
      td(f.dir ? '' : String(f.size), 'num');
      td(f.date);
      const cas = f.info.casInfo;
      const at = td(f.attrs + (cas ? (cas.autoStart ? ' ⚡RUN' : '') : ''));
      if (cas && !f.dir) {
        at.title = T('Kattintás: AutoRun be/ki (a CAS fejléc indítás-jelzője)');
        at.style.cursor = 'pointer';
        at.onclick = () => dmTry(() => dos ? dm.disk.setFileAutoRun(f.name, !cas.autoStart) : dm.disk.setFileAutoRun(f.name, f.user, !cas.autoStart));
      }
      const act = td('', 'act');
      const btn = (t, title, fn) => { const b = document.createElement('button'); b.textContent = t; b.title = title; b.onclick = fn; act.append(b); };
      if (!f.dir && dmStartable(f)) btn('▶', T('Indítás az emulátorban'), () => dmStart(f));
      if (!f.dir) btn('⬇', T('Letöltés'), () => download(dmRead(f), f.name));
      btn('✎', T('Átnevezés'), () => {
        const n = window.prompt(T('Új név (8.3):'), f.name);
        if (n && n !== f.name) dmTry(() => dos ? dm.disk.renameFile(f.name, n.toUpperCase()) : dm.disk.renameFile(f.name, n.toUpperCase(), f.user));
      });
      btn('✕', T('Törlés'), () => {
        if (window.confirm(f.name + T(' törlése?'))) dmTry(() => dos ? dm.disk.deleteFile(f.name) : dm.disk.deleteFile(f.name, f.user));
      });
      tb.append(tr);
    }
    if (!files.length) {
      const tr = document.createElement('tr');
      tr.innerHTML = T('<td></td><td colspan="5" class="small">üres</td>');
      tb.append(tr);
    }
  }

  // uploads files (a ZIP is unpacked) to the current directory / user
  async function dmUpload(list) {
    const files = [];
    for (const file of list) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (extOf(file.name) === 'zip') files.push(...await unzip(bytes));
      else files.push({ name: file.name, bytes });
    }
    const done = [];
    dmTry(() => {
      for (const f of files) {
        // 8.3 upper case name, without accents
        const n = f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9._\-$#!&]/g, '_');
        const ok = dm.sys === 'DOS' ? dm.disk.writeFile(n, f.bytes) : dm.disk.writeFile(n, f.bytes, Math.max(0, dm.user), false);
        if (ok === false) throw new Error(T('Nem fér el a lemezen: ') + f.name);
        done.push(n);
      }
    });
    if (done.length) setMessage(done.length + T(' fájl a lemezre került'));
  }

  function dmSelected() {
    return dmFiles().filter((f) => !f.dir && dm.sel.has(f.user + ':' + f.name));
  }

  function setupDiskManager() {
    const dlg = $('dm');
    $('dm-close').onclick = () => dlg.close();
    dlg.addEventListener('close', () => { renderDrives(); canvas.focus({ preventScroll: true }); });
    $('dm-upload').onchange = (e) => { const fl = Array.from(e.target.files); e.target.value = ''; dmUpload(fl); };
    const drop = $('dm-main');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('drag'); if (e.dataTransfer.files.length) dmUpload(Array.from(e.dataTransfer.files)); });
    $('dm-user').onchange = (e) => { dm.user = +e.target.value; dm.sel.clear(); dmRender(); };
    $('dm-mkdir').onclick = () => {
      const n = window.prompt(T('Az új mappa neve (8 betű):'), '');
      if (n) dmTry(() => dm.disk.createDirectory(n.toUpperCase()));
    };
    $('dm-label').onclick = () => {
      const n = window.prompt(T('Kötetnév (11 betű):'), dm.disk.getVolumeLabel() || '');
      if (n !== null) dmTry(() => { dm.disk.setVolumeLabel(n.toUpperCase()); });
    };
    $('dm-zip').onclick = () => {
      const sel = dmSelected();
      if (!sel.length) { setMessage(T('Jelölj ki fájlokat'), true); return; }
      if (sel.length === 1) { download(dmRead(sel[0]), sel[0].name); return; }
      const z = new DMLIB.SimpleZip();
      for (const f of sel) z.addFile(f.name, dmRead(f));
      const s = drives[dm.d].slots[dm.i];
      download(z.generate(), (s ? s.name.replace(/\.[^.]*$/, '') : T('lemez')) + '.zip');
    };
    $('dm-del').onclick = () => {
      const sel = dmSelected();
      if (!sel.length) { setMessage(T('Jelölj ki fájlokat'), true); return; }
      if (!window.confirm(sel.length + T(' fájl törlése?'))) return;
      dmTry(() => { for (const f of sel) (dm.sys === 'DOS' ? dm.disk.deleteFile(f.name) : dm.disk.deleteFile(f.name, f.user)); });
    };
    $('dm-all').onchange = (e) => {
      dm.sel.clear();
      if (e.target.checked) for (const f of dmFiles()) if (!f.dir) dm.sel.add(f.user + ':' + f.name);
      dmRender();
    };
    $('dm-image').onclick = () => { const s = drives[dm.d].slots[dm.i]; download(dm.disk.saveImage(), s ? s.name : T('lemez.dsk')); };
    $('dm-create').onclick = () => {
      const id = $('dm-format').value;
      const f = DMLIB.DISK_FORMATS[id];
      const name = ($('dm-newname').value.trim() || (f.system === 'UPM' ? 'upm' : T('lemez'))).replace(/\.(dsk|img)$/i, '') + '.dsk';
      const disk = f.system === 'UPM' ? new DMLIB.UpmDisk() : new DMLIB.FatDisk();
      disk.createNew(id, name.toUpperCase());
      storeSlot(dm.d, dm.i, { name, bytes: disk.saveImage() });
      if (drives[dm.d].active === dm.i) mountDrive(dm.d);
      Object.assign(dm, { disk, sys: f.system });
      renderDrives();
      dmRender();
    };
  }

  // saves the disks in the drives, e.g. when the page is closed
  function persistDrives() {
    if (!ready) return;
    // what the TVC wrote to the pendrive since the last periodic save
    if (usbPlugged && api.usbInfo(2) !== usbSavedWrites) {
      try { saveUsb(); } catch (e) { }
    }
    for (let d = 0; d < 2; d++) {
      const i = drives[d].active;
      if (!slotPath(d, i)) continue;
      try { putSlot(d, i, slotBytes(d, i)); } catch (e) { }
    }
  }
  // when a drive's LED has gone off after some activity, its buffered track
  // is already in the image file: the changed image is saved
  let ledAccUs = 0;
  let ledState = 0;
  const diskSeen = [0, 0];
  const diskUsed = [false, false];
  function checkDiskActivity() {
    if (!ready) return;
    const led = ledState;
    const now = performance.now();
    for (let d = 0; d < 2; d++) {
      if ((led >>> (8 * d)) & 0xFF) {
        diskSeen[d] = now;
        diskUsed[d] = true;
      } else if (diskUsed[d] && now - diskSeen[d] > 500) {
        diskUsed[d] = false;
        persistSlot(d, drives[d].active);
      }
    }
  }
  function restoreDisk(key, value) {
    const d = Number(key[5]), i = Number(key[6]);
    if (!(d >= 0 && d < 2 && i >= 0 && i < DISK_SLOTS) || !value || !value.bytes) return;
    ensureDir(drives[d].dir);
    ensureDir(drives[d].dir + '/s' + i);
    drives[d].slots[i] = { name: value.name, file: sanitizeName(value.name), sum: sumOf(value.bytes) };
    M.FS.writeFile(slotPath(d, i), value.bytes);
  }
  function restoreDiskActive() {
    try {
      const v = (localStorage.getItem('ep128web.diskActive') || '').split(',').map(Number);
      v.forEach((a, d) => { if (d < 2 && a >= 0 && a < DISK_SLOTS) drives[d].active = a; });
    } catch (e) { }
    syncDiskNames();
  }

  function renderDrives() {
    for (let d = 0; d < 2; d++) {
      const box = $(d ? 'drive-b' : 'drive-a');
      if (!box) continue;
      box.textContent = '';
      for (let i = 0; i < DISK_SLOTS; i++) {
        const s = drives[d].slots[i];
        const row = document.createElement('div');
        row.className = 'dslot' + (drives[d].active === i ? ' active' : '');
        const pick = document.createElement('label');
        pick.className = 'dpick';
        pick.title = T('Ez a lemez legyen a meghajtóban');
        const r = document.createElement('input');
        r.type = 'radio';
        r.name = 'drive' + d;
        r.checked = drives[d].active === i;
        r.onchange = () => { selectSlot(d, i); canvas.focus({ preventScroll: true }); };
        const nm = document.createElement('span');
        nm.className = 'dname';
        nm.textContent = (i + 1) + '. ' + (s ? s.name : T('üres'));
        nm.title = s ? s.name : '';
        pick.append(r, nm);
        const open = document.createElement('label');
        open.className = 'file';
        open.title = T('Megnyitás: lemezkép feltöltése ebbe a helyre (.dsk, .img, .zip)');
        open.textContent = '📂';
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.img,.dsk,.zip,.zi';
        inp.onchange = diskInput((f) => (d ? loadDiskFileB(f, i) : loadDiskFile(f, i)));
        open.append(inp);
        const dl = document.createElement('button');
        dl.textContent = '⬇';
        dl.title = T('Letöltés: a lemezkép mentése');
        dl.disabled = !s;
        dl.onclick = () => { if (s) download(slotBytes(d, i), s.name); canvas.focus({ preventScroll: true }); };
        const x = document.createElement('button');
        x.textContent = '✕';
        x.className = 'dclear';
        x.title = T('A lemez kivétele (a hely üres lesz)');
        x.disabled = !s;
        x.onclick = () => { clearSlot(d, i); canvas.focus({ preventScroll: true }); };
        const fm = document.createElement('button');
        fm.textContent = s ? '🗂' : '＋';
        fm.title = s ? T('Tartalom: a lemez fájljai (feltöltés, letöltés, törlés, indítás)') : T('Új, üres lemez ebbe a helyre');
        fm.onclick = () => dmShow(d, i);
        row.append(pick, fm, open, dl, x);
        box.append(row);
      }
    }
  }

  // Megnyitás… of a slot: a disk image, or the first one in a ZIP
  function diskInput(load) {
    return async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!ready) { setMessage(T('Először a ROM-okat kell betölteni'), true); return; }
      resumeAudio();
      try {
        let bytes = new Uint8Array(await file.arrayBuffer());
        let name = file.name;
        if (extOf(name) === 'zip') {
          const img = (await unzip(bytes)).find((x) => fileKind(x) === 'disk');
          if (!img) { setMessage(T('Nincs lemezkép a ZIP-ben'), true); return; }
          bytes = img.bytes;
          name = img.name;
        }
        load({ name, bytes });
      } catch (err) {
        setMessage(T(String(err.message || err)), true);
      }
      canvas.focus({ preventScroll: true });
    };
  }

  // a disk image in drive B: (no autostart: the program or the user uses it)
  function loadDiskFileB(f, slot) {
    const i = slot === undefined ? drives[1].active : slot;
    const old = drives[1].active;
    storeSlot(1, i, f);
    drives[1].active = i;
    mountDrive(1);
    if (old !== i) persistSlot(1, old);
    saveDiskActive();
    renderDrives();
    setMessage(T('Lemez a B: meghajtóban: ') + f.name);
  }

  function loadDiskFile(f, slot) {
    const i = slot === undefined ? drives[0].active : slot;
    const old = drives[0].active;
    storeSlot(0, i, f);
    drives[0].active = i;
    syncDiskNames();
    if (old !== i) { api.setDisk(0, ''); persistSlot(0, old); }
    saveDiskActive();
    renderDrives();
    if (machine.type === 1) {
      if (tapeName) {
        api.setTape('');
        tapeName = '';
        $('tape-name').textContent = T('nincs kazetta');
      }
      loadTvcDisk(f.bytes);
    } else {
      const noExdos = !machine.roms.some((r) => r[0].startsWith('exdos'));
      if (noExdos && autoMachine()) {
        applyMachine(MACHINES.find((x) => x.id === 'ep128uk-exdos'));
        $('machine').value = machine.id;
      } else if (noExdos) {
        // the disk goes into the drive, but this machine has no disk ROM
        check(api.setDisk(0, '/disk/' + diskName), T('lemez'));
        setMessage(T('Lemez az A: meghajtóban; a használatához EXDOS-os gép kell') + AUTO_OFF(), true);
        return;
      }
      check(api.setDisk(0, '/disk/' + diskName), T('lemez'));
      setMessage(T('Lemez az A: meghajtóban'));
      if (diskStart) {
        // the link's start=NAME: LOAD "NAME" (a machine code program starts
        // by itself), then RUN at BASIC's "ok" (a BASIC program)
        startAutostart(':def_dev_disk\nload "' + diskStart + '"\n', null);
        autoTask.then = 'run\n';
      } else {
        startAutostart(':def_dev_disk\n:dir\n', null);
      }
    }
  }

  // writes program files to the FILE: directory; returns the names of the
  // files that can be started
  function storeProgramFiles(files) {
    const startable = [];
    const stored = [];
    lastStoredFiles = stored;
    for (const f of files) {
      let name = hostName(f.name);
      if (machine.type === 1 && !extOf(name)) name += '.cas';
      M.FS.writeFile('/files/' + name, f.bytes);
      stored.push(name);
      if (isStartable(name)) startable.push(name);
    }
    pickQueue = startable.length ? stored.filter((n) => !isStartable(n)) : [];
    listFiles();
    // a single file is started even if its extension is not a known one
    return (startable.length === 0 && stored.length === 1) ? stored : startable;
  }

  // data files (from /files) onto the TVC256k++ card's pendrive (plugged in
  // if needed), into its root as the programs dropped with files
  function putFilesOnCard(names) {
    if (!usbPlugged) {
      usbOn = true;
      try { localStorage.setItem('ep128web.usbOn', '1'); } catch (e) { }
      applyTvcUsb();
    }
    if (!usbPlugged) {
      setMessage(T('A pendrive nem dugható be: ') + names.join(', '), true);
      return;
    }
    const failed = names.filter((f) => !usbPutBytes(f, M.FS.readFile('/files/' + f)));
    saveUsb();
    renderUsb();
    if (failed.length) warnFull(false, failed, () => putFilesOnCard(names));
    else setMessage(T('A TVC256k++ pendrive-jára került: ') + names.join(', '));
  }

  // a warning in a window that stays until it is closed; openLabel / onOpen:
  // an extra button (e.g. to the pendrive's files)
  // extraLabel / onExtra: a second extra button
  function showAlert(title, text, openLabel, onOpen, extraLabel, onExtra) {
    const dlg = $('alert-dlg');
    if (!dlg) { setMessage(text, true); return; }
    $('alert-title').textContent = title;
    $('alert-text').textContent = text;
    const open = $('alert-open');
    open.hidden = !openLabel;
    open.textContent = openLabel || '';
    open.onclick = () => { dlg.close(); if (onOpen) onOpen(); };
    const extra = $('alert-extra');
    if (extra) {
      extra.hidden = !extraLabel;
      extra.textContent = extraLabel || '';
      extra.onclick = () => { dlg.close(); if (onExtra) onExtra(); };
    }
    $('alert-ok').onclick = () => dlg.close();
    $('alert-close').onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
    $('alert-ok').focus();
  }
  // the warning of a full pendrive / SD card: in a window and the status line
  // at most 1 MB free: full for the files that did not fit
  const mediaFull = (sd) => (sd ? api.sdInfo(1) : api.usbInfo(1)) < 1024;
  // retry: what to do again once there is room (start the program again);
  // the window offers a bigger card (formatted again, the files kept), and
  // the Újra button of the card's group retries after files were deleted.
  // Nothing is ever deleted from the card without the user.
  function warnFull(sd, failed, retry) {
    const text = fullWarning(sd, failed);
    setMessage(text, true);
    const title = !mediaFull(sd) ? T('Nem sikerült felrakni') : sd ? T('Megtelt az SD kártya') : T('Megtelt a pendrive');
    if (retry) setRetry(sd, retry, failed[0]);
    const next = (mediaFull(sd) || tooBig(sd, failed)) ? nextMediaSize(sd) : 0;
    showAlert(title, text,
              sd ? T('SD kártya megnyitása') : T('Pendrive megnyitása'), () => {
                const tab = document.querySelector('#panel .tabs button[data-tab="disk"]');
                if (tab) tab.click();
                const g = $(sd ? 'sd-group' : 'usb-group');
                if (g) g.scrollIntoView({ block: 'start', behavior: 'smooth' });
              },
              next ? F(retry ? 'Nagyobb ({0} MB) és újra' : 'Nagyobb ({0} MB)', next) : null, () => {
                if (sd) resizeSd(next); else resizeUsb(next);
                setMessage(F(sd ? 'Az SD kártya mérete: {0} MB, a fájlok megmaradtak' : 'A pendrive mérete: {0} MB, a fájlok megmaradtak', next));
                if (retry) { setRetry(sd, null); retry(); }
              });
  }

  // a file in /files that did not fit is bigger than the free space
  function tooBig(sd, failed) {
    const free = (sd ? api.sdInfo(1) : api.usbInfo(1)) * 1024;
    return failed.some((f) => { try { return M.FS.stat('/files/' + f).size > free; } catch (e) { return false; } });
  }

  // the next size of the card's Méret list (0: it is the biggest)
  function nextMediaSize(sd) {
    const cur = sd ? sdSize : usbSize;
    const sizes = Array.from($(sd ? 'sd-size' : 'usb-size').options).map((o) => Number(o.value)).sort((a, b) => a - b);
    return sizes.find((v) => v > cur) || 0;
  }

  // the Újra button of the pendrive / SD card group: shown while something
  // did not fit; fn null hides it
  function setRetry(sd, fn, name) {
    const b = $(sd ? 'sd-retry' : 'usb-retry');
    if (!b) return;
    b.hidden = !fn;
    b.textContent = fn ? F('▶ Újra: {0}', name || '') : '';
    b.onclick = fn ? () => { setRetry(sd, null); fn(); } : null;
  }

  // the warning when the pendrive (or the NanoSD card's SD card) is full:
  // what did not fit, the space, what to do
  function fullWarning(sd, failed) {
    const info = sd ? api.sdInfo : api.usbInfo;
    const free = info(1), total = info(0);
    const names = failed.slice(0, 4).join(', ') + (failed.length > 4 ? F(' és még {0}', failed.length - 4) : '');
    if (!mediaFull(sd))
      return F('Nem sikerült felrakni: {0} (a név nem megengedett, vagy túl nagy a fájl; szabad: {1}).',
               names, fmtSize(Math.max(0, free) * 1024));
    return F(sd ? 'Megtelt az SD kártya (szabad: {0} / {1}), nem fért rá: {2}. Törölj róla fájlokat, vagy válassz nagyobb méretet (Lemezek fül, SD kártya).'
                : 'Megtelt a pendrive (szabad: {0} / {1}), nem fért rá: {2}. Törölj róla fájlokat, vagy válassz nagyobb méretet (Lemezek fül, USB pendrive).',
             fmtSize(Math.max(0, free) * 1024), fmtSize(Math.max(0, total) * 1024), names);
  }

  // the files of the last drop (in /files), copied to the TVC256k++ card's
  // PSRAM drive when the card loads the program
  let lastStoredFiles = [];

  // TVC with the TVC256k++ card: the program and the files dropped with it go
  // to the card's PSRAM drive and LOAD runs through the card, so the program
  // sees the card (its drives, functions, graphics) like on the real machine
  function startProgramOnCard(name) {
    let base = name.replace(/\.cas$/i, '');
    const retry = () => startProgramOnCard(name);
    setRetry(false, null);
    let files = lastStoredFiles.includes(name) ? casFirstNames(lastStoredFiles) : [name];
    if (!isTypable(base, 1)) {
      base = sanitizeName(base).replace(/\./g, '-') || 'program';
      files.unshift(base + '.cas');
      M.FS.writeFile('/files/' + base + '.cas', M.FS.readFile('/files/' + name));
      listFiles();
    }
    // as on the real card: the files go to the USB pendrive (plugged in now if
    // needed); the PSRAM is left to the programs, which often use it as memory
    if (!usbPlugged) {
      usbOn = true;
      try { localStorage.setItem('ep128web.usbOn', '1'); } catch (e) { }
      applyTvcUsb();
    }
    if (usbPlugged) {
      const failed = files.filter((f) => !usbPutBytes(f, M.FS.readFile('/files/' + f)));
      saveUsb();
      renderUsb();
      if (failed.includes(name) || failed.includes(base + '.cas')) {
        // without the program itself LOAD would find an old copy, or nothing
        warnFull(false, failed, retry);
        return;
      }
      // the warning stays after the start (the autostart's messages would hide it)
      startAutostart('load "' + base + '"\n', failed.length ? () => setMessage(fullWarning(false, failed), true) : null,
                     false, tvcRedirectFor(SLOT_CARD256), () => api.cardSelectDrive(0));
      if (failed.length) warnFull(false, failed, retry);
      return;
    }
    const prepare = () => {
      const failed = files.filter((f) => api.cardPutFile(f, '/files/' + f) !== 0);
      if (failed.length)
        setMessage(T('Nem fért a kártya PSRAM drive-jára: ') + failed.join(', '), true);
    };
    startAutostart('load "' + base + '"\n', null, false, tvcRedirectFor(SLOT_CARD256), prepare);
  }

  // the browser's mouse becomes the machine's mouse while the pointer is
  // locked to the screen (the button starts it, Esc ends it): on the
  // Enterprise the EnterMice / PS/2 mouse of ep128emu, on the TVC the
  // TVC256k++ card's USB mouse
  // the TVC's mouse: the TVC256k++ card's USB mouse, or an Amiga mouse on
  // a GameCard joystick connector (3 or 4); the setting picks one when both
  // cards are installed
  let tvcMouse = 'card256', amigaSens = 1;
  try {
    tvcMouse = localStorage.getItem('ep128web.tvcMouse') || 'card256';
    amigaSens = Number(localStorage.getItem('ep128web.amigaSens')) || 1;
  } catch (e) { }
  // what the TVC's mouse is now: 'card256', 'gc3', 'gc4' or '' (no card)
  function tvcMouseMode() {
    if (!machine || machine.type !== 1) return '';
    const card = tvcSlotOf(SLOT_CARD256) >= 0, gc = tvcSlotOf(SLOT_GAMECARD) >= 0;
    if (gc && (tvcMouse === 'gc3' || tvcMouse === 'gc4')) return tvcMouse;
    if (card) return 'card256';
    return gc ? (tvcMouse === 'gc4' ? 'gc4' : 'gc3') : '';
  }
  // the Amiga mouse is in its connector while the mouse is captured (the
  // joystick of that connector does not work meanwhile)
  let amigaAcc = [0, 0];
  function applyAmigaMouse(on) {
    const m = tvcMouseMode();
    amigaAcc = [0, 0];
    if (api && api.amigaMouseEnable) api.amigaMouseEnable(on && m.startsWith('gc') ? 1 : 0, m === 'gc4' ? 1 : 0);
  }
  function amigaMove(dx, dy, buttons) {
    amigaAcc[0] += dx * amigaSens;
    amigaAcc[1] += dy * amigaSens;
    const sx = Math.trunc(amigaAcc[0]), sy = Math.trunc(amigaAcc[1]);
    amigaAcc[0] -= sx;
    amigaAcc[1] -= sy;
    api.amigaMouse(sx, sy, buttons & 1);
  }
  function setTvcMouse(mode, sens) {
    if (mode !== undefined && mode !== null) {
      if (!['card256', 'gc3', 'gc4'].includes(mode)) throw new Error('TVC mouse: card256, gc3 or gc4');
      tvcMouse = mode;
      try { localStorage.setItem('ep128web.tvcMouse', mode); } catch (e) { }
    }
    if (sens !== undefined && sens !== null) {
      amigaSens = Math.min(4, Math.max(0.25, Number(sens) || 1));
      try { localStorage.setItem('ep128web.amigaSens', String(amigaSens)); } catch (e) { }
    }
    const a = $('tvc-mouse'), b = $('amiga-sens');
    if (a) a.value = tvcMouse;
    if (b) b.value = String(amigaSens);
    applyAmigaMouse(document.pointerLockElement === canvas || amigaApiOn);
    updateMouseButton();
  }
  let amigaApiOn = false;               // ep.amigaMouse() plugged it in

  function setupMouse() {
    const btn = $('btn-mouse');
    if (!btn) return;
    const tm = $('tvc-mouse'), ts = $('amiga-sens');
    if (tm) tm.onchange = () => { setTvcMouse(tm.value); canvas.focus({ preventScroll: true }); };
    if (ts) ts.onchange = () => { setTvcMouse(null, ts.value); canvas.focus({ preventScroll: true }); };
    setTvcMouse();
    const toCard = (b) => (b & 1) | ((b & 4) >> 1) | ((b & 2) << 1);   // left, middle, right
    let buttons = 0;
    const locked = () => document.pointerLockElement === canvas;
    const isEP = () => machine && machine.type === 0;
    btn.onclick = () => {
      if (!ready) return;
      canvas.focus({ preventScroll: true });
      if (canvas.requestPointerLock) canvas.requestPointerLock();
    };
    document.addEventListener('pointerlockchange', () => {
      btn.classList.toggle('on', locked());
      const amiga = !isEP() && tvcMouseMode().startsWith('gc');
      if (locked()) {
        setMessage(isEP() ? T('Egér az Enterprise-on – kilépés: Esc')
          : amiga ? F(T('Amiga-egér a GameCard {0}. joystick-csatlakozóján – kilépés: Esc'), tvcMouseMode() === 'gc4' ? 4 : 3)
          : T('Egér a TVC256k++ kártyán – kilépés: Esc'));
      } else { buttons = 0; if (ready) { api.setMouse(0, 0, 0, 0); if (amiga) api.amigaMouse(0, 0, 0); } setMessage(''); }
      // TVC256k++: one USB port, the mouse is in it only while captured;
      // the Amiga mouse: in its joystick connector only while captured
      if (ready && !isEP()) {
        api.cardMouse(locked() && !amiga ? 1 : 0);
        applyAmigaMouse(locked() || amigaApiOn);
      }
    });
    canvas.addEventListener('mousemove', (e) => {
      if (!locked() || !ready) return;
      if (!isEP() && tvcMouseMode().startsWith('gc')) { amigaMove(e.movementX | 0, e.movementY | 0, buttons); return; }
      // ep128emu takes the movement as previous - current position
      if (isEP()) api.setMouse(-(e.movementX | 0), -(e.movementY | 0), buttons, 0);
      else api.setMouse(e.movementX | 0, e.movementY | 0, buttons, 0);
    });
    const onButton = (e) => {
      if (!locked() || !ready) return;
      buttons = isEP() ? e.buttons & 0x1F : toCard(e.buttons);
      if (!isEP() && tvcMouseMode().startsWith('gc')) api.amigaMouse(0, 0, buttons & 1);
      else api.setMouse(0, 0, buttons, 0);
      e.preventDefault();
    };
    canvas.addEventListener('mousedown', onButton);
    canvas.addEventListener('mouseup', onButton);
    canvas.addEventListener('contextmenu', (e) => { if (locked()) e.preventDefault(); });
    // the wheel (Enterprise): 1 up, 2 down, 4 left, 8 right
    canvas.addEventListener('wheel', (e) => {
      if (!locked() || !ready) return;
      e.preventDefault();
      if (!isEP()) return;
      const w = (e.deltaY < 0 ? 1 : e.deltaY > 0 ? 2 : 0) | (e.deltaX < 0 ? 4 : e.deltaX > 0 ? 8 : 0);
      if (w) api.setMouse(0, 0, buttons, w);
    }, { passive: false });
    updateMouseButton();
  }

  // the mouse button is shown on the Enterprise, and on the TVC when the
  // TVC256k++ card or the GameCard (Amiga mouse) is installed
  function updateMouseButton() {
    const btn = $('btn-mouse');
    if (!btn) return;
    const m = tvcMouseMode();
    btn.hidden = !(machine && (machine.type === 0 || m));
    btn.title = machine && machine.type === 0 ? T('Egér az Enterprise-nak (kilépés: Esc)')
      : m.startsWith('gc') ? F(T('Amiga-egér a GameCard {0}. joystick-csatlakozóján (kilépés: Esc)'), m === 'gc4' ? 4 : 3)
      : T('Egér a TVC256k++ kártyának (kilépés: Esc)');
    // the choice matters only with both cards
    const row = $('tvc-mouse-row');
    if (row) row.hidden = !(machine && machine.type === 1 && tvcSlotOf(SLOT_GAMECARD) >= 0);
  }

  // --- demo recording: the machine's state, then the keyboard and mouse
  // events; the .ep128d file is loaded like a snapshot and plays itself ---
  let demoRec = false;
  function demoFileName() {
    return 'demo-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.ep128d';
  }
  function saveDemo(auto) {
    demoRec = false;
    $('btn-demo').classList.remove('on');
    if (api.demoRecord(0, '/tmp/demo.ep128d') !== 0) {
      setMessage(T('A demó mentése nem sikerült'), true);
      return;
    }
    download(M.FS.readFile('/tmp/demo.ep128d'), demoFileName());
    try { M.FS.unlink('/tmp/demo.ep128d'); } catch (e) { }
    setMessage(auto ? T('A demófelvétel leállt (magnó- vagy lemezművelet), a demó letöltődött')
                    : T('A demó letöltődött; betöltve (mint egy pillanatképet) lejátssza magát'));
  }
  function toggleDemo() {
    if (!ready) return;
    if (demoRec) { saveDemo(false); return; }
    if (check(api.demoRecord(1, ''), T('demó'))) return;
    demoRec = true;
    $('btn-demo').classList.add('on');
    setMessage(T('Demó felvétele: a billentyűk és az egér; lemez és FILE: nem használható közben'));
  }
  // called with the status: the recording stops by itself at tape or disk I/O
  function pollDemo() {
    if (!demoRec) return;
    const st = api.demoState();
    if (st & 4) saveDemo(true);
    else if (!(st & 1)) { demoRec = false; $('btn-demo').classList.remove('on'); }
  }

  // TVC "Automatikus indítás" (Gép menu): the program header gets the AutoRun
  // flag (FFh) before LOAD, so that programs without it start too. Only the
  // copy on the FILE: device / the card is changed, never the user's file.
  // linkAutorun: the link's ar= (1 / 0) overrides the setting for the
  // link's program, until the user loads something else
  let linkAutorun = null, inShare = false;
  function tvcForceAutorun(path) {
    let on = linkAutorun;
    if (on === null) { try { on = localStorage.getItem('ep128web.tvcAutorun') === '1'; } catch (e) { return; } }
    if (!on) return;
    let b;
    try { b = M.FS.readFile(path); } catch (e) { return; }
    // the 16-byte program header (00h, 01h = program, length, AutoRun) after
    // the 128-byte CAS header (11h / 01h), or at the start of the file
    let off = -1;
    if (b.length >= 144 && (b[0] === 0x11 || b[0] === 0x01) && b[128] === 0 && b[129] === 1) off = 128;
    else if (b.length >= 16 && b[0] === 0 && b[1] === 1) off = 0;
    if (off < 0 || b[off + 4] === 0xFF) return;
    b[off + 4] = 0xFF;
    M.FS.writeFile(path, b);
  }

  function startProgram(name) {
    let cmd;
    if (machine.type === 1 && tvcSlotOf(SLOT_CARD256) >= 0 && extOf(name) === 'cas') {
      tvcForceAutorun('/files/' + name);
      if (tapeName) {
        api.setTape('');
        tapeName = '';
        $('tape-name').textContent = T('nincs kazetta');
      }
      startProgramOnCard(name);
      return;
    }
    if (machine.type === 1 && nanoSdPreferred() && extOf(name) === 'cas') {
      tvcForceAutorun('/files/' + name);
      if (tapeName) {
        api.setTape('');
        tapeName = '';
        $('tape-name').textContent = T('nincs kazetta');
      }
      startProgramOnNanoSd(name);
      return;
    }
    if (machine.type === 1) {
      if (tvcSlotOf(SLOT_FILEIO) < 0) {
        setMessage(T('A .cas programokhoz tegyél FILE: kártyát egy bővítőportba (Bővítőportok)'), true);
        return;
      }
      if (tapeName) {
        api.setTape('');
        tapeName = '';
        $('tape-name').textContent = T('nincs kazetta');
      }
      setTvcRedirect(tvcRedirectFor(SLOT_FILEIO));
      tvcForceAutorun('/files/' + name);     // before the copy below, if one is made
      let base = name.replace(/\.cas$/i, '');
      if (!isTypable(base, 1)) {
        // the name cannot be typed: start it through a copy with a simple name
        base = sanitizeName(base).replace(/\./g, '-') || 'program';
        M.FS.writeFile('/files/' + base + '.cas', M.FS.readFile('/files/' + name));
        listFiles();
      }
      cmd = 'load "' + base + '"\n';
    } else {
      let fname = name;
      if (!isTypable(fname, 0)) {
        fname = sanitizeName(fname);
        M.FS.writeFile('/files/' + fname, M.FS.readFile('/files/' + name));
        listFiles();
      }
      // EXOS file header: 00h, type (04h = BASIC program, 05h = machine code)
      const head = M.FS.readFile('/files/' + fname).subarray(0, 2);
      const isBasic = extOf(fname) === 'bas' || (head[0] === 0 && head[1] === 4);
      // FILE: as default device, so that further files are loaded from there
      cmd = ':def_dev_file\n' + (isBasic ? 'run' : 'load') + ' "file:' + fname + '"\n';
    }
    startAutostart(cmd, null, false);
  }

  // lets the user choose which program to start when several were loaded
  function choosePrograms(names) {
    const box = $('chooser');
    const title = $('chooser-title');
    const desc = $('chooser-desc');
    const list = $('chooser-list');
    if (title) title.textContent = T('Melyik programot indítsam?');
    if (desc) desc.textContent = (machine.type === 1 && tvcSlotOf(SLOT_CARD256) >= 0)
      ? T('Az összes fájl a TVC256k++ kártya PSRAM drive-jára kerül, így a program futás közben is betöltheti a többit.')
      : T('Az összes fájl a FILE: eszközre került, így a program futás közben is betöltheti a többit.');
    list.textContent = '';
    for (const n of names) {
      const b = document.createElement('button');
      b.textContent = n;
      b.onclick = () => {
        box.hidden = true;
        if (shareSrc) shareSrc.start = n;   // the share link starts the same one
        startProgram(n);
        canvas.focus({ preventScroll: true });
      };
      list.appendChild(b);
    }
    showChooser(box);
  }

  // shows a chooser over the emulator screen, scrolled into view (the
  // program catalog below the screen may be scrolled away from it)
  function showChooser(box) {
    box.hidden = false;
    box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const first = box.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }

  function chooseCasOrWav(casFiles, wavFiles, onChoose) {
    const box = $('chooser');
    const title = $('chooser-title');
    const desc = $('chooser-desc');
    const list = $('chooser-list');
    if (title) title.textContent = T('CAS vagy WAV formátum?');
    if (desc) desc.textContent = T('A betöltött ZIP archívumban CAS és WAV formátum is található. Melyiket szeretnéd elindítani?');
    list.textContent = '';

    for (const f of casFiles) {
      const b = document.createElement('button');
      b.textContent = '💾 CAS: ' + f.name;
      b.onclick = () => {
        box.hidden = true;
        onChoose('cas', f);
        canvas.focus({ preventScroll: true });
      };
      list.appendChild(b);
    }

    for (const f of wavFiles) {
      const b = document.createElement('button');
      b.textContent = '📼 WAV: ' + f.name;
      b.onclick = () => {
        box.hidden = true;
        onChoose('wav', f);
        canvas.focus({ preventScroll: true });
      };
      list.appendChild(b);
    }

    showChooser(box);
  }

  async function loadFiles(fileList) {
    resumeAudio();
    if (!inShare) linkAutorun = null;
    {
      const list = Array.from(fileList);
      shareSrc = list.length === 1 && !['rom', 'bin'].includes(extOf(list[0].name)) ? { file: list[0] } : null;
    }
    try {
      // read everything, expanding ZIP archives
      const files = [];
      for (const file of Array.from(fileList)) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        // a ZIP by its name, or by its content when the name has no
        // extension (e.g. a download address such as .../lemmings-tvc)
        const zipMagic = bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 3 && bytes[3] === 4;
        if (extOf(file.name) === 'zip' || (!extOf(file.name) && zipMagic)) files.push(...await unzip(bytes));
        else files.push({ name: file.name, bytes });
      }
      const of = (kind) => files.filter((f) => fileKind(f) === kind);
      // ROMs first, so that a ROM package and a program can be dropped together
      for (const f of of('rom')) loadROMFile(f);
      for (const f of of('cardflash')) loadCardFlash(f);
      if (!files.some((f) => !['rom', 'cardflash'].includes(fileKind(f)))) return;
      if (!ready) {
        setMessage(T('Először a ROM-okat kell betölteni'), true);
        return;
      }

      const casFiles = files.filter((f) => extOf(f.name) === 'cas');
      const wavFiles = files.filter((f) => extOf(f.name) === 'wav');

      // the link's start= names one of them: no question (a name without
      // extension picks the CAS)
      const want = startWanted ? String(startWanted).trim().toLowerCase().replace(/^.*\//, '') : null;
      const startPick = (list) => {
        if (!want) return null;
        const byName = new Map(list.map((f) => [f.name.replace(/^.*\//, ''), f]));
        const hit = findStartFile(want, Array.from(byName.keys()));
        return hit ? byName.get(hit) : null;
      };
      const wantCas = casFiles.length && wavFiles.length ? startPick(casFiles) : null;
      const wantWav = casFiles.length && wavFiles.length && !wantCas ? startPick(wavFiles) : null;
      if (wantCas) {
        if (tapeName) {
          api.setTape('');
          tapeName = '';
          $('tape-name').textContent = T('nincs kazetta');
        }
        processLoadedFiles(files.filter((f) => extOf(f.name) !== 'wav'));
      } else if (wantWav) {
        startWanted = null;
        processLoadedFiles([wantWav, ...files.filter((f) => extOf(f.name) !== 'cas' && f !== wantWav)]);
      } else if (casFiles.length > 0 && wavFiles.length > 0) {
        chooseCasOrWav(casFiles, wavFiles, (chosenType, chosenFile) => {
          let chosenFiles;
          if (chosenType === 'cas') {
            if (tapeName) {
              api.setTape('');
              tapeName = '';
              $('tape-name').textContent = T('nincs kazetta');
            }
            chosenFiles = files.filter((f) => extOf(f.name) !== 'wav');
          } else {
            chosenFiles = [chosenFile, ...files.filter((f) => extOf(f.name) !== 'cas' && f !== chosenFile)];
          }
          processLoadedFiles(chosenFiles);
        });
        return;
      } else {
        processLoadedFiles(files);
      }
    } catch (e) {
      console.error(e);
      setMessage(T(String(e.message || e)), true);
    }
    canvas.focus({ preventScroll: true });
  }

  const hasEpProg = (progs) => progs.some((f) => ['com', 'prg', 'ep', 'exe', 'app'].includes(extOf(f.name)));
  const hasEpTape = (tapes) => tapes.some((f) => ['tap', 'tzx', 'cdt'].includes(extOf(f.name)));
  const hasTvcFiles = (progs, tapes) => progs.some((f) => extOf(f.name) === 'cas') ||
                                        tapes.some((f) => extOf(f.name) === 'wav');

  // the file to start, given by the share link's start parameter: one of
  // the stored names, case-insensitively, with or without its extension, or
  // a file in a ZIP's folder (stored as folder_name)
  let startWanted = null;
  let diskStart = null;                 // start= for a disk image: LOAD, RUN
  function findStartFile(want, names) {
    // a "+" written into a link by hand arrives as a space (URL query
    // rules): the two are the same here (e.g. start=Game-64+.cas)
    const w = String(want).trim().toLowerCase().replace(/ /g, '+');
    const strip = (n) => n.replace(/\.[^.]*$/, '');
    names = names.map((n) => [n, n.replace(/ /g, '+')]);
    const pick = (f) => { const h = names.find(([, n]) => f(n)); return h ? h[0] : null; };
    return pick((n) => n.toLowerCase() === w) ||
           pick((n) => n.toLowerCase().endsWith('_' + w)) ||
           pick((n) => strip(n.toLowerCase()) === w) ||
           pick((n) => strip(n.toLowerCase()).endsWith('_' + w)) || null;
  }

  function processLoadedFiles(files) {
    const of = (kind) => files.filter((f) => fileKind(f) === kind);
    const cartridges = of('cartridge');
    const snapshots = of('snapshot');
    const tapes = of('tape');
    const disks = of('disk');
    const progFiles = of('program');

    if (cartridges.length) {
      loadCartridgeFile(cartridges[0]);
      return;
    }

    // Only switch to Enterprise if explicit Enterprise program or Enterprise tape (.tap, .tzx, .cdt)
    if (machine.type === 1) {
      // a TVC program (.cas, .wav) among the files: they are for the TVC,
      // even if some of them (e.g. data files) have an Enterprise extension
      const tvcToo = hasTvcFiles(progFiles, tapes);
      const isEpProg = !tvcToo && hasEpProg(progFiles);
      const isEpTape = !tvcToo && hasEpTape(tapes);
      if ((isEpProg || isEpTape) && !autoMachine()) {
        setMessage(T('Enterprise-ra való fájl, a TVC nem tudja betölteni') + AUTO_OFF(), true);
        return;
      }
      if (isEpProg || isEpTape) {
        const ep = MACHINES.find((x) => x.id === 'ep128hu-exdos') || MACHINES.find((x) => x.id === 'ep128uk-exdos');
        if (ep) applyMachine(ep);
      }
    } else if (machine.type === 0) {
      const isTvcProg = progFiles.some((f) => extOf(f.name) === 'cas');
      const isTvcTape = tapes.some((f) => extOf(f.name) === 'wav');
      if ((isTvcProg || isTvcTape) && !autoMachine()) {
        setMessage(T('TVC-re való fájl, az Enterprise nem tudja betölteni') + AUTO_OFF(), true);
        return;
      }
      if (isTvcProg || isTvcTape) {
        const tvc = MACHINES.find((x) => x.id === DEFAULT_TVC) || MACHINES.find((x) => x.type === 1);
        if (tvc) applyMachine(tvc);
      }
    }

    // all other files go to the FILE: directory, so that programs which
    // load further files at run time find them there
    const startable = storeProgramFiles(progFiles);
    // the program to start, given by the link (#...&start=NAME.CAS)
    const want = startWanted;
    startWanted = null;
    const wanted = want ? findStartFile(want, lastStoredFiles) : null;
    if (want && !wanted && progFiles.length) setMessage(T('Nincs ilyen fájl a betöltöttek között: ') + want, true);
    if (snapshots.length) {
      loadSnapshotFile(snapshots[0]);
    } else if (disks.length && !wanted) {
      // (with start= naming a program file next to the disk image, that
      // program starts instead, below)
      // with two disk images, the second one goes into drive B: (in name
      // order, e.g. disk1 -> A:, disk2 -> B:, whatever order the browser
      // gives them in)
      disks.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
      if (disks.length > 1) loadDiskFileB(disks[1]);
      // the link's start=: that program of the disk is loaded and run
      diskStart = want && !wanted ? want : null;
      loadDiskFile(disks[0]);
      diskStart = null;
      if (disks.length > 1) {
        // the message names both drives
        const shown = statusMsg.textContent;
        const both = 'A: ' + disks[0].name + ', B: ' + disks[1].name;
        const isError = !!shown && !statusMsg.style.color;   // an error stays as it is
        if (!isError) setMessage(shown ? shown + ' · ' + both : both);
      }
    } else if (tapes.length) {
      loadTapeFile(tapes[0]);
    } else if (machine.type === 1 && tvcSlotOf(SLOT_CARD256) >= 0 && !startable.some(isStartable)) {
      // TVC256k++: data files (no .cas program among them) go to the card's
      // pendrive for the programs that open them, nothing is loaded
      putFilesOnCard(lastStoredFiles);
    } else if (machine.type === 1 && nanoSdPreferred() && !startable.some(isStartable)) {
      putFilesOnSd(lastStoredFiles);      // the same with the NanoSD card's SD card
    } else if (wanted) {
      startProgram(wanted);
    } else if (startable.length === 1) {
      startProgram(startable[0]);
    } else if (startable.length > 1) {
      choosePrograms(startable.sort());
    } else if (progFiles.length) {
      setMessage(T('Fájlok a FILE: eszközre másolva: ') + progFiles.map((f) => f.name).join(', '));
    }
  }

  // --------------------------------------------------------------------------
  // Screenshot, video and sound recording

  function stampName(ext) {
    return 'ep128-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.' + ext;
  }

  // the screen at 4:3 (the canvas has half the lines, the page stretches it)
  const recCanvas = document.createElement('canvas');
  const recCtx = recCanvas.getContext('2d', { alpha: false });
  function drawRecCanvas() {
    if (recCanvas.width !== canvas.width || recCanvas.height !== canvas.height * 2) {
      recCanvas.width = canvas.width;
      recCanvas.height = canvas.height * 2;
    }
    const fx = $('crt').value;
    if (screenFxOn) {
      // the WebGL filter's picture, as shown on the page
      recCtx.imageSmoothingEnabled = true;
      recCtx.drawImage($('screen-gl'), 0, 0, recCanvas.width, recCanvas.height);
      return;
    }
    recCtx.imageSmoothingEnabled = fx === 'crt';
    recCtx.filter = fx === 'crt' ? 'blur(0.5px) brightness(1.25) contrast(1.08) saturate(1.15)' : 'none';
    recCtx.drawImage(canvas, 0, 0, recCanvas.width, recCanvas.height);
    recCtx.filter = 'none';
    if (fx === 'scan' || fx === 'crt') drawCrtLayers(recCtx, recCanvas.width, recCanvas.height, fx);
  }

  // the screen effect of the page (#crt-fx in style.css) drawn into a
  // recording frame: each emulated line is two rows there, the second one
  // is darkened; CRT: shadow mask, vignette and rounded corners as well
  let crtLayers = null;
  function drawCrtLayers(x, w, h, fx) {
    const key = fx + w + 'x' + h;
    if (!crtLayers || crtLayers.key !== key) {
      const pat = (pw, ph, draw) => {
        const c = document.createElement('canvas');
        c.width = pw;
        c.height = ph;
        draw(c.getContext('2d'));
        return x.createPattern(c, 'repeat');
      };
      const vig = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
      vig.addColorStop(0.6, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.5)');
      crtLayers = {
        key,
        scan: pat(1, 2, (c) => { c.fillStyle = fx === 'crt' ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.35)'; c.fillRect(0, 1, 1, 1); }),
        mask: pat(3, 1, (c) => {
          ['rgba(255,0,0,0.06)', 'rgba(0,255,0,0.06)', 'rgba(0,0,255,0.06)'].forEach((col, i) => { c.fillStyle = col; c.fillRect(i, 0, 1, 1); });
        }),
        vig
      };
    }
    const l = crtLayers;
    x.fillStyle = l.scan;
    x.fillRect(0, 0, w, h);
    if (fx !== 'crt') return;
    x.fillStyle = l.mask;
    x.fillRect(0, 0, w, h);
    x.fillStyle = l.vig;
    x.fillRect(0, 0, w, h);
    // the rounded corners of the tube (18 / 24 px on a 1068 x 912 view)
    const rx = w * 0.017, ry = h * 0.026;
    x.fillStyle = '#000';
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      x.save();
      x.translate(sx > 0 ? 0 : w, sy > 0 ? 0 : h);
      x.scale(sx, sy);
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(rx, 0);
      x.ellipse(rx, ry, rx, ry, 0, -Math.PI / 2, -Math.PI, true);
      x.closePath();
      x.fill();
      x.restore();
    }
  }

  function saveScreenshot() {
    if (!ready) return;
    drawRecCanvas();
    recCanvas.toBlob((blob) => {
      if (blob) blob.arrayBuffer().then((b) => download(new Uint8Array(b), stampName('png')));
    }, 'image/png');
  }

  const recTime = (t0) => {
    const s = Math.floor((performance.now() - t0) / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  // 16 bit stereo WAV from the recorded float samples
  function wavFile(chunks, frames, rate) {
    const out = new DataView(new ArrayBuffer(44 + frames * 4));
    const str = (o, t) => { for (let i = 0; i < t.length; i++) out.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); out.setUint32(4, 36 + frames * 4, true); str(8, 'WAVE');
    str(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
    out.setUint16(22, 2, true); out.setUint32(24, rate, true);
    out.setUint32(28, rate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true);
    str(36, 'data'); out.setUint32(40, frames * 4, true);
    let o = 44;
    for (const c of chunks)
      for (let i = 0; i < c.length; i++, o += 2)
        out.setInt16(o, Math.round(Math.max(-1, Math.min(1, c[i])) * 32767), true);
    return new Uint8Array(out.buffer);
  }

  let audioRecTimer = 0;
  function toggleAudioRec() {
    const btn = $('btn-audio');
    if (audioRec) {
      const rec = audioRec;
      audioRec = null;
      clearInterval(audioRecTimer);
      btn.classList.remove('on');
      btn.textContent = T('● Hang');
      if (rec.frames) download(wavFile(rec.chunks, rec.frames, sampleRate), stampName('wav'));
      return;
    }
    if (!ready) return;
    resumeAudio();
    audioRec = { chunks: [], frames: 0 };
    const t0 = performance.now();
    btn.classList.add('on');
    btn.textContent = T('■ Hang 0:00');
    audioRecTimer = setInterval(() => { btn.textContent = T('■ Hang ') + recTime(t0); }, 500);
  }

  // the recording types the browser supports: { mp4, webm }
  const VIDEO_TYPES = {
    // H.264 only: a VP9 MP4 does not play everywhere, WebM is better then
    mp4: ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
          'video/mp4;codecs=avc1.42E01F,opus', 'video/mp4;codecs=avc1,opus'],
    webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
  };
  // --- video recording with WebCodecs: every frame of the machine exactly
  // once, stamped with its emulated time (the audio sample position of its
  // end), so the file is a steady 50 fps whatever the monitor (and turbo or
  // a slow computer only changes how long the recording takes); the sound
  // is the emulated sound as it is (like the sound recording). MP4: H.264 +
  // AAC (or Opus), WebM: VP9 / VP8 + Opus, written by the muxers in vendor/
  // (MIT). Without WebCodecs the MediaRecorder below records the canvas.
  let vrec = null;
  let vrecStarting = false;
  const loadedScripts = {};
  function loadScriptOnce(src) {
    if (!loadedScripts[src]) {
      loadedScripts[src] = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.onload = resolve;
        el.onerror = () => { delete loadedScripts[src]; reject(new Error(src)); };
        document.head.appendChild(el);
      });
    }
    return loadedScripts[src];
  }
  async function vrecCodecs(fmt, w, h, sr) {
    const supported = async (E, cfg) => { try { return (await E.isConfigSupported(cfg)).supported; } catch (e) { return false; } };
    const vids = fmt === 'mp4'
      ? [['avc', 'avc1.4d401f'], ['avc', 'avc1.42e01f'], ['avc', 'avc1.640028']]
      : [['V_VP9', 'vp09.00.31.08'], ['V_VP8', 'vp8']];
    let v = null;
    for (const [mux, codec] of vids) {
      const cfg = { codec, width: w, height: h, bitrate: 8000000, framerate: 50 };
      if (mux === 'avc') cfg.avc = { format: 'avc' };
      if (await supported(VideoEncoder, cfg)) { v = { mux, cfg }; break; }
    }
    if (!v) return null;
    const auds = fmt === 'mp4' ? [['aac', 'mp4a.40.2'], ['opus', 'opus']] : [['A_OPUS', 'opus']];
    let a = null;
    for (const [mux, codec] of auds) {
      const cfg = { codec, sampleRate: sr, numberOfChannels: 2, bitrate: 192000 };
      if (await supported(AudioEncoder, cfg)) { a = { mux, cfg }; break; }
    }
    return { v, a };
  }
  // starts it; false: WebCodecs cannot record this format here
  async function vrecStart(fmt) {
    if (!window.VideoEncoder || !window.VideoFrame) return false;
    drawRecCanvas();
    const w = recCanvas.width & ~1, h = recCanvas.height & ~1;
    const sr = sampleRate;
    const codecs = await vrecCodecs(fmt, w, h, sr);
    if (!codecs) return false;
    const audio = codecs.a && window.AudioEncoder && window.AudioData ? codecs.a : null;
    let lib;
    try {
      await loadScriptOnce(fmt === 'mp4' ? 'vendor/mp4-muxer.js' : 'vendor/webm-muxer.js');
      lib = fmt === 'mp4' ? window.Mp4Muxer : window.WebMMuxer;
    } catch (e) {
      return false;
    }
    const target = new lib.ArrayBufferTarget();
    const opts = { target, video: { codec: codecs.v.mux, width: w, height: h, frameRate: 50 },
                   firstTimestampBehavior: fmt === 'mp4' ? 'offset' : 'permissive' };
    if (fmt === 'mp4') opts.fastStart = 'in-memory';
    if (audio) opts.audio = { codec: audio.mux, numberOfChannels: 2, sampleRate: sr };
    const muxer = new lib.Muxer(opts);
    const r = { fmt, muxer, target, w, h, sr, n: 0, error: null, aenc: null,
                frame: document.createElement('canvas'),
                prevPos: -1, spf: 0,
                audBuf: new Float32Array(0), audStart: 0, audEnd: 0, lastAudioPos: 0,
                audReadPos: 0, audOut: 0 };
    r.frame.width = w;
    r.frame.height = h;
    r.frameCtx = r.frame.getContext('2d', { alpha: false });
    const addChunk = (fn, rawFn, fallbackDur) => (c, m) => {
      if (r.error) return;
      try {
        if (fmt === 'mp4' && !(Number.isFinite(c.duration) && c.duration > 0)) {
          const d = new Uint8Array(c.byteLength);
          c.copyTo(d);
          rawFn.call(muxer, d, c.type, c.timestamp, fallbackDur, m);
        } else {
          fn.call(muxer, c, m);
        }
      } catch (e) { r.error = e; }
    };
    r.venc = new VideoEncoder({ output: addChunk(muxer.addVideoChunk, muxer.addVideoChunkRaw, 20000), error: (e) => { r.error = e; } });
    r.venc.configure(codecs.v.cfg);
    if (audio) {
      r.aenc = new AudioEncoder({ output: addChunk(muxer.addAudioChunk, muxer.addAudioChunkRaw, 20000), error: (e) => { r.error = e; } });
      r.aenc.configure(audio.cfg);
    }
    api.audioClear();                   // the sound from here on
    const pos0 = api.audioPos();
    r.audStart = pos0;
    r.audEnd = pos0;
    r.lastAudioPos = pos0;
    r.audReadPos = pos0;
    api.vcap(1);
    vrec = r;
    return true;
  }
  function vrecAppendAudio(r) {
    if (!r.aenc) return;
    const nf = api.audioFrames();
    const curPos = api.audioPos();
    const fresh = Math.min(nf, Math.round(curPos - r.lastAudioPos));
    if (fresh <= 0) return;
    const p = (api.audioBuffer() >> 2) + (nf - fresh) * 2;
    const expectedStart = Math.round(curPos - fresh);
    if (expectedStart > r.audEnd) {
      if (r.audBuf.length < fresh * 2) r.audBuf = new Float32Array(Math.max(fresh * 2, 16384));
      r.audBuf.set(M.HEAPF32.subarray(p, p + fresh * 2), 0);
      r.audStart = expectedStart;
      r.audEnd = expectedStart + fresh;
      if (r.audReadPos < r.audStart) r.audReadPos = r.audStart;
      r.lastAudioPos = curPos;
      return;
    }
    const curLen = r.audEnd - r.audStart;
    const need = (curLen + fresh) * 2;
    if (need > r.audBuf.length) {
      const nb = new Float32Array(Math.max(need, r.audBuf.length * 2 || 16384));
      if (curLen > 0) nb.set(r.audBuf.subarray(0, curLen * 2), 0);
      r.audBuf = nb;
    }
    r.audBuf.set(M.HEAPF32.subarray(p, p + fresh * 2), curLen * 2);
    r.audEnd += fresh;
    r.lastAudioPos = curPos;
  }
  function vrecEmitAudio(r, targetOutTotal, consume) {
    if (!r.aenc) return;
    const outLen = targetOutTotal - r.audOut;
    if (outLen <= 0) return;
    const out = new Float32Array(outLen * 2);
    const maxAvail = r.audEnd - 1 - r.audReadPos;
    if (maxAvail > 0 && r.audEnd - r.audStart >= 2) {
      const use = Math.min(consume, maxAvail);
      const step = use / outLen;
      const lastIdx = r.audEnd - 2;
      for (let j = 0; j < outLen; j++) {
        const s = r.audReadPos + j * step;
        const idx = Math.max(r.audStart, Math.min(Math.floor(s), lastIdx));
        const frac = Math.max(0, Math.min(1, s - idx));
        const o0 = (idx - r.audStart) * 2;
        const o1 = o0 + 2;
        out[j * 2] = r.audBuf[o0] + (r.audBuf[o1] - r.audBuf[o0]) * frac;
        out[j * 2 + 1] = r.audBuf[o0 + 1] + (r.audBuf[o1 + 1] - r.audBuf[o0 + 1]) * frac;
      }
      r.audReadPos += use;
      const drop = Math.floor(r.audReadPos) - r.audStart - 2;
      if (drop > 4096) {
        r.audBuf.copyWithin(0, drop * 2, (r.audEnd - r.audStart) * 2);
        r.audStart += drop;
      }
    }
    const ad = new AudioData({ format: 'f32', sampleRate: r.sr, numberOfFrames: outLen, numberOfChannels: 2,
                               timestamp: Math.round(r.audOut / r.sr * 1e6), data: out });
    r.aenc.encode(ad);
    ad.close();
    r.audOut += outLen;
  }
  // the frames and the sound made since the last call
  function vrecPump() {
    if (!vrec) return;
    const r = vrec;
    if (r.error) { vrecStop(); return; }
    vrecAppendAudio(r);
    const n = api.vcapCount();
    for (let i = 0; i < n; i++) {
      const pos = api.vcapPos(i);
      if (r.n === 0) {
        r.prevPos = pos;
        r.audReadPos = Math.max(r.audStart, pos - 16);
      } else {
        const instSpf = pos - r.prevPos;
        if (instSpf <= 0) continue;
        if (instSpf < r.sr * 0.1) {
          const alpha = r.n < 20 ? 1 / r.n : 0.01;
          r.spf = r.spf ? r.spf * (1 - alpha) + instSpf * alpha : instSpf;
        }
        const spf = r.spf || (r.sr / 50);
        const targetEnd = pos - 16;
        const phaseErr = (targetEnd - r.audReadPos) - spf;
        const corr = Math.max(-0.0015 * spf, Math.min(0.0015 * spf, phaseErr * 0.05));
        vrecEmitAudio(r, Math.round(r.n * r.sr / 50), Math.max(1, spf + corr));
        r.prevPos = pos;
      }
      const p = api.vcapFrame(i);
      // the frame through the page's own picture (crop, screen effect)
      imageData.data.set(M.HEAPU8.subarray(p, p + imageData.data.length));
      ctx.putImageData(imageData, -cropX, 0);
      if (screenFxOn) screenFx.render(canvas);
      drawRecCanvas();
      let src = recCanvas;
      if (recCanvas.width !== r.w || recCanvas.height !== r.h) {
        r.frameCtx.drawImage(recCanvas, 0, 0, r.w, r.h);
        src = r.frame;
      }
      const vf = new VideoFrame(src, { timestamp: r.n * 20000, duration: 20000 });
      r.venc.encode(vf, { keyFrame: r.n % 100 === 0 });
      vf.close();
      r.n++;
    }
    if (n) api.vcapDrop(n);
  }
  // stops it: downloads the file, or (forAi) returns it: {format, mime,
  // frames, seconds, size, bytes}
  async function vrecStop(forAi) {
    const r = vrec;
    if (!r) return;
    vrec = null;
    vrecAppendAudio(r);
    if (!r.error && r.n > 0) vrecEmitAudio(r, Math.round(r.n * r.sr / 50), r.spf || (r.sr / 50));
    api.vcap(0);
    clearInterval(videoRecTimer);
    const btn = $('btn-video');
    btn.classList.remove('on');
    btn.textContent = T('● Videó');
    $('video-fmt').disabled = false;
    try {
      if (!r.error) {
        await r.venc.flush();
        if (r.aenc) await r.aenc.flush();
      }
      if (r.venc.state !== 'closed') r.venc.close();
      if (r.aenc && r.aenc.state !== 'closed') r.aenc.close();
      if (r.error) throw r.error;
      const mime = r.fmt === 'mp4' ? 'video/mp4' : 'video/webm';
      if (!r.n) {
        setMessage(F('Videó: {0} képkocka, 50 fps', 0));
        return forAi ? { format: r.fmt, mime, frames: 0, seconds: 0, size: 0, bytes: null } : undefined;
      }
      r.muxer.finalize();
      const bytes = new Uint8Array(r.target.buffer);
      if (!forAi) download(bytes, stampName(r.fmt));
      setMessage(F('Videó: {0} képkocka, 50 fps', r.n));
      return { format: r.fmt, mime, frames: r.n, seconds: r.n / 50, size: bytes.length, bytes };
    } catch (e) {
      setMessage(T('A videófelvétel nem sikerült: ') + T(String(e.message || e)), true);
      if (forAi) throw e;
    }
  }
  // the record button while the WebCodecs recording runs
  function vrecButtonOn() {
    const btn = $('btn-video');
    $('video-fmt').disabled = true;
    const t0 = performance.now();
    btn.classList.add('on');
    btn.textContent = T('■ Videó 0:00');
    clearInterval(videoRecTimer);
    videoRecTimer = setInterval(() => { btn.textContent = T('■ Videó ') + recTime(t0); }, 500);
  }

  function videoFormats() {
    const r = {};
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return r;
    for (const k in VIDEO_TYPES) {
      const t = VIDEO_TYPES[k].find((x) => MediaRecorder.isTypeSupported(x));
      if (t) r[k] = t;
    }
    return r;
  }

  // screen effect: CSS (pixelated, scanlines, CRT: style.css #crt-fx) or a
  // WebGL filter (screenfx.js: curved CRT, PAL TV, monochrome monitors)
  let screenFx = null, screenFxOn = false;
  function setupCrt() {
    const sel = $('crt');
    let v = 'off';
    try { v = localStorage.getItem('ep128web.crt') || 'off'; } catch (e) { }
    // the WebGL filters: their options are disabled without WebGL; the WebGL
    // context is only made when one of them is chosen first
    const glOk = !!(window.EpScreenFX && window.WebGLRenderingContext);
    for (const o of Array.from(sel.options)) if (o.dataset.gl && !glOk) o.disabled = true;
    const apply = () => {
      const wrap = $('screen-wrap');
      const gl = !!(sel.selectedOptions[0] && sel.selectedOptions[0].dataset.gl);
      if (gl && !screenFx) screenFx = window.EpScreenFX.create($('screen-gl'));
      if (gl && !screenFx) {
        for (const o of Array.from(sel.options)) if (o.dataset.gl) o.disabled = true;
        sel.value = 'off';
      }
      const m = sel.value;
      screenFxOn = !!(screenFx && sel.selectedOptions[0] && sel.selectedOptions[0].dataset.gl);
      wrap.classList.toggle('fx-scan', m === 'scan');
      wrap.classList.toggle('fx-crt', m === 'crt');
      wrap.classList.toggle('fx-pixel', m === 'pixel');
      wrap.classList.toggle('fx-gl', screenFxOn);
      if (screenFx) {
        screenFx.setMode(screenFxOn ? m : '');
        if (screenFxOn) screenFx.render(canvas);
      }
    };
    const valid = Array.from(sel.options).filter((o) => !o.disabled).map((o) => o.value);
    sel.value = valid.includes(v) ? v : 'off';
    apply();
    // a new size on the page (window, full screen) needs a new picture
    if (window.ResizeObserver) new ResizeObserver(() => { if (screenFxOn) screenFx.render(canvas); }).observe($('screen-wrap'));
    sel.onchange = () => {
      apply();
      try { localStorage.setItem('ep128web.crt', sel.value); } catch (e) { }
      canvas.focus({ preventScroll: true });
    };
  }

  // the format selector: shown when the browser can record both, MP4 by default
  function setupVideoFormat() {
    const sel = $('video-fmt');
    const fmt = videoFormats();
    for (const o of Array.from(sel.options)) o.disabled = !fmt[o.value];
    let v = null;
    try { v = localStorage.getItem('ep128web.videoFmt'); } catch (e) { }
    sel.value = (v && fmt[v]) ? v : (fmt.mp4 ? 'mp4' : 'webm');
    sel.hidden = !(fmt.mp4 && fmt.webm);
    sel.onchange = () => {
      try { localStorage.setItem('ep128web.videoFmt', sel.value); } catch (e) { }
      canvas.focus({ preventScroll: true });
    };
  }

  let videoRec = null;
  let videoRecTimer = 0;
  async function toggleVideoRec() {
    const btn = $('btn-video');
    if (vrec) {
      vrecStop();
      return;
    }
    if (videoRec) {
      videoRec.stop();
      return;
    }
    if (!ready || vrecStarting) return;
    resumeAudio();
    vrecStarting = true;
    let ok = false;
    try {
      ok = await vrecStart($('video-fmt').value === 'webm' ? 'webm' : 'mp4');
    } catch (e) {
      console.error(e);
    } finally {
      vrecStarting = false;
    }
    if (ok) {
      vrecButtonOn();
      setMessage(T('Videófelvétel: minden képkocka pontosan, 50 fps; a hang az emulált hang, teljes hangerővel'));
      return;
    }
    if (!canvas.captureStream || !window.MediaRecorder) {
      setMessage(T('Ez a böngésző nem tud videót felvenni'), true);
      return;
    }
    resumeAudio();
    drawRecCanvas();
    const stream = recCanvas.captureStream(50);
    if (audioStreamDest)
      for (const t of audioStreamDest.stream.getAudioTracks()) stream.addTrack(t);
    const fmt = videoFormats();
    const type = fmt[$('video-fmt').value] || fmt.mp4 || fmt.webm || '';
    let rec;
    try {
      rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8000000 } : {});
    } catch (e) {
      setMessage(T('A videófelvétel nem indult el: ') + T(T(String(e.message || e))), true);
      return;
    }
    const parts = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
    rec.onstop = () => {
      videoRec = null;
      $('video-fmt').disabled = false;
      clearInterval(videoRecTimer);
      btn.classList.remove('on');
      btn.textContent = T('● Videó');
      for (const t of stream.getVideoTracks()) t.stop();
      const mime = rec.mimeType || type || 'video/webm';
      const blob = new Blob(parts, { type: mime });
      blob.arrayBuffer().then((b) =>
        download(new Uint8Array(b), stampName(mime.includes('mp4') ? 'mp4' : 'webm')));
    };
    rec.start(1000);
    videoRec = rec;
    $('video-fmt').disabled = true;
    const t0 = performance.now();
    btn.classList.add('on');
    btn.textContent = T('■ Videó 0:00');
    videoRecTimer = setInterval(() => { btn.textContent = T('■ Videó ') + recTime(t0); }, 500);
    setMessage(T('Videófelvétel: a hangerő és a némítás a felvételre is hat'));
  }

  // --------------------------------------------------------------------------
  // Touch controls: on-screen keyboard, joystick, text input

  // keys: [label, matrix code, shifted label, css class, width]
  const L = (chars, codes) => Array.from(chars).map((c, i) => [c.toUpperCase(), codes[i]]);
  const VKBD_LAYOUTS = [
    [   // Enterprise (UK)
      [['F1', 0x27, '', 'fn'], ['F2', 0x26, '', 'fn'], ['F3', 0x22, '', 'fn'],
       ['F4', 0x20, '', 'fn'], ['F5', 0x24, '', 'fn'], ['F6', 0x23, '', 'fn'],
       ['F7', 0x25, '', 'fn'], ['F8', 0x21, '', 'fn'], ['STOP', 0x38, '', 'fn'],
       ['HOLD', 0x3C, '', 'fn']],
      [['ESC', 0x1F, '', 'mod'], ['1', 0x19, '!'], ['2', 0x1E, '"'], ['3', 0x1D, '£'],
       ['4', 0x1B, '$'], ['5', 0x1C, '%'], ['6', 0x1A, '&'], ['7', 0x18, "'"],
       ['8', 0x28, '('], ['9', 0x2A, ')'], ['0', 0x2C, '_'], ['-', 0x2B, '='],
       ['^', 0x2D, '~'], ['ERASE', 0x2E, '', 'mod', 1.5]],
      [['TAB', 0x17, '', 'mod', 1.3]].concat(
        L('qwertyuiop', [0x11, 0x16, 0x15, 0x13, 0x14, 0x12, 0x10, 0x48, 0x4A, 0x4C]),
        [['@', 0x4B, '`'], ['[', 0x4D, '{'], ['DEL', 0x41, '', 'mod', 1.2]]),
      [['CTRL', 0x0F, '', 'mod sticky', 1.6]].concat(
        L('asdfghjkl', [0x0E, 0x0D, 0x0B, 0x0C, 0x0A, 0x08, 0x30, 0x32, 0x34]),
        [[';', 0x33, '+'], [':', 0x35, '*'], [']', 0x36, '}'],
         ['ENTER', 0x3E, '', 'mod', 1.7]]),
      [['SHIFT', 0x07, '', 'mod sticky', 1.7], ['\\', 0x01, '|']].concat(
        L('zxcvbnm', [0x06, 0x05, 0x03, 0x04, 0x02, 0x00, 0x40]),
        [[',', 0x42, '<'], ['.', 0x44, '>'], ['/', 0x43, '?'],
         ['SHIFT', 0x45, '', 'mod sticky', 1.7]]),
      [['LOCK', 0x09, '', 'mod', 1.2], ['ALT', 0x3F, '', 'mod sticky', 1.2],
       ['SPACE', 0x46, '', '', 5], ['INS', 0x47, '', 'mod'],
       ['←', 0x3D, '', 'mod'], ['↑', 0x3B, '', 'mod'], ['↓', 0x39, '', 'mod'],
       ['→', 0x3A, '', 'mod']]
    ],
    [   // Videoton TVC (Hungarian), as mapped by ep128emu
      [['0', 0x4B], ['1', 0x19, "'"], ['2', 0x1E, '"'], ['3', 0x1D, '+'],
       ['4', 0x1B, '!'], ['5', 0x1C, '%'], ['6', 0x1A, '/'], ['7', 0x18, '='],
       ['8', 0x28, '('], ['9', 0x2A, ')'], ['Ö', 0x2C], ['Ü', 0x2B], ['Ó', 0x2D],
       ['*', 0x24, '#'], ['^', 0x23, '~'], ['DEL', 0x2E, '', 'mod', 1.4]],
      [['ESC', 0x38, '', 'mod', 1.3]].concat(
        L('qwertzuiop', [0x11, 0x16, 0x15, 0x13, 0x14, 0x12, 0x10, 0x48, 0x4A, 0x4C]),
        [['Ő', 0x4D], ['Ú', 0x36], ['[', 0x25, '{'], [']', 0x21, '}']]),
      [['LOCK', 0x09, '', 'mod', 1.5]].concat(
        L('asdfghjkl', [0x0E, 0x0D, 0x0B, 0x0C, 0x0A, 0x08, 0x30, 0x32, 0x34]),
        [['É', 0x33], ['Á', 0x35], ['Ű', 0x01], ['RETURN', 0x3E, '', 'mod', 1.8]]),
      [['SHIFT', 0x07, '', 'mod sticky', 1.7], ['<', 0x22, '>'], ['Í', 0x1F]].concat(
        L('yxcvbnm', [0x06, 0x05, 0x03, 0x04, 0x02, 0x00, 0x40]),
        [[',', 0x42, '?'], ['.', 0x44, ':'], ['-', 0x43, '_'],
         ['SHIFT', 0x45, '', 'mod sticky', 1.7]]),
      [['CTRL', 0x0F, '', 'mod sticky', 1.2], ['ALT', 0x3F, '', 'mod sticky', 1.1],
       ['@', 0x27, '`'], [';', 0x17, '$'], ['\\', 0x20, '|'], ['SPACE', 0x46, '', '', 4.5],
       ['INS', 0x47, '', 'mod'], ['←', 0x3D, '', 'mod'], ['↑', 0x3B, '', 'mod'],
       ['↓', 0x39, '', 'mod'], ['→', 0x3A, '', 'mod']]
    ]
  ];

  const stickyMods = new Set();        // latched SHIFT / CTRL / ALT codes
  let vkbdType = -1;

  function vibrate() {
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { }
  }

  function renderKeyboard() {
    const type = machine ? machine.type : 0;
    if (type === vkbdType) return;
    vkbdType = type;
    stickyMods.clear();
    const box = $('vkbd');
    box.textContent = '';
    for (const row of VKBD_LAYOUTS[type]) {
      const r = document.createElement('div');
      r.className = 'row';
      for (const [label, code, shifted, cls, width] of row) {
        const k = document.createElement('button');
        k.type = 'button';
        k.className = 'k' + (cls ? ' ' + cls : '');
        k.dataset.code = code;
        if (width) k.style.flexGrow = width;
        if (shifted) {
          const sm = document.createElement('small');
          sm.textContent = shifted;
          k.appendChild(sm);
        }
        k.appendChild(document.createTextNode(label));
        r.appendChild(k);
      }
      box.appendChild(r);
    }
  }

  function setupKeyboard() {
    const box = $('vkbd');
    const active = new Map();          // pointerId -> [element, code, mods]
    box.addEventListener('pointerdown', (e) => {
      const k = e.target.closest('.k');
      if (!k || !api) return;
      e.preventDefault();
      resumeAudio();
      vibrate();
      const code = Number(k.dataset.code);
      if (k.classList.contains('sticky')) {
        // SHIFT / CTRL / ALT: latch until the next key
        if (stickyMods.has(code)) stickyMods.delete(code);
        else stickyMods.add(code);
        for (const el of box.querySelectorAll('.sticky'))
          el.classList.toggle('on', stickyMods.has(Number(el.dataset.code)));
        return;
      }
      try { k.setPointerCapture(e.pointerId); } catch (er) { }
      const mods = Array.from(stickyMods);
      for (const m of mods) keyDown(m);
      keyDown(code);
      k.classList.add('down');
      active.set(e.pointerId, [k, code, mods]);
      if (mods.length) {
        stickyMods.clear();
        for (const el of box.querySelectorAll('.sticky.on')) el.classList.remove('on');
      }
    });
    const release = (e) => {
      const a = active.get(e.pointerId);
      if (!a) return;
      active.delete(e.pointerId);
      const [k, code, mods] = a;
      k.classList.remove('down');
      keyUp(code);
      for (const m of mods) keyUp(m);
    };
    box.addEventListener('pointerup', release);
    box.addEventListener('pointercancel', release);
    box.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // joystick: bits 0..4 = right, left, down, up, fire
  const JOY_CODES = {
    joy1: [0x70, 0x71, 0x72, 0x73, 0x74],
    cursor: [0x3A, 0x3D, 0x39, 0x3B, 0x46]
  };
  let vjoyMode = 'joy1';
  let vjoyState = 0;

  function setJoyState(state) {
    if (vjoyMode === 'joy1') {
      if (state !== vjoyState && (state & ~vjoyState)) vibrate();
      vjoyState = state;
      setJoySource('touch', state);
      return;
    }
    const codes = JOY_CODES[vjoyMode];
    for (let i = 0; i < 5; i++) {
      const bit = 1 << i;
      if ((state & bit) && !(vjoyState & bit)) keyDown(codes[i]);
      else if (!(state & bit) && (vjoyState & bit)) keyUp(codes[i]);
    }
    if (state !== vjoyState && (state & ~vjoyState)) vibrate();
    vjoyState = state;
  }

  function setupJoystick() {
    const pad = $('vjoy-pad');
    const knob = pad.querySelector('.knob');
    let padPointer = null;
    const update = (e) => {
      const r = pad.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const radius = r.width / 2;
      const dist = Math.hypot(dx, dy);
      let dirs = 0;
      if (dist > radius * 0.22) {
        if (dx > dist * 0.38) dirs |= 1;
        if (dx < -dist * 0.38) dirs |= 2;
        if (dy > dist * 0.38) dirs |= 4;
        if (dy < -dist * 0.38) dirs |= 8;
      }
      const k = Math.min(1, (radius * 0.6) / Math.max(dist, 1));
      knob.style.transform = 'translate(' + (dx * k) + 'px,' + (dy * k) + 'px)';
      setJoyState((vjoyState & 16) | dirs);
    };
    const end = (e) => {
      if (e.pointerId !== padPointer) return;
      padPointer = null;
      knob.style.transform = '';
      setJoyState(vjoyState & 16);
    };
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      resumeAudio();
      padPointer = e.pointerId;
      try { pad.setPointerCapture(e.pointerId); } catch (er) { }
      update(e);
    });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === padPointer) update(e); });
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);

    const fire = $('vjoy-fire');
    let firePointer = null;
    fire.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      resumeAudio();
      firePointer = e.pointerId;
      try { fire.setPointerCapture(e.pointerId); } catch (er) { }
      fire.classList.add('down');
      setJoyState(vjoyState | 16);
    });
    const fireEnd = (e) => {
      if (e.pointerId !== firePointer) return;
      firePointer = null;
      fire.classList.remove('down');
      setJoyState(vjoyState & 15);
    };
    fire.addEventListener('pointerup', fireEnd);
    fire.addEventListener('pointercancel', fireEnd);
    for (const el of [pad, fire]) el.addEventListener('contextmenu', (e) => e.preventDefault());

    $('vjoy-mode').onchange = (e) => {
      setJoyState(0);
      vjoyMode = e.target.value;
      try { localStorage.setItem('ep128web.vjoyMode', vjoyMode); } catch (er) { }
    };
    try {
      const m = localStorage.getItem('ep128web.vjoyMode');
      if (m && JOY_CODES[m]) { vjoyMode = m; $('vjoy-mode').value = m; }
    } catch (e) { }
  }

  // types text on the emulated keyboard (Enter is added at the end)
  function typeText(text) {
    if (!ready || autoTask) return;
    releaseAllKeys();
    // the TVC swallows the first key after a reset: send an Enter first
    if (machine.type === 1 && !keyedSinceReset) text = '\n' + text;
    keyedSinceReset = true;
    autoTask = {
      phase: 'type', t: 0, phaseT: 0, command: '', onTyped: null, wait: 0,
      events: buildKeyEvents(text)
    };
  }

  function setupTouchControls() {
    renderKeyboard();
    setupKeyboard();
    setupJoystick();
    const panels = { 'tb-kbd': 'vkbd', 'tb-joy': 'vjoy', 'tb-text': 'typer' };
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    for (const [btn, panel] of Object.entries(panels)) {
      let on = coarse && btn !== 'tb-text';
      try {
        const v = localStorage.getItem('ep128web.' + panel);
        if (v !== null) on = (v === '1');
      } catch (e) { }
      const apply = () => {
        $(panel).hidden = !on;
        $(btn).setAttribute('aria-pressed', String(on));
      };
      apply();
      $(btn).onclick = () => {
        on = !on;
        apply();
        try { localStorage.setItem('ep128web.' + panel, on ? '1' : '0'); } catch (e) { }
        if (panel === 'typer' && on) $('typer-input').focus();
        if (panel === 'vjoy' && !on) setJoyState(0);
      };
    }
    // the text field types one line, or a whole pasted program line by line
    const inp = $('typer-input');
    const fit = () => { inp.rows = Math.min(12, Math.max(1, inp.value.split('\n').length)); };
    inp.addEventListener('input', fit);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        $('typer').requestSubmit();
      }
    });
    $('typer').addEventListener('submit', (e) => {
      e.preventDefault();
      if (autoTask) {
        if (autoTask.fromTyper) {       // the button stops a long typing
          autoTask = null;
          releaseAllKeys();
          setMessage(T('Beírás leállítva'));
          $('typer-send').textContent = T('Beír + Enter');
        }
        return;
      }
      $('typer-send').textContent = T('Beír + Enter');
      const text = inp.value.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/\s+$/, '');
      if (!text) return;
      const map = charMap();
      const bad = new Set(Array.from(text).filter((ch) => ch !== '\n' && !map[ch]));
      typeText(text + '\n');
      if (!autoTask) return;
      autoTask.fromTyper = true;
      const lines = text.split('\n').length;
      if (lines > 1) {
        $('typer-send').textContent = T('Leállítás');
        autoTask.onTyped = () => { $('typer-send').textContent = T('Beír + Enter'); };
      }
      setMessage((lines > 1 ? lines + T(' sor beírása…') : '') +
        (bad.size ? T(' Nem gépelhető karakterek kimaradnak: ') + Array.from(bad).join(' ') : ''), bad.size > 0);
      inp.value = '';
      fit();
    });
    $('tb-full').onclick = () => { toggleFullscreen(); canvas.focus({ preventScroll: true }); };
  }

  function toggleFullscreen() {
    const el = $('play');
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  }

  // --------------------------------------------------------------------------
  // UI

  // TVC expansion slots: the selection only takes effect with the button,
  // which installs the cards and restarts the machine
  function setupTvcSlotsUI() {
    const selects = [0, 1, 2, 3].map((i) => $('tvc-slot' + i));
    if (selects.some((x) => !x)) return;
    const show = () => selects.forEach((sel, i) => { sel.value = String(tvcSlots[i]); });
    const pending = () => selects.map((sel) => Number(sel.value));
    const update = () => {
      const p = pending();
      const changed = p.some((c, i) => c !== tvcSlots[i]);
      $('tvc-slots-apply').classList.toggle('on', changed);
      $('tvc-slots-note').textContent = !validTvcSlots(p)
        ? (p.includes(SLOT_VTDOS) && p.includes(SLOT_UPM)
          ? T('Egyszerre csak egy lemezkártya (VT-DOS vagy UPM) működik.')
          : p.includes(SLOT_2DFX) && p.includes(SLOT_CARD256)
            ? T('A 2dfx és a TVC256k++ nem lehet egyszerre a gépben: valódi TVC-n a két kártya együtt tönkreteheti a gépet.')
            : T('Egy kártya csak egy portban lehet.'))
        : (changed ? T('Módosítva – a betöltés gombbal lép életbe.') : '');
    };
    for (const sel of selects) {
      for (const card of TVC_CARDS) {
        const o = document.createElement('option');
        o.value = String(card.id);
        o.textContent = card.name;
        sel.appendChild(o);
      }
      sel.onchange = update;
    }
    show();
    // the default storage
    const dd = $('tvc-defdev');
    const ddShow = () => {
      for (const o of dd.options) {
        const card = Number(o.value);
        o.disabled = card >= 0 && tvcSlotOf(card) < 0;
      }
      dd.value = String(tvcDefDev);
      const missing = tvcDefDev >= 0 && tvcSlotOf(tvcDefDev) < 0;
      $('tvc-defdev-note').textContent = missing ? T('A kiválasztott kártya nincs bent: a gép választ (a legnagyobb sorszámú portban lévő).') : '';
    };
    dd.onchange = () => {
      tvcDefDev = Number(dd.value);
      try { localStorage.setItem('ep128web.tvcDefDev', String(tvcDefDev)); } catch (e) { }
      ddShow();
      // at once, too (the automatic one comes back with the next boot)
      if (machine.type === 1 && tvcDefDevRedirect()) setTvcRedirect(tvcDefDevRedirect());
      canvas.focus({ preventScroll: true });
    };
    ddShow();
    $('card256-fw').value = String(card256Fw);
    $('card256-fw').onchange = (e) => { setCard256Fw(e.target.value); canvas.focus({ preventScroll: true }); };
    $('card256-timing').checked = card256Timing;
    $('card256-timing').onchange = (e) => { setCard256Timing(e.target.checked); canvas.focus({ preventScroll: true }); };
    $('gamecard-rom').checked = gameCardRom;
    $('gamecard-rom').onchange = (e) => { setGameCardRom(e.target.checked); canvas.focus({ preventScroll: true }); };
    refreshTvcSlotsUI = () => { show(); update(); ddShow(); };
    $('tvc-slots-apply').onclick = () => {
      const p = pending();
      if (!validTvcSlots(p)) { update(); return; }
      tvcSlots = p;
      try { localStorage.setItem('ep128web.tvcSlots', JSON.stringify(tvcSlots)); } catch (e) { }
      update();
      ddShow();
      if (machine.type === 1) {
        autoTask = null;
        releaseAllKeys();
        applyMachine(machine);        // loads the card ROMs, cold reset
      }
      canvas.focus({ preventScroll: true });
    };
    $('tvc-slots-default').onclick = () => {
      selects.forEach((sel, i) => { sel.value = String(TVC_DEFAULT_SLOTS[i]); });
      update();
    };
    update();
  }

  let muted = false;
  try { muted = localStorage.getItem('ep128web.muted') === '1'; } catch (e) { }

  // the emulator's output volume goes down to 0.01 (-40 dB) only, so below
  // that (and when muted) the page scales the samples itself
  let outGain = 1;

  function applyVolume() {
    const v = muted ? 0 : Number($('volume').value) / 100;
    api.setVolume(v * v);
    outGain = Math.min(1, v * v / 0.01);
    const b = $('btn-mute');
    if (b) {
      b.textContent = muted ? '🔇' : '🔊';
      b.title = muted ? T('Hang bekapcsolása') : T('Némítás');
      b.setAttribute('aria-pressed', String(muted));
    }
  }

  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem('ep128web.muted', muted ? '1' : '0'); } catch (e) { }
    applyVolume();
  }

  function reset(cold) {
    if (!ready) return;
    autoTask = null;
    releaseAllKeys();
    api.reset(cold ? 1 : 0);
    keyedSinceReset = false;
    resumeAudio();
    canvas.focus({ preventScroll: true });
  }

  function toggleTurbo() {
    turbo = !turbo;
    $('btn-turbo').classList.toggle('on', turbo);
  }

  // --- speed ---
  let speed = 1;
  function setupSpeed() {
    const sel = $('speed');
    try { const v = Number(localStorage.getItem('ep128web.speed')); if ([0.25, 0.5, 1, 2, 4].includes(v)) speed = v; } catch (e) { }
    sel.value = String(speed);
    sel.onchange = () => {
      speed = Number(sel.value);
      try { localStorage.setItem('ep128web.speed', String(speed)); } catch (e) { }
      sel.classList.toggle('on', speed !== 1);
      canvas.focus({ preventScroll: true });
    };
    sel.classList.toggle('on', speed !== 1);
    // the Z80 clock of the Enterprise
    const cs = $('cpu-clock');
    if (cs) {
      setCpuClock(cpuClock);
      cs.classList.toggle('on', cpuClock !== 0);
      cs.onchange = () => {
        setCpuClock(Number(cs.value));
        cs.classList.toggle('on', cpuClock !== 0);
        setMessage(T('Z80 órajel: ') + (cpuClockHz() / 1e6).toLocaleString(LOCALE) + ' MHz');
        canvas.focus({ preventScroll: true });
      };
    }
  }

  // --- quick saves: 4 slots with a picture (IndexedDB 'qs:n') ---
  const QS_SLOTS = 4;
  const quickSaves = new Array(QS_SLOTS).fill(null);   // { machine, slots, time, bytes, pic }
  function qsPicture() {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 120;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = true;
    x.drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }
  function qsSave(i) {
    if (!ready) return;
    try {
      qsSaveTo(i);
    } catch (e) {
      setMessage(T('A mentés nem sikerült: ') + T(T(String(e.message || e))), true);
    }
  }
  function qsSaveTo(i) {
    check(api.saveSnapshot('/tmp/qs.ep128s'), T('mentés'));
    quickSaves[i] = { machine: machine.id, slots: tvcSlots.slice(), fx: fxActive(), time: Date.now(),
                      bytes: M.FS.readFile('/tmp/qs.ep128s'), card: saveCardState(), pic: qsPicture() };
    db.put('qs:' + i, quickSaves[i]);
    renderQuickSaves();
    setMessage(F('{0}. gyorsmentés kész', i + 1));
  }
  // a state file (.ep128s): ep128emu's snapshot, with a chunk of the page's
  // own (type 45505701h, which ep128emu skips): "EPWB", the length of a JSON
  // text {machine, slots, fx} (32 bit, little endian), the text, then the
  // TVC256k++ / 2dfx / sound cards' state (saveCardState) if any. Without it
  // a TVC256k++ program lost the memory it had on the card (U2 / U3...).
  const WEB_CHUNK = 0x45505701;
  function saveStateFile() {
    const json = new TextEncoder().encode(JSON.stringify({ machine: machine.id, slots: tvcSlots.slice(), fx: fxActive() }));
    const card = saveCardState();
    const x = new Uint8Array(8 + json.length + (card ? card.length : 0));
    x.set([0x45, 0x50, 0x57, 0x42], 0);
    new DataView(x.buffer).setUint32(4, json.length, true);
    x.set(json, 8);
    if (card) x.set(card, 8 + json.length);
    M.FS.writeFile('/tmp/save.web', x);
    check(api.saveSnapshotWeb('/tmp/save.ep128s', '/tmp/save.web'), T('mentés'));
    return M.FS.readFile('/tmp/save.ep128s');
  }
  // the page's chunk of a state file: {machine, slots, fx, card} or null
  function readWebChunk(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let p = 16; p + 12 <= bytes.length;) {
      const type = dv.getUint32(p), len = dv.getUint32(p + 4);
      if (type === 0 || p + 12 + len > bytes.length) break;
      if (type === WEB_CHUNK && len >= 8 && dv.getUint32(p + 8) === 0x45505742) {
        const n = dv.getUint32(p + 12, true);
        if (16 + n > len) return null;
        try {
          const st = JSON.parse(new TextDecoder().decode(bytes.subarray(p + 16, p + 16 + n)));
          const card = bytes.slice(p + 16 + n, p + 8 + len);
          st.card = card.length ? card : null;
          return st;
        } catch (e) { return null; }
      }
      p += 12 + len;
    }
    return null;
  }

  // the state of the TVC256k++ and 2dfx cards, which ep128emu's snapshots
  // do not have (null: no such card)
  function saveCardState() {
    const r = api.saveCardState('/tmp/card.st');
    if (r < 0) throw new Error(T('a kártyák állapota nem menthető'));
    return r === 1 ? M.FS.readFile('/tmp/card.st') : null;
  }
  // the machine of a saved state (and the TVC cards), then the state
  function loadSavedState(st) {
    const m = MACHINES.find((x) => x.id === st.machine);
    if (!m) throw new Error(T('ismeretlen gép: ') + st.machine);
    // an older TVC state with the 2dfx on (before it was a card in a port)
    if (m.type === 1 && st.slots && st.fx && !st.slots.includes(SLOT_2DFX) &&
        !st.slots.includes(SLOT_CARD256) && st.slots.includes(SLOT_EMPTY)) {
      st = Object.assign({}, st, { slots: st.slots.slice() });
      st.slots[st.slots.indexOf(SLOT_EMPTY)] = SLOT_2DFX;
    }
    const slotsDiffer = m.type === 1 && st.slots && st.slots.join() !== tvcSlots.join();
    if (m.id !== machine.id || slotsDiffer) {
      if (slotsDiffer) {
        tvcSlots = st.slots.slice();
        try { localStorage.setItem('ep128web.tvcSlots', JSON.stringify(tvcSlots)); } catch (e) { }
        refreshTvcSlotsUI();
      }
      autoTask = null;
      applyMachine(m);
      $('machine').value = m.id;
    }
    if (m.type !== 1 && st.fx !== undefined && !!st.fx !== fxOn) {
      setFxFor(m, st.fx);
      apply2dfx();
    }
    M.FS.writeFile('/tmp/qs.ep128s', st.bytes);
    check(api.loadSnapshot('/tmp/qs.ep128s'), T('pillanatkép'));
    if (st.card) {
      M.FS.writeFile('/tmp/card.st', st.card);
      if (api.loadCardState('/tmp/card.st') !== 0)
        setMessage(T('A bővítőkártyák állapota nem tölthető vissza (más változattal készült mentés?)'), true);
      syncCard256Fw();
    }
    releaseAllKeys();
  }
  function qsLoad(i) {
    const st = quickSaves[i];
    if (!st || !ready) return;
    try {
      loadSavedState(st);
      rewindClear();
      setMessage(F('{0}. gyorsmentés betöltve', i + 1));
    } catch (e) {
      setMessage(T('A betöltés nem sikerült: ') + T(T(String(e.message || e))), true);
    }
    canvas.focus({ preventScroll: true });
  }
  // the space a quick save takes in the browser's storage
  function qsBytes(st) {
    return st.bytes.length + (st.card ? st.card.length : 0) + (st.pic ? st.pic.length : 0);
  }
  function renderQuickSaves() {
    const used = quickSaves.reduce((a, st) => a + (st ? qsBytes(st) : 0), 0);
    $('qs-total').textContent = used ? T('összesen ') + fmtSize(used) : '';
    const box = $('qs-slots');
    box.textContent = '';
    quickSaves.forEach((st, i) => {
      const d = document.createElement('div');
      d.className = 'qs-slot';
      let pic;
      if (st) {
        pic = document.createElement('img');
        pic.src = st.pic;
        pic.alt = '';
        pic.title = T('Betöltés');
        pic.onclick = () => qsLoad(i);
      } else {
        pic = document.createElement('div');
        pic.className = 'qs-empty';
        pic.textContent = T('üres');
      }
      const lab = document.createElement('div');
      lab.className = 'qs-label';
      const m = st && MACHINES.find((x) => x.id === st.machine);
      lab.textContent = (i + 1) + '. ' + (st ? new Date(st.time).toLocaleString(LOCALE, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' · ' + (m ? m.name.split(' · ')[0] : st.machine) : '');
      lab.title = st ? (m ? m.name : st.machine) : '';
      const btns = document.createElement('div');
      btns.className = 'qs-btns';
      const b = (t, title, fn, dis) => { const e = document.createElement('button'); e.textContent = t; e.title = title; e.onclick = () => { fn(); canvas.focus({ preventScroll: true }); }; e.disabled = !!dis; btns.append(e); };
      b('💾', T('A mostani állapot mentése ide'), () => {
        if (st && !window.confirm(F('{0}. hely felülírása?', i + 1))) return;
        qsSave(i);
      });
      b('▶', T('Ennek az állapotnak a betöltése'), () => qsLoad(i), !st);
      b('✕', T('Törlés'), () => { quickSaves[i] = null; db.del('qs:' + i); renderQuickSaves(); }, !st);
      const size = document.createElement('div');
      size.className = 'qs-size';
      size.textContent = st ? fmtSize(qsBytes(st)) : '';
      size.title = st ? T('Gép: ') + fmtSize(st.bytes.length) + (st.card ? T(', bővítőkártyák: ') + fmtSize(st.card.length) : '') +
                        T(', kép: ') + fmtSize(st.pic ? st.pic.length : 0) : '';
      d.append(pic, lab, size, btns);
      box.append(d);
    });
  }

  // --- rewind: a snapshot each second of the last ~30 s ---
  const RW_MAX = 32, RW_MAX_BYTES = 96 << 20;
  let rwOn = false, rwBuf = [], rwBytes = 0, rwAcc = 0;
  function rewindClear() {
    rwBuf = [];
    rwBytes = 0;
    rwAcc = 0;
    rewindNote();
  }
  function rewindNote() {
    $('rw-note').textContent = rwOn ? (rwBuf.length ? rwBuf.length + T(' mp visszatekerhető · ') + fmtSize(rwBytes) + T(' memória') : '') : '';
    $('rw-back').disabled = !rwOn || rwBuf.length < 2;
  }
  function rewindTick(us) {
    if (!rwOn || paused || dbgStopped) return;
    rwAcc += us;
    if (rwAcc < 1e6) return;
    rwAcc = 0;
    if (api.saveSnapshot('/tmp/rw.ep128s') !== 0) return;
    const bytes = M.FS.readFile('/tmp/rw.ep128s');
    let card = null;
    try { card = saveCardState(); } catch (e) { return; }
    rwBuf.push({ machine: machine.id, slots: tvcSlots.slice(), fx: fxActive(), bytes, card });
    rwBytes += bytes.length + (card ? card.length : 0);
    while (rwBuf.length > RW_MAX || (rwBytes > RW_MAX_BYTES && rwBuf.length > 1)) { const e = rwBuf.shift(); rwBytes -= e.bytes.length + (e.card ? e.card.length : 0); }
    rewindNote();
  }
  function rewindBack() {
    if (rwBuf.length < 2) return;
    const idx = Math.max(0, rwBuf.length - 1 - 5);
    const st = rwBuf[idx];
    while (rwBuf.length > idx + 1) { const e = rwBuf.pop(); rwBytes -= e.bytes.length + (e.card ? e.card.length : 0); }
    try {
      loadSavedState(st);
    } catch (e) {
      setMessage(T('A visszatekerés nem sikerült: ') + T(T(String(e.message || e))), true);
      rewindClear();
      return;
    }
    rwAcc = 0;
    rewindNote();
    canvas.focus({ preventScroll: true });
  }
  function setupQuickSaves() {
    renderQuickSaves();
    // the panel opens with the 💾 button under the screen; closed by default
    const showQs = (on) => {
      $('qs-group').hidden = !on;
      $('tb-qs').setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    let qsOpen = false;
    try { qsOpen = localStorage.getItem('ep128web.qsOpen') === '1'; } catch (e) { }
    showQs(qsOpen);
    $('tb-qs').onclick = () => {
      qsOpen = $('qs-group').hidden;
      showQs(qsOpen);
      try { localStorage.setItem('ep128web.qsOpen', qsOpen ? '1' : '0'); } catch (e) { }
      if (qsOpen) $('qs-group').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      canvas.focus({ preventScroll: true });
    };
    try { rwOn = localStorage.getItem('ep128web.rewind') === '1'; } catch (e) { }
    $('rw-on').checked = rwOn;
    $('rw-on').onchange = (e) => {
      rwOn = e.target.checked;
      try { localStorage.setItem('ep128web.rewind', rwOn ? '1' : '0'); } catch (er) { }
      if (!rwOn) rewindClear();
      rewindNote();
    };
    $('rw-back').onclick = rewindBack;
    rewindNote();
  }

  // ========== CATALOG SECTION ==========
  const catalogState = {
    items: [],
    filtered: []
  };

  function normalizeCatalogMeta(item) {
    return {
      title: item.title || T('Program'),
      description: item.description || '',
      image_url: item.image_url || '',
      download_url: item.download_url || item.url || '',
      file_name: item.file_name || (item.title || 'program') + '.zip',
      type: item.type || 'ismeretlen',
      date: item.date || ''
    };
  }

  function populateCatalogTypeFilter() {
    const sel = $('catalog-type');
    if (!sel) return;
    const types = [...new Set(catalogState.items.map((i) => i.type).filter(Boolean))].sort();
    const current = sel.value;
    sel.innerHTML = T('<option value="">Minden típus</option>');
    // the machine / expansion categories, from the words in the titles
    const g = document.createElement('optgroup');
    g.label = T('Gép, bővítés');
    for (const t of CATALOG_TAGS) {
      const opt = document.createElement('option');
      opt.value = 'tag:' + t.id;
      const n = catalogState.items.filter((i) => catalogTags(i.title).includes(t.id)).length;
      opt.textContent = t.label + ' (' + n + ')';
      g.appendChild(opt);
    }
    sel.appendChild(g);
    const g2 = document.createElement('optgroup');
    g2.label = T('Típus');
    for (const t of types) {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = t;
      g2.appendChild(opt);
    }
    sel.appendChild(g2);
    if (types.includes(current) || current.startsWith('tag:')) sel.value = current;
  }

  function populateCatalogYearFilter() {
    const sel = $('catalog-year');
    if (!sel) return;
    const years = [...new Set(catalogState.items.map((i) => (i.date ? i.date.slice(0, 4) : '')).filter(Boolean))].sort();
    const current = sel.value || '2000+';
    sel.innerHTML = T('<option value="">Minden évjárat</option><option value="2000+">2000-től</option>');
    for (const y of years) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y;
      sel.appendChild(opt);
    }
    sel.value = current;
  }

  function renderCatalog(items) {
    const grid = $('catalog-grid');
    if (!grid) return;

    grid.textContent = '';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'catalog-empty';
      empty.textContent = T('Nincs a szűrőknek megfelelő program.');
      grid.appendChild(empty);
      return;
    }

    for (const item of items) {
      const entry = normalizeCatalogMeta(item);
      const card = document.createElement('article');
      card.className = 'catalog-card';

      const img = document.createElement('img');
      img.alt = entry.title;
      img.loading = 'lazy';

      if (entry.image_url) {
        img.src = entry.image_url;
        img.onerror = () => { img.remove(); };
      } else {
        img.remove();
      }

      const body = document.createElement('div');
      body.className = 'catalog-card-body';

      const title = document.createElement('h4');
      title.textContent = entry.title;

      const desc = document.createElement('p');
      desc.textContent = entry.description || T('TVC program');

      const meta = document.createElement('div');
      meta.className = 'catalog-meta';

      if (entry.type) {
        const type = document.createElement('span');
        type.textContent = entry.type;
        meta.appendChild(type);
      }

      if (entry.date) {
        const date = document.createElement('span');
        date.textContent = entry.date;
        meta.appendChild(date);
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = T('Betöltés');
      button.onclick = async () => {
        // the program starts on the emulator screen: show it
        $('screen-wrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
        await launchCatalogItem(entry);
      };

      const linkBtn = document.createElement('button');
      linkBtn.type = 'button';
      linkBtn.className = 'catalog-link';
      linkBtn.textContent = '🔗';
      linkBtn.title = T('Link másolása (a program, az indítófájl, a gép és a kártyák választhatók)');
      linkBtn.onclick = () => catalogLinkDialog(entry);
      const btns = document.createElement('div');
      btns.className = 'catalog-btns';
      btns.append(button, linkBtn);

      body.appendChild(title);
      body.appendChild(desc);
      body.appendChild(meta);
      body.appendChild(btns);

      card.appendChild(img);
      card.appendChild(body);
      grid.appendChild(card);
    }
  }

  function applyCatalogFilters() {
    const search = ($('catalog-search')?.value || '').trim().toLowerCase();
    const type = $('catalog-type')?.value || '';
    const year = $('catalog-year')?.value || '';

    const filtered = catalogState.items.filter((item) => {
      const entry = normalizeCatalogMeta(item);
      const haystack = `${entry.title} ${entry.description} ${entry.type}`.toLowerCase();
      const searchOk = !search || haystack.includes(search);
      const typeOk = !type || (type.startsWith('tag:')
        ? catalogTags(entry.title).includes(type.slice(4)) : entry.type === type);
      let yearOk = true;
      if (year === '2000+') {
        const y = parseInt(entry.date, 10);
        yearOk = !isNaN(y) && y >= 2000;
      } else if (year) {
        yearOk = entry.date && entry.date.startsWith(year);
      }

      return searchOk && typeOk && yearOk;
    });

    catalogState.filtered = filtered;
    renderCatalog(filtered);
    const status = $('catalog-status');
    if (status) {
      status.textContent = F('{0} program megjelenítve', filtered.length);
    }
  }

  // catalog programs with "DOS" or "UPM" in their title run with the VT-DOS
  // or UPM system cartridge, "64k+" ones on the TVC 64k+ with BASIC 2.2,
  // "256k++" ones with the TVC256k++ card, "2dfx" ones with the 2dfx card;
  // the others on the TVC the user chose (when the catalog had switched away
  // from it), else on the current one without a cartridge
  let userTvc = DEFAULT_TVC;        // the TVC without a cartridge the user chose
  let catalogSwitched = false;      // the catalog chose the current machine

  // categories from words in the program titles: "Sargon (DOS)", "Fred (64k+)"
  const CATALOG_TAGS = [
    { id: 'dos', label: 'DOS (VT-DOS)', re: /(^|[^a-z0-9])dos([^a-z0-9]|$)/i },
    { id: 'upm', label: 'UPM', re: /(^|[^a-z0-9])upm([^a-z0-9]|$)/i },
    { id: '256k++', label: '256k++', re: /256k\+\+/i },
    { id: '2dfx', label: '2dfx', re: /(^|[^a-z0-9])2dfx([^a-z0-9]|$)/i },
    { id: '64k+', label: '64k+ (BASIC 2.2)', re: /64k\+(?!\+)/i }
  ];
  function catalogTags(title) {
    return CATALOG_TAGS.filter((t) => t.re.test(title || '')).map((t) => t.id);
  }

  function catalogMachine(item) {
    const tags = catalogTags(item.title);
    if (tags.includes('dos')) return 'tvc64p-22-vtdoscart';
    if (tags.includes('upm')) return 'tvc64p-12-upm';
    if (tags.includes('64k+')) return 'tvc64p-22';
    if (catalogSwitched) return userTvc;
    return machine.cart ? plainTvc().id : machine.id;
  }

  // "256k++" programs need the TVC256k++ card, "2dfx" ones the 2dfx card
  // (never both: one takes the other's port); returns true if the slots
  // changed
  function catalogCards(item) {
    const tags = catalogTags(item.title);
    if (tags.includes('256k++')) return putTvcCard(SLOT_CARD256);
    if (tags.includes('2dfx')) return putTvcCard(SLOT_2DFX);
    return false;
  }

  // the cards a catalog program asks for are not in the machine
  function catalogNeedsCards(item) {
    const tags = catalogTags(item.title);
    return (tags.includes('256k++') && tvcSlotOf(SLOT_CARD256) < 0) ||
           (tags.includes('2dfx') && tvcSlotOf(SLOT_2DFX) < 0);
  }

  // the file of a catalog program
  async function fetchCatalogBlob(item) {
    const fileName = item.file_name || (item.title ? item.title + '.zip' : 'program.zip');
    // Use dl.php on homeserver which provides Access-Control-Allow-Origin: *
    const dlUrl = 'https://tvc.homeserver.hu/dl.php?file=' + encodeURIComponent(fileName);
    const url = item.download_url || dlUrl;
    let res;
    try {
      res = await fetch(dlUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
    } catch (err1) {
      // Fallback to item.download_url if dlUrl failed
      res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(T('Letöltés HTTP ') + res.status);
    }
    return res.blob();
  }

  // keepMachine: the machine and the cards stay (a link that gives them)
  async function launchCatalogItem(item, keepMachine) {
    const fileName = item.file_name || (item.title ? item.title + '.zip' : 'program.zip');

    try {
      setMessage(T('Program letöltése…'));
      const blob = await fetchCatalogBlob(item);
      const auto = autoMachine() && !keepMachine;
      const id = auto ? catalogMachine(item) : machine.id;
      const m = MACHINES.find((x) => x.id === id);
      const cardsChanged = auto ? catalogCards(item) : false;
      const note = !auto && !keepMachine && (catalogMachine(item) !== machine.id || catalogNeedsCards(item))
        ? ' – ' + T('más gépet vagy kártyát kér: ') + catalogTags(item.title).join(', ') + AUTO_OFF() : '';
      if (m && (m !== machine || cardsChanged)) {
        autoTask = null;
        releaseAllKeys();
        applyMachine(m);              // with the cards, cold reset
      } else {
        apply2dfx();
      }
      catalogSwitched = machine.id !== userTvc;
      const file = new File([blob], fileName, {
        type: blob.type || 'application/octet-stream'
      });

      await loadFiles([file]);
      shareSrc = { cat: item.file_name || fileName };
      setMessage(T('Program betöltve: ') + (item.title || fileName) + note, !!note);
    } catch (e) {
      console.error(e);
      setMessage(T('Hiba a program letöltésekor: ') + T(T(String(e.message || e))), true);
    }
  }

  // the link of a catalog program, without loading it: the program to start
  // (when the ZIP has several), the TVC, its ports and the autorun; the
  // defaults are what the catalog itself would choose
  async function catalogLinkDialog(item) {
    const dlg = $('catlink-dlg');
    if (!dlg) return;
    const fileName = item.file_name || (item.title ? item.title + '.zip' : 'program.zip');
    $('catlink-title').textContent = item.title || fileName;
    const progSel = $('catlink-prog'), mSel = $('catlink-machine'), err = $('catlink-err');
    err.textContent = '';
    progSel.textContent = '';
    $('catlink-prog-row').hidden = true;
    $('catlink-prog-label').hidden = true;
    // the programs in the ZIP
    try {
      setMessage(T('Program letöltése…'));
      const bytes = new Uint8Array(await (await fetchCatalogBlob(item)).arrayBuffer());
      let names = [], all = [], onDisk = [];
      let entries = [];
      if (extOf(fileName) === 'zip' || (bytes[0] === 0x50 && bytes[1] === 0x4B)) {
        entries = (await unzip(bytes)).map((z) => ({ name: (z.path || z.name).split('/').pop(), bytes: z.bytes }));
      } else entries = [{ name: fileName, bytes }];
      all = entries.map((e) => e.name);
      names = all.filter((n) => extOf(n) === 'cas');
      // the programs on the first disk image (start= loads and runs one of them)
      const disk = entries.find((e) => fileKind(e) === 'disk');
      if (disk) {
        try {
          await dmLib();
          const d = dmOpenDisk(disk.bytes, disk.name);
          const list = d.sys === 'DOS' ? d.disk.listCurrentDirectory().filter((f) => !f.isDirectory).map((f) => f.fullName)
                                       : d.disk.getFiles().map((f) => f.fullName);
          onDisk = list.filter((n) => extOf(n) === 'cas' && !names.some((c) => c.toLowerCase() === n.toLowerCase()));
        } catch (e) { }
      }
      setMessage('');
      // several programs, a CAS with a WAV (the loader would ask which), or
      // a disk image (without start= the opener's disk setting decides):
      // start= in the link
      if (names.length + onDisk.length > 1 || (names.length === 1 && all.some((n) => extOf(n) === 'wav')) || onDisk.length) {
        for (const n of names.sort((a, b) => a.localeCompare(b))) {
          const o = document.createElement('option');
          o.value = o.textContent = n;
          progSel.append(o);
        }
        if (onDisk.length && !names.length) {
          // the catalog's way: the disk boots by itself (on the VT-DOS cartridge)
          const o = document.createElement('option');
          o.value = '';
          o.textContent = T('— nincs (a lemez maga indul) —');
          progSel.append(o);
        }
        for (const n of onDisk.sort((a, b) => a.localeCompare(b))) {
          const o = document.createElement('option');
          o.value = n;
          o.dataset.disk = '1';
          o.textContent = n + ' ' + T('(lemezen)');
          progSel.append(o);
        }
        $('catlink-prog-row').hidden = false;
        $('catlink-prog-label').hidden = false;
      }
    } catch (e) {
      setMessage(T('Hiba a program letöltésekor: ') + T(T(String(e.message || e))), true);
      return;
    }
    // the machine: the catalog's choice
    mSel.textContent = '';
    for (const m of MACHINES.filter((x) => x.type === 1)) {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.name;
      mSel.append(o);
    }
    mSel.value = catalogMachine(item);
    // the ports: the current ones with the cards the program asks for
    const slots = tvcSlots.slice();
    const put = (card) => {
      if (slots.includes(card)) return;
      const other = card === SLOT_2DFX ? SLOT_CARD256 : SLOT_2DFX;
      let i = slots.indexOf(other);
      if (i < 0) i = slots.indexOf(SLOT_EMPTY);
      if (i < 0) i = 3;
      slots[i] = card;
    };
    const tags = catalogTags(item.title);
    if (tags.includes('256k++')) put(SLOT_CARD256);
    else if (tags.includes('2dfx')) put(SLOT_2DFX);
    const portSels = [0, 1, 2, 3].map((i) => $('catlink-s' + i));
    portSels.forEach((sel, i) => {
      sel.textContent = '';
      for (const c of TVC_CARDS) {
        const o = document.createElement('option');
        o.value = String(c.id);
        o.textContent = c.name;
        sel.append(o);
      }
      sel.value = String(slots[i]);
    });
    $('catlink-ar').checked = true;
    // a program on the disk is loaded from BASIC (LOAD, RUN): a TVC with the
    // VT-DOS card, not the VT-DOS cartridge (which boots the disk's COMMAND.COM)
    progSel.onchange = () => {
      const o = progSel.selectedOptions[0];
      if (!o || !o.dataset.disk) return;
      const cm = MACHINES.find((x) => x.id === mSel.value);
      if (cm && cm.cart) mSel.value = 'tvc64p-22';
      const v = portSels.map((sel) => Number(sel.value));
      if (!v.includes(SLOT_VTDOS) && !v.includes(SLOT_UPM)) {
        let i = v.indexOf(SLOT_EMPTY);
        if (i < 0) i = v.indexOf(SLOT_FILEIO) === 0 ? 1 : 0;
        portSels[i].value = String(SLOT_VTDOS);
      }
      check();
    };
    const chosen = () => portSels.map((sel) => Number(sel.value));
    const check = () => {
      const v = chosen();
      err.textContent = validTvcSlots(v) ? ''
        : (v.includes(SLOT_2DFX) && v.includes(SLOT_CARD256))
          ? T('A 2dfx és a TVC256k++ nem lehet egyszerre a gépben: valódi TVC-n a két kártya együtt tönkreteheti a gépet.')
          : T('Egy kártya csak egy portban lehet, és a VT-DOS és az UPM nem lehet együtt.');
      $('catlink-copy').disabled = !!err.textContent;
    };
    portSels.forEach((sel) => { sel.onchange = check; });
    check();
    const close = () => dlg.close();
    $('catlink-close').onclick = close;
    $('catlink-cancel').onclick = close;
    $('catlink-copy').onclick = async () => {
      const v = chosen();
      if (!validTvcSlots(v)) return;
      const q = new URLSearchParams();
      q.set('m', mSel.value);
      q.set('s', v.join(','));
      q.set('p', fileName);
      if (!$('catlink-prog-row').hidden && progSel.value) q.set('start', progSel.value);
      q.set('ar', $('catlink-ar').checked ? '1' : '0');
      const link = location.origin + location.pathname + '#' + q.toString();
      dlg.close();
      try {
        await navigator.clipboard.writeText(link);
        setMessage(T('A link a vágólapon') + ': ' + (item.title || fileName));
      } catch (e) {
        window.prompt(T('A megosztható link') + ':', link);
      }
    };
    if (!dlg.open) dlg.showModal();
    $('catlink-copy').focus();
  }

  async function loadCatalog() {
    const status = $('catalog-status');
    if (!status) return;

    try {
      let res = await fetch('catalog/programs.json', { cache: 'no-store' });
      if (!res.ok) {
        res = await fetch('catalog.json', { cache: 'no-store' });
      }
      if (!res.ok) throw new Error('catalog missing');

      const items = await res.json();
      catalogState.items = Array.isArray(items) ? items : [];
      populateCatalogTypeFilter();
      populateCatalogYearFilter();
      applyCatalogFilters();
      const count = catalogState.filtered.length;
      status.textContent = count ? F('{0} program található', count) : T('Nincs megjeleníthető program');
    } catch (e) {
      console.error(e);
      status.textContent = T('A programkatalógus nem érhető el.');
    }
  }

  function setupCatalogUI() {
    const search = $('catalog-search');
    const type = $('catalog-type');
    const year = $('catalog-year');

    if (search) search.addEventListener('input', applyCatalogFilters);
    if (type) type.addEventListener('change', applyCatalogFilters);
    if (year) year.addEventListener('change', applyCatalogFilters);

    loadCatalog();
  }
  // ========== END CATALOG SECTION ==========

  // the machine list: the page's machines, the Enterprise put together last
  // in the "Enterprise setup" window, and that window
  const EP_SETUP = '__ep-setup';
  let epCustomId = null;
  try { epCustomId = localStorage.getItem('ep128web.epCustom'); } catch (e) { }
  function fillMachineSelect() {
    const sel = $('machine');
    if (!sel) return;
    sel.textContent = '';
    ['Enterprise', 'Videoton TVC'].forEach((label, type) => {
      const g = document.createElement('optgroup');
      g.label = label;
      const add = (value, text) => {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = text;
        g.appendChild(o);
      };
      for (const m of MACHINES.filter((x) => x.type === type && (!x.custom || x.id === epCustomId)))
        add(m.id, m.custom ? T('Saját: ') + m.name : m.name);
      if (type === 0 && EP_CUSTOM.length) add(EP_SETUP, T('Enterprise összeállítása…'));
      sel.appendChild(g);
    });
    if (machine) sel.value = machine.id;
  }

  // the "Enterprise setup" window: language, model, storage and extras of
  // one of ep128emu's configurations
  let epSetup = null;
  function openEpSetup() {
    const dlg = $('epcfg-dlg');
    if (!dlg) return;
    const from = machine.custom ? machine : EP_CUSTOM.find((m) => m.cfg === 'ep128hun/EP_128k_EXDOS') || EP_CUSTOM[0];
    epSetup = { lang: from.parts.lang, model: from.parts.model, storage: from.parts.storage,
                extras: from.parts.extras.slice() };
    renderEpSetup();
    if (!dlg.open) dlg.showModal();
  }
  const epSame = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  function epFind(st) {
    return EP_CUSTOM.find((m) => m.parts.lang === st.lang && m.parts.model === st.model &&
                                 m.parts.storage === st.storage && epSame(m.parts.extras, st.extras));
  }
  // after a change: the closest existing configuration (the language first,
  // then the model, the storage, and as many of the extras as possible)
  function epSnap(st, keep) {
    let best = null, bestScore = -1;
    for (const m of EP_CUSTOM) {
      const p = m.parts;
      if (keep.includes('lang') && p.lang !== st.lang) continue;
      if (keep.includes('model') && p.model !== st.model) continue;
      let score = (p.lang === st.lang ? 1000 : 0) + (p.model === st.model ? 100 : 0) +
                  (p.storage === st.storage ? 10 : 0);
      for (const [x] of EP_EXTRAS) if (p.extras.includes(x) === st.extras.includes(x)) score++;
      if (score > bestScore) { best = m; bestScore = score; }
    }
    if (best) Object.assign(st, { lang: best.parts.lang, model: best.parts.model,
                                  storage: best.parts.storage, extras: best.parts.extras.slice() });
  }
  function renderEpSetup() {
    const st = epSetup;
    const inLang = EP_CUSTOM.filter((m) => m.parts.lang === st.lang);
    const lang = $('epcfg-lang'), model = $('epcfg-model');
    lang.textContent = '';
    for (const [id, name] of EP_LANGS) lang.add(new Option(name, id));
    lang.value = st.lang;
    model.textContent = '';
    for (const [id, name] of EP_MODELS) {
      const o = new Option(name, id);
      o.disabled = !inLang.some((m) => m.parts.model === id);
      model.add(o);
    }
    model.value = st.model;
    const here = inLang.filter((m) => m.parts.model === st.model);
    for (const r of document.querySelectorAll('input[name="epcfg-storage"]')) {
      r.checked = r.value === st.storage;
      r.disabled = !here.some((m) => m.parts.storage === r.value);
    }
    const box = $('epcfg-extras');
    box.textContent = '';
    for (const [id, name] of EP_EXTRAS) {
      const on = st.extras.includes(id);
      const other = on ? st.extras.filter((x) => x !== id) : st.extras.concat([id]);
      const possible = !!epFind(Object.assign({}, st, { extras: other }));
      if (!on && !possible && !here.some((m) => m.parts.extras.includes(id))) continue;
      const l = document.createElement('label');
      l.className = 'check';
      const c = document.createElement('input');
      c.type = 'checkbox';
      c.checked = on;
      c.disabled = !possible;
      c.addEventListener('change', () => { st.extras = other; renderEpSetup(); });
      l.append(c, ' ' + name);
      box.appendChild(l);
    }
    if (!box.childNodes.length) box.textContent = T('nincs');
    const m = epFind(st);
    $('epcfg-cfg').textContent = m ? m.cfg + '.cfg' : '—';
    $('epcfg-roms').textContent = m ? m.roms.map(([f, segs]) =>
      f.replace(/\.rom$/, '') + ' (' + segs.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(', ') + ')').join(' · ') +
      ' · ' + m.ram + 'K RAM' + (m.sdext ? ' · SDEXT' : '') : '';
    $('epcfg-start').disabled = !m;
  }
  function setupEpSetup() {
    const dlg = $('epcfg-dlg');
    if (!dlg) return;
    $('epcfg-lang').addEventListener('change', (e) => { epSetup.lang = e.target.value; epSnap(epSetup, ['lang']); renderEpSetup(); });
    $('epcfg-model').addEventListener('change', (e) => { epSetup.model = e.target.value; epSnap(epSetup, ['lang', 'model']); renderEpSetup(); });
    for (const r of document.querySelectorAll('input[name="epcfg-storage"]')) {
      r.addEventListener('change', () => {
        epSetup.storage = r.value;
        if (!epFind(epSetup)) epSnap(epSetup, ['lang', 'model']);
        renderEpSetup();
      });
    }
    const close = () => { dlg.close(); canvas.focus({ preventScroll: true }); };
    $('epcfg-close').onclick = close;
    $('epcfg-cancel').onclick = close;
    $('epcfg-start').onclick = () => {
      const m = epFind(epSetup);
      if (!m) return;
      dlg.close();
      autoTask = null;
      releaseAllKeys();
      applyMachine(m);
      canvas.focus({ preventScroll: true });
    };
    const mi = $('mi-ep-setup');
    if (mi) mi.addEventListener('click', openEpSetup);
  }

  function setupUI() {
    const fsync = $('frame-sync');
    if (fsync) {
      fsync.checked = frameSync;
      fsync.onchange = () => {
        frameSync = fsync.checked;
        syncAccUs = 0;
        try { localStorage.setItem('ep128web.frameSync', frameSync ? '1' : '0'); } catch (e) { }
        const hz = refreshMs ? Math.round(1000 / refreshMs) : 0;
        const fits = Math.abs(hz - 50) <= 2 || Math.abs(hz - 100) <= 3;
        setMessage(!frameSync ? T('50 Hz-es képszinkron kikapcsolva')
          : F('50 Hz-es képszinkron bekapcsolva; a monitor kb. {0} Hz-es', hz) +
            (hz && !fits ? T(' – a sima képhez 50 vagy 100 Hz-es monitor kell') : ''));
      };
    }
    const bw = $('tvc-bw');
    if (bw) {
      bw.checked = tvcBw;
      bw.onchange = () => {
        tvcBw = bw.checked;
        try { localStorage.setItem('ep128web.tvcBw', tvcBw ? '1' : '0'); } catch (e) { }
        applyTvcBw();
        setMessage(tvcBw ? T('TVC fekete-fehér mód bekapcsolva') : T('TVC színes mód bekapcsolva'));
      };
    }
    setupEpSetup();
    const sel = $('machine');
    fillMachineSelect();
    sel.addEventListener('change', () => {
      if (sel.value === EP_SETUP) {
        sel.value = machine.id;
        openEpSetup();
        return;
      }
      const m = MACHINES.find((x) => x.id === sel.value);
      if (m.type === 1 && !m.cart) userTvc = m.id;
      catalogSwitched = false;
      autoTask = null;
      releaseAllKeys();
      applyMachine(m);
      canvas.focus({ preventScroll: true });
    });

    $('btn-reset').onclick = () => reset(false);
    $('btn-cold').onclick = () => reset(true);
    $('btn-pause').onclick = () => {
      paused = !paused;
      $('btn-pause').classList.toggle('on', paused);
      releaseAllKeys();
    };
    $('btn-turbo').onclick = toggleTurbo;
    $('btn-load').onclick = () => {
      if (machine.type === 1)
        setTvcRedirect(defaultTvcLoadRedirect());
      typeText('load"*"\n');
      canvas.focus({ preventScroll: true });
    };
    const btnRun = $('btn-run');
    if (btnRun) btnRun.onclick = () => {
      if (machine.type === 1)
        setTvcRedirect(defaultTvcLoadRedirect());
      typeText('run\n');
      canvas.focus({ preventScroll: true });
    };
    setupMouse();
    setupUsbUI();
    setupSdUI();
    $('btn-snap').onclick = () => {
      if (!ready) return;
      try {
        download(saveStateFile(), 'ep128-' +
                 new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.ep128s');
      } catch (e) {
        setMessage(T('A mentés nem sikerült: ') + T(T(String(e.message || e))), true);
      }
    };
    $('btn-shot').onclick = () => { saveScreenshot(); canvas.focus({ preventScroll: true }); };
    $('q-shot').onclick = () => $('btn-shot').click();
    $('btn-video').onclick = () => { toggleVideoRec(); canvas.focus({ preventScroll: true }); };
    setupVideoFormat();
    $('btn-audio').onclick = () => { toggleAudioRec(); canvas.focus({ preventScroll: true }); };
    $('btn-demo').onclick = () => { toggleDemo(); canvas.focus({ preventScroll: true }); };
    $('btn-mute').onclick = () => { toggleMute(); canvas.focus({ preventScroll: true }); };
    $('volume').oninput = (e) => {
      applyVolume();
      try { localStorage.setItem('ep128web.volume', e.target.value); } catch (er) { }
    };
    try {
      const v = localStorage.getItem('ep128web.volume');
      if (v !== null) $('volume').value = v;
    } catch (e) { }
    $('volume').oninput({ target: $('volume') });

    setupTouchControls();
    $('chooser-cancel').onclick = () => { $('chooser').hidden = true; canvas.focus({ preventScroll: true }); };
    $('file-any').onchange = (e) => { loadFiles(e.target.files); e.target.value = ''; };
    const fileGames = $('file-games');
    if (fileGames) fileGames.onchange = (e) => { loadFiles(e.target.files); e.target.value = ''; };
    $('file-roms').onchange = (e) => { loadFiles(e.target.files); e.target.value = ''; };

    $('tape-play').onclick = () => {
      if (tapeName) {
        if (machine.type === 1) writeMemory(2821, 5);
        api.tapeCommand(1);
      } else {
        setMessage(T('Nincs kazetta a magnóban'), true);
      }
      updateStatus();
      canvas.focus({ preventScroll: true });
    };
    $('tape-stop').onclick = () => { if (tapeName) api.tapeCommand(0); updateStatus(); canvas.focus({ preventScroll: true }); };
    $('tape-rew').onclick = () => { if (tapeName) api.tapeCommand(2); updateStatus(); canvas.focus({ preventScroll: true }); };
    // markers (cue points of ep128emu .tap files); without one the seek is 10 s
    const cue = (n) => () => {
      if (tapeName) { check(api.tapeCue(n), T('kazetta')); updateStatus(); }
      canvas.focus({ preventScroll: true });
    };
    $('tape-prev').onclick = cue(3);
    $('tape-next').onclick = cue(4);
    $('tape-mark').onclick = cue(0);
    $('tape-unmark').onclick = cue(1);
    $('tape-rec').onclick = () => {
      if (tapeName) {
        // TVC: SAVE goes to the tape too
        if (machine.type === 1) { writeMemory(2821, 5); writeMemory(2829, 5); }
        api.tapeCommand(3);
      } else {
        setMessage(T('Nincs kazetta a magnóban: előbb „Üres kazetta” vagy „Kazetta behelyezése”'), true);
      }
      updateStatus();
      canvas.focus({ preventScroll: true });
    };
    // a tape into the recorder, nothing else: the machine runs on (no reset,
    // no machine switch, nothing typed); a TVC .cas becomes a tape sound
    $('tape-open').onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f || !ready) return;
      try {
        let file = { name: f.name.split(/[\\/]/).pop(), bytes: new Uint8Array(await f.arrayBuffer()) };
        const isTape = (n) => ['tap', 'wav', 'tzx', 'cdt', 'cas'].includes(extOf(n));
        if (['zip', 'zi'].includes(extOf(file.name))) {
          const inZip = (await unzip(file.bytes)).filter((x) => isTape(x.name));
          if (!inZip.length) throw new Error(T('nincs benne kazettafájl'));
          file = { name: inZip[0].name.split(/[\\/]/).pop(), bytes: inZip[0].bytes };
        }
        if (!isTape(file.name)) throw new Error(T('ez nem kazettafájl'));
        if (extOf(file.name) === 'cas')
          file = { name: file.name.replace(/\.[^.]*$/, '') + '.wav', bytes: (await tapeLib()).casToWav(file.bytes, file.name) };
        ensureDir('/tape');
        if (tapeName) api.setTape('');
        tapeName = sanitizeName(file.name);
        M.FS.writeFile('/tape/' + tapeName, file.bytes);
        check(api.setTape('/tape/' + tapeName), T('kazetta'));
        $('tape-name').textContent = file.name;
        setMessage(F('Kazetta behelyezve: {0} – a gép fut tovább; betöltés: ▶ gomb, majd a gépen LOAD', file.name));
        updateStatus();
      } catch (err) {
        setMessage(T('A kazetta nem tehető be: ') + T(T(String(err.message || err))), true);
      }
      canvas.focus({ preventScroll: true });
    };
    $('tape-new').onclick = () => {
      tapeName = 'tape-' + Date.now().toString(36) + '.tap';
      check(api.setTape('/tape/' + tapeName), T('kazetta'));
      $('tape-name').textContent = tapeName + T(' (üres)');
      canvas.focus({ preventScroll: true });
    };
    $('tape-save').onclick = () => {
      if (!tapeName) return;
      api.setTape('');                  // flush and close the tape file
      download(M.FS.readFile('/tape/' + tapeName), tapeName);
      check(api.setTape('/tape/' + tapeName), T('kazetta'));
    };
    $('tape-wav').onclick = async () => {
      if (!tapeName) return;
      api.setTape('');
      const bytes = M.FS.readFile('/tape/' + tapeName);
      check(api.setTape('/tape/' + tapeName), T('kazetta'));
      try {
        const base = tapeName.replace(/\.[^.]*$/, '');
        download(extOf(tapeName) === 'wav' ? bytes : (await tapeLib()).tapToWav(bytes), base + '.wav');
      } catch (e) {
        setMessage(T('A kazetta nem alakítható át: ') + T(T(String(e.message || e))), true);
      }
    };
    $('cas-wav').onchange = async (e) => {
      const list = Array.from(e.target.files);
      e.target.value = '';
      try {
        const lib = await tapeLib();
        const files = [];
        for (const f of list) {
          const bytes = new Uint8Array(await f.arrayBuffer());
          if (extOf(f.name) === 'zip') files.push(...await unzip(bytes));
          else files.push({ name: f.name, bytes });
        }
        const cas = files.filter((f) => extOf(f.name) === 'cas');
        if (!cas.length) throw new Error(T('nincs benne .cas fájl'));
        for (const f of cas) {
          const name = f.name.split(/[\\/]/).pop();
          download(lib.casToWav(f.bytes, name), name.replace(/\.[^.]*$/, '') + '.wav');
        }
        setMessage(cas.length + T(' .wav fájl elkészült'));
      } catch (err) {
        setMessage('CAS → WAV: ' + T(T(String(err.message || err))), true);
      }
      canvas.focus({ preventScroll: true });
    };
    renderDrives();
    setInterval(checkDiskActivity, 300);
    window.addEventListener('pagehide', persistDrives);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') persistDrives();
    });
    // Betöltés… of FILE:: the files (ZIPs expanded) are only copied there,
    // a program is started by clicking its name
    $('files-file').onchange = async (e) => {
      const fileList = Array.from(e.target.files);
      e.target.value = '';
      if (!fileList.length) return;
      if (!ready) { setMessage(T('Először a ROM-okat kell betölteni'), true); return; }
      try {
        const files = [];
        for (const file of fileList) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (extOf(file.name) === 'zip') files.push(...await unzip(bytes));
          else files.push({ name: file.name, bytes });
        }
        const startable = storeProgramFiles(files);
        setMessage(T('FILE: eszközre másolva: ') + files.map((f) => f.name).join(', ') +
          (startable.length ? T(' (indítás: kattints a nevére)') : ''));
      } catch (err) {
        setMessage(T(String(err.message || err)), true);
      }
      canvas.focus({ preventScroll: true });
    };
    $('files-clear').onclick = () => {
      for (const n of M.FS.readdir('/files'))
        if (n !== '.' && n !== '..') M.FS.unlink('/files/' + n);
      listFiles();
    };
    const cartEject = $('cart-eject');
    if (cartEject) cartEject.onclick = ejectCartridge;
    $('tape-fast').onchange = (e) => { tapeFast = e.target.checked; canvas.focus({ preventScroll: true }); };
    renderJoyMap();
    setupTvcSlotsUI();
    setup2dfx();
    setupDebugger();
    setupDiskManager();
    setupSpeed();
    setupQuickSaves();
    setupSettingsIO();
    setupLang();
    setupTheme();
    setupCrt();
    $('btn-share').onclick = () => shareLink().catch((e) => setMessage('Link: ' + T(T(String(e.message || e))), true));

    const wrap = $('screen-wrap');
    wrap.addEventListener('dragover', (e) => { e.preventDefault(); wrap.classList.add('drag'); });
    wrap.addEventListener('dragleave', () => wrap.classList.remove('drag'));
    wrap.addEventListener('drop', (e) => {
      e.preventDefault();
      wrap.classList.remove('drag');
      if (e.dataTransfer.files.length) loadFiles(e.dataTransfer.files);
    });
    canvas.addEventListener('pointerdown', () => { resumeAudio(); canvas.focus({ preventScroll: true }); });
    document.addEventListener('pointerdown', resumeAudio, { once: true });
    setupCatalogUI();
  }

  // --------------------------------------------------------------------------
  // Debugger: registers, disassembly, memory, breakpoints and watchpoints
  // (with conditions), monitor, history, profiler, I/O log, machine and
  // card views, symbols and a JavaScript API (window.ep).
  // The emulator stops at instruction boundaries (web/src/webdebug.cpp);
  // while it is stopped, the main loop does not run it.

  const hex = (v, n) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
  const DBG_REGS = ['PC', 'AF', 'BC', 'DE', 'HL', 'IX', 'IY', 'SP',
                    "AF'", "BC'", "DE'", "HL'", 'I', 'R', 'IM', 'IFF1', 'IFF2'];
  const DBG_REASONS = ['', T('Töréspont'), T('Lépés kész'), T('Megállítva'),
                       T('Memória olvasás'), T('Memória írás'), T('Port olvasás (IN)'), T('Port írás (OUT)'), 'Raszter'];
  const DBG_MEM_NAMES = ['CPU', T('szegmens'), '2dfx RAM', 'PSRAM', '256k++ RAM'];
  let dbgOpen = false;
  let dbgStopped = false;
  let dbgCursor = -1;                 // selected disassembly line (run to cursor)
  let dbgDisStart = -1;               // start address when not following the PC
  let dbgMemAddr = 0, dbgMemSrc = 0;
  let dbgPrevRegs = null, dbgPrevMem = null;
  let dbgTab = 'mon';
  let dbgOnBreakFn = null;            // script callback: true = continue
  let dbgBreakError = null;           // the last exception of dbgOnBreakFn
  let epInBreak = 0;                  // dbgOnBreakFn runs
  // { type: 'x' | 'r' | 'w' | 'rw' | 'ior' | 'iow' | 'iorw', addr, cond, on, hits }
  let dbgBps = [];
  try { dbgBps = JSON.parse(localStorage.getItem('ep128web.dbgBps')) || []; } catch (e) { }
  if (!Array.isArray(dbgBps)) dbgBps = [];
  dbgBps.forEach((b) => { b.hits = 0; if (b.on === undefined) b.on = true; });

  // --- symbols ---
  let dbgSyms = new Map();            // address -> name
  let dbgSymAddr = new Map();         // NAME -> address
  // symbols valid only with a segment paged in (ep.loadSym(..., {segment}))
  let dbgSymSeg = new Map();          // NAME -> segment
  let dbgSegSyms = new Map();         // segment * 65536 + address -> name
  // the symbols of a symbol file / listing: [[name, address]]
  function dbgParseSymbols(text) {
    const out = [];
    const num = (t) => {
      let m = /^(?:0x|\$|#|&)([0-9a-f]+)$/i.exec(t) || /^([0-9][0-9a-f]*)h$/i.exec(t) || /^([0-9a-f]{4,6})$/i.exec(t);
      if (m) return parseInt(m[1], 16);
      if (/^[0-9]+$/.test(t)) return parseInt(t, 10);
      return NaN;
    };
    for (let line of String(text).split(/\r?\n/)) {
      line = line.replace(/;.*$/, '').trim();
      if (!line) continue;
      let name = null, val = NaN, m;
      if ((m = /^([A-Za-z_.@?][\w.@?$]*):?\s*(?:equ|=|defl|:=)\s*([^\s,]+)/i.exec(line))) {
        name = m[1]; val = num(m[2]);
      } else if ((m = /^(?:0x|\$)?([0-9A-Fa-f]{4,6})h?\s+([A-Za-z_.@?][\w.@?$]*):?$/.exec(line))) {
        val = parseInt(m[1], 16); name = m[2];
      } else if ((m = /^([A-Za-z_.@?][\w.@?$]*):?\s+(?:0x|\$)?([0-9A-Fa-f]{4,6})h?$/.exec(line))) {
        name = m[1]; val = parseInt(m[2], 16);
      }
      if (!name || isNaN(val) || val < 0 || val > 0xFFFF) continue;
      out.push([name, val]);
    }
    return out;
  }
  // adds symbols; opts.prefix: before the names, opts.segment: valid only
  // with that segment paged in at the address
  function dbgAddSymbols(list, opts) {
    opts = opts || {};
    const seg = opts.segment === undefined || opts.segment === null ? -1 : Number(opts.segment) & 0xFF;
    for (let [name, val] of list) {
      name = (opts.prefix || '') + name;
      if (seg < 0) {
        if (!dbgSyms.has(val) || dbgSyms.get(val).startsWith('.')) dbgSyms.set(val, name);
        dbgSymSeg.delete(name.toUpperCase());
      } else {
        const k = seg * 65536 + val;
        if (!dbgSegSyms.has(k) || dbgSegSyms.get(k).startsWith('.')) dbgSegSyms.set(k, name);
        dbgSymSeg.set(name.toUpperCase(), seg);
      }
      dbgSymAddr.set(name.toUpperCase(), val);
    }
    dbgPagesCache = null;
    return list.length;
  }
  // replaces the symbols (the debugger's symbol file)
  function dbgLoadSymbols(text) {
    dbgSyms = new Map();
    dbgSymAddr = new Map();
    dbgSymSeg = new Map();
    dbgSegSyms = new Map();
    dbgAddSymbols(dbgParseSymbols(text));
    return dbgSymAddr.size;
  }
  // the segments paged in (cached while the machine does not run)
  let dbgPagesCache = null;
  function dbgPagesNow() {
    const cyc = api.dbgCycles();
    if (!dbgPagesCache || dbgPagesCache.cyc !== cyc) dbgPagesCache = { cyc, pages: dbgRegObj().pages };
    return dbgPagesCache.pages;
  }
  try { const t = localStorage.getItem('ep128web.dbgSyms'); if (t) dbgLoadSymbols(t); } catch (e) { }
  const dbgLabel = (a) => {
    a &= 0xFFFF;
    if (dbgSegSyms.size && api && api.dbgRegs) {
      const l = dbgSegSyms.get(dbgPagesNow()[a >> 14] * 65536 + a);
      if (l) return l;
    }
    return dbgSyms.get(a);
  };

  // a breakpoint is one address or a range (end, inclusive), optionally
  // segment:offset (seg, offsets 0000-3FFF in the segment)
  const dbgBpEnd = (b) => (b.end === undefined ? b.addr : b.end);
  // the breakpoint covers the CPU address 'a' (I/O: the port), with the
  // current paging for segment breakpoints
  function dbgBpCovers(b, a, pages) {
    if (b.seg !== undefined) {
      if (!pages || pages[(a >> 14) & 3] !== b.seg) return false;
      a &= 0x3FFF;
    }
    return a >= b.addr && a <= dbgBpEnd(b);
  }
  // breakpoint address text: C000, C000-FFFF, FF:0000-3FFF, port 5F, 50-5F
  function dbgParseBpAddr(text, io) {
    const t = String(text).trim().replace(/\s+/g, '');
    let m = /^([0-9a-f]{1,2}):([0-9a-f]{1,4})(?:-([0-9a-f]{1,4}))?$/i.exec(t);
    if (m) {
      if (io) return null;
      const a = parseInt(m[2], 16), e = m[3] === undefined ? a : parseInt(m[3], 16);
      if (a > 0x3FFF || e > 0x3FFF || e < a) return null;
      return { seg: parseInt(m[1], 16), addr: a, end: e };
    }
    const one = (x) => {
      const r = dbgParseAddr(x);
      return r && !r.phys && r.addr <= (io ? 0xFF : 0xFFFF) ? r.addr : null;
    };
    // a range first; if it is none, one address (a label - offset too)
    m = /^([^-]+)-(.+)$/.exec(t);
    if (m) {
      const a = one(m[1]), e = one(m[2]);
      if (a !== null && e !== null && e >= a) return { addr: a, end: e };
    }
    const a = one(t);
    return a === null ? null : { addr: a, end: a };
  }
  function dbgBpAddrText(b) {
    if (b.type === 'ras') return T('sor ') + b.addr;
    const w = b.type.startsWith('io') ? 2 : 4, end = dbgBpEnd(b);
    return (b.seg !== undefined ? hex(b.seg, 2) + ':' : '') + hex(b.addr, w) + (end !== b.addr ? '-' + hex(end, w) : '');
  }
  // a breakpoint object from the breakpoint UI's or the script's address
  function dbgMakeBp(type, text, cond) {
    const r = dbgParseBpAddr(text, type.startsWith('io'));
    if (!r) return null;
    const b = { type, addr: r.addr, cond: cond || '', on: true, hits: 0 };
    if (r.end !== r.addr) b.end = r.end;
    if (r.seg !== undefined) b.seg = r.seg;
    return b;
  }
  // an execution breakpoint is on the CPU address (disassembly marks)
  function dbgExecBpAt(a) {
    let pages = null;
    return dbgBps.some((b) => {
      if (!b.on || b.type !== 'x') return false;
      if (b.seg !== undefined && !pages) pages = dbgRegObj().pages;
      return dbgBpCovers(b, a, pages);
    });
  }

  function dbgApplyBps() {
    if (!api || !api.dbgClearBps) return;
    api.dbgClearBps();
    api.dbgWatchClear();
    // one raster breakpoint (the first one switched on)
    const ras = dbgBps.find((b) => b.on && b.type === 'ras');
    api.dbgRaster(ras ? ras.addr : -1);
    for (const b of dbgBps) {
      if (!b.on || b.type === 'ras') continue;
      const seg = b.seg === undefined ? -1 : b.seg, end = dbgBpEnd(b);
      if (b.type === 'x') {
        if (seg < 0 && end === b.addr) api.dbgSetBp(b.addr, 1);
        else api.dbgSetBpRange(seg, b.addr, end);
      } else {
        const io = b.type.startsWith('io') ? 1 : 0;
        const t = io ? b.type.slice(2) : b.type;
        api.dbgWatchRange(io, io ? -1 : seg, b.addr, end, t.includes('r') ? 1 : 0, t.includes('w') ? 1 : 0);
      }
    }
    try {
      localStorage.setItem('ep128web.dbgBps', JSON.stringify(dbgBps.map((b) => {
        const o = { type: b.type, addr: b.addr, cond: b.cond || '', on: b.on };
        if (b.end !== undefined) o.end = b.end;
        if (b.seg !== undefined) o.seg = b.seg;
        return o;
      })));
    } catch (e) { }
  }

  function dbgToggleExecBp(addr) {
    const i = dbgBps.findIndex((b) => b.type === 'x' && b.addr === addr && b.seg === undefined && dbgBpEnd(b) === addr);
    if (i >= 0) dbgBps.splice(i, 1);
    else dbgBps.push({ type: 'x', addr, cond: '', on: true, hits: 0 });
    dbgApplyBps();
    dbgRenderBps();
    dbgRenderDis();
  }

  function dbgRegs() {
    return api.dbgRegs().split(' ').map(Number);
  }

  // the registers as an object (also for conditions and scripts)
  function dbgRegObj(r) {
    r = r || dbgRegs();
    const o = { PC: r[0], AF: r[1], BC: r[2], DE: r[3], HL: r[4], IX: r[5], IY: r[6], SP: r[7],
                AF_: r[8], BC_: r[9], DE_: r[10], HL_: r[11], I: r[12], R: r[13], IM: r[14],
                IFF1: r[15], IFF2: r[16], pages: r.slice(17, 21) };
    o.A = o.AF >> 8; o.F = o.AF & 255; o.B = o.BC >> 8; o.C = o.BC & 255;
    o.D = o.DE >> 8; o.E = o.DE & 255; o.H = o.HL >> 8; o.L = o.HL & 255;
    return o;
  }

  function dbgPeek(a, src) {
    const p = api.dbgMem(a, 1, src || 0);
    return M.HEAPU8[p];
  }

  // parses a hex number, "seg:offset" (physical) or a symbol; null if invalid
  function dbgParseAddr(text) {
    const t = String(text).trim();
    let m = /^([0-9a-f]{1,2}):([0-9a-f]{1,4})$/i.exec(t);
    if (m) return { addr: parseInt(m[1], 16) * 16384 + (parseInt(m[2], 16) & 0x3FFF), phys: true };
    m = /^(?:0x|\$|&|#)?([0-9a-f]{1,7})h?$/i.exec(t);
    if (m) return { addr: parseInt(m[1], 16), phys: false };
    if (dbgSymAddr.has(t.toUpperCase())) return { addr: dbgSymAddr.get(t.toUpperCase()), phys: false };
    m = /^([A-Za-z_.@?][\w.@?$]*)\s*([+-])\s*(?:0x|\$)?([0-9a-f]+)h?$/i.exec(t);
    if (m && dbgSymAddr.has(m[1].toUpperCase())) {
      const base = dbgSymAddr.get(m[1].toUpperCase()), d = parseInt(m[3], 16);
      return { addr: (m[2] === '+' ? base + d : base - d) & 0xFFFF, phys: false };
    }
    return null;
  }

  // timing: video line, frame, CPU cycles; the cycles between the last two
  // stops (a stepped over routine) and of the stopwatch
  let dbgCycStop = 0, dbgCycPrev = 0, dbgCycSw = 0;
  const dbgMHz = () => (machine && machine.type === 1 ? 3.125 : 4);
  function dbgCycText(n) {
    const us = n / dbgMHz();
    return n + ' T (' + (us < 10000 ? us.toFixed(1) + ' µs' : (us / 1000).toFixed(2) + ' ms') + ', ' + (us / 64).toFixed(1) + T(' sor)');
  }
  function dbgRenderTiming() {
    const c = api.dbgCycles();
    $('dbg-timing').textContent = T('Képsor ') + api.dbgVideoLine() + T(' · képkocka ') + api.dbgVideoFrame() + T(' · ciklus ') + c +
      T('\nElőző megállás óta: ') + (dbgStopped && dbgCycPrev ? dbgCycText(dbgCycStop - dbgCycPrev) : '–') +
      T('\nStopper: ') + dbgCycText(c - dbgCycSw);
  }

  function dbgRenderRegs() {
    const r = dbgRegs();
    const box = $('dbg-regs');
    if (!box.firstChild) {
      DBG_REGS.forEach((name, i) => {
        const l = document.createElement('label');
        const n = document.createElement('span');
        n.textContent = name;
        const inp = document.createElement('input');
        inp.dataset.reg = i;
        inp.spellcheck = false;
        inp.title = T('Hex érték, Enter: beállítás (csak megállítva)');
        inp.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          const v = parseInt(inp.value, 16);
          if (dbgStopped && !isNaN(v)) api.dbgSetReg(i, v);
          dbgRefresh();
        });
        l.append(n, inp);
        box.append(l);
      });
    }
    const inputs = box.querySelectorAll('input');
    inputs.forEach((inp, i) => {
      const w = i < 12 ? 4 : (i < 14 ? 2 : 1);
      if (document.activeElement !== inp) inp.value = hex(r[i], w);
      inp.readOnly = !dbgStopped;
      inp.classList.toggle('chg', !!dbgPrevRegs && dbgPrevRegs[i] !== r[i]);
    });
    const f = r[1] & 0xFF;
    $('dbg-flags').innerHTML = 'SZ-H-PNC'.split('').map((ch, i) =>
      (f & (0x80 >> i)) ? '<b>' + ch + '</b>' : (ch === '-' ? '-' : ch.toLowerCase())).join('') +
      '  (' + hex(f, 2) + ')';
    $('dbg-pages').textContent = T('Lapok: ') + [0, 1, 2, 3].map((i) => dbgSegText(r[17 + i])).join(' · ');
    dbgRenderTiming();
    const sp = r[7], p = api.dbgMem(sp, 16, 0);
    let st = T('Verem:');
    for (let i = 0; i < 8; i++) {
      const w = M.HEAPU8[p + 2 * i] | (M.HEAPU8[p + 2 * i + 1] << 8);
      st += (i % 4 ? ' ' : '\n') + hex(w, 4);
    }
    $('dbg-stack').textContent = st;
    return r;
  }

  // the TVC has no EXOS: RST 30h + code is written as in its documentation
  const dbgFixText = (t) => (machine && machine.type === 1) ? t.replace(/EXOS  ([0-9A-F]{2})$/, 'RST   30: $1') : t;

  // disassembly lines from 'start': [{ addr, text }]
  function dbgDisasm(start, count) {
    return api.dbgDisasm(start & 0xFFFF, count).split('\n').filter((l) => l.trim())
      .map((text) => ({ addr: parseInt(text.trim().slice(0, 4), 16), text: dbgFixText(text.replace(/\s+$/, '')) }));
  }

  // disassembly of a segment whatever the paging: 'count' instructions from
  // the physical address 'phys', shown at the CPU address 'base';
  // [{addr (CPU), phys, next (physical address of the next one), text}]
  function dbgDisasmPhys(phys, count, base) {
    return api.dbgDisasmPhys(phys, count, base & 0xFFFF).split('\n').filter((l) => l.trim()).map((l) => {
      const tab = l.lastIndexOf('\t');
      let t = l.slice(0, tab).replace(/\s+$/, '');
      // 6-digit (physical) addresses: the line's own and a relative jump's
      // target, both base-relative: their CPU address
      t = t.replace(/^\s*[0-9A-F]{2}([0-9A-F]{4})/, '  $1').replace(/\b[0-9A-F]{2}([0-9A-F]{4})\b/g, '$1');
      const addr = parseInt(t.trim().slice(0, 4), 16);
      return { addr, phys: phys + ((addr - base) & 0xFFFF), next: parseInt(l.slice(tab + 1), 16), text: dbgFixText(t) };
    });
  }

  // the CPU address where segment 'seg' runs: the page it is paged in now;
  // else Enterprise: segment 0 (EXOS) at 0000, the others at C000 (the
  // ROM extensions are entered there); TVC: 0000
  function dbgSegOrg(seg) {
    const pg = dbgRegObj().pages.indexOf(seg);
    if (pg >= 0) return pg * 16384;
    return (machine && machine.type === 0 && seg !== 0) ? 0xC000 : 0;
  }

  // label of the CPU address 'a' while segment 'seg' is at it: a symbol
  // loaded for that segment, or a plain symbol if the segment is paged there
  function dbgSegLabel(seg, a) {
    const l = dbgSegSyms.get(seg * 65536 + (a & 0xFFFF));
    if (l) return l;
    return dbgRegObj().pages[(a & 0xFFFF) >> 14] === seg ? dbgSyms.get(a & 0xFFFF) : undefined;
  }

  // disassembly from 'from' to 'to' (inclusive; the last instruction may
  // run past it): CPU addresses, or segment:offset ({seg, off}) shown at
  // 'org' (the CPU address of the segment's start, default dbgSegOrg);
  // labels on lines of their own; at most 'max' instructions
  function dbgDisasmRange(from, to, org, max) {
    const out = [];
    let n = 0;
    if (from.seg >= 0) {
      const base = (org === undefined || org === null ? dbgSegOrg(from.seg) : org) & 0xC000;
      const p0 = from.seg * 16384, end = from.seg * 16384 + to.off;
      let p = p0 + from.off;
      while (p <= end && n < max) {
        const chunk = dbgDisasmPhys(p, 64, base + (p - p0));
        for (const l of chunk) {
          if (l.phys > end || n >= max) { p = end + 1; break; }
          const lbl = dbgSegLabel(from.seg, l.addr);
          if (lbl) out.push(lbl + ':');
          out.push(dbgSymText(l.text));
          n++;
          if (l.next <= l.phys) { p = end + 1; break; }     // wrapped around
          p = l.next;
        }
      }
      return out;
    }
    let a = from.addr & 0xFFFF;
    const end = to.addr & 0xFFFF;
    while (n < max) {
      const chunk = dbgDisasm(a, 65);
      for (let i = 0; i < 64; i++) {
        const l = chunk[i];
        const lbl = dbgLabel(l.addr);
        if (lbl) out.push(lbl + ':');
        out.push(dbgSymText(l.text));
        n++;
        const nx = chunk[i + 1].addr;
        if (nx > end || nx <= l.addr || n >= max) return out;
        a = nx;
      }
    }
    return out;
  }

  // the segments that hold something (not all FFh: missing segments read
  // FFh), in ascending order
  function dbgUsedSegments() {
    const used = [];
    for (let seg = 0; seg < 256; seg++) {
      let any = false;
      for (let o = 0; o < 16384 && !any; o += 4096) {
        const p = api.dbgMem(seg * 16384 + o, 4096, 1);
        for (let i = 0; i < 4096; i++) if (M.HEAPU8[p + i] !== 0xFF) { any = true; break; }
      }
      if (any) used.push(seg);
    }
    return used;
  }

  // operand addresses replaced by their symbols
  function dbgSymText(text) {
    if (!dbgSyms.size) return text;
    let first = true;
    return text.replace(/\b[0-9A-F]{4}\b/g, (h) => {
      if (first) { first = false; return h; }
      const l = dbgLabel(parseInt(h, 16));
      return l || h;
    });
  }

  // --- built-in names: segments, I/O ports, EXOS calls, system variables ---
  const EXOS_FN = {
    0: T('Rendszer-visszaállítás'), 1: T('Csatorna megnyitása'), 2: T('Csatorna létrehozása'),
    3: T('Csatorna lezárása'), 4: T('Csatorna megszüntetése'), 5: T('Karakter olvasása'),
    6: T('Blokk olvasása'), 7: T('Karakter írása'), 8: T('Blokk írása'),
    9: T('Csatornaállapot olvasása'), 10: T('Csatornaállapot beállítása'), 11: T('Speciális funkció'),
    16: T('EXOS változó'), 17: T('Elfogás (capture)'), 18: T('Átirányítás'),
    19: T('Alapértelmezett eszköz'), 20: T('Rendszerállapot'), 21: T('Eszköz beláncolása'),
    22: T('EXOS határ olvasása'), 23: T('Felhasználói határ beállítása'), 24: T('Szegmens foglalása'),
    25: T('Szegmens felszabadítása'), 26: T('Rendszerbővítők keresése'), 27: T('Csatornapuffer foglalása'),
    28: T('Hibakód magyarázata'), 29: T('Modul betöltése'), 30: T('Áthelyezhető modul betöltése'),
    31: T('Idő beállítása'), 32: T('Idő olvasása'), 33: T('Dátum beállítása'), 34: T('Dátum olvasása')
  };
  // EXOS system segment (FF) variables, at their page 2 addresses
  // EXOS variables (EXOS 16), by number
  const EXOS_VARS = ['IRQ_ENABLE_STATE', 'FLAG_SOFT_IRQ', 'CODE_SOFT_IRQ', 'DEF_TYPE', 'DEF_CHAN', 'TIMER',
    'LOCK_KEY', 'CLICK_KEY', 'STOP_IRQ', 'KEY_IRQ', 'RATE_KEY', 'DELAY_KEY', 'TAPE_SND', 'WAIT_SND',
    'MUTE_SND', 'BUF_SND', 'BAUD_SER', 'FORM_SER', 'ADDR_NET', 'NET_IRQ', 'CHAN_NET', 'MACH_NET',
    'MODE_VID', 'COLR_VID', 'X_SIZ_VID', 'Y_SIZ_VID', 'ST_FLAG', 'BORD_VID', 'BIAS_VID', 'VID_EDIT',
    'KEY_EDIT', 'BUF_EDIT', 'FLG_EDIT', 'SP_TAPE', 'PROTECT', 'LV_TAPE', 'REM1', 'REM2', 'SPRITE',
    'RANDOM_IRQ'];
  // EXDOS variables 64..90 (enterprise.iko.hu, variables.htm)
  ['ROM_EXDOS', 'IS_P0', 'IS_P1', 'IS_P2', 'IS_P3', 'ECHO', 'VERIFY', 'DEF_UNIT', 'STEP_RATE', 'DSK_CHK',
   'IN_ERROR', 'OUT_ERROR', 'IN_CLI', 'OUT_CLI', 'DT_FORM', 'ER_MESS', 'AB_ERR', 'DSK_ERR', 'CLI_PROT',
   'RND_0', 'RND_1', 'RND_2', 'RND_3', 'CLI_EN', 'DCH_DIS', 'FAST_VID', 'CD_PROMPT'].forEach((n, i) => { EXOS_VARS[64 + i] = n; });
  // EXOS, EXDOS and IS-DOS error codes (enterprise.iko.hu, errors.htm)
  const EXOS_ERR = {
    255: '.IFUNC Invalid EXOS function code',
    254: '.ILLFN EXOS function call not allowed',
    253: '.INAME Invalid EXOS string',
    252: '.STACK EXOS stack overflow',
    251: '.ICHAN Channel does not exist',
    250: '.NODEV Device does not exist',
    249: '.CHANX Channel exists',
    248: '.NOBUF No ALLOCATE BUFFER call made',
    247: '.NORAM Insufficient memory',
    246: '.NOVID Insufficient video memory',
    245: '.NOSEG No free segments',
    244: '.ISEG Invalid segment',
    243: '.IBOUN Invalid user boundary',
    242: '.IVAR Unknown EXOS variable number',
    241: '.IDESC Invalid device descriptor',
    240: '.NOSTR Unrecognised command string',
    239: '.ASCII Invalid file header',
    238: '.ITYPE Unknown module type',
    237: '.IREL Invalid relocatable module',
    236: '.NOMOD End of file module found',
    235: '.ITIME Invalid date or time value',
    234: '.ISPEC Invalid special function call',
    233: '.2NDCH Device in use',
    232: '.IUNIT Invalid unit number',
    231: '.NOFN Call not supported by this device',
    230: '.ESC Invalid escape sequence',
    229: '.STOP STOP key pressed',
    228: '.EOF End of file',
    227: '.PROT Protection violation',
    226: '.KFSPC Function key string too long',
    225: '.SENV Envelope too big',
    224: '.SENBF Envelope storage full',
    223: '.SQFUL Sound queue full',
    222: '.VSIZE Invalid video page size',
    221: '.VMODE Invalid video mode',
    220: '.VMODE Invalid display parameters',
    219: '.VLOAD Invalid file to LOAD',
    218: '.VROW Invalid row number to scroll',
    217: '.VCURS Invalid cursor coordinates',
    216: '.VBEAM Invalid beam position',
    215: '.SEROP Cannot use both serial and network',
    214: '.NOADR Network address not set',
    213: '.NETOP Network link exists',
    212: '.EVID Editor video channel error',
    211: '.EKEY Editor keyboard channel error',
    210: '.EDINV Editor load file error',
    209: '.EDBUF Editor load file too big',
    208: '.CCRC Cassette CRC error',
    207: '.NOFIL File not found',
    191: '.NOUPB UPB needs re-building',
    190: '.NORMD No RAM disk',
    189: '.ICMD Invalid unit handler command',
    188: '.IUNUM Invalid relative unit number',
    187: '.ISECT Invalid sector number to unit handler',
    186: '.NRDY Not ready',
    185: '.VERFY Verify error',
    184: '.DATA Data error',
    183: '.RNF Sector not found',
    182: '.WPROT Write protected disk',
    181: '.UFORM Unformatted disk',
    180: '.NDOS Not a DOS disk',
    179: '.WDISK Wrong disk',
    178: '.WFILE Wrong disk for file',
    177: '.WDRV Insert disk for drive X:',
    176: '.ICALL Invalid FISH call',
    175: '.IDRV Invalid drive',
    174: '.IPARM Invalid parameter',
    173: '.DRFUL Root directory full',
    172: '.DKFUL Disk full',
    171: '.DUPF Duplicate filename',
    170: '.NODIR Directory not found',
    169: '.DIRE Inavalid directory move',
    168: '.IPATH Invalid pathname string',
    167: '.FILRO Read only file',
    166: '.IFNM Invalid file name',
    165: '.DIRNE Directory not empty',
    164: '.ABORT Disk operation aborted',
    163: '.IFAT Invalid FAT entry',
    162: '.IMAP Invalid MAPDISK',
    161: '.IATTR Invalid file attributes',
    160: '.IFCB Invalid FCB',
    159: '.INP Wrong number of parameters',
    158: '.DOT Invalid . or .. operations',
    157: '.RAMX RAM disk already exists',
    156: '.BUFUL Command too long',
    155: '.OV64K Transfer over top of RAM',
    154: '.FILE File access error',
    153: '.SYSX System file exists',
    152: '.DIRX Directory exists',
    151: '.FILEX File exists',
    150: '.NCOMP Incompatible disk',
    149: '.NCOMP File cannot be copied onto itself',
    127: '.SHARE Shared segment allocated',
    36: '.NOHLP File for HELP not found',
    35: '.CTRLC Program terminated',
    34: '.NEST Batch files nested too deeply',
    33: '.BADCMD Unrecognised command',
    32: '.IPSTR Invalid PATH string'
  };
  // the EXOS 2.1 system segment (FF) at its page 2 addresses, from the memory
  // map of enterprise.iko.hu; [address, length, name]
  const EP_SYSVAR_LIST = [
    [0xB217, 25, T('EXOS lapozó rutinok')], [0xB230, 34, T('EXOS szerzők szövege')],
    [0xB480, 1152, T('karakterkészlet (128 karakter)')], [0xBEB8, 40, T('állapotsor')],
    [0xBF72, 1, T('idő: másodperc (BCD)')], [0xBF73, 1, T('idő: perc (BCD)')], [0xBF74, 1, T('idő: óra (BCD)')],
    [0xBF75, 1, T('dátum: nap (BCD)')], [0xBF76, 1, T('dátum: hónap (BCD)')], [0xBF77, 1, T('dátum: év (BCD, 1980-tól)')],
    [0xBF7E, 1, T('ROM CRC (védelem)')], [0xBF93, 2, T('eszközleírók alja')],
    [0xBF95, 2, T('ROM-bővítők RAM-területének alja')], [0xBF97, 2, T('ROM-lista vége')],
    [0xBF9A, 2, T('RAM-lista mutató')], [0xBF9C, 2, T('ROM-lista eleje')],
    [0xBF9E, 1, T('SHARED szegmens (0: nincs)')], [0xBF9F, 1, T('szabad szegmensek száma')],
    [0xBFA0, 1, T('USER szegmensek száma')], [0xBFA1, 1, T('DEVICE szegmensek száma')],
    [0xBFA2, 1, T('SYSTEM szegmensek száma')], [0xBFA3, 1, T('munkaszegmensek száma')],
    [0xBFA4, 1, T('hibás szegmensek száma')], [0xBFBA, 3, T('csatornalánc első mutatója')],
    [0xBFBD, 3, T('eszközlánc első mutatója')], [0xBFC0, 3, T('rendszerbővítő-lánc első mutatója')],
    [0xBFEF, 1, 'CRDISP_FLAG'], [0xBFF0, 2, 'SECOND_COUNTER'], [0xBFF2, 1, 'FLAG_SOFT_IRQ'],
    [0xBFF3, 1, T('PORTB5 (B5 port másolata)')], [0xBFF4, 2, T('LP_POINTER (LPT címe)')],
    [0xBFF6, 2, T('ST_POINTER (állapotsor címe)')], [0xBFF8, 2, T('RST_ADDR (meleg reset cím)')],
    [0xBFFA, 2, 'STACK_LIMIT'], [0xBFFC, 1, 'USR_P0'], [0xBFFD, 1, 'USR_P1'], [0xBFFE, 1, 'USR_P2'],
    [0xBFFF, 1, 'USR_P3']
  ];
  const EP_SYSVARS = {};
  for (const [a, n, name] of EP_SYSVAR_LIST) {
    for (let i = 0; i < n; i++) EP_SYSVARS[a + i] = name + (i ? ' +' + i : '');
  }
  // EXOS variables 0, 2..39 from BFC5h (variable 1 is FLAG_SOFT_IRQ at BFF2h)
  EXOS_VARS.forEach((n, i) => { if (i !== 1) EP_SYSVARS[0xBFC5 + i] = T('EXOS változó ') + i + ': ' + n; });
  // TVC system calls (RST 30h + code), from "TV-Computer Operációs rendszer"
  // (tvcdoc): bit 7 = input, bits 6..4 = class, bits 3..0 = function
  const TVC_FN = {
    0x01: T('VID_CHOUT karakter kiírás'), 0x02: T('VID_BKOUT szövegblokk kiírás'),
    0x03: T('BTEXT sugár a karakterpozícióba'), 0x04: T('VMODE grafikus mód'), 0x05: T('CLS képernyőtörlés'),
    0x06: T('BABS sugár abszolút'), 0x07: T('BREL sugár relatív'), 0x08: T('BON sugár be'),
    0x09: T('BOFF sugár ki'), 0x0A: T('FILL kitöltés'), 0x0B: T('DEFC karakterdefiníció'),
    0x0C: T('PAL paletta'), 0x91: T('KBD_CHIN billentyű olvasás'), 0x93: T('KBD_STATUS billentyűzet állapot'),
    0x20: 'ED_INT', 0xA0: 'ED_INT', 0xA1: T('ED_CHIN karakter beolvasás'), 0x21: T('ED_CHOUT karakter kiírás'),
    0xA2: T('ED_BKIN szövegblokk beolvasás'), 0x22: T('ED_BKOUT szövegblokk kiírás'),
    0x23: T('CPOS kurzor pozíció'), 0xA3: T('CPOS kurzor pozíció'), 0x24: T('CFIX kurzor megjegyzés'),
    0xA4: T('CFIX kurzor megjegyzés'), 0x33: T('TONE_SET hang'),
    0x41: T('PAR_CHOUT nyomtató karakter'), 0x42: T('PAR_BKOUT nyomtató blokk'),
    0xD1: T('CAS_CHIN kazetta karakter be'), 0x51: T('CAS_CHOUT kazetta karakter ki'),
    0xD2: T('CAS_BKIN kazetta blokk be'), 0x52: T('CAS_BKOUT kazetta blokk ki'),
    0xD3: T('CAS_OPEN file megnyitás'), 0x53: T('CAS_CRTE file létrehozás'),
    0xD4: T('CAS_CLOSE olvasott file lezárás'), 0x54: T('CAS_CLOSE írt file lezárás'),
    0xD5: T('CAS_VERIFY összehasonlítás'),
    0x61: T('SER_CHOUT soros karakter ki'), 0xE1: T('SER_CHIN soros karakter be'),
    0x62: T('SER_BKOUT soros blokk ki'), 0xE2: T('SER_BKIN soros blokk be'),
    0x63: 'RS232_SET', 0xE3: 'RS232_SET', 0x64: 'RS232_CLOSE', 0xE4: 'RS232_CLOSE',
    0x71: T('HI_MEM_SET memóriafoglalás'), 0xF1: T('HI_MEM_SET memóriafoglalás'),
    0x72: T('EXP_DIRECT kártya kijelölés'), 0xF2: T('EXP_DIRECT kártya kijelölés'),
    0x73: T('I/O_DIRECT I/O hozzárendelés'), 0xF3: T('I/O_DIRECT I/O hozzárendelés'),
    0x74: T('SLOT_NUM kártya pozíció'), 0xF4: T('SLOT_NUM kártya pozíció'),
    // floppy (VT-DOS), from the TVCinf table
    0xD6: T('floppy: fájlmutató a fájl elejéhez képest'), 0xD7: T('floppy: fájlmutató az aktuálishoz képest'),
    0xD8: T('floppy: fájlmutató a fájl végéhez képest'), 0xD9: T('floppy: CLI puffer megadása'),
    0xDA: T('floppy: CLI parancs végrehajtása'), 0xDB: T('floppy: FISH funkció')
  };
  const TVC_CLASS = [T('video'), T('billentyűzet'), T('editor'), T('hang'), T('nyomtató'), T('kazetta'), T('csatolókártya'), T('kernel')];
  function dbgTvcFnName(c) {
    if (TVC_FN[c]) return TVC_FN[c];
    const f = c & 15;
    return TVC_CLASS[c >> 4 & 7] + T(' osztály ') + (c & 0x80 ? 'input ' : 'output ') +
           (f === 0 ? 'IT' : f === 1 ? T('karakter') : f === 2 ? T('blokk') : F('{0}. funkció', f));
  }
  // what the registers mean at a TVC call
  function dbgTvcFnArgs(c, o) {
    const ch = (v) => hex(v, 2) + (v >= 32 && v < 127 ? " '" + String.fromCharCode(v) + "'" : '');
    const f = c & 15;
    if (c === 0x33) return 'B=' + o.B + ' (×20 ms), C=' + o.C + ', DE=' + hex(o.DE, 4);
    if (c === 0x03 || c === 0x23 || c === 0xA3) return T('oszlop ') + o.B + T(', sor ') + o.C;
    if (c === 0x04) return 'C=' + o.C + ' (GRAPHICS ' + ([2, 4, 16][o.C] || '?') + ')';
    if (c === 0x06 || c === 0x07) return 'X=' + hex(o.BC, 4) + ', Y=' + hex(o.DE, 4);
    if (c === 0x0B) return 'C=' + ch(o.C) + ', DE=' + hex(o.DE, 4);
    if (c === 0x0C) return 'DE=' + hex(o.DE, 4);
    if (c === 0xD3 || c === 0x53) return T('név: ') + dbgExosName(o.DE);
    if (c >= 0xD6 && c <= 0xD8) return 'BCDE=' + hex(o.BC, 4) + hex(o.DE, 4);
    if (c === 0xDA) return T('parancs: ') + dbgExosName(o.DE);
    if ((c & 0x70) === 0x70) return 'DE=' + hex(o.DE, 4) + ', BC=' + hex(o.BC, 4);
    if (f === 1 && !(c & 0x80)) return 'C=' + ch(o.C);
    if (f === 2) return 'DE=' + hex(o.DE, 4) + ', BC=' + hex(o.BC, 4) + T(' bájt');
    return '';
  }
  // error codes returned in A (TVC)
  const TVC_ERR = {
    0xFF: T('nem létező funkció'), 0xFE: T('I/O hozzárendelési hiba'), 0xFD: T('nem létező kártya'),
    0xFC: T('hibás blokk I/O paraméter (LAP3)'), 0xFB: T('nincs elég memória'),
    0xFA: T('hibás blokk I/O paraméter (HI_MEM)'), 0xF9: T('nem létező sugárpozíció'),
    0xF8: T('nem definiálható karakter'), 0xF7: T('nem létező grafikus mód'),
    0xF6: T('nem létező kurzorpozíció'), 0xF5: 'STOP (CTRL+ESC)', 0xF4: T('paritáshiba'),
    0xF3: T('kerethiba'), 0xF2: T('túlfutás'), 0xEC: T('file vége'), 0xEB: T('a file már nyitva van'),
    0xEA: T('CRC hiba'), 0xE9: T('nincs nyitott file'), 0xE8: T('ellenőrzési hiba'),
    0xE7: T('belső hiba'), 0xE6: T('védelem megsértése'), 0xE5: T('rossz blokksorszám')
  };
  // TVC system variables and work areas in U0: [address, length, name, description]
  // ("TV-Computer Operációs rendszer" and the TVCinf table by KKS)
  const TVC_VARS = [
    [0x0000, 3, '', T('nem használt (3 byte)')],
    [0x0003, 1, 'P_SAVE', T('memórialapozás [765432]')],
    [0x0008, 1, 'RST 08', T('hibagenerálás;hibakód=(SP) (POP HL;LD A,(HL);OR A;PUSH HL)')],
    [0x0010, 1, 'RST 10', T('hibagenerálás, ha Z=0;hibakód=A (RET Z;JP FD5C)')],
    [0x0015, 1, '', T('aritmetikai rutin hívása, címállítás a ROM-ból')],
    [0x0018, 1, 'RST 18', T('aritmetikai rutinok kezelése (JP FB82)')],
    [0x001B, 1, '', T('az OS rutinjainak (RST 30) hívása;kód=A (LD (001F),A;RST 30;DEFB n)')],
    [0x0020, 1, 'RST 20', T('nem használt (RET)')],
    [0x0021, 14, 'USRTAB', T('EXT rutinok címeit tartalmazó táblázat (7*2 byte)')],
    [0x002C, 1, '', T('SOUND használja VOLUME értékének tárolására')],
    [0x002D, 1, '', T('SOUND használja DURATOIN értékének tárolására')],
    [0x0030, 8, 'OS_ENTRY', T('az OS rutinjainak hívása;rutinkód=(SP)(JP 0B23)')],
    [0x0038, 8, 'IT_ENTRY', T('megszakításkezelés (IRQ) (PUSH AF;LD A,70;OUT (02),A;JP C412)')],
    [0x0040, 192, '', T('A csatolókártyák azonosítói (192 byte; 40-6F, 70-9F, A0-CF, D0-FF)')],
    [0x0100, 1600, '', T('a képernyő ASCII-kód tárolója (24*64 byte=1600)')],
    [0x0700, 64, '', T('32k és 64k gépeken nem használt (64 byte) ; (64k+ gépeken BASIC és I/O rutinok használhatják)')],
    [0x0740, 960, '', T('az átdefiniálható karakterek tárolója (96*10 byte=960)')],
    [0x0B00, 8, 'IN_TABLE', T('OS hozzárendelési táblázat')],
    [0x0B08, 8, 'OUT_TABLE', T('OS hozzárendelési táblázat')],
    [0x0B10, 1, 'INT_DES', T('mutató a megszakítás számára [3210];amelyik bit 0,azt a megszakítást végrehajtja: 0.bit-képernyő,1.bit-billentyűzet,2.bit-editor,3.bit-hanggenerátor')],
    [0x0B11, 1, 'PORT03', T('bővítő kártya kiválasztás [76],billentyűzetmátrix kiválasztás [3210]')],
    [0x0B12, 1, 'PORT05', T('hangmagasság felső byte [3210]')],
    [0x0B13, 1, 'PORT06', T('hangerő [5432],video felbontás [10]')],
    [0x0B14, 1, 'SND_ACTIVE', T('FF=van futó hang')],
    [0x0B15, 1, 'SND_IRQ', T('FF=van hangkitartás SOUND-nál')],
    [0x0B16, 1, 'STOP_FLAG', T('CTRL-ESC mutató')],
    [0x0B17, 2, 'ST_LIMIT', T('az SP legkisebb értéke,alapállapotban 0F10 (2 byte)')],
    [0x0B19, 2, 'HI_MEM', T('a BASIC számára elérhető legmagasabb memória-cím 2 byte')],
    [0x0B1B, 1, 'P3RAM', T('a 3.RAM állapotát mutatja (00=jó,FF=rossz)')],
    [0x0B1C, 1, 'EX_DEF', T('Bővítőkártya alaphozzárendelés')],
    [0x0B1D, 2, 'INTINC', T('számláló,értéke 20 ms-omként eggyel nő')],
    [0x0B1F, 1, 'IRQ_STAT', T('IRQ-STAT, az IT források engedélyezése')],
    [0x0B20, 1, 'INT_FLAG', T('FF=megszakítás-végrehajtás')],
    [0x0B21, 1, 'WARM_FLAG', '00=WARM RESET,FF=COLD RESET'],
    [0x0B22, 1, 'COLD_FLAG', T('ugyanaz mint 0B21')],
    [0x0B23, 30, 'INFUNC', T('RST 30 kezelés 30 byte')],
    [0x0B37, 10, 'OUTFUNC', T('funkcióhívás befejező rész')],
    [0x0B41, 8, 'INT_EXIT', T('RST 38 (megszakítás) visszatérés 8 byte')],
    [0x0B49, 2, 'STACKT', T('SP ideiglenes')],
    [0x0B4B, 1, 'L_MODE', T('grafikus pont felülírási módja')],
    [0x0B4C, 1, 'L_STYLE', T('vonaltípus')],
    [0x0B4D, 1, 'INK', T('tintaszín')],
    [0x0B4E, 1, 'PAPER', T('papírszín')],
    [0x0B4F, 1, 'BORDER', T('keretszín;értéke a palettaszín kétszerese')],
    [0x0B50, 1, 'V_FLAG', T('karakterfelülírási flag')],
    [0x0B51, 10, 'PICTURE', T('a billentyűzetmátrix utoljára leolvasott értéke (10 byte)')],
    [0x0B5B, 10, 'OLDPICT', T('a billentyűzetmátrix előzőleg leolvasott értéke (10 byte)')],
    [0x0B65, 1, 'DELAY_KEY', T('auto-repeat késleltetés (*20ms)')],
    [0x0B66, 1, 'LOCK_KEY', T('a kurzor állapotát mutatja;01=CAPS LOCK,02=SHIFT LOCK,08=ALT LOCK')],
    [0x0B67, 1, 'RATE_KEY', T('auto-repeat késleltetés (*20ms)')],
    [0x0B68, 1, 'HOLD_DIS', T('mutatja CTRL-P-vel felfüggeszthető-e a rendszer müködése (FF=nem,00=igen)')],
    [0x0B69, 2, 'BAUD', T('BAUD, a soros vonal sebessége 2 byte')],
    [0x0B6A, 1, 'FORMAT', T('USART mód')],
    [0x0B6B, 1, 'BUFFER', T('mutató kimentéshez;FF=bufferelt,00=nem bufferelt')],
    [0x0B6C, 1, 'REMRED', T('konstans (80h)')],
    [0x0B6D, 1, 'PROTECT', T('a kazetta-OUT nullázza')],
    [0x0B6E, 1, 'EOF', T('filevég mutató;00=nincs file vége,FF=file vége')],
    [0x0B6F, 3, 'MUDDLE', T('MUDDLE, CRC kezdőérték 3 byte')],
    [0x0B71, 1, 'SER_OK', T('soros órajel jó')],
    [0x0B72, 1, '', T('nem használt')],
    [0x0B73, 1, '', T('a grafikus felbontást mutatja (0,1 vagy 2)')],
    [0x0B74, 1, '', T('sugár-mutató;FF=vonalhúzás,00=pontrajzolás')],
    [0x0B75, 1, '', T('a koordináták és a felbontás alapján képzett érték')],
    [0x0B76, 2, '', T('a koordináták alapján számolt képernyőcím 2 byte')],
    [0x0B78, 2, '', T('valós x koordináta;(0;0) a bal felső sarok (2 byte)')],
    [0x0B7A, 2, '', T('valós y koordináta;(0;0) a bal felső sarok (2 byte)')],
    [0x0B7C, 2, '', T('logikai x koordináta;(0;0) a bal alsó sarok(2 byte)')],
    [0x0B7E, 2, '', T('logikai y koordináta;(0;0) a bal alsó sarok(2 byte)')],
    [0x0B80, 2, '', T('nem használt (2 byte)')],
    [0x0B82, 1, '', '???'],
    [0x0B83, 1, '', T('a STYLE alapján képzett érték')],
    [0x0B84, 2, '', T('vonalhúzásnál az x-et változtató rutin címe(2 byte)')],
    [0x0B86, 2, '', T('vonalhúzásnál az y-t változtató rutin címe (2 byte)')],
    [0x0B88, 2, '', T('PAINT használja SP értékének tárolására (2 byte)')],
    [0x0B8A, 1, '', T('PAINT használja;a pillanatnyi képernyőbyte értéke')],
    [0x0B8B, 8, '', T('terület a PAINT változóinak (8 byte)')],
    [0x0B93, 1, '', T('a papírszín és a felbontás alapján képzett érték')],
    [0x0B94, 1, '', T('a tintaszín és a felbontás alapján képzett érték')],
    [0x0B95, 80, '', T('nem használt 80 byte')],
    [0x0BE5, 1, '', T('KEYBOARD STATUS - 00=nincs beolvasható karakter, FF=van beolvasható karakter')],
    [0x0BE6, 1, '', T('ha értéke FF,billentyü lenyomásig felfüggeszti a KEYBOARD IRQ és a rendszer működését')],
    [0x0BE7, 1, '', T('FF=kurzorváltás tiltás (a KEYBOARD IRQ nullázza)')],
    [0x0BE8, 1, '', T('segédbillentyű-flag:00=nincs, 02=CTRL, 04=SHIFT, 08=ALT')],
    [0x0BE9, 1, '', T('az utoljára lenyomott billentyű ASCII kódja')],
    [0x0BEA, 1, '', T('a KEYBOARD IRQ tárolja DELAY értékét')],
    [0x0BEB, 1, '', T('a KEYBOARD IRQ tárolja RATE értékét')],
    [0x0BEC, 2, '', T('a billentyűzetmátrix melyik byte-ja tartalmazza a lenyomott billentyűt (2 byte)')],
    [0x0BEE, 1, '', T('a 0BEC által mutatott byte melyik bitje 1')],
    [0x0BEF, 1, '', T('hanghossz a SOUND IRQ-hoz')],
    [0x0BF0, 1, '', T('LOAD-SAVE közben a képernyő színkódja')],
    [0x0BF1, 1, '', T('VERIFY funkció jelzése')],
    [0x0BF2, 1, '', T('PEEK(38h) tárolása,mert a magnókezelés tiltja a megszakítás-kezelést')],
    [0x0BF3, 1, '', T('FF=LOAD tiltás:System error 230.')],
    [0x0BF4, 17, '', T('filenév (keresett) - LOAD-hoz (17 byte)')],
    [0x0C05, 2, '', T('a beolvasott fejléc;formátum:névhossz+név+00+típus-byte+hossz(2 byte)+auto-run-mutató (256 byte)')],
    [0x0D05, 2, '', T('A szalagról beolvasott byte-ok száma 2 byte')],
    [0x0D07, 2, '', T('a fejléc következő eleme (LOAD) (2 byte)')],
    [0x0D09, 2, '', T('pillanatnyi filehossz 2 byte')],
    [0x0D0B, 1, '', T('hibakód')],
    [0x0D0C, 1, '', T('FF=SAVE tiltás:System error 230.')],
    [0x0D0D, 256, '', T('a betöltött 256 byte-os blokkok száma')],
    [0x0D0E, 1, '', T('EOF - lásd 0B6E')],
    [0x0D0F, 1, '', T('Tömbtípus')],
    [0x0D10, 2, '', T('a következő bemenő adat címe (2 byte)')],
    [0x0D12, 1, '', T('nem használt')],
    [0x0D13, 1, '', T('File megnyitása olvasásra')],
    [0x0D14, 1, '', T('ha FF,- SAVE esetén CTRL-ESC-re System error 235.nincs LOAD végrehajtás és 0E2A is FF,SAVE esetén System error 235.')],
    [0x0D15, 17, '', T('filenév - SAVE-hez (17 byte)')],
    [0x0D26, 2, '', T('a kimenő fejléc;formátum:névhossz+név+00+típusbyte+hossz(2 byte)+auto-run-mutató (256 byte)')],
    [0x0E26, 2, '', T('pillanatnyi filehossz (2 byte)')],
    [0x0E28, 2, '', T('a fejléc következő eleme (SAVE) (2 byte)')],
    [0x0E2A, 1, '', T('lásd 0D14')],
    [0x0E2B, 1, '', T('SAVE FF-re állítja')],
    [0x0E2C, 2, '', T('a kimenő byte címe (2 byte)')],
    [0x0E2E, 1, '', T('A tárolandó byte')],
    [0x0E2F, 1, '', T('A tárolandó file típusa')],
    [0x0E30, 1, '', T('lásd 0B6D')],
    [0x0E31, 256, '', T('a kimentett 256 byte-os blokkok száma')],
    [0x0E33, 2, '', T('az SP értékét tárolja (2 byte)')],
    [0x0E35, 19, '', T('nem használt 19 byte')],
    [0x0E48, 1, '', T('számláló a kurzor villogtatásához')],
    [0x0E49, 1, '', T('kurzorpozíció:sor (y koordináta)')],
    [0x0E4A, 1, '', T('kurzorpozíció:oszlop (x koordináta)')],
    [0x0E4B, 2, '', T('a kurzor címe az ASCII tárolóban(0100-06FF)(2 byte)')],
    [0x0E4D, 1, '', T('RETURN tiltás [7]')],
    [0x0E4E, 2, '', T('kurzorpozíció tárolás az EDITOR IRQ-nak (2 byte)')],
    [0x0E50, 24, '', T('sorhossz mutató;ha a logikai sor átnyúlik a következő sorba,a 7.bit 1 (24 byte)')],
    [0x0E68, 1, '', T('egy karakter kiírása;GRAPHICS 2 - JP D3AD,GRAPHICS 4 - JP D3BC,GRAPHICS16 - JP D3D9')],
    [0x0E6B, 1, '', T('a képernyő oszlopszáma (64,32 vagy 16)')],
    [0x0E6C, 1, '', T('egy karakter vízszintes byte-jainak száma (1,2,4)')],
    [0x0E6D, 40, '', T('az EDITOR IRQ használja a kurzor alatt lévő karakter tárolására (40 byte)')],
    [0x0E95, 1, '', T('a tintaszín és a felbontás alapján képzett érték')],
    [0x0E96, 1, '', T('a papírszín és a felbontás alapján képzett érték')],
    [0x0E97, 93, '', T('32k és 64k gépeken: nem használt (93 byte)')],
    [0x0E98, 20, 'PROGID', T("v1.3, PROGID; Programazonosító 20 byte az 1.3 verziótól kezdve. A BASIC a következőt írja bele: \"TV COMPUTER BASIC\". A szöveget 00h kóddal kell zárni. Korábban az editor számára volt fenntartva, de nem volt kihasználva.")],
    [0x0EAC, 2, '', T('64k+, belső használatra (2 byte)')],
    [0x0EB2, 1, '', T('64k+, BLINK; A billentyűzet input alatti kurzorvillogást vezérli. Ha értéke nulla, akkor nincs kurzorvillogás, egyéb értékek esetén villog a kurzor. Az editor input mindig törli.')],
    [0x0EB3, 1, '', T('64k+, RESTART; Alkalmazói programok reset választásához. Ha nem nulla, akkor a szokásos meleg reset történik, ha nulla, akkor az operációs rendszer meleg resetje után az alkalmazói program hideg resetje hajtódik végre.')],
    [0x0EB4, 1, '', T('64k+, MOPS_WARM; Jelzi az alkalmazói programoknak, hogy az operációs rendszer milyen resetet hajtott végre. Akkor van szerepe, ha az alkalmazói program hideg resetet kap.')],
    [0x0EB5, 1, '', T('64k+, CENBLE; Programmodul engedélyező. Nulla értékkel engedélyezi, egyéb értékkel letiltja a programmodul indítását a BASIC helyett.')],
    [0x0EB6, 1, '', T('64k+, BASFLG; A BASIC indítást vezérli. bit 0 : átlépi a V-alakban kiírt \'VIDEOTON\' képernyő kiírását\nbit 1 : átlépi a \'COPYRIGHT\' üzenet kiírását\nbit 2 : nem hajt végre kezdéskor \'NEW\' utasítást\nbit 3 : automatikusan végrehajt egy \'RUN\' utasítást')],
    [0x0EB7, 1, '', T('64k+, VERSION; Változatszám. A felső 4 bit a fő-, az alsó 4 bit pedig az alváltozatszámot adja. Pl. a 2.0 változatnál értéke 20h. A korábbi változatoknál az értéke 00h.')],
    [0x0EF4, 1, '', T('PAINT esetén az SP legkisebb értéke')],
    [0x0F10, 1, '', T('az SP előre definiált legkisebb értéke (lásd 0B17)')],
    [0x16AC, 1, '', T('az SP előre definiált legnagyobb értéke')],
    [0x16AD, 83, '', T('nem használt (83 byte)')],
    [0x1700, 1, '', T('BASIC üzemmód-mutató 0.bit:1=TRACE ON,0=TRACE OFF, 1.bit:1=\'ok\' kiírás tiltás, 2.bit:1=program,0=parancs, 3.bit:1=OPEN volt,0=nem volt')],
    [0x1701, 1, '', T('változókezelés-mutató 0.bit 1=tömbváltozó,0=nem, 1.bit 1=numerikus,0=string, 7.bit 1=új változó,0=nem új')],
    [0x1702, 1, '', T('FF=ON GOTO-GOSUB-nál van ELSE ág')],
    [0x1703, 1, 'NEW', T('FF=parancs üzemmódban automatikus NEW')],
    [0x1704, 1, '', T('RST 18 használja A tárolására')],
    [0x1705, 1, '', T('OUTPUT mutató;alapállapotban 20h (=EDITOR)')],
    [0x1706, 1, '', T('TRACE esetén OUTPUT mutató')],
    [0x1707, 1, 'AUTO', T('AUTO-RUN mutató')],
    [0x1708, 1, 'TYPE', T('a szimbólumtábla aktuális elemének típusa')],
    [0x1709, 3, '', T('RND mag (3 byte)')],
    [0x170C, 2, 'START', T('az aktuális BASIC sor címe(2 byte)')],
    [0x170E, 2, '', T('STOP tárolja 170C értékét CONTINUE számára (2 byte)')],
    [0x1710, 2, '', T('mutató a program következő elemére (=HL\')(2 byte)')],
    [0x1712, 2, '', T('az aktuális DATA sor címe a programban (2 byte)')],
    [0x1714, 2, '', T('a következő adat címe a programban(2 byte)')],
    [0x1716, 2, '', T('az utolsó byte címe a pufferben -INPUT-hoz (2 byte)')],
    [0x1718, 2, '', T('RST 18 tárolja a visszatérési címet (2 byte)')],
    [0x171A, 2, '', T('a BASIC munkaterület utolsó byte-ja (=IY)(2 byte)')],
    [0x171C, 2, '', T('a munkaterület következő szabad byte-ja (2 byte)')],
    [0x171E, 2, '', T('RST 18 használja HL tárolására(2 byte)')],
    [0x1720, 2, 'VLOMEM', T('a BASIC terület kezdete(2 byte)')],
    [0x1722, 2, 'TEXT', T('a BASIC program kezdőcíme(2 byte)')],
    [0x1724, 2, 'CHAIN', T('a szimbólumtábla utolsó elemének címe(2 byte)')],
    [0x1726, 2, 'TOP', T('a szimbólumtábla következő szabad byte-jának címe (2 byte)')],
    [0x1728, 2, '', T('a program következő elemére mutat(kifejezés értékének kiszámítása közben)(2 byte)')],
    [0x172A, 1, '', T('SOUND használja a hangmagasság értékének tárolására')],
    [0x172C, 2, '', T('nem használt (2 byte)')],
    [0x172E, 2, '', T('a PRINT USING pillanatnyi byte-jának címe (2 byte)')],
    [0x1730, 2, '', T('a PRINT USING utolsó byte-jának címe (2 byte)')],
    [0x1732, 255, 'COMMAND', T('az aktuális BASIC utasítássort tartalmazó, puffer;formátum:00+hossz+sor(tokenizált)+FF')],
    [0x1831, 255, 'BUFFER', T('input puffer a klaviatúra számára; formátum:hossz+sor(karakteres)+FF')],
    [0x1930, 1, '', T('PRINT puffer a számok karakterré alakításához')],
    [0x193F, 2, '', T('??? (2 byte)')],
    [0x1941, 1, '', T('a SET utasítás paramétereinek tárolója')],
    [0x19C0, 7, 'X', T('X aritmetikai regiszter (BCD számábrázolás)')],
    [0x19C7, 7, 'Y', T('Y aritmetikai regiszter (BCD számábrázolás)')],
    [0x19CE, 17, 'FILENAME', T('LOAD esetén,ha nincs filenév,innen veszi')],
    [0x19DF, 2, '', T('fejléc a BASIC LOAD-SAVE-nél;formátum:00+típusbyte+hossz(2 byte)+auto-run-mutató')],
    [0x19EF, 1, '', T('a BASIC program előre definiált kezdete')]
  ];
  const TVC_VAR_AT = new Map();
  for (const v of TVC_VARS) {
    for (let i = 0; i < v[1]; i++) TVC_VAR_AT.set(v[0] + i, { v, i });
  }
  // the name of a TVC variable byte; 'full': the whole description
  function dbgTvcVarText(a, full) {
    const { v: [base, , name, desc], i } = TVC_VAR_AT.get(a);
    let d = desc;
    if (!full && d.length > 44) d = d.slice(0, 42).replace(/[\s;,(]+\S*$/, '') + '…';
    const off = i ? '+' + i + (full ? ' ' + F('({0}-tól)', hex(base, 4)) : '') : '';
    return (name ? name + off + ' – ' : (off ? off + ' ' : '')) + d;
  }
  const TVC_SEGS = { 0x00: 'SYS', 0x01: 'CART', 0x02: 'EXT', 0x07: 'SDEXT',
                     0xF8: 'U0', 0xF9: 'U1', 0xFA: 'U2', 0xFB: 'U3',
                     0xFC: 'VID0', 0xFD: 'VID1', 0xFE: 'VID2', 0xFF: 'VID3' };

  // short name of a segment of the current machine ('' if unknown)
  function dbgSegName(seg) {
    if (!machine) return '';
    if (machine.type === 1) return TVC_SEGS[seg] || '';
    if (seg === 0xFF) return 'SYS';
    if (seg >= 0xFC) return 'VID';
    for (const [file, segs] of machine.roms) {
      const i = segs.indexOf(seg);
      if (i < 0) continue;
      let n = (/^[a-z]+/.exec(file) || [''])[0].toUpperCase();
      if (n === 'EPFILEIO') n = 'FILEIO';
      return n + (segs.length > 1 ? i : '');
    }
    return seg >= 0x100 - (machine.ram || 128) / 16 ? 'RAM' : '';
  }
  const dbgSegText = (seg) => hex(seg, 2) + (dbgSegName(seg) ? ' ' + dbgSegName(seg) : '');

  function dbgTvcSlotName(n) {
    const c = TVC_CARDS.find((c) => c.id === tvcSlots[n]);
    return T('bővítő ') + n + (c && c.id !== SLOT_EMPTY ? ' (' + c.name.replace(/ \(.*$/, '') + ')' : '');
  }

  // name of an I/O port of the current machine ('' if unknown)
  function dbgPortName(port, isWrite) {
    port &= 0xFF;
    if (port === 0xF8 || port === 0xF9) return T('2dfx ') + (port & 1 ? T('adat') : T('parancs/állapot'));
    if (machine && machine.type === 1) {
      const p = port & 0x7F;
      if (p >= 0x10 && p < 0x50) return dbgTvcSlotName((p >> 4) - 1);
      if (p >= 0x50 && p < 0x58) return isWrite === false ? '' : T('magnó kimenet váltás');
      if (p >= 0x58 && p < 0x60) {
        if (isWrite) return T('bővítő ') + (p & 3) + T(' IRQ törlés');
        return [T('billentyűzet oszlopok'), T('IRQ állapot'), T('bővítőkártya azonosító'), T('hanggenerátor törlés')][p & 3] +
               (isWrite === undefined ? T(' / bővítő ') + (p & 3) + ' IRQ' : '');
      }
      if (p >= 0x60 && p < 0x70) return T('paletta ') + (p & 3);
      if (p >= 0x70) return 'CRTC ' + (p & 1 ? T('adat') : T('regiszter cím'));
      return [T('keret szín'), T('nyomtató adat'), T('lapozás (P0–P3)'), T('IOMEM lap / billentyűsor'),
              T('hangfrekvencia alsó'), T('hangfrekvencia felső / magnó motor'), T('videó mód / hangerő'),
              T('hang / kurzor IRQ törlés'), '', '', '', '', T('VID lapozás'), T('VID lapozás'), T('VID lapozás'),
              T('VID lapozás')][p] || '';
    }
    if (port >= 0x80 && port < 0x90) return 'NICK ' + ['FIXBIAS', 'BORDER', T('LPT cím alsó'), T('LPT cím felső / vezérlés')][port & 3];
    if (port >= 0xA0 && port <= 0xA5) return F('DAVE {0}. csatorna {1}', port >> 1 & 3, port & 1 ? T('felső') : T('alsó'));
    if (port >= 0xA8 && port <= 0xAF) return 'DAVE ' + (port < 0xAC ? T('bal') : T('jobb')) + T(' hangerő ') + ['0', '1', '2', T('zaj')][port & 3];
    if (port >= 0xB0 && port <= 0xB3) return T('lapregiszter P') + (port & 3);
    if (port >= 0x10 && port <= 0x13) return 'EXDOS WD1770 ' + [T('parancs/állapot'), T('sáv'), T('szektor'), T('adat')][port & 3];
    if (port >= 0x40 && port <= 0x44) return T('Spectrum emulátor');
    if (port >= 0xF0 && port <= 0xF3) return 'DAC';
    if (port >= 0xEC && port <= 0xEF) return 'IDE';
    return ({ 0xA6: T('DAVE zaj'), 0xA7: T('DAVE vezérlés'), 0xB4: T('megszakítás vezérlés/állapot'),
              0xB5: isWrite === false ? T('billentyűzet oszlopok') : T('billentyűsor / nyomtató'),
              0xB6: isWrite === false ? T('joystick / nyomtató') : T('nyomtató adat'),
              0xB7: T('soros / magnó'), 0xBF: T('rendszer konfiguráció'), 0x18: T('EXDOS vezérlés'),
              0x7E: T('CMOS óra cím'), 0x7F: T('CMOS óra adat'), 0x0E: 'SID', 0x0F: 'SID',
              0xF6: 'MIDI', 0xF7: 'MIDI' })[port] || '';
  }

  // TVC colour: bits 0 B, 2 R, 4 G, 6 I (palette); the border uses bits 1, 3, 5, 7
  function dbgTvcColour(v) {
    const ci = (v & 1) | (v >> 1 & 2) | (v >> 2 & 4);
    const n = [T('fekete'), T('kék'), T('piros'), T('bíbor'), T('zöld'), T('cián'), T('sárga'), T('fehér')][ci];
    if (ci === 0 && (v & 0x40)) return T('szürke');
    return (v & 0x40 ? T('világos ') : (v & 0x15 ? T('sötét ') : '')) + n;
  }
  const CRTC_REGS = [T('vízszintes teljes'), T('vízszintes látható'), T('HSYNC pozíció'), T('szinkron szélességek'),
                     T('függőleges teljes'), T('függőleges finom'), T('függőleges látható'), T('VSYNC pozíció'),
                     T('interlace'), T('max. raszter cím'), T('kurzor kezdet'), T('kurzor vég'), T('kezdőcím felső'),
                     T('kezdőcím alsó'), T('kurzor cím felső'), T('kurzor cím alsó'), T('fénytoll felső'), T('fénytoll alsó')];

  // 2dfx commands (port F8h), from web/src/twodfx/docs/COMMAND_REFERENCE.md
  const FX_2DPT = ['NOP', 'SET_COLOR', 'PLOT', 'LINE', 'ERASE_LINE', 'BUCKET_FILL', 'RECT', 'FILL_RECT',
    'ROUND_RECT', 'FILL_ROUND_RECT', 'ELLIPSE', 'FILL_ELLIPSE', 'ARC', 'PIE', 'SET_XY_OFFSET', 'SKIP_NEXT',
    'DRAW_TEXT', 'BLIT', 'PATTERN_FILL', 'TILEMAP', 'PATTERN_BUCKET_FILL', 'TRIANGLE', 'FILL_TRIANGLE',
    'CROP_BLIT', 'STRETCH_BLIT', 'SET_CLIP_RECT', 'DRAW_MESH_WIREFRAME', 'DRAW_MESH_FILLED', 'DRAW_MESH_FWE',
    '7Dh', 'RESERVED', 'RET'];
  const FX_CMDS = { 0x50: 'SET_ENGINE_MODE', 0x51: 'SET_FPS', 0x52: 'SET_RENDER_OVERRUN_VISUAL',
    0x53: 'CLEAR_RENDER_OVERRUN', 0x54: 'SET_RASTER_INT1', 0x55: 'SET_RASTER_INT2', 0x56: 'SET_RASTER_INT3',
    0x57: 'SET_RASTER_INT4', 0x58: 'CLEAR_RASTER_INT', 0x5B: 'DEFINE_FONT', 0x5C: 'DEFINE_BITMAP',
    0x5D: 'DEFINE_PATTERN', 0x5E: 'DEFINE_TILESET', 0x5F: 'DEFINE_TILEMAP', 0x80: 'UPLOAD_RAW',
    0x81: 'UPLOAD_NICK', 0x82: 'UPLOAD_TVC', 0x83: 'UNZX1_RAW', 0x84: 'UNZX1_NICK', 0x85: 'UNZX1_TVC',
    0x86: 'DEFINE_MESH', 0x87: 'SET_3D_PROJECTION', 0x88: 'SET_CAMERA_POSE', 0x8E: 'SHOW_FW',
    0x8F: 'SYS_RESET', 0x90: 'SHOW_BUILTIN_LOGO', 0x91: 'HIDE_BUILTIN_LOGO' };
  const FX_EGGS = [T('animált logó'), T('sprite benchmark'), T('2D primitívek'), T('szöveg/font'), 'BLIT', 'PATTERN_FILL',
    'TILEMAP', T('Pong'), T('WOW Pong'), T('Wriggler'), T('Boulder'), T('ARC/PIE benchmark'), T('diagnosztika'), T('BLIT benchmark'),
    T('két réteg'), T('EC időzítés (TVC)'), T('CRISP tearing (TVC)'), T('koordináta-próba'), 'C2 + SET_XY_OFFSET',
    T('Elite hajó'), T('alagút (speciális)'), T('alagút (3D parancsok)')];
  function dbgFxCommand(v) {
    if (v < 0x40) return 'sprite #' + v + T(' (SPB írás)');
    if (v < 0x50) return T('átlátszó szín ') + (v & 15);
    if ((v & 0x60) === 0x60) return (v & 0x80 ? T('előtér') : T('háttér')) + ' 2DPT ' + FX_2DPT[v & 31];
    if (v >= 0xC0) return T('demó ') + hex(v, 2) + 'h' + (FX_EGGS[v - 0xC0] ? ': ' + FX_EGGS[v - 0xC0] : '');
    return FX_CMDS[v] || '?';
  }
  // the F8h status byte (bits 7..1 are active low on the wire, as the
  // card's emulation returns them: twodfx_emu_read_f8)
  function dbgFxStatus(v) {
    const b = [];
    if (!(v & 0x80)) b.push(T('ütközés'));
    b.push(v & 0x40 ? T('nem kész (alszik)') : T('kész'));
    if (!(v & 0x20)) b.push(T('túlfutás'));
    for (let i = 0; i < 4; i++) if (!(v & (2 << i))) b.push(T('raszter IRQ ') + (i + 1));
    return b.join(', ');
  }

  // --- watch: expressions shown with their values ---
  let dbgWatches = [];
  try { dbgWatches = JSON.parse(localStorage.getItem('ep128web.dbgWatch')) || []; } catch (e) { }
  if (!Array.isArray(dbgWatches)) dbgWatches = [];
  let dbgWatchPrev = new Map();
  const dbgWatchSave = () => { try { localStorage.setItem('ep128web.dbgWatch', JSON.stringify(dbgWatches)); } catch (e) { } };
  // the value of a watch: a hex address or label gives the byte and word there,
  // anything else is a JavaScript expression (registers, mem(), mem16())
  function dbgWatchValue(expr) {
    const t = expr.trim();
    const a = /^[0-9a-f]{1,4}h?$/i.test(t) || dbgSymAddr.has(t.toUpperCase()) ? dbgParseAddr(t) : null;
    if (a && !a.phys) {
      const b = dbgPeek(a.addr & 0xFFFF), w = b | (dbgPeek((a.addr + 1) & 0xFFFF) << 8);
      const n = dbgAddrNote(a.addr, dbgRegObj().pages, true);
      return { v: b, text: hex(b, 2) + '  ' + String(b).padStart(3) + T('  szó: ') + hex(w, 4) + ' (' + w + ')' + (b >= 32 && b < 127 ? "  '" + String.fromCharCode(b) + "'" : '') + '   ' + hex(a.addr, 4) + ': ' + n };
    }
    let f = dbgCondCache.get('=' + t);
    if (!f) {
      try {
        f = new Function('R', 'mem', 'mem16', 'const {A,F,B,C,D,E,H,L,AF,BC,DE,HL,IX,IY,SP,PC,I,R:RR,IM} = R; return (' + t + ');');
      } catch (e) {
        f = () => { throw e; };
      }
      dbgCondCache.set('=' + t, f);
    }
    try {
      const v = f(dbgRegObj(), (x) => dbgPeek(x & 0xFFFF), (x) => dbgPeek(x & 0xFFFF) | (dbgPeek((x + 1) & 0xFFFF) << 8));
      if (typeof v === 'number' && Number.isInteger(v)) {
        const w = v < 0 ? v : v & 0xFFFF;
        return { v, text: (v > 255 || v < 0 ? hex(w, 4) : hex(v, 2)) + '  ' + v };
      }
      return { v, text: String(v) };
    } catch (e) {
      return { v: null, text: T('hiba: ') + e.message };
    }
  }
  function dbgRenderWatch() {
    const box = $('dbg-watch-list');
    box.textContent = '';
    const now = new Map();
    dbgWatches.forEach((w, i) => {
      const r = dbgWatchValue(w);
      now.set(w, r.text);
      const d = document.createElement('div');
      const x = document.createElement('button');
      x.textContent = '✕';
      x.title = T('Törlés');
      x.onclick = () => { dbgWatches.splice(i, 1); dbgWatchSave(); dbgRenderWatch(); };
      const t = document.createElement('span');
      t.textContent = ' ' + w.padEnd(14) + ' = ' + r.text;
      if (dbgWatchPrev.has(w) && dbgWatchPrev.get(w) !== r.text) t.className = 'chg';
      d.append(x, t);
      box.append(d);
    });
    if (!dbgWatches.length) box.textContent = T('Adj hozzá címet (pl. 0B4F), címkét vagy kifejezést (pl. HL, mem16(0x1722), A & 0x0F).');
    // the changes are shown against the previous stop
    if (dbgStopped) dbgWatchPrevNext = now;
  }
  let dbgWatchPrevNext = null;

  // --- call stack: return addresses on the stack after a CALL / RST ---
  function dbgCallStack() {
    const r = dbgRegObj();
    const out = [];
    for (let i = 0; i < 48 && out.length < 24; i++) {
      const sa = (r.SP + 2 * i) & 0xFFFF;
      const w = dbgPeek(sa) | (dbgPeek((sa + 1) & 0xFFFF) << 8);
      const b3 = dbgPeek((w - 3) & 0xFFFF), b2 = dbgPeek((w - 2) & 0xFFFF), b1 = dbgPeek((w - 1) & 0xFFFF);
      let what = null, target = -1;
      if (b3 === 0xCD || (b3 & 0xC7) === 0xC4) {
        target = dbgPeek((w - 2) & 0xFFFF) | (dbgPeek((w - 1) & 0xFFFF) << 8);
        what = (b3 === 0xCD ? 'CALL ' : T('CALL feltétellel ')) + hex(target, 4);
      } else if (b2 === 0xF7) {
        what = machine.type === 1 ? 'RST 30: ' + hex(b1, 2) + ' ' + dbgTvcFnName(b1) : 'EXOS ' + b1 + ': ' + (EXOS_FN[b1] || '?');
      } else if ((b1 & 0xC7) === 0xC7) {
        target = b1 & 0x38;
        what = 'RST ' + hex(target, 2);
      }
      if (!what) continue;
      const lbl = target >= 0 ? dbgLabel(target) : '';
      out.push('SP+' + String(2 * i).padStart(2, '0') + T('  vissza: ') + hex(w, 4) + (dbgLabel(w) ? ' (' + dbgLabel(w) + ')' : '') +
               '  ←  ' + what + (lbl ? ' (' + lbl + ')' : '') + (target >= 0 ? '   ; ' + dbgAddrNote(target, r.pages) : ''));
    }
    return out;
  }

  // --- trace: the registers before each instruction ---
  let dbgTraceOn = false;
  function dbgTraceLines(n, withDis) {
    const cnt = api.dbgTrace(n);
    const words = new Uint16Array(M.HEAPU8.buffer.slice(api.dbgTraceBuf(), api.dbgTraceBuf() + cnt * 16));
    const dis = new Map();
    const out = [];
    for (let i = 0; i < cnt; i++) {
      const e = words.subarray(i * 8, i * 8 + 8);
      let d = '';
      if (withDis) {
        if (!dis.has(e[0])) { const l = dbgDisasm(e[0], 1)[0]; dis.set(e[0], l ? dbgSymText(l.text).replace(/^\s*[0-9A-F]{4}\s+(?:[0-9A-F]{2} )*[0-9A-F]{2}\s+/, '') : ''); }
        d = dis.get(e[0]).padEnd(22);
      }
      out.push(hex(e[0], 4) + '  ' + d + '  AF=' + hex(e[1], 4) + ' BC=' + hex(e[2], 4) + ' DE=' + hex(e[3], 4) + ' HL=' + hex(e[4], 4) +
               ' IX=' + hex(e[5], 4) + ' IY=' + hex(e[6], 4) + ' SP=' + hex(e[7], 4));
    }
    return out;
  }

  // --- source: an assembler listing (sjasmplus, pasmo...) ---
  let dbgSrc = null;                    // { lines: [text], at: Map(address -> line index) }
  function dbgLoadListing(text) {
    const lines = String(text).split(/\r?\n/);
    const at = new Map();
    lines.forEach((l, i) => {
      // [line number[+]]  address  bytes  source
      const m = /^\s*(?:\d+[+~]*\s+)?([0-9A-F]{4})(?::[0-9A-F]{4})?\s+((?:[0-9A-F]{2}\s?){1,8})(\s|$)/i.exec(l);
      if (m) {
        const a = parseInt(m[1], 16);
        if (!at.has(a)) at.set(a, i);
      }
    });
    dbgSrc = { lines, at };
    return at.size;
  }
  try { const t = localStorage.getItem('ep128web.dbgListing'); if (t) dbgLoadListing(t); } catch (e) { }
  // the source text of an address (without the address and bytes), or ''
  function dbgSrcText(a) {
    if (!dbgSrc || !dbgSrc.at.has(a)) return '';
    const l = dbgSrc.lines[dbgSrc.at.get(a)];
    return l.replace(/^\s*(?:\d+[+~]*\s+)?[0-9A-F]{4}(?::[0-9A-F]{4})?\s+(?:[0-9A-F]{2}\s?){1,8}/i, '').trim();
  }
  function dbgRenderSrc() {
    const box = $('dbg-src');
    box.textContent = '';
    if (!dbgSrc) { box.textContent = T('Tölts be egy assembler listafájlt (pl. sjasmplus --lst, pasmo --listing).'); return; }
    const pc = dbgRegs()[0];
    let cur = dbgSrc.at.has(pc) ? dbgSrc.at.get(pc) : -1;
    const center = cur >= 0 ? cur : (dbgSrcView >= 0 ? dbgSrcView : 0);
    const from = Math.max(0, center - 12), to = Math.min(dbgSrc.lines.length, from + 40);
    const head = document.createElement('div');
    head.className = 'small';
    head.textContent = dbgSrc.at.size + T(' cím a listában') + (cur < 0 ? T(' – a PC (') + hex(pc, 4) + T(') nincs a listában') : '') + T(' · kattintás: végrehajtási töréspont be/ki');
    box.append(head);
    const addrOf = new Map();
    for (const [a, i] of dbgSrc.at) addrOf.set(i, a);
    for (let i = from; i < to; i++) {
      const d = document.createElement('div');
      d.textContent = dbgSrc.lines[i] || ' ';
      if (i === cur) d.className = 'pc';
      const a = addrOf.get(i);
      if (a !== undefined) {
        if (dbgExecBpAt(a)) d.classList.add('bp');
        d.onclick = () => dbgToggleExecBp(a);
        d.style.cursor = 'pointer';
      }
      box.append(d);
    }
  }
  let dbgSrcView = -1;

  // the overlay graphics of the TVC256k++ card: base addresses and sprites
  function dbgCard256Overlay() {
    const lines = api.dbgCard256Gfx().trim().split('\n');
    if (!lines[0]) return '';
    const [mode, spr, bmp, scr, col, font] = lines[0].split(' ').map(Number);
    let t = T('\n\nOverlay grafika: ') + [T('nincs (csak sprite-ok)'), T('2 színű szöveg'), T('16 színű szöveg'), T('16 színű kép')][mode & 3] +
      T('\n  kártya-RAM címek: sprite-ok ') + hex(spr, 5) + T('  háttérkép ') + hex(bmp, 5) + T('  szöveg ') + hex(scr, 5) +
      T('  színek ') + hex(col, 5) + '  font ' + hex(font, 5) +
      T('\n  (a képek a Grafika fülön: Előbeállítás → 256k++…)\nSprite-ok:\n   #  be  réteg    X    Y  fázis  szín  cím\n');
    lines.slice(1).forEach((l, i) => {
      const [x, y, en, fg, c, ph, full] = l.split(' ').map(Number);
      t += String(i).padStart(4) + '  ' + (en ? T('igen') : ' -  ') + ' ' + (fg ? T('előtér ') : T('háttér ')) +
        String(x).padStart(4) + ' ' + String(y).padStart(4) + '  ' + String(ph).padStart(5) + '  ' +
        (full ? '  16 ' : String(c).padStart(4) + ' ') + ' ' + hex(spr + ph * (full ? 256 : 64), 5) + '\n';
    });
    return t;
  }

  // the 2dfx commands of the I/O log: the F8h writes with the F9h bytes after them
  function dbgFxLog() {
    if (!fxActive()) return '';
    if (!dbgIoLogOn) return T('\nParancsnapló: kapcsold be az I/O naplót (I/O napló fül), és a 2dfx parancsai itt jelennek meg.\n');
    const log = api.dbgIoLog(4096).trim().split('\n').filter(Boolean).map((l) => l.split(' '));
    const cmds = [];
    let cur = null;
    for (const [pc, port, v, w] of log) {
      if (w !== '1') continue;
      const p = parseInt(port, 16), b = parseInt(v, 16);
      if (p === 0xF8) {
        cur = { pc, cmd: b, data: [] };
        cmds.push(cur);
      } else if (p === 0xF9 && cur) cur.data.push(b);
    }
    if (!cmds.length) return T('\nParancsnapló: még nincs 2dfx parancs az I/O naplóban.\n');
    return T('\nParancsnapló (az utolsó ') + Math.min(100, cmds.length) + T(', legújabb elöl):\n') +
      cmds.slice(-100).reverse().map((c) => c.pc + '  ' + hex(c.cmd, 2) + ' ' + dbgFxCommand(c.cmd) +
        (c.data.length ? '  ' + c.data.slice(0, 16).map((x) => hex(x, 2)).join(' ') + (c.data.length > 16 ? ' … (' + c.data.length + T(' bájt)') : '') : '')).join('\n') + '\n';
  }

  // what writing 'v' to 'port' does (paging, video mode, colours decoded)
  function dbgPortWriteNote(port, v) {
    port &= 0xFF;
    if (port === 0xF8 && fxActive()) return dbgFxCommand(v);
    if (machine && machine.type === 1) {
      const p = port & 0x7F;
      if (p >= 0x60 && p < 0x70) return dbgTvcColour(v);
      if (p >= 0x70 && !(p & 1)) return 'R' + (v & 31) + (CRTC_REGS[v & 31] ? ' ' + CRTC_REGS[v & 31] : '');
      switch (p) {
        case 0x00: return dbgTvcColour(v >> 1);
        case 0x05: return T('frekvencia felső ') + (v & 15) + T(', hang ') + (v & 0x10 ? T('be') : T('ki')) + T(', hang IT ') + (v & 0x20 ? T('be') : T('ki')) +
                          T(', motor ') + (v & 0xC0 ? T('be') : T('ki'));
        case 0x02: {
          const p0 = ['SYS', 'CART', 'U0', 'U3'][v >> 3 & 3];
          const p1 = v & 0x04 ? 'VID' : 'U1';
          const p2 = v & 0x20 ? 'U2' : 'VID';
          const p3 = ['CART', 'SYS', 'U3', 'EXT'][v >> 6];
          return 'P0=' + p0 + ' P1=' + p1 + ' P2=' + p2 + ' P3=' + p3;
        }
        case 0x03: return T('IOMEM: bővítő ') + (v >> 6) + T(', billentyűsor ') + (v & 15);
        case 0x06: return 'GRAPHICS ' + [2, 4, 16, 16][v & 3] + T(', hangerő ') + (v >> 2 & 15);
        case 0x0C: case 0x0D: case 0x0E: case 0x0F:
          return T('VID lap: P1→VID') + (v & 3) + ' P2→VID' + (v >> 2 & 3) + T(', kijelzés VID') + (v >> 4 & 3);
      }
      return '';
    }
    if (port >= 0xB0 && port <= 0xB3) return dbgSegName(v);
    if ((port & 0xF3) === 0x81) return T('szín ') + epColour(v);
    if (port === 0xB5) return T('billentyűsor ') + (v & 15);
    return '';
  }

  // name of a known address with the current paging (CPU address)
  function dbgAddrNote(a, pages, full) {
    a &= 0xFFFF;
    const seg = pages[a >> 14];
    const sv = EP_SYSVARS[(a & 0x3FFF) | 0x8000];
    if (machine && machine.type === 0 && seg === 0xFF && sv) return sv;
    if (machine && machine.type === 1 && seg === 0xF8 && TVC_VAR_AT.has(a)) return dbgTvcVarText(a, full);
    let n = 'P' + (a >> 14) + ' ' + dbgSegText(seg);
    if (machine && machine.type === 1 && seg === 0x02 && a < 0xE000) n = 'P3 IOMEM';
    return n;
  }

  // a length prefixed string (EXOS device / file name) at 'a'
  function dbgExosName(a) {
    const p = api.dbgMem(a, 64, 0);
    const n = Math.min(M.HEAPU8[p], 63);
    let s = '';
    for (let i = 1; i <= n; i++) s += String.fromCharCode(M.HEAPU8[p + i]);
    return JSON.stringify(s);
  }

  // comment for a disassembly line; 'r': the registers, used for the
  // values at the PC when 'atPC' is set (the paging is the current one)
  function dbgNote(text, r, atPC) {
    const m = /^\s*[0-9A-F]{4}\s+(?:[0-9A-F]{2} )*[0-9A-F]{2}\s+(\S+)\s*(.*)$/.exec(text);
    if (!m) return '';
    const mn = m[1], ops = m[2];
    const o = dbgRegObj(r);
    const reg8 = { A: o.A, B: o.B, C: o.C, D: o.D, E: o.E, H: o.H, L: o.L };
    const notes = [];
    let k;
    if ((mn === 'EXOS' && (k = /^([0-9A-F]{2})/.exec(ops))) || (mn === 'RST' && (k = /^30: ([0-9A-F]{2})/.exec(ops)))) {
      const fn = parseInt(k[1], 16);
      if (machine && machine.type === 1) {
        notes.push(dbgTvcFnName(fn));
        if (atPC) {
          const a = dbgTvcFnArgs(fn, o);
          if (a) notes.push(a);
        }
      } else {
        notes.push('EXOS ' + fn + ': ' + (EXOS_FN[fn] || '?'));
        if (atPC) {
          if (fn === 1 || fn === 2) notes.push('A=' + hex(o.A, 2) + ' ' + dbgExosName(o.DE));
          else if (fn >= 3 && fn <= 11) notes.push(T('csatorna ') + hex(o.A, 2) + (fn === 7 ? ', B=' + hex(o.B, 2) : ''));
          else if (fn === 16) notes.push([T('olvasás'), T('írás'), T('váltás')][o.B] + ' ' + F('{0}. változó', o.C) + (EXOS_VARS[o.C] ? ' ' + EXOS_VARS[o.C] : '') + (o.B === 1 ? ' = ' + hex(o.D, 2) : ''));
        }
      }
      return notes.join(', ');
    }
    if (mn === 'OUT' || mn === 'IN') {
      const isOut = mn === 'OUT';
      let port = -1, val = -1;
      if ((k = /\(([0-9A-F]{2})\)/.exec(ops))) {
        port = parseInt(k[1], 16);
        if (atPC && isOut) val = o.A;
      } else if (/\(C\)/.test(ops) && atPC) {
        port = o.C;
        const rn = isOut ? ops.split(',')[1].trim() : '';
        if (isOut) val = rn === '0' ? 0 : (reg8[rn] ?? -1);
      }
      if (port >= 0) {
        notes.push(T('port ') + hex(port, 2) + ': ' + (dbgPortName(port, isOut) || '?'));
        if (val >= 0) {
          const w = dbgPortWriteNote(port, val);
          notes.push('← ' + hex(val, 2) + (w ? ' (' + w + ')' : ''));
        }
      }
      return notes.join(' ');
    }
    if (/^(OUT|OT|IN)[ID]R?$/.test(mn) && atPC) {
      const port = o.C;
      const n = dbgPortName(port, mn.startsWith('O'));
      return T('port ') + hex(port, 2) + (n ? ': ' + n : '');
    }
    const pages = o.pages;
    if ((k = /\(([0-9A-F]{4})\)/.exec(ops))) {
      notes.push(hex(parseInt(k[1], 16), 4) + ': ' + dbgAddrNote(parseInt(k[1], 16), pages));
    } else if (mn === 'LD' && machine && machine.type === 1 && (k = /^(BC|DE|HL|SP|IX|IY), ([0-9A-F]{4})$/.exec(ops))) {
      const a = parseInt(k[2], 16);
      if (pages[0] === 0xF8 && TVC_VARS.some((v) => v[0] === a)) notes.push(dbgAddrNote(a, pages));
    } else if (/^(CALL|JP)$/.test(mn) && (k = /\b([0-9A-F]{4})$/.exec(ops))) {
      const pc = parseInt(text.trim().slice(0, 4), 16), t = parseInt(k[1], 16);
      if (pages[t >> 14] !== pages[pc >> 14]) notes.push('→ ' + dbgAddrNote(t, pages));
    }
    return notes.join(', ');
  }
  // a disassembly line with its comment
  function dbgNoted(text, r, atPC) {
    const n = dbgNote(text, r, atPC);
    return dbgSymText(text) + (n ? '   ; ' + n : '');
  }

  // lines around the PC, starting at an address whose decoding reaches it
  function dbgDisasmAround(pc, before, count) {
    for (let k = 3 * before; k >= 0; k--) {
      const lines = dbgDisasm(pc - k, count + before + 4);
      const i = lines.findIndex((l) => l.addr === (pc & 0xFFFF));
      if (i >= before || (i >= 0 && k <= before)) return lines.slice(Math.max(0, i - before), Math.max(0, i - before) + count);
    }
    return dbgDisasm(pc, count);
  }

  function dbgRenderDis(regs) {
    const r = regs || dbgRegs();
    const pc = r[0];
    const lines = ($('dbg-follow').checked || dbgDisStart < 0) ? dbgDisasmAround(pc, 6, 24) : dbgDisasm(dbgDisStart, 24);
    const box = $('dbg-dis');
    box.textContent = '';
    for (const l of lines) {
      const lbl = dbgLabel(l.addr);
      if (lbl) {
        const d = document.createElement('div');
        d.className = 'lbl';
        d.textContent = lbl + ':';
        box.append(d);
      }
      const d = document.createElement('div');
      const note = dbgNote(l.text, r, l.addr === pc && dbgStopped);
      d.textContent = dbgSymText(l.text);
      const src = dbgSrcText(l.addr);
      if (src) {
        const c = document.createElement('span');
        c.className = 'src';
        c.textContent = '   │ ' + src;
        d.append(c);
      }
      if (note) {
        const c = document.createElement('span');
        c.className = 'cm';
        c.textContent = '   ; ' + note;
        d.append(c);
      }
      if (l.addr === pc) d.classList.add('pc');
      if (l.addr === dbgCursor) d.classList.add('cur');
      if (dbgExecBpAt(l.addr)) d.classList.add('bp');
      d.onclick = (e) => {
        if (e.offsetX < 14) dbgToggleExecBp(l.addr);
        else {
          dbgCursor = l.addr;
          dbgRenderDis();
        }
      };
      box.append(d);
    }
  }

  function dbgMemValid() {
    return dbgMemSrc < 2 || !!api.dbgMemValid(dbgMemSrc);
  }

  function dbgRenderMem() {
    const len = 256;
    const box = $('dbg-mem');
    box.textContent = '';
    if (!dbgMemValid()) {
      box.textContent = dbgMemSrc === 2 ? T('A 2dfx kártya nincs bekapcsolva.') : T('A TVC256k++ kártya nincs bent.');
      return;
    }
    const p = api.dbgMem(dbgMemAddr, len, dbgMemSrc);
    const bytes = M.HEAPU8.slice(p, p + len);
    const aw = dbgMemSrc === 0 ? 4 : 6;
    const pages = dbgMemSrc === 0 ? dbgRegObj().pages : null;
    for (let row = 0; row < len; row += 16) {
      const a = dbgMemAddr + row;
      const line = document.createElement('div');
      line.append(dbgMemSrc === 1 ? hex(a >> 14, 2) + ':' + hex(a & 0x3FFF, 4) : hex(dbgMemSrc === 0 ? a & 0xFFFF : a, aw));
      let ascii = '';
      for (let i = 0; i < 16; i++) {
        const v = bytes[row + i];
        const b = document.createElement('span');
        b.className = 'b';
        if (dbgPrevMem && dbgPrevMem.addr === dbgMemAddr && dbgPrevMem.src === dbgMemSrc &&
            dbgPrevMem.bytes[row + i] !== v) b.classList.add('chg');
        b.textContent = (i === 8 ? '  ' : ' ') + hex(v, 2);
        if (pages) {
          // the name of a known address; the label of a symbol
          const ca = (a + i) & 0xFFFF, note = dbgAddrNote(ca, pages, true), lbl = dbgLabel(ca);
          b.title = hex(ca, 4) + (lbl ? ' ' + lbl : '') + ': ' + note + ' = ' + hex(v, 2) + ' (' + v + ')';
          if (lbl || !/^P\d /.test(note)) b.classList.add('kn');
        }
        b.ondblclick = () => {
          if (dbgMemSrc === 2) { setMessage(T('A 2dfx RAM csak a kártya portjain át írható'), true); return; }
          const t = window.prompt(T('Új érték (hex): ') + hex(a + i, aw), hex(v, 2));
          if (t === null) return;
          const nv = parseInt(t, 16);
          if (!isNaN(nv)) api.dbgPoke(a + i, nv & 0xFF, dbgMemSrc);
          dbgRenderMem();
        };
        line.append(b);
        ascii += (v >= 32 && v < 127) ? String.fromCharCode(v) : '.';
      }
      line.append('  ' + ascii);
      box.append(line);
    }
    dbgPrevMem = { addr: dbgMemAddr, src: dbgMemSrc, bytes };
  }

  const DBG_BP_NAMES = { ras: T('raszter (képsor)'), x: T('végrehajtás'), r: T('mem. olvasás'), w: T('mem. írás'), rw: T('mem. olv./írás'),
                         ior: T('port IN'), iow: T('port OUT'), iorw: T('port IN/OUT') };
  function dbgRenderBps() {
    const ul = $('dbg-bp-list');
    ul.textContent = '';
    if (!dbgBps.length) {
      const li = document.createElement('li');
      li.className = 'small';
      li.textContent = T('nincs');
      ul.append(li);
    }
    dbgBps.forEach((b, i) => {
      const li = document.createElement('li');
      const on = document.createElement('input');
      on.type = 'checkbox';
      on.checked = b.on;
      on.title = 'Bekapcsolva';
      on.onchange = () => { b.on = on.checked; dbgApplyBps(); dbgRenderDis(); };
      const x = document.createElement('button');
      x.textContent = '✕';
      x.title = T('Törlés');
      x.onclick = () => { dbgBps.splice(i, 1); dbgApplyBps(); dbgRenderBps(); dbgRenderDis(); };
      const a = dbgBpAddrText(b);
      const lbl = (b.type.startsWith('io') || b.type === 'ras' || b.seg !== undefined || dbgBpEnd(b) !== b.addr) ? '' : dbgLabel(b.addr);
      const t = document.createElement('span');
      t.textContent = a + (lbl ? ' ' + lbl : '') + '  ' + DBG_BP_NAMES[b.type] +
        (b.cond ? T('  ha ') + b.cond : '') + (b.hits ? '  (' + b.hits + '×)' : '');
      li.append(on, x, t);
      ul.append(li);
    });
  }

  function dbgInfo() {
    const [why, pc, addr, value] = api.dbgInfo().split(' ').map(Number);
    return { why, pc, addr, value };
  }

  function dbgStatus() {
    const st = $('dbg-status');
    if (!dbgStopped) {
      st.textContent = T('fut');
      st.classList.remove('stopped');
      return;
    }
    const { why, pc, addr, value } = dbgInfo();
    const lbl = dbgLabel(pc);
    let t = (dbgSteppedBack && why === 3 ? T('Visszalépve') : DBG_REASONS[why]) + ' – PC: ' + hex(pc, 4) + (lbl ? ' (' + lbl + ')' : '');
    if (dbgCallRet && why === 2 && pc === dbgCallRet.ret) {
      const a = dbgRegs()[1] >> 8;
      const err = machine.type === 1 ? TVC_ERR[a] : EXOS_ERR[a];
      t += T(', a hívás eredménye: A=') + hex(a, 2) + (a === 0 ? T(' (rendben)') : (err ? ' (' + err + ')' : ''));
    }
    if (why >= 4 && why <= 5) {
      t += T(', cím: ') + hex(addr, 4) + ' [' + dbgAddrNote(addr, dbgRegObj().pages) + '] = ' + hex(value, 2) + T(' (a hozzáférő utasítás után)');
    }
    if (why === 8) t += T(', képsor: ') + addr + T(' (a sor elején)');
    if (why === 6 || why === 7) {
      const pn = dbgPortName(addr, why === 7), wn = why === 7 ? dbgPortWriteNote(addr, value) : '';
      t += T(', port: ') + hex(addr & 0xFF, 2) + (pn ? ' [' + pn + ']' : '') + ' = ' + hex(value, 2) + (wn ? ' (' + wn + ')' : '') + T(' (az utasítás után)');
    }
    st.textContent = t;
    st.classList.add('stopped');
  }

  function dbgRefresh() {
    if (!dbgOpen || !ready) return;
    const r = dbgRenderRegs();
    dbgRenderDis(r);
    dbgRenderMem();
    dbgStatus();
    for (const id of ['dbg-step', 'dbg-over', 'dbg-out', 'dbg-cursor', 'dbg-run', 'dbg-frame']) $(id).disabled = !dbgStopped;
    $('dbg-back').disabled = !dbgStopped || !dbgUndo.length;
    $('dbg-back').title = T('Visszalépés (') + dbgUndo.length + T(' állapot): az előző debugger-lépés előtti állapot (pillanatképből; a lemez- és kártyaállapot nem lép vissza)');
    $('dbg-pause').disabled = dbgStopped;
    $('dbg-machine').textContent = machine ? '– ' + machine.name : '';
    // machine specific tabs
    for (const b of $('dbg-tabs').querySelectorAll('button')) {
      b.hidden = (b.dataset.ep && machine.type !== 0) || (b.dataset.tvc && machine.type !== 1);
      if (b.hidden && b.dataset.tab === dbgTab) dbgSelectTab('mon');
    }
    dbgRenderTab();
    dbgPrevRegs = r;
  }

  // --- stops: conditions, hit counts and the script callback decide whether
  // the page shows the stop or the machine continues at once ---
  const dbgCondCache = new Map();
  function dbgEvalCond(cond, info, hits) {
    let f = dbgCondCache.get(cond);
    if (!f) {
      try {
        f = new Function('R', 'mem', 'mem16', 'VALUE', 'ADDR', 'HITS',
          'const {A,F,B,C,D,E,H,L,AF,BC,DE,HL,IX,IY,SP,PC,I,IM} = R; return (' + cond + ');');
      } catch (e) {
        f = () => { throw e; };
      }
      dbgCondCache.set(cond, f);
    }
    try {
      return !!f(dbgRegObj(), (a) => dbgPeek(a & 0xFFFF), (a) => dbgPeek(a & 0xFFFF) | (dbgPeek((a + 1) & 0xFFFF) << 8),
                 info.value, info.addr, hits);
    } catch (e) {
      setMessage(T('Hibás feltétel (') + cond + '): ' + e.message, true);
      return true;
    }
  }

  function dbgShouldStop() {
    const info = dbgInfo();
    if (info.why === 1 || info.why >= 4) {
      const types = info.why === 1 ? ['x'] : info.why === 4 ? ['r', 'rw'] : info.why === 5 ? ['w', 'rw'] :
                    info.why === 6 ? ['ior', 'iorw'] : info.why === 7 ? ['iow', 'iorw'] : ['ras'];
      const at = info.why === 1 ? info.pc : (info.why === 6 || info.why === 7 ? info.addr & 0xFF : info.addr);
      const pages = dbgBps.some((b) => b.seg !== undefined) ? dbgRegObj().pages : null;
      const hit = dbgBps.filter((b) => b.on && types.includes(b.type) && (info.why === 8 ? b.addr === at : dbgBpCovers(b, at, pages)));
      let stop = !hit.length;
      for (const b of hit) {
        b.hits = (b.hits || 0) + 1;
        if (!b.cond || dbgEvalCond(b.cond, info, b.hits)) stop = true;
      }
      if (!stop) return false;
    }
    if (dbgOnBreakFn && info.why !== 3) {
      try {
        epInBreak++;
        let r;
        try { r = dbgOnBreakFn(Object.assign(info, { reason: DBG_REASONS[info.why] })); } finally { epInBreak--; }
        if (r === true) return false;
      } catch (e) {
        // the machine stays stopped; the error is in the Script output, the
        // console and ep.state().breakError
        dbgBreakError = { message: String(e && e.message || e), pc: info.pc, timeMs: emulatedUs / 1000 };
        dbgScriptLog(T('onBreak hiba: ') + dbgBreakError.message);
        console.error('ep.onBreak', e);
      }
    }
    return true;
  }

  // after running: handles a stop (shows it, or continues the machine if
  // the condition / script says so)
  function dbgHandleStops() {
    let guard = 0;
    while (api.dbgState() && !dbgStopped) {
      if (dbgShouldStop()) {
        dbgOnStop();
        return;
      }
      api.dbgContinue();
      check(api.run(0), T('emuláció'));      // the rest of the time slice
      if (++guard > 5000) return;          // the next frame continues
    }
  }

  // called when the machine has stopped and the stop is to be shown
  function dbgOnStop() {
    dbgStopped = true;
    dbgCycPrev = dbgCycStop;
    dbgCycStop = api.dbgCycles();
    dbgLuaPoll();                       // what the script printed before the stop
    releaseAllKeys();
    if (!dbgOpen) dbgShow(true);
    dbgCursor = -1;
    dbgRenderBps();
    dbgRefresh();
  }

  // step back: a snapshot of the machine before each resume from a stop
  const DBG_UNDO_MAX = 40;
  let dbgUndo = [];                   // [{ file, machine, pic }]
  let dbgUndoSeq = 0;
  let dbgSteppedBack = false;
  let dbgCallRet = null;              // stepping over a system call: { ret, fn }
  function dbgSaveUndo() {
    const file = '/tmp/dbgundo-' + (dbgUndoSeq++);
    if (api.saveSnapshot(file) !== 0) return;
    // the picture shown, as the snapshot does not hold the finished frame
    const u = { file, machine: machine.id, pic: null };
    try { canvas.toBlob((b) => { u.pic = b; }); } catch (e) { }
    dbgUndo.push(u);
    while (dbgUndo.length > DBG_UNDO_MAX) {
      try { M.FS.unlink(dbgUndo.shift().file); } catch (e) { }
    }
  }
  // reset, new machine or loaded snapshot: no stepping back past them
  function dbgUndoClear() {
    for (const u of dbgUndo) {
      try { M.FS.unlink(u.file); } catch (e) { }
    }
    dbgUndo = [];
  }
  function dbgStepBack() {
    if (!dbgStopped) return;
    const u = dbgUndo.pop();
    if (!u) return;
    try {
      if (u.machine !== machine.id) throw new Error(T('másik gép'));
      check(api.loadSnapshotKeepUndo(u.file), T('visszalépés'));
    } catch (e) {
      setMessage(T('A visszalépés nem sikerült: ') + T(T(String(e.message || e))), true);
      return;
    } finally {
      try { M.FS.unlink(u.file); } catch (e) { }
    }
    // stop the restored machine before its first instruction, right now (a
    // Run pressed before the next frame would otherwise be lost)
    api.dbgPause();
    check(api.run(1), T('visszalépés'));
    api.audioClear();
    dbgSteppedBack = true;
    if (api.dbgState()) {
      dbgStopped = true;
      dbgRenderBps();
      dbgRefresh();
    } else {
      dbgStopped = false;
    }
    // and show the picture of that moment
    if (u.pic) {
      createImageBitmap(u.pic).then((bm) => {
        ctx.drawImage(bm, 0, 0);
        if (videoRec) drawRecCanvas();
      }, () => { });
    }
  }

  function dbgResume(fn) {
    if (!dbgStopped) return;
    if (dbgWatchPrevNext) { dbgWatchPrev = dbgWatchPrevNext; dbgWatchPrevNext = null; }
    dbgCallRet = null;
    dbgSaveUndo();
    dbgPrevRegs = dbgRegs();
    dbgStopped = false;
    fn();
    dbgStatus();
    for (const id of ['dbg-step', 'dbg-over', 'dbg-out', 'dbg-cursor', 'dbg-run', 'dbg-frame', 'dbg-back']) $(id).disabled = true;
    $('dbg-pause').disabled = false;
    dbgSteppedBack = false;
  }

  // runs one frame (20 ms of emulated time), then stops
  let dbgFrameUs = -1;
  function dbgFrameStep() {
    dbgResume(() => { api.dbgContinue(); dbgFrameUs = 20000; });
  }
  // called by the main loop with the emulated time just run
  function dbgFrameTick(us) {
    if (dbgFrameUs < 0) return;
    dbgFrameUs -= us;
    if (dbgFrameUs <= 0) {
      dbgFrameUs = -1;
      if (!dbgStopped) api.dbgPause();
    }
  }

  // --- memory value finder ---
  let dbgFindPrev = null, dbgFindCand = null;
  function dbgReadAll() {
    const out = new Uint8Array(65536);
    for (let a = 0; a < 65536; a += 4096) {
      const p = api.dbgMem(a, 4096, 0);
      out.set(M.HEAPU8.subarray(p, p + 4096), a);
    }
    return out;
  }
  function dbgFindRender() {
    const box = $('dbg-find');
    box.textContent = '';
    if (!dbgFindCand) { $('dbg-find-count').textContent = ''; return; }
    $('dbg-find-count').textContent = dbgFindCand.length + T(' jelölt');
    const cur = dbgReadAll();
    for (const a of dbgFindCand.slice(0, 100)) {
      const d = document.createElement('div');
      d.textContent = hex(a, 4) + '  ' + hex(dbgFindPrev[a], 2) + ' → ' + hex(cur[a], 2) + (dbgLabel(a) ? '   ' + dbgLabel(a) : '');
      d.style.cursor = 'pointer';
      d.title = T('Írásfigyelés erre a címre');
      d.onclick = () => {
        if (!dbgBps.some((b) => b.type === 'w' && b.addr === a)) dbgBps.push({ type: 'w', addr: a, cond: '', on: true, hits: 0 });
        dbgApplyBps(); dbgRenderBps();
        setMessage(T('Írásfigyelés: ') + hex(a, 4));
      };
      box.append(d);
    }
    if (dbgFindCand.length > 100) box.append('… (' + (dbgFindCand.length - 100) + T(' további)'));
  }
  function dbgFindNew() {
    dbgFindPrev = dbgReadAll();
    dbgFindCand = Array.from({ length: 65536 }, (_, i) => i);
    const v = parseInt($('dbg-find-val').value, 16);
    if ($('dbg-find-op').value === 'eq' && !isNaN(v)) dbgFindCand = dbgFindCand.filter((a) => dbgFindPrev[a] === v);
    dbgFindRender();
  }
  function dbgFindFilter() {
    if (!dbgFindPrev) { dbgFindNew(); return; }
    const cur = dbgReadAll();
    const op = $('dbg-find-op').value;
    const v = parseInt($('dbg-find-val').value, 16);
    if ((op === 'eq' || op === 'ne') && isNaN(v)) { setMessage(T('Adj meg egy értéket (hex)'), true); return; }
    const test = {
      eq: (o, n) => n === v, ne: (o, n) => n !== v, chg: (o, n) => n !== o, same: (o, n) => n === o,
      inc: (o, n) => n > o, dec: (o, n) => n < o, inc1: (o, n) => n === ((o + 1) & 255), dec1: (o, n) => n === ((o - 1) & 255)
    }[op];
    dbgFindCand = dbgFindCand.filter((a) => test(dbgFindPrev[a], cur[a]));
    dbgFindPrev = cur;
    dbgFindRender();
  }

  // step over: CALL, RST (EXOS / TVC system call with its parameter byte),
  // DJNZ, LDIR & co. and HALT run as one step
  function dbgStepOver() {
    const pc = dbgRegs()[0];
    const p = api.dbgMem(pc, 2, 0);
    const b0 = M.HEAPU8[p], b1 = M.HEAPU8[p + 1];
    let len = 0;
    if (b0 === 0xCD || (b0 & 0xC7) === 0xC4) len = 3;           // CALL
    else if (b0 === 0xF7) len = 2;                              // RST 30h + parameter
    else if ((b0 & 0xC7) === 0xC7) len = 1;                     // RST
    else if (b0 === 0x10) len = 2;                              // DJNZ
    else if (b0 === 0x76) len = 1;                              // HALT
    else if (b0 === 0xED && (b1 & 0xF4) === 0xB0) len = 2;      // LDIR, LDDR, CPIR...
    if (len) dbgResume(() => api.dbgRunTo((pc + len) & 0xFFFF));
    else dbgResume(() => api.dbgStep());
    if (b0 === 0xF7) dbgCallRet = { ret: (pc + 2) & 0xFFFF, fn: b1 };
  }

  // step out: runs to the return address on the top of the stack
  function dbgStepOut() {
    const sp = dbgRegs()[7];
    const ret = dbgPeek(sp) | (dbgPeek((sp + 1) & 0xFFFF) << 8);
    dbgResume(() => api.dbgRunTo(ret));
  }

  // --- tabs ---
  function dbgSelectTab(t) {
    dbgTab = t;
    for (const b of $('dbg-tabs').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === t);
    for (const p of document.querySelectorAll('#debugger .dbg-tab')) p.hidden = p.dataset.pane !== t;
    try { localStorage.setItem('ep128web.dbgTab', t); } catch (e) { }
    dbgRenderTab();
    if (t === 'mon') $('dbg-mon-in').focus({ preventScroll: true });
  }

  function dbgDisLine(a) {
    const l = dbgDisasm(a, 1)[0];
    return l ? dbgNoted(l.text, dbgRegs(), false) : hex(a, 4);
  }

  function dbgRenderTab() {
    if (!dbgOpen) return;
    switch (dbgTab) {
      case 'hist': {
        $('dbg-hist-on').checked = dbgHistOn;
        const pcs = api.dbgHistory(64).trim().split(/\s+/).filter(Boolean).map((h) => parseInt(h, 16));
        $('dbg-hist').textContent = pcs.length ? pcs.map((a) => {
          const l = dbgLabel(a);
          return (l ? l + ':\n' : '') + dbgDisLine(a);
        }).join('\n') : (dbgHistOn ? T('még nincs adat') : T('kapcsold be az előzmények gyűjtését'));
        break;
      }
      case 'prof': {
        $('dbg-prof-on').checked = dbgProfOn;
        const p = api.dbgProfile() >> 2;
        const counts = M.HEAPU32.subarray(p, p + 65536);
        let total = 0;
        const top = [];
        for (let a = 0; a < 65536; a++) {
          const c = counts[a];
          if (!c) continue;
          total += c;
          if (top.length < 40 || c > top[top.length - 1][1]) {
            top.push([a, c]);
            top.sort((x, y) => y[1] - x[1]);
            if (top.length > 40) top.pop();
          }
        }
        $('dbg-prof').textContent = total ? T('Összesen: ') + total + T(' utasítás\n') + top.map(([a, c]) =>
          String(c).padStart(10) + '  ' + (100 * c / total).toFixed(2).padStart(6) + '%  ' + dbgDisLine(a) +
          (dbgLabel(a) ? '   ; ' + dbgLabel(a) : '')).join('\n') : (dbgProfOn ? T('még nincs adat') : T('kapcsold be a profilert'));
        break;
      }
      case 'iolog': {
        $('dbg-iolog-on').checked = dbgIoLogOn;
        const f = $('dbg-iolog-filter').value.split(/[\s,]+/).filter(Boolean).map((h) => parseInt(h, 16) & 0xFF);
        let lines = api.dbgIoLog(4096).trim().split('\n').filter(Boolean).map((l) => l.split(' '));
        if (f.length) lines = lines.filter((l) => f.includes(parseInt(l[1], 16)));
        lines = lines.slice(-200).reverse();
        $('dbg-iolog').textContent = lines.length ? T('PC    irány port érték\n') + lines.map(([pc, port, v, w]) => {
          const l = dbgLabel(parseInt(pc, 16));
          const pn = dbgPortName(parseInt(port, 16), w === '1');
          const wn = w === '1' ? dbgPortWriteNote(parseInt(port, 16), parseInt(v, 16)) :
                     (parseInt(port, 16) === 0xF8 && fxActive() ? dbgFxStatus(parseInt(v, 16)) : '');
          const c = [l, pn, wn].filter(Boolean).join(', ');
          return pc + '  ' + (w === '1' ? 'OUT ' : 'IN  ') + '  ' + port + '   ' + v + (c ? '   ; ' + c : '');
        }).join('\n') : (dbgIoLogOn ? T('még nincs adat') : T('kapcsold be az I/O naplót'));
        break;
      }
      case 'ioregs': $('dbg-ioregs').textContent = api.dbgIoRegs(); break;
      case 'lpt': dbgRenderLpt(); break;
      case 'sound': $('dbg-sound').textContent = Tlines(api.dbgSound()); break;
      case 'basic': dbgRenderBasic(); break;
      case 'watch': dbgRenderWatch(); break;
      case 'calls': {
        const l = dbgCallStack();
        $('dbg-calls').textContent = l.length ? T('Valószínű hívási lánc (a verem visszatérési címei, a legutóbbi elöl):\n') + l.join('\n') : T('Nincs CALL/RST visszatérési cím a veremben.');
        break;
      }
      case 'trace': {
        $('dbg-trace-on').checked = dbgTraceOn;
        const l = dbgTraceLines(200, true).reverse();
        $('dbg-trace').textContent = l.length ? l.join('\n') : (dbgTraceOn ? T('még nincs adat') : T('kapcsold be a nyomkövetést'));
        break;
      }
      case 'src': dbgRenderSrc(); break;
      case 'gfx': dbgRenderGfx(); break;
      case 'fx': $('dbg-fx').textContent = Tlines(api.dbg2dfx()) + dbgFxLog(); break;
      case 'c256': {
        const t = api.dbgCard256();
        // without the card only the note, no register or sprite data
        $('dbg-c256').textContent = t.startsWith('A TVC256k++') ? Tlines(t) : Tlines(t) +
          T('\nB0/B1: P2/P3 lap  B2-B5: 8 MB-os lapok  B6: PSRAM MB  B7: ROM lap  C3/C4: firmware\n') +
          T('C5: meghajtó  C8-CA: PSRAM / flash / DSK érvényes  D0: USB  D4/D5: egér  E0-FF: vSID') + dbgCard256Overlay();
        break;
      }
      case 'find': if (dbgFindCand) $('dbg-find-count').textContent = dbgFindCand.length + T(' jelölt'); break;
      case 'sym': {
        const flt = $('dbg-sym-filter').value.trim().toUpperCase();
        const all = [...dbgSymAddr.entries()].filter(([n]) => !flt || n.includes(flt)).sort((x, y) => x[1] - y[1]);
        $('dbg-sym-count').textContent = dbgSymAddr.size + T(' címke');
        $('dbg-sym').textContent = all.slice(0, 1000).map(([n, a]) => hex(a, 4) + '  ' + n).join('\n') +
          (all.length > 1000 ? '\n… (' + (all.length - 1000) + T(' további)') : '');
        break;
      }
    }
  }
  let dbgHistOn = false, dbgProfOn = false, dbgIoLogOn = false;

  // EP: NICK line parameter table (LPT) from the video RAM
  const NICK_MODES = ['VSYNC', 'PIXEL', 'ATTRIB', 'CH256', 'CH128', 'CH64', T('érvénytelen'), 'LPIXEL'];
  const NICK_COLS = ['2', '4', '16', '256'];
  function epColour(c) {
    const r = ((c & 1) << 2 | (c & 8) >> 2 | (c & 64) >> 6) * 255 / 7;
    const g = ((c & 2) << 1 | (c & 16) >> 3 | (c & 128) >> 7) * 255 / 7;
    const b = ((c & 4) >> 1 | (c & 32) >> 5) * 255 / 3;
    return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
  }
  // --- graphics view: memory drawn as a bitmap ---
  // TVC colour byte (bits 0 B, 2 R, 4 G, 6 I) -> RGB
  function tvcColour(c) {
    const i = c & 0x40, f = (b) => (c & b) ? (i ? 255 : 170) : (i ? 85 : 0);
    return [f(4), f(16), f(1)];
  }
  function epRgb(c) {
    return [((c & 1) << 2 | (c & 8) >> 2 | (c & 64) >> 6) * 255 / 7,
            ((c & 2) << 1 | (c & 16) >> 3 | (c & 128) >> 7) * 255 / 7,
            ((c & 4) >> 1 | (c & 32) >> 5) * 255 / 3].map(Math.round);
  }
  // TVC256k++ overlay colour nibble (8: transparent), as the card's
  // overlay is mixed into the picture (tvc256kpp.cpp overlayColor)
  const cardRgb = (c) => tvcColour(((c & 1) ? 0x01 : 0) | ((c & 2) ? 0x10 : 0) | ((c & 4) ? 0x04 : 0) | ((c & 8) ? 0x40 : 0));
  // 2dfx colour index on the TVC (the palette of patches/zzzz-2dfx.patch)
  const TWODFX_TVC_PAL = [0x00, 0x40, 0x04, 0x44, 0x10, 0x50, 0x14, 0x54, 0x01, 0x41, 0x05, 0x45, 0x11, 0x51, 0x15, 0x55];
  const GFX_TRANSPARENT = null;          // drawn as a checker pattern

  // memories: 1 machine (segment:offset), 2 2dfx resource RAM, 4 TVC256k++
  // card RAM, 3 TVC256k++ PSRAM; formats: 1/2/4/8 bits per pixel of the
  // machine, '2dfx' (4 bits, low nibble left), 'c16' / 'c2' (TVC256k++)
  const dbgGfx = { src: 1, addr: null, bytes: 64, lines: 240, fmt: '1', zoom: 2, pal: null, fixbias: 0, sheet: null };
  const GFX_PPB = { 1: 8, 2: 4, 4: 2, 8: 1, '2dfx': 2, c16: 2, c2: 8 };

  // the displayed screen of the machine as the starting point
  function dbgGfxScreen() {
    const io = api.dbgIoRegs();
    dbgGfx.src = 1;
    dbgGfx.sheet = null;
    if (machine.type === 1) {
      const mode = +((/Mode:\s*(\d)/.exec(io) || [0, 0])[1]);
      const pal = ((/Palette:\s*([0-9A-F]{2}) ([0-9A-F]{2}) ([0-9A-F]{2}) ([0-9A-F]{2})/.exec(io)) || [0, '00', '01', '04', '54']).slice(1, 5).map((h) => parseInt(h, 16));
      const vram = parseInt((/VRAM:\s*([0-9A-F]{2})/.exec(io) || [0, '00'])[1], 16);
      Object.assign(dbgGfx, { addr: (0xFC + (vram >> 4 & 3)) * 16384, bytes: 64, lines: 240, fmt: String([1, 2, 4, 4][mode & 3]), pal, sys: 'tvc' });
      return;
    }
    // Enterprise: the biggest pixel graphics (PIXEL mode, VRES) entry of the LPT
    const m = /Nick\s+80:\s*([0-9A-F]{2}) ([0-9A-F]{2}) ([0-9A-F]{2}) ([0-9A-F]{2})/.exec(io);
    if (!m) return;
    // (IS-BASIC uses an entry per character row: consecutive entries that
    // continue each other in the video RAM are joined)
    let a = (parseInt(m[3], 16) << 4) | ((parseInt(m[4], 16) & 0x0F) << 12), best = null, run = null, first = null;
    for (let n = 0; n < 64; n++) {
      const p = api.dbgMem(0x3F0000 + a, 16, 1);
      const b = M.HEAPU8.slice(p, p + 16);
      const nl = 256 - b[0] || 256, bytes = ((b[3] & 63) - (b[2] & 63)) * 2, ld1 = b[4] | b[5] << 8;
      const fmt = String([1, 2, 4, 8][(b[1] >> 5) & 3]);
      if (!first) first = { pal: [...b.slice(8, 16)], fixbias: parseInt(m[1], 16) };
      if (((b[1] >> 1) & 7) === 1 && (b[1] & 16) && bytes > 0) {
        if (run && run.bytes === bytes && run.fmt === fmt && ((run.addr + run.bytes * run.lines) & 0xFFFF) === ld1) {
          run.lines += nl;
        } else {
          run = { addr: ld1, bytes, lines: nl, fmt, pal: [...b.slice(8, 16)], fixbias: parseInt(m[1], 16), sys: 'ep' };
        }
        if (!best || run.lines * run.bytes > best.lines * best.bytes) best = run;
      } else run = null;
      if (b[1] & 1) break;
      a = (a + 16) & 0xFFFF;
    }
    if (best) Object.assign(dbgGfx, best, { addr: 0x3F0000 + best.addr });
    else if (first) Object.assign(dbgGfx, first, { sys: 'ep' });
  }

  // RGB of palette index k of an n colour mode of the machine (null: transparent)
  function dbgGfxIdx(k, n) {
    const gray = $('dbg-gfx-gray').checked || !dbgGfx.pal;
    if (gray) return [k * 255 / (n - 1), k * 255 / (n - 1), k * 255 / (n - 1)].map(Math.round);
    if (machine.type === 1) return tvcColour(dbgGfx.pal[k] || 0);
    return epRgb(k < 8 ? dbgGfx.pal[k] || 0 : ((dbgGfx.fixbias & 0x1F) << 3) | (k - 8));
  }
  // the transparent colour index of the 2dfx card
  function dbgFxTransparent() {
    const m = /Átlátszó szín:\s*(\d+)/.exec(api.dbg2dfx());
    return m ? +m[1] : -1;
  }
  // a 2dfx pixel (colour index) as RGB: the 16 basic colours of the card
  // (on the Enterprise the picture uses the NICK palette of each line)
  function dbgFxRgb(k, tr) {
    if (k === tr) return GFX_TRANSPARENT;
    if ($('dbg-gfx-gray').checked) return [k * 17, k * 17, k * 17];
    return tvcColour(TWODFX_TVC_PAL[k]);
  }
  // pixel 'j' of byte 'v' in format 'fmt' as RGB (null: transparent)
  function dbgGfxPixel(v, j, fmt, tr, ink) {
    const tvc = machine.type === 1, gray = $('dbg-gfx-gray').checked;
    switch (fmt) {
      case '1': return dbgGfxIdx(v >> (7 - j) & 1, 2);
      case '2': return dbgGfxIdx((v >> (7 - j) & 1) | (v >> (3 - j) & 1) << 1, 4);
      case '4': {
        const b = j ? v : v >> 1;          // pixel 0: bits 7 5 3 1, pixel 1: bits 6 4 2 0
        if (tvc && !gray && dbgGfx.pal) return tvcColour((b & 2 ? 1 : 0) | (b & 8 ? 4 : 0) | (b & 32 ? 16 : 0) | (b & 128 ? 64 : 0));
        return dbgGfxIdx((b >> 7 & 1) | (b >> 3 & 1) << 1 | (b >> 5 & 1) << 2 | (b >> 1 & 1) << 3, 16);
      }
      case '8': return gray ? [v, v, v] : epRgb(v);
      case '2dfx': return dbgFxRgb(j ? v >> 4 : v & 15, tr);
      case 'c16': {
        const n = j ? v & 15 : v >> 4;
        return n === 8 ? GFX_TRANSPARENT : (gray ? [n * 17, n * 17, n * 17] : cardRgb(n));
      }
      case 'c2': return (v >> (7 - j) & 1) ? (gray ? [255, 255, 255] : cardRgb(ink === undefined ? 15 : ink)) : GFX_TRANSPARENT;
    }
    return [0, 0, 0];
  }

  function dbgGfxAddrText(src, a) {
    return src === 1 ? hex(a >> 14, 2) + ':' + hex(a & 0x3FFF, 4) : hex(a, 6);
  }
  function dbgGfxSyncInputs() {
    $('dbg-gfx-src').value = String(dbgGfx.src);
    $('dbg-gfx-addr').value = dbgGfxAddrText(dbgGfx.src, dbgGfx.addr || 0);
    $('dbg-gfx-bytes').value = dbgGfx.bytes;
    $('dbg-gfx-lines').value = dbgGfx.lines;
    $('dbg-gfx-bpp').value = dbgGfx.fmt;
  }

  // sprite sheets: [{ label, w, h, px(x, y) -> RGB | null }], laid out in rows
  // sprite sheets: [{ label, w, h, val(x, y) -> colour index | -1 (transparent),
  // px(x, y) -> RGB | null, rows: the bytes of each pixel row }], laid out in rows
  function dbgGfxSheets() {
    const list = [];
    const rowsOf = (data, o, rowBytes, h) => Array.from({ length: h }, (_, y) => data.slice(o + y * rowBytes, o + (y + 1) * rowBytes));
    if (dbgGfx.sheet === 'fx') {
      const t = api.dbg2dfx();
      const tr = dbgFxTransparent();
      for (const m of t.matchAll(/#(\d+)\s+X:\s*(\d+) Y:\s*(\d+)\s+(\d+)x(\d+)\s+cím: ([0-9A-F]{6})/g)) {
        const w = +m[4], h = +m[5], a = parseInt(m[6], 16), stride = (w + 1) >> 1;
        if (!w || !h || w * h > 65536) continue;
        const data = ep.read(a, stride * h, 2);
        const val = (x, y) => { const k = (x & 1) ? data[y * stride + (x >> 1)] >> 4 : data[y * stride + (x >> 1)] & 15; return k === tr ? -1 : k; };
        list.push({ label: '2dfx sprite #' + m[1] + ' (' + w + '×' + h + ', ' + hex(a, 6) + ', X ' + m[2] + ' Y ' + m[3] + ')', w, h,
                    val, px: (x, y) => { const k = val(x, y); return k < 0 ? GFX_TRANSPARENT : dbgFxRgb(k, -1); },
                    rows: rowsOf(data, 0, stride, h), fmt: T('2dfx: 4 bit/pixel, az alsó félbájt a bal pixel') });
      }
      return list;
    }
    const lines = api.dbgCard256Gfx().trim().split('\n');
    if (!lines[0]) return list;
    const spriteBase = +lines[0].split(' ')[1];
    // a 256k++ sprite image (24×21) at offset 'o' of 'data'
    const cardSprite = (label, data, o, full, col, dim) => {
      const val = full ? (x, y) => { const v = data[o + y * 12 + (x >> 1)], k = (x & 1) ? v & 15 : v >> 4; return k === 8 ? -1 : k; }
                       : (x, y) => (data[o + y * 3 + (x >> 3)] >> (7 - (x & 7)) & 1) ? 1 : -1;
      return { label, w: 24, h: 21, dim, val,
               px: (x, y) => { const k = val(x, y); return k < 0 ? GFX_TRANSPARENT : ($('dbg-gfx-gray').checked ? [k * 17, k * 17, k * 17] : cardRgb(full ? k : col)); },
               rows: rowsOf(data, o, full ? 12 : 3, 21),
               fmt: full ? T('256k++ 16 szín: 4 bit/pixel, a felső félbájt a bal pixel, 8 = átlátszó') : T('256k++ 2 szín: 1 bit/pixel, szín ') + col };
    };
    if (dbgGfx.sheet === 'c256') {
      // the 16 sprites with their current phase
      lines.slice(1).forEach((l, i) => {
        const [x, y, en, fg, col, phase, full] = l.split(' ').map(Number);
        const a = spriteBase + phase * (full ? 256 : 64);
        list.push(cardSprite('256k++ sprite #' + i + (en ? T(' (be') : T(' (ki')) + ', X ' + x + ' Y ' + y + T(', fázis ') + phase + (full ? T(', 16 szín') : T(', szín ') + col) + (fg ? T(', előtér') : '') + ', ' + hex(a, 5) + ')',
                             ep.read(a, full ? 252 : 63, 4), 0, !!full, col, !en));
      });
    } else {
      // every phase of the sprite area (16 kB): 2 colours (64 bytes) or 16 colours (256 bytes)
      const full = dbgGfx.sheet === 'c256p16', size = full ? 256 : 64;
      const data = ep.read(spriteBase, 16384, 4);
      for (let ph = 0; ph < 16384 / size; ph++) {
        list.push(cardSprite(T('256k++ sprite-fázis ') + ph + ' (' + hex(spriteBase + ph * size, 5) + ')', data, ph * size, full, 15, false));
      }
    }
    return list;
  }

  // what the graphics view shows, as text: the pixels of the sprites (or a
  // hex dump of the memory area)
  function dbgGfxText() {
    const out = [];
    if (dbgGfx.sheet) {
      for (const s of dbgGfxSheets()) {
        out.push('; ' + s.label, '; ' + s.fmt + T('; képpontok: . = átlátszó, 0-F = színkód'));
        for (let y = 0; y < s.h; y++) {
          let r = '';
          for (let x = 0; x < s.w; x++) { const k = s.val(x, y); r += k < 0 ? '.' : k.toString(16).toUpperCase(); }
          out.push(r);
        }
        out.push(T('; bájtok soronként (hex)'));
        for (const r of s.rows) out.push(r.map((b) => hex(b, 2)).join(' '));
        out.push('');
      }
    } else {
      const { src, addr, bytes, lines } = dbgGfx;
      const data = ep.read(addr, bytes * lines, src);
      out.push('; ' + $('dbg-gfx-info').textContent.replace(/ – .*$/, ''));
      for (let y = 0; y < lines; y++) {
        out.push(dbgGfxAddrText(src, addr + y * bytes) + '  ' + data.slice(y * bytes, (y + 1) * bytes).map((b) => hex(b, 2)).join(' '));
      }
    }
    return out.join('\n') + '\n';
  }
  function dbgDownload(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const dbgGfxName = () => (dbgGfx.sheet ? { fx: '2dfx-sprite', c256: '256k-sprite', c256p2: '256k-sprite-fazisok', c256p16: '256k-sprite-fazisok16' }[dbgGfx.sheet] :
                            'grafika-' + dbgGfxAddrText(dbgGfx.src, dbgGfx.addr || 0).replace(':', '-'));


  function dbgGfxPut(img, w, x, y, rgb, dim) {
    const o = (y * w + x) * 4;
    if (!rgb) rgb = ((x >> 2) + (y >> 2)) & 1 ? [60, 60, 60] : [40, 40, 40];   // transparent
    const k = dim ? 0.4 : 1;
    img.data[o] = rgb[0] * k; img.data[o + 1] = rgb[1] * k; img.data[o + 2] = rgb[2] * k; img.data[o + 3] = 255;
  }

  let dbgGfxCells = null;                // sheet layout for the mouse: [{ x, y, w, h, label }]
  function dbgRenderGfx() {
    if (dbgGfx.addr === null || dbgGfx.sys !== (machine.type === 1 ? 'tvc' : 'ep')) {
      dbgGfx.addr = null;
      dbgGfxScreen();
      if (dbgGfx.addr === null) Object.assign(dbgGfx, { addr: 0, sys: machine.type === 1 ? 'tvc' : 'ep' });
      dbgGfxSyncInputs();
    }
    const cv = $('dbg-gfx-canvas');
    const ctx = cv.getContext('2d');
    const zoom = dbgGfx.zoom;
    if (dbgGfx.sheet) {
      // sprite sheet
      const list = dbgGfxSheets();
      dbgGfxCells = [];
      const maxW = 512, gap = 2;
      let x = 0, y = 0, rowH = 0, W = 0;
      for (const s of list) {
        if (x && x + s.w > maxW) { x = 0; y += rowH + gap; rowH = 0; }
        dbgGfxCells.push({ x, y, w: s.w, h: s.h, label: s.label });
        x += s.w + gap; rowH = Math.max(rowH, s.h); W = Math.max(W, x);
      }
      const H = Math.max(1, y + rowH);
      W = Math.max(1, W);
      cv.width = W; cv.height = H;
      cv.style.width = (W * zoom) + 'px'; cv.style.height = (H * zoom) + 'px';
      const img = ctx.createImageData(W, H);
      for (let i = 0; i < img.data.length; i += 4) { img.data[i] = 20; img.data[i + 1] = 20; img.data[i + 2] = 30; img.data[i + 3] = 255; }
      list.forEach((s, n) => {
        const c = dbgGfxCells[n];
        for (let py = 0; py < s.h; py++) for (let px = 0; px < s.w; px++) dbgGfxPut(img, W, c.x + px, c.y + py, s.px(px, py), s.dim);
      });
      ctx.putImageData(img, 0, 0);
      $('dbg-gfx-info').textContent = list.length ? list.length + T(' kép – az egér alatt a leírása') :
        (dbgGfx.sheet === 'fx' ? T('Nincs bekapcsolt 2dfx sprite (vagy a kártya nincs bekapcsolva).') : T('A TVC256k++ kártya nincs bent.'));
      return;
    }
    dbgGfxCells = null;
    const { src, addr, bytes, lines, fmt } = dbgGfx;
    const ppb = GFX_PPB[fmt], w = bytes * ppb, h = lines;
    cv.width = w;
    cv.height = h;
    cv.style.width = (bytes * 8 * zoom / 2) + 'px';     // a byte is 8 screen pixels wide on both machines
    cv.style.height = (h * zoom) + 'px';
    const img = ctx.createImageData(w, h);
    if (src !== 1 && !api.dbgMemValid(src)) {
      $('dbg-gfx-info').textContent = src === 2 ? T('A 2dfx kártya nincs bekapcsolva.') : T('A TVC256k++ kártya nincs bent.');
      ctx.putImageData(img, 0, 0);
      return;
    }
    const data = ep.read(addr, bytes * lines, src);
    const tr = fmt === '2dfx' ? dbgFxTransparent() : -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < bytes; x++) {
        const v = data[y * bytes + x];
        for (let j = 0; j < ppb; j++) dbgGfxPut(img, w, x * ppb + j, y, dbgGfxPixel(v, j, fmt, tr));
      }
    }
    ctx.putImageData(img, 0, 0);
    $('dbg-gfx-info').textContent = dbgGfxAddrText(src, addr) +
      (src === 1 && dbgSegName(addr >> 14) ? ' (' + dbgSegName(addr >> 14) + ')' : '') + ', ' + bytes + T(' bájt × ') + lines + T(' sor, ') +
      $('dbg-gfx-bpp').selectedOptions[0].text + T(' – az egér alatt a bájt címe');
  }

  // the cell / byte under the mouse
  function dbgGfxAt(e) {
    const cv = $('dbg-gfx-canvas'), r = cv.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * cv.width, py = (e.clientY - r.top) / r.height * cv.height;
    if (dbgGfxCells) return { cell: dbgGfxCells.find((c) => px >= c.x && px < c.x + c.w && py >= c.y && py < c.y + c.h) };
    const x = Math.floor(px / GFX_PPB[dbgGfx.fmt]), y = Math.floor(py);
    return { a: dbgGfx.addr + y * dbgGfx.bytes + x, x, y };
  }

  function setupGfx() {
    const upd = () => {
      dbgGfx.src = +$('dbg-gfx-src').value;
      const t = $('dbg-gfx-addr').value.trim();
      if (dbgGfx.src === 1) {
        const a = dbgParseAddr(t);
        // a CPU address: its physical address with the current paging
        if (a) dbgGfx.addr = a.phys ? a.addr : dbgRegObj().pages[a.addr >> 14 & 3] * 16384 + (a.addr & 0x3FFF);
      } else if (/^[0-9a-f]+$/i.test(t)) dbgGfx.addr = parseInt(t, 16);
      dbgGfx.bytes = Math.max(1, Math.min(256, +$('dbg-gfx-bytes').value || 64));
      dbgGfx.lines = Math.max(1, Math.min(512, +$('dbg-gfx-lines').value || 240));
      dbgGfx.fmt = $('dbg-gfx-bpp').value;
      dbgGfx.zoom = +$('dbg-gfx-zoom').value;
      dbgGfx.sheet = null;
      dbgRenderGfx();
    };
    for (const id of ['dbg-gfx-addr', 'dbg-gfx-bytes', 'dbg-gfx-lines']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') upd(); });
    for (const id of ['dbg-gfx-src', 'dbg-gfx-bpp', 'dbg-gfx-gray']) $(id).onchange = upd;
    $('dbg-gfx-zoom').onchange = () => { dbgGfx.zoom = +$('dbg-gfx-zoom').value; dbgRenderGfx(); };
    $('dbg-gfx-preset').onchange = (e) => {
      const v = e.target.value;
      e.target.value = '';
      if (v === 'screen') {
        dbgGfx.addr = null;
      } else if (v === 'c256bmp') {
        const l = api.dbgCard256Gfx().split('\n')[0].split(' ').map(Number);
        Object.assign(dbgGfx, { src: 4, addr: l.length > 2 ? l[2] : 0x8000, bytes: 128, lines: 240, fmt: 'c16', sheet: null });
        dbgGfxSyncInputs();
      } else if (v) {
        dbgGfx.sheet = v;
      }
      dbgRenderGfx();
    };
    // step through memory: a page
    const step = (d) => {
      dbgGfx.sheet = null;
      dbgGfx.addr = Math.max(0, dbgGfx.addr + d * dbgGfx.bytes * dbgGfx.lines);
      dbgGfxSyncInputs();
      dbgRenderGfx();
    };
    $('dbg-gfx-png').onclick = () => {
      // the picture as shown (each pixel enlarged, without smoothing)
      const cv = $('dbg-gfx-canvas'), w = parseInt(cv.style.width) || cv.width, h = parseInt(cv.style.height) || cv.height;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const x = c.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(cv, 0, 0, w, h);
      c.toBlob((b) => { if (b) dbgDownload(dbgGfxName() + '.png', b); });
    };
    $('dbg-gfx-txt').onclick = () => dbgDownload(dbgGfxName() + '.txt', new Blob([dbgGfxText()], { type: 'text/plain;charset=utf-8' }));
    $('dbg-gfx-prev').onclick = () => step(-1);
    $('dbg-gfx-next').onclick = () => step(1);
    $('dbg-gfx-canvas').onmousemove = (e) => {
      const at = dbgGfxAt(e);
      e.target.title = at.cell ? at.cell.label : (at.a !== undefined ? dbgGfxAddrText(dbgGfx.src, at.a) + T('  (sor ') + at.y + T(', bájt ') + at.x + ')' : '');
    };
    $('dbg-gfx-canvas').onclick = (e) => {
      // the clicked byte in the memory view
      const at = dbgGfxAt(e);
      if (at.a === undefined) return;
      const src = dbgGfx.src;
      dbgMemSrc = src; $('dbg-mem-src').value = String(src); dbgMemAddr = at.a & ~15;
      $('dbg-mem-addr').value = src === 1 ? hex(at.a >> 14, 2) + ':' + hex(at.a & 0x3FF0, 4) : hex(at.a & ~15, 6);
      dbgRenderMem();
    };
  }

  // --- TVC BASIC program listing ---
  // a CPU address in the BASIC RAM (U0..U3), whatever the current paging is
  function dbgTvcRam(a, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const ca = (a + i) & 0xFFFF;
      out.push(dbgPeekPhys((0xF8 + (ca >> 14)) * 16384 + (ca & 0x3FFF)));
    }
    return out;
  }
  function dbgPeekPhys(pa) {
    return M.HEAPU8[api.dbgMem(pa, 1, 1)];
  }
  // the keyword table of the SYS ROM, found by the code of its lister
  // (CPL / LD HL,table / BIT 7,(HL) / INC HL / JR Z,-5)
  let dbgBasicKw = null;
  function dbgTvcKeywords() {
    if (dbgBasicKw && dbgBasicKw.id === machine.id) return dbgBasicKw.words;
    const rom = ep.read(0, 16384, 1);
    let table = -1;
    for (let i = 0; i < rom.length - 9 && table < 0; i++) {
      if (rom[i] === 0x2F && rom[i + 1] === 0x21 && rom[i + 4] === 0xCB && rom[i + 5] === 0x7E &&
          rom[i + 6] === 0x23 && rom[i + 7] === 0x28 && rom[i + 8] === 0xFB) table = (rom[i + 2] | rom[i + 3] << 8) - 0xC000;
    }
    const words = [];
    if (table >= 0 && table < 16384) {
      // as the ROM does it: token t is the (~t)th entry after the first end mark
      let p = table;
      for (let n = 1; n <= 127; n++) {
        while (p < 16383 && !(rom[p++] & 0x80)) { }
        let w = '', k = p;
        while (k < 16384) {
          const c = rom[k++];
          w += String.fromCharCode(c & 0x7F);
          if (c & 0x80) break;
        }
        words[n] = w;
      }
    }
    dbgBasicKw = { id: machine.id, words };
    return words;
  }
  const TVC_HU = { 0x80: 'Á', 0x81: 'É', 0x82: 'Í', 0x83: 'Ó', 0x84: 'Ö', 0x85: 'Ő', 0x86: 'Ú', 0x87: 'Ü', 0x88: 'Ű',
                   0x90: 'á', 0x91: 'é', 0x92: 'í', 0x93: 'ó', 0x94: 'ö', 0x95: 'ő', 0x96: 'ú', 0x97: 'ü', 0x98: 'ű' };
  // the program as text lines: [{ addr, num, text }]
  function dbgTvcBasic(maxLines) {
    const kw = dbgTvcKeywords();
    const lines = [];
    let a = dbgTvcRam(0x1722, 2), p = a[0] | a[1] << 8;
    while (lines.length < maxLines) {
      const [len, lo, hi] = dbgTvcRam(p, 3);
      if (!len) break;
      const b = dbgTvcRam(p + 3, len - 3);
      let t = '';
      for (const c of b) {
        if (c === 0xFF) break;
        if (c >= 0x80) t += kw[(~c) & 0xFF] !== undefined ? kw[(~c) & 0xFF] : '{' + hex(c, 2) + '}';
        else if (c < 0x20) t += TVC_HU[c + 0x80] || '{' + hex(c + 0x80, 2) + '}';
        else t += String.fromCharCode(c);
      }
      lines.push({ addr: p, num: lo | hi << 8, text: t });
      p = (p + len) & 0xFFFF;
    }
    return lines;
  }
  function dbgRenderBasic() {
    const box = $('dbg-basic');
    const lines = dbgTvcBasic(3000);
    if (!dbgTvcKeywords().length) {
      box.textContent = T('A BASIC kulcsszótábla nem található ebben a ROM-ban.');
      return;
    }
    const cur = dbgTvcRam(0x170C, 2), curAddr = cur[0] | cur[1] << 8;
    const running = (dbgTvcRam(0x1700, 1)[0] & 4) !== 0;
    box.textContent = '';
    const save = document.createElement('button');
    save.textContent = T('Mentés szövegként');
    save.title = T('A program listája .txt fájlba (UTF-8)');
    save.onclick = () => dbgDownload('tvc-basic.txt', new Blob([lines.map((l) => l.num + ' ' + l.text).join('\r\n') + '\r\n'], { type: 'text/plain;charset=utf-8' }));
    box.append(save);
    const head = document.createElement('div');
    head.className = 'small';
    head.textContent = lines.length + T(' sor') + (running ? T(', fut – az aktuális sor kiemelve') : '') +
      T(' (kattintás: a sor címe a memórianézetben)');
    box.append(head);
    for (const l of lines) {
      const d = document.createElement('div');
      d.textContent = String(l.num).padStart(5) + ' ' + l.text;
      d.title = T('Cím: ') + hex(l.addr, 4);
      if (running && l.addr === curAddr) d.className = 'pc';
      d.onclick = () => { dbgMemSrc = 0; $('dbg-mem-src').value = '0'; dbgMemAddr = l.addr; $('dbg-mem-addr').value = hex(l.addr, 4); dbgRenderMem(); };
      box.append(d);
    }
  }

  function dbgRenderLpt() {
    const io = api.dbgIoRegs();
    const m = /Nick\s+80:\s*([0-9A-F]{2}) ([0-9A-F]{2}) ([0-9A-F]{2}) ([0-9A-F]{2})/.exec(io);
    const cur = /Nick\s+LPB:\s*([0-9A-F]{4})/.exec(io);
    if (!m) { $('dbg-lpt').textContent = T('Csak Enterprise-on.'); return; }
    const p82 = parseInt(m[3], 16), p83 = parseInt(m[4], 16);
    const base = (p82 << 4) | ((p83 & 0x0F) << 12);
    const curLpb = cur ? parseInt(cur[1], 16) & 0xFFF0 : -1;
    let html = '<div>Border: ' + m[2] + '  LPT: ' + hex(base, 4) + '  (83h: ' + m[4] + ')</div>' +
      T('<table><tr><th>#</th><th>cím</th><th>sor</th><th>mód</th><th>szín</th><th>VRES</th><th>IRQ</th>') +
      T('<th>margó</th><th>LD1</th><th>LD2</th><th>paletta</th></tr>');
    let a = base, lines = 0;
    for (let n = 0; n < 64; n++) {
      const p = api.dbgMem(0x3F0000 + a, 16, 1);
      const b = M.HEAPU8.slice(p, p + 16);
      const nl = 256 - b[0] || 256;
      const mode = (b[1] >> 1) & 7;
      html += '<tr' + (a === curLpb ? ' class="cur"' : '') + '><td>' + n + '</td><td>' + hex(a, 4) + '</td><td>' + nl +
        '</td><td>' + NICK_MODES[mode] + '</td><td>' + NICK_COLS[(b[1] >> 5) & 3] + '</td><td>' + ((b[1] & 16) ? T('igen') : '') +
        '</td><td>' + ((b[1] & 128) ? T('igen') : '') + '</td><td>' + hex(b[2] & 63, 2) + '-' + hex(b[3] & 63, 2) +
        '</td><td>' + hex(b[4] | b[5] << 8, 4) + '</td><td>' + hex(b[6] | b[7] << 8, 4) + '</td><td>' +
        [...b.slice(8, 16)].map((c) => '<i title="' + hex(c, 2) + '" style="background:' + epColour(c) + '"></i>').join('') + '</td></tr>';
      lines += nl;
      if (b[1] & 1) break;                  // reload: the end of the LPT
      a = (a + 16) & 0xFFFF;
    }
    html += T('</table><div>Összesen ') + lines + T(' sor</div>');
    $('dbg-lpt').innerHTML = html;
  }

  // --- monitor (the commands of ep128emu's monitor) ---
  let monNextD = -1, monNextM = -1;
  const monHist = [];
  let monHistPos = 0;
  function monPrint(t) {
    if (monCapture) monCapture.push(t);
    const out = $('dbg-mon-out');
    out.textContent += t + '\n';
    if (out.textContent.length > 60000) out.textContent = out.textContent.slice(-50000);
    out.scrollTop = out.scrollHeight;
  }
  function monAddr(t, what) {
    const a = dbgParseAddr(t);
    if (!a) throw new Error(T('hibás ') + (what || T('cím')) + ': ' + t);
    return a;
  }
  function monBytes(args) {
    const out = [];
    for (const t of args) {
      const m = /^"(.*)"$/.exec(t);
      if (m) { for (const ch of m[1]) out.push(ch.charCodeAt(0) & 0xFF); continue; }
      const v = parseInt(t.replace(/^(0x|\$|#)/i, ''), 16);
      if (isNaN(v) || v > 255) throw new Error(T('hibás bájt: ') + t);
      out.push(v);
    }
    return out;
  }
  function monTokens(line) {
    return (line.match(/"[^"]*"|[^\s,]+/g) || []);
  }
  // read / write by address object (CPU or physical)
  const monRead = (a, i) => dbgPeek(a.addr + i, a.phys ? 1 : 0);
  const monWrite = (a, i, v) => api.dbgPoke(a.addr + i, v, a.phys ? 1 : 0);
  function monFmt(a, i) {
    const x = a.addr + i;
    return a.phys ? hex(x >> 14, 2) + ':' + hex(x & 0x3FFF, 4) : hex(x & 0xFFFF, 4);
  }

  const MON_HELP = [
    T('.  A <cím> <utasítás>   assembler (pl. A 4000 LD A,5); utána a következő cím jön'),
    T('D [kezdet [vég]] ["fájl"]  disassembly (fájlba is; FF:0000: szegmens lapozástól függetlenül)'),
    T('M [kezdet [vég]] ["fájl"]  memória dump (fájlba is)'),
    T('> <cím> <bájtok…>       memória írása (hex vagy "szöveg")'),
    T('F <kezdet> <vég> <minta…>  feltöltés mintával'),
    T('C <kezdet> <vég> <cél>  összehasonlítás'),
    T('H <kezdet> <vég> <minta…>  keresés (hex vagy "szöveg")'),
    T('SR <kezdet> <vég> <minta…> , <csere…>  keresés és csere'),
    T('T <kezdet> <vég> <cél>  másolás'),
    T('R                       regiszterek'),
    T('; <pc> [af [bc [de [hl [sp [ix [iy]]]]]]]   regiszterek beállítása'),
    ';; <af\'> [bc\' [de\' [hl\' [im [i [r]]]]]]',
    T('G [cím]                 folytatás (cím: onnan)'),
    T('X / Z / Y               folytatás / lépés / átlépés'),
    T('IO                      I/O regiszterek'),
    T('O <port> <érték>        port írása'),
    T('L <cím>                 fájl betöltése a címre (fájlválasztó)'),
    T('S <kezdet> <vég> [név]  memória mentése fájlba (letöltés)'),
    T('V <cím>                 összehasonlítás egy fájllal (fájlválasztó)'),
    T('I                       beállítások, állapot'),
    T('CLS                     a kimenet törlése'),
    T('Címek: hex (C000), szegmens:offset (FC:0000), címke, címke+10')
  ];

  function monExec(line) {
    line = line.trim();
    if (!line) return;
    monPrint('> ' + line);
    let m;
    if ((m = /^(;;|;|>|\.)(.*)$/.exec(line))) line = m[1] + ' ' + m[2];
    const tok = monTokens(line);
    const cmd = tok[0].toUpperCase();
    const args = tok.slice(1);
    const stopped = () => { if (!dbgStopped) throw new Error(T('előbb állítsd meg a gépet')); };
    switch (cmd) {
      case '?': case 'HELP': MON_HELP.forEach(monPrint); break;
      case 'CLS': $('dbg-mon-out').textContent = ''; break;
      case 'A': case '.': {
        if (!args.length) throw new Error(T('A <cím> <utasítás>'));
        const a = monAddr(args[0]);
        if (a.phys) throw new Error(T('az assembler CPU címet vár'));
        if (args.length < 2) { $('dbg-mon-in').value = 'A ' + hex(a.addr, 4) + ' '; return; }
        // symbols in the operands -> hex
        const src = line.replace(/^\S+\s+\S+\s*/, '').replace(/[A-Za-z_.@?][\w.@?$]*/g, (w) => {
          const v = dbgSymAddr.get(w.toUpperCase());
          return v === undefined ? w : hex(v, 4);
        });
        const next = api.dbgAssemble('A ' + hex(a.addr, 4) + ' ' + src.toUpperCase());
        if (next < 0) throw new Error(lastError() || T('szintaxis hiba'));
        monPrint(dbgDisLine(a.addr));
        $('dbg-mon-in').value = 'A ' + hex(next, 4) + ' ';
        dbgRefresh();
        return 'keep';
      }
      case 'D': {
        const file = args.length && /^".*"$/.test(args[args.length - 1]) ? args.pop().slice(1, -1) : null;
        const lines = [];
        const print = file ? (t) => lines.push(t) : monPrint;
        const regs = dbgRegs();
        const a0 = args.length ? monAddr(args[0]) : null;
        if (a0 && a0.phys) {
          // seg:offset: that segment whatever the paging (D FF:0000 FF:3FFF)
          const seg = a0.addr >> 14, e = args.length > 1 ? monAddr(args[1]) : null;
          if (e && (!e.phys || (e.addr >> 14) !== seg)) throw new Error(T('a vége is szegmens:eltolás legyen, ugyanabban a szegmensben'));
          dbgDisasmRange({ seg, off: a0.addr & 0x3FFF }, { off: e ? e.addr & 0x3FFF : 0x3FFF }, null, e ? 100000 : 20).forEach((t) => print(t));
          if (file) {
            download(new TextEncoder().encode(lines.join('\n') + '\n'), file);
            monPrint(lines.length + T(' sor: ') + file);
          }
          break;
        }
        let a = a0 ? a0.addr : (monNextD >= 0 ? monNextD : regs[0]);
        const end = args.length > 1 ? monAddr(args[1]).addr : -1;
        let n = end >= 0 ? 4096 : 20;
        while (n-- > 0) {
          const l = dbgDisasm(a, 1)[0];
          const lbl = dbgLabel(a);
          if (lbl) print(lbl + ':');
          print(dbgNoted(l.text, regs, false));
          const nx = dbgDisasm(a, 2)[1].addr;
          if (end >= 0 && (a >= end || nx > end || nx < a)) { a = nx; break; }
          a = nx;
        }
        monNextD = a;
        if (file) {
          download(new TextEncoder().encode(lines.join('\n') + '\n'), file || 'disasm.txt');
          monPrint(lines.length + T(' sor: ') + file);
        }
        break;
      }
      case 'M': {
        const file = args.length && /^".*"$/.test(args[args.length - 1]) ? args.pop().slice(1, -1) : null;
        const lines = [];
        const print = file ? (t) => lines.push(t) : monPrint;
        let a = args.length ? monAddr(args[0]) : { addr: monNextM >= 0 ? monNextM : 0, phys: false };
        let len = args.length > 1 ? monAddr(args[1]).addr - a.addr + 1 : 128;
        if (len <= 0 || len > 65536) throw new Error(T('hibás tartomány'));
        for (let i = 0; i < len; i += 16) {
          let s = monFmt(a, i) + ' ', asc = '';
          for (let j = 0; j < 16 && i + j < len; j++) {
            const v = monRead(a, i + j);
            s += ' ' + hex(v, 2);
            asc += (v >= 32 && v < 127) ? String.fromCharCode(v) : '.';
          }
          print(s.padEnd(a.phys ? 56 : 54) + '  ' + asc);
        }
        monNextM = a.addr + len;
        if (file) {
          download(new TextEncoder().encode(lines.join('\n') + '\n'), file);
          monPrint(lines.length + T(' sor: ') + file);
        }
        break;
      }
      case '>': {
        const a = monAddr(args[0]);
        monBytes(args.slice(1)).forEach((v, i) => monWrite(a, i, v));
        dbgRefresh();
        break;
      }
      case 'F': {
        const a = monAddr(args[0]), e = monAddr(args[1]).addr, pat = monBytes(args.slice(2));
        if (!pat.length) throw new Error(T('nincs minta'));
        for (let i = 0; a.addr + i <= e; i++) monWrite(a, i, pat[i % pat.length]);
        dbgRefresh();
        break;
      }
      case 'T': {
        const a = monAddr(args[0]), e = monAddr(args[1]).addr, d = monAddr(args[2]);
        const buf = [];
        for (let i = 0; a.addr + i <= e; i++) buf.push(monRead(a, i));
        buf.forEach((v, i) => monWrite(d, i, v));
        monPrint(buf.length + T(' bájt másolva'));
        dbgRefresh();
        break;
      }
      case 'C': {
        const a = monAddr(args[0]), e = monAddr(args[1]).addr, d = monAddr(args[2]);
        let n = 0;
        for (let i = 0; a.addr + i <= e; i++) {
          const x = monRead(a, i), y = monRead(d, i);
          if (x !== y && n++ < 200) monPrint(monFmt(a, i) + ' ' + hex(x, 2) + '  ' + monFmt(d, i) + ' ' + hex(y, 2));
        }
        monPrint(n ? n + T(' eltérés') : T('egyezik'));
        break;
      }
      case 'H': case 'SR': {
        // SR: the replacement follows a comma
        const parts = line.split(',');
        const lt = monTokens(parts[0]).slice(1);
        if (lt.length < 3) throw new Error(cmd + T(' <kezdet> <vég> <minta…>') + (cmd === 'SR' ? T(' , <csere…>') : ''));
        const a = monAddr(lt[0]), e = monAddr(lt[1]).addr;
        const pat = monBytes(lt.slice(2));
        const rep = cmd === 'SR' ? monBytes(monTokens(parts.slice(1).join(','))) : null;
        if (cmd === 'SR' && !rep.length) throw new Error(T('SR <kezdet> <vég> <minta…> , <csere…>'));
        let n = 0;
        for (let i = 0; a.addr + i + pat.length - 1 <= e; i++) {
          if (pat.every((v, k) => monRead(a, i + k) === v)) {
            n++;
            if (n <= 200) monPrint(monFmt(a, i) + (dbgLabel(a.addr + i) && !a.phys ? '  ' + dbgLabel(a.addr + i) : ''));
            if (rep) rep.forEach((v, k) => monWrite(a, i + k, v));
          }
        }
        monPrint(n + (rep ? T(' csere') : T(' találat')));
        if (rep) dbgRefresh();
        break;
      }
      case 'R': {
        const r = dbgRegObj();
        monPrint('  PC   AF   BC   DE   HL   SP   IX   IY');
        monPrint('; ' + [r.PC, r.AF, r.BC, r.DE, r.HL, r.SP, r.IX, r.IY].map((v) => hex(v, 4)).join(' '));
        monPrint("       AF'  BC'  DE'  HL'  IM   I    R");
        monPrint(';; ' + [r.AF_, r.BC_, r.DE_, r.HL_].map((v) => hex(v, 4)).join(' ') + '  ' + hex(r.IM, 2) + '   ' + hex(r.I, 2) + '   ' + hex(r.R, 2));
        break;
      }
      case ';': case ';;': {
        stopped();
        const order = cmd === ';' ? [0, 1, 2, 3, 4, 7, 5, 6] : [8, 9, 10, 11, 14, 12, 13];
        args.forEach((t, i) => {
          if (i >= order.length) return;
          const v = parseInt(t, 16);
          if (isNaN(v)) throw new Error(T('hibás érték: ') + t);
          api.dbgSetReg(order[i], v);
        });
        dbgRefresh();
        break;
      }
      case 'G': {
        stopped();
        if (args.length) api.dbgSetReg(0, monAddr(args[0]).addr);
        dbgResume(() => api.dbgContinue());
        break;
      }
      case 'X': stopped(); dbgResume(() => api.dbgContinue()); break;
      case 'Z': stopped(); dbgResume(() => api.dbgStep()); break;
      case 'Y': stopped(); dbgStepOver(); break;
      case 'IO': api.dbgIoRegs().split('\n').forEach(monPrint); break;
      case 'O': {
        const p = parseInt(args[0], 16), v = parseInt(args[1], 16);
        if (isNaN(p) || isNaN(v)) throw new Error(T('O <port> <érték>'));
        api.dbgOut(p, v);
        break;
      }
      case 'L': case 'V': {
        const a = monAddr(args[0]);
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.onchange = async () => {
          const f = inp.files[0];
          if (!f) return;
          const b = new Uint8Array(await f.arrayBuffer());
          if (cmd === 'L') {
            b.forEach((v, i) => monWrite(a, i, v));
            monPrint(f.name + ': ' + b.length + T(' bájt betöltve ') + monFmt(a, 0) + '-' + monFmt(a, b.length - 1));
            dbgRefresh();
          } else {
            let n = 0;
            b.forEach((v, i) => { const x = monRead(a, i); if (x !== v && n++ < 200) monPrint(monFmt(a, i) + ' ' + hex(x, 2) + T('  fájl: ') + hex(v, 2)); });
            monPrint(n ? n + T(' eltérés') : T('egyezik (') + b.length + T(' bájt)'));
          }
        };
        inp.click();
        break;
      }
      case 'S': {
        const a = monAddr(args[0]), e = monAddr(args[1]).addr;
        const name = (args[2] || '').replace(/"/g, '') || ('mem-' + monFmt(a, 0).replace(':', '') + '.bin');
        const buf = new Uint8Array(Math.max(0, e - a.addr + 1));
        for (let i = 0; i < buf.length; i++) buf[i] = monRead(a, i);
        download(buf, name);
        monPrint(buf.length + T(' bájt: ') + name);
        break;
      }
      case 'I': {
        monPrint(T('Gép: ') + machine.name + (dbgStopped ? T(' (megállítva)') : T(' (fut)')));
        monPrint(T('Címkék: ') + dbgSymAddr.size + T('  Töréspontok: ') + dbgBps.length);
        monPrint(T('Előzmények: ') + (dbgHistOn ? T('be') : T('ki')) + '  Profiler: ' + (dbgProfOn ? T('be') : T('ki')) + T('  I/O napló: ') + (dbgIoLogOn ? T('be') : T('ki')));
        break;
      }
      default: throw new Error(T('ismeretlen parancs: ') + tok[0] + T(' (? = súgó)'));
    }
  }

  // --- script API ---
  function dbgScriptLog(t) {
    const out = $('dbg-script-out');
    out.textContent += t + '\n';
    if (out.textContent.length > 40000) out.textContent = out.textContent.slice(-30000);
  }
  // --- the screen's text, for programs and AIs (ep.screenText) ---
  function memRead(addr, n, src) {
    const out = new Uint8Array(n);
    for (let o = 0; o < n; o += 4096) {
      const k = Math.min(4096, n - o), p = api.dbgMem(src ? addr + o : (addr + o) & 0xFFFF, k, src || 0);
      out.set(M.HEAPU8.subarray(p, p + k), o);
    }
    return out;
  }
  // Enterprise: the character rows of the NICK's line parameter table (the
  // IS-BASIC / EXOS text screen is a CH64/CH128/CH256 entry per row)
  function epScreenLines() {
    const m = /Nick\s+80:\s*([0-9A-F]{2}) ([0-9A-F]{2}) ([0-9A-F]{2}) ([0-9A-F]{2})/.exec(api.dbgIoRegs());
    if (!m) return [];
    let a = (parseInt(m[3], 16) << 4) | ((parseInt(m[4], 16) & 0x0F) << 12);
    const lines = [];
    for (let n = 0; n < 256; n++) {
      const b = memRead(0x3F0000 + a, 16, 1);
      const mode = (b[1] >> 1) & 7, lm = b[2] & 63, rm = b[3] & 63;
      if (mode >= 3 && mode <= 5 && rm > lm) {
        const mask = [0xFF, 0x7F, 0x3F][mode - 3];
        const codes = memRead(0x3F0000 + (b[4] | b[5] << 8), rm - lm, 1);
        lines.push(Array.from(codes, (c) => {
          c &= mask;
          return c >= 32 && c < 127 ? String.fromCharCode(c) : ' ';   // the cursor, graphics
        }).join('').replace(/\s+$/, ''));
      }
      if (b[1] & 1) break;              // the last entry
      a = (a + 16) & 0xFFFF;
    }
    return lines;
  }
  // TVC: it has no text mode, BASIC draws the characters into the picture;
  // they are read back with the font of the system ROM, found by its 'V' and
  // 'W': BASIC 1.x has 10 bytes per character, 2.x 9 (the cell's first line
  // is then empty); characters are 8 x 10 pixels in all three graphics modes
  let tvcFont = null;                   // { id, map: 10-line glyph -> character }
  function tvcFontMap() {
    if (tvcFont && tvcFont.id === machine.id) return tvcFont.map;
    const V = [0x63, 0x63, 0x63, 0x63, 0x36, 0x1C, 0x08], W = [0x63, 0x63, 0x63, 0x6B, 0x6B, 0x3E, 0x14];
    const at = (rom, i, pat) => pat.every((x, k) => rom[i + k] === x);
    let map = null;
    for (let seg = 0; seg < 4 && !map; seg++) {
      const rom = memRead(seg * 16384, 16384, 1);
      for (let i = 0; i + 20 <= rom.length && !map; i++) {
        if (!at(rom, i, V)) continue;
        // 10-byte entries: the glyph starts in their second byte
        const stride = at(rom, i + 10, W) ? 10 : at(rom, i + 9, W) ? 9 : 0;
        if (!stride) continue;
        const base = i - (stride === 10 ? 1 : 0) - 0x56 * stride;
        if (base + 0x20 * stride < 0) continue;
        map = new Map();
        const add = (r, e, ch) => {
          if (e < 0 || e + stride > r.length) return;
          const g = Array.from(r.slice(e, e + stride));
          const key = (stride === 9 ? [0, ...g] : g).join(',');
          if (!map.has(key)) map.set(key, ch);
        };
        for (let c = 0x20; c < 0x7F; c++) add(rom, base + c * stride, String.fromCharCode(c));
        // the Hungarian letters (á é í ó ö ő ú ü ű = 90h-98h, Á...Ű =
        // 80h-88h) are in a table of their own (BASIC 1.2: in another ROM
        // segment): found by á and é, whose lower part is that of a and e
        const k = stride === 10 ? 3 : 2;
        const ga = rom.slice(base + 0x61 * stride + k, base + 0x62 * stride);
        const ge = rom.slice(base + 0x65 * stride + k, base + 0x66 * stride);
        const same = (r, e, g) => g.every((x, n) => r[e + k + n] === x);
        let found = false;
        for (let sg = 0; sg < 4 && !found; sg++) {
          const r = sg === seg ? rom : memRead(sg * 16384, 16384, 1);
          for (let j = 0; j + 2 * stride <= r.length && !found; j++) {
            if ((sg === seg && j === base + 0x61 * stride) || !same(r, j, ga) || !same(r, j + stride, ge)) continue;
            Array.from('áéíóöőúüű').forEach((ch, i) => {
              add(r, j + i * stride, ch);
              add(r, j + (i - 16) * stride, ch.toUpperCase());
            });
            found = true;
          }
        }
      }
    }
    tvcFont = { id: machine.id, map };
    return map;
  }
  function tvcScreenLines() {
    const font = tvcFontMap();
    if (!font) return [];
    const io = api.dbgIoRegs();
    const mode = +((/Mode:\s*(\d)/.exec(io) || [0, 1])[1]) & 3;
    const vram = parseInt((/VRAM:\s*([0-9A-F]{2})/.exec(io) || [0, '00'])[1], 16);
    const v = memRead((0xFC + (vram >> 4 & 3)) * 16384, 64 * 240, 1);
    const ppb = [8, 4, 2, 2][mode], width = 64 * ppb;
    const px = (line, x) => {
      const b = v[line * 64 + ((x / ppb) | 0)], j = x % ppb;
      if (ppb === 8) return b >> (7 - j) & 1;
      if (ppb === 4) return (b >> (7 - j) & 1) | (b >> (3 - j) & 1) << 1;
      return (j ? b : b >> 1) & 0x55;   // pixel 0: bits 7 5 3 1, pixel 1: bits 6 4 2 0
    };
    // the paper: the commonest colour of the picture
    const count = new Map();
    for (let l = 0; l < 240; l += 3) for (let x = 0; x < width; x += 3) { const c = px(l, x); count.set(c, (count.get(c) || 0) + 1); }
    const paper = [...count].sort((p, q) => q[1] - p[1])[0][0];
    const lines = [];
    for (let row = 0; row < 24; row++) {
      let t = '';
      for (let col = 0; col < width / 8; col++) {
        const g = [], inv = [];
        for (let k = 0; k < 10; k++) {
          let byte = 0;
          for (let i = 0; i < 8; i++) if (px(row * 10 + k, col * 8 + i) !== paper) byte |= 0x80 >> i;
          g.push(byte);
          inv.push(byte ^ 0xFF);
        }
        // a filled rectangle (equal rows of adjacent pixels): the cursor
        const rows = g.filter((x) => x), r0 = rows[0];
        const block = rows.length >= 4 && rows.every((x) => x === r0) && ((r0 + (r0 & -r0)) & r0) === 0;
        t += font.get(g.join(',')) || font.get(inv.join(',')) || (block ? ' ' : '?');
      }
      lines.push(t.replace(/\s+$/, ''));
    }
    return lines;
  }
  function screenLines() {
    if (!ready || !machine) return [];
    const lines = machine.type === 1 ? tvcScreenLines() : epScreenLines();
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    return lines;
  }
  // BASIC waits for a command: the last line with text is "ok" (EP and TVC)
  // (the clock line of the ZT ROM, e.g. "14:51:21  26 11 19", which comes
  // last in the line table, does not count)
  // BASIC's "ok" in the last line of the screen
  function screenPrompt() {
    const t = screenLines().filter((l) => l.trim() && !/^\s*\d\d:\d\d:\d\d\s+\d\d \d\d \d\d\s*$/.test(l));
    return t.length > 0 && /^ok$/i.test(t[t.length - 1].trim());
  }
  function atPrompt() {
    return !autoTask && screenPrompt();
  }
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
  // the page has started (the module is loaded and a machine is chosen)
  const pageStarted = async () => { while (!api || !machine) await sleepMs(50); };
  // the TVC cards by name for ep.machine(id, {slots})
  const EP_CARD_IDS = { empty: SLOT_EMPTY, vtdos: SLOT_VTDOS, upm: SLOT_UPM, file: SLOT_FILEIO,
                        gamecard: 3, soundcard: 4, card256: SLOT_CARD256, nanosd: SLOT_NANOSD,
                        '2dfx': SLOT_2DFX };
  let monCapture = null;                // ep.monitor(): the output of a command

  // --- deterministic keys for programs: pressed / released at once (not
  // through the key queue of the PC keyboard), held across debugger stops.
  // Names: KeyboardEvent.code ('KeyA', 'Space', 'Enter', 'End' = STOP...)
  // and the joysticks: 'Joy1Up', 'Joy1Down', 'Joy1Left', 'Joy1Right',
  // 'Joy1Fire' (Joy2; TVC: Joy3, Joy4 = the GameCard's joysticks).
  const AI_JOY_BITS = { right: 0, left: 1, down: 2, up: 3, fire: 4 };
  const aiHeld = new Set();             // ep.keyDown()
  let aiFrame = new Set();              // ep.input() / runFrames perFrame
  let aiPresses = [];                   // ep.press(): { name, at, resolve }
  let aiInputNext = null;               // ep.input(): for the next runFrames
  let aiApplied = new Map();            // matrix code -> 1 (set on the machine)
  let aiGcApplied = [0, 0];             // GameCard joysticks (bits as above)
  // a key name -> { codes: [matrix codes] } or { gc: 0 / 1, bit }
  function aiKey(name) {
    const n = String(name);
    let m = /^joy([1-4])(up|down|left|right|fire)$/i.exec(n);
    if (m) {
      const t = Number(m[1]), bit = AI_JOY_BITS[m[2].toLowerCase()];
      if (t <= 2) return { codes: [(t === 1 ? 0x70 : 0x78) + bit] };
      if (machine && machine.type === 1) return { gc: t - 3, bit };
      throw new Error('no joystick ' + t + ' on the Enterprise: ' + n);
    }
    if (machine && machine.type === 1 && TVC_STOP_KEYS.has(n)) return { codes: TVC_STOP.slice() };
    const c = mapKey({ code: n });
    if (c !== undefined) return { codes: [c] };
    // a character: its key on this machine's keyboard (with SHIFT if needed),
    // e.g. 'a', 'A', '?', the Hungarian letters of the TVC ('á', 'Ő')
    const ch = Array.from(n).length === 1 ? charMap()[n] : undefined;
    if (ch && n !== '\n') return { codes: ch[1] ? [ch[0], KEY_SHIFT] : [ch[0]] };
    throw new Error('no such key on this machine: ' + n + ' (a KeyboardEvent.code such as KeyA, Space, Enter, or Joy1Fire, or a character that has a key, such as a, A, á)');
  }
  // a key state: a name, an array of names, or { keys: [...], joy1: ['up', 'fire'], ... }
  function aiKeyNames(st) {
    if (st === undefined || st === null || st === false) return [];
    if (typeof st === 'string') return st ? [st] : [];
    if (Array.isArray(st)) return st.map(String);
    const out = [];
    if (st.keys) out.push(...aiKeyNames(st.keys));
    for (let t = 1; t <= 4; t++) {
      const j = st['joy' + t];
      if (j) for (const d of (Array.isArray(j) ? j : [j])) out.push('Joy' + t + String(d)[0].toUpperCase() + String(d).slice(1).toLowerCase());
    }
    return out;
  }
  // sets the machine's keys to what is held now
  function aiApply() {
    if (!api || !machine) return;
    const want = new Map(), gc = [0, 0];
    const names = new Set([...aiHeld, ...aiFrame, ...aiPresses.map((p) => p.name)]);
    for (const n of names) {
      const k = aiKey(n);
      if (k.codes) for (const c of k.codes) want.set(c, 1);
      else gc[k.gc] |= 1 << k.bit;
    }
    for (const c of aiApplied.keys()) if (!want.has(c) && !pressedKeys.has(c)) api.setKey(c, 0);
    for (const c of want.keys()) {
      if (!aiApplied.has(c)) {
        api.setKey(c, 1);
        if (!MODIFIER_KEYS.has(c)) keyedSinceReset = true;
      }
    }
    aiApplied = want;
    if (api.setTvcExtJoy && (gc[0] !== aiGcApplied[0] || gc[1] !== aiGcApplied[1])) {
      for (let t = 0; t < 2; t++) {
        // GameCard: active low, bits up, down, left, right, fire
        let b = 0xFF;
        if (gc[t] & 8) b &= ~1;
        if (gc[t] & 4) b &= ~2;
        if (gc[t] & 2) b &= ~4;
        if (gc[t] & 1) b &= ~8;
        if (gc[t] & 16) b &= ~16;
        api.setTvcExtJoy(t, b);
      }
      aiGcApplied = gc;
    }
  }
  function aiSetFrameKeys(st) {
    const names = aiKeyNames(st);
    for (const n of names) aiKey(n);    // throws for an unknown key
    aiFrame = new Set(names);
    aiApply();
  }
  // after each frame: releases the keys of ep.press() whose time is up
  function aiKeysTick() {
    if (!aiPresses.length) return;
    const done = aiPresses.filter((p) => emulatedUs >= p.at);
    if (!done.length) return;
    aiPresses = aiPresses.filter((p) => emulatedUs < p.at);
    aiApply();
    for (const p of done) p.resolve();
  }
  // releases every key held by the program (forget = the machine was replaced)
  function aiKeysReset(forget) {
    const presses = aiPresses;
    aiHeld.clear();
    aiFrame = new Set();
    aiPresses = [];
    aiInputNext = null;
    if (forget) { aiApplied = new Map(); aiGcApplied = [0, 0]; }
    else aiApply();
    for (const p of presses) p.resolve();
  }

  // --- manual mode (ep.manual): the machine runs only when a program runs it
  let manualMode = false;
  let epPump = 0;                       // async ep calls waiting for the machine
  // something waits for emulated time (runs in manual mode too)
  const epPending = () => !!(autoTask || dbgWaits.length || aiPresses.length || epPump > 0);
  async function epPumped(fn) {
    epPump++;
    try { return await fn(); } finally { epPump--; }
  }
  function setManual(on) {
    manualMode = !!on;
    const ind = $('ai-ind');
    if (ind && ind.hidden !== !manualMode) ind.hidden = !manualMode;
    return manualMode;
  }

  // an address for the API: a number, or text: hex ('C000', '0xC000'), a
  // symbol, symbol+offset, 'seg:offset' (segment: the result's seg)
  function epAddr(a) {
    if (typeof a === 'number') return { addr: a & 0xFFFF, seg: -1 };
    const t = String(a).trim();
    let m = /^([0-9a-f]{1,2}):([0-9a-f]{1,4})$/i.exec(t);
    if (m) {
      const off = parseInt(m[2], 16);
      if (off > 0x3FFF) throw new Error('segment offset above 3FFF: ' + t);
      return { addr: off, seg: parseInt(m[1], 16), segOffset: true };
    }
    const sym = dbgSymAddr.get(t.toUpperCase());
    if (sym !== undefined) {
      const seg = dbgSymSeg.get(t.toUpperCase());
      return { addr: sym, seg: seg === undefined ? -1 : seg };
    }
    const r = dbgParseAddr(t);
    if (!r || r.phys) throw new Error('not an address or a known symbol: ' + t);
    return { addr: r.addr & 0xFFFF, seg: -1 };
  }
  const epA = (a) => epAddr(a).addr;
  function epDisasmRange(from, to, opts) {
    const f = epAddr(from), t = epAddr(to);
    const max = (opts && opts.max) || 100000;
    if (f.segOffset || t.segOffset) {
      if (!f.segOffset || !t.segOffset || f.seg !== t.seg) throw new Error('from and to: seg:offset of the same segment');
      return dbgDisasmRange({ seg: f.seg, off: f.addr }, { off: t.addr }, opts && opts.org, max);
    }
    return dbgDisasmRange({ addr: f.addr, seg: -1 }, { addr: t.addr }, null, max);
  }
  // the lines, or (opts.file) downloaded as that file: then the line count
  function epDisasmOut(lines, opts) {
    if (!opts || !opts.file) return lines;
    download(new TextEncoder().encode(lines.join('\n') + '\n'), opts.file);
    return lines.length;
  }
  // the CPU address of seg:offset for measuring: the offset in the page
  // where that segment is paged in now (else page 0..3 by the offset alone)
  function epCpuAddr(r) {
    if (!r.segOffset) return r;
    const pages = dbgRegObj().pages;
    const pg = pages.indexOf(r.seg);
    return { addr: (pg < 0 ? 0 : pg) * 16384 + r.addr, seg: r.seg, anyPage: pg < 0 };
  }
  // fetches a file: a URL, or (in the MCP server) a local path
  async function epFetch(src) {
    let url = String(src);
    const local = /^(file:|[A-Za-z]:[\\/]|~[\\/]|\\\\)/.test(url) ||
      /^\/(home|Users|tmp|mnt|root|var|opt|media|private|Volumes|srv|data|workspace)\//.test(url);
    const hint = ': the page cannot read local files. Local paths work only through the MCP server ' +
      '(mcp/server.js: load_file, load_sym, or ep.load / ep.loadSym in its eval_js). Elsewhere pass the ' +
      'contents: ep.load([{name, bytes}]), ep.loadSym(text)';
    if (window.__ep128webLocal && (local || url.startsWith('/')))
      url = window.__ep128webLocal + encodeURIComponent(url.replace(/^file:\/\//, ''));
    else if (local) throw new Error('local path ' + src + hint);
    let r;
    try {
      r = await fetch(url);
    } catch (e) {
      let cors = '';
      if (/^https?:/i.test(url) && new URL(url).origin !== location.origin) {
        try { await fetch(url, { mode: 'no-cors' }); cors = ': the server is reachable but does not allow other sites to download it (no Access-Control-Allow-Origin header, CORS); pass the contents instead: ep.load([{name, bytes}])'; } catch (e2) { }
      }
      throw new Error('cannot fetch ' + src + ' (' + e.message + ')' + cors + (url.startsWith('/') || local ? hint : ''));
    }
    if (!r.ok) throw new Error('HTTP ' + r.status + ': ' + src + (r.status === 404 && /^\//.test(String(src)) ? ' (a local path?' + hint + ')' : ''));
    return r;
  }
  // the I/O registers as an object (with the text of ep.ioRegs())
  function epIoObj() {
    const t = api.dbgIoRegs();
    const hx = (x) => parseInt(x, 16);
    const vals = (x) => (x.match(/[0-9A-F]{2,4}/gi) || []).map(hx);
    const o = { pages: dbgRegObj().pages };
    let m;
    if (machine.type === 1) {
      const c1 = /CRTC 0-7:([^\n]*)/.exec(t), c2 = /CRTC 8-F:([^\n]*)/.exec(t);
      if (c1 && c2) {
        o.crtc = vals(c1[1]).concat(vals(c2[1]));
        const sel = (c1[1] + ' ' + c2[1]).split(/\s+/).filter(Boolean).findIndex((x) => x.startsWith('>'));
        o.crtcSelected = sel;
      }
      if ((m = /VidXY:\s*(-?\d+),\s*(-?\d+)\s+CRTC MA: ([0-9A-F]+)\s+RA: ([0-9A-F]+)/.exec(t))) {
        o.vidX = +m[1]; o.vidY = +m[2]; o.crtcMA = hx(m[3]); o.crtcRA = hx(m[4]);
      }
      if ((m = /Mode:\s*(\d+)\s+Palette:([^\n]*)/.exec(t))) {
        const p = vals(m[2]);
        o.mode = +m[1]; o.palette = p.slice(0, 4); o.border = p[4];
      }
      if ((m = /Mem: ([0-9A-F]+) ([0-9A-F]+)\s+VRAM: ([0-9A-F]+)\s+IRQ: ([0-9A-F]+)\s+Mask: ([0-9A-F]+)/.exec(t))) {
        o.port02 = hx(m[1]); o.pagingExt = hx(m[2]); o.vram = hx(m[3]); o.vramSegment = 0xFC + ((hx(m[3]) >> 4) & 3);
        o.irq = hx(m[4]); o.irqMask = hx(m[5]);
      }
      if ((m = /Snd Freq: ([0-9A-F]+)\s+Cnt1: ([0-9A-F]+)\s+Cnt2: ([0-9A-F]+)\s+Volume: ([0-9A-F]+)\s+E\/D: ([0-9A-F]+)/.exec(t)))
        o.sound = { freq: hx(m[1]), cnt1: hx(m[2]), cnt2: hx(m[3]), volume: hx(m[4]), enabled: hx(m[5]) };
    } else {
      if ((m = /Nick\s+80: ([0-9A-F ]+?)\s+Slot: ([0-9A-F]+)/.exec(t))) { o.nick = vals(m[1]); o.nickSlot = hx(m[2]); }
      if ((m = /LPB: ([0-9A-F]+),([0-9A-F]+)\s+LD1: ([0-9A-F]+)\s+LD2: ([0-9A-F]+)/.exec(t))) {
        o.lpb = hx(m[1]); o.lpbLine = hx(m[2]); o.ld1 = hx(m[3]); o.ld2 = hx(m[4]);
      }
      const d1 = /Dave\s+A0:([^\n]*)/.exec(t), d2 = /Dave\s+A8:([^\n]*)/.exec(t);
      if (d1 && d2) o.dave = vals(d1[1]).concat(vals(d2[1]));
      if ((m = /B4: ([0-9A-F]+)\(([0-9A-F]+)\) ([0-9A-F]+)\(([0-9A-F]+)\) ([0-9A-F]+)\(([0-9A-F]+)\)\s+BF: ([0-9A-F]+)/.exec(t))) {
        o.b4 = hx(m[1]); o.b4Written = hx(m[2]); o.b5 = hx(m[3]); o.b5Written = hx(m[4]);
        o.b6 = hx(m[5]); o.b6Written = hx(m[6]); o.bf = hx(m[7]);
      }
      if ((m = /ZX\s+40: ([0-9A-F ]+?)\s+44: ([0-9A-F]+)/.exec(t))) o.zx = vals(m[1]).concat([hx(m[2])]);
      if ((m = /Disk\s+WD: ([0-9A-F]+)\(([0-9A-F]+)\) ([0-9A-F]+) ([0-9A-F]+) ([0-9A-F]+)\s+EXDOS: ([0-9A-F]+)\(([0-9A-F]+)\)/.exec(t)))
        o.disk = { wdStatus: hx(m[1]), wdCommand: hx(m[2]), track: hx(m[3]), sector: hx(m[4]), data: hx(m[5]), exdos: hx(m[6]), exdosWritten: hx(m[7]) };
    }
    o.text = t;
    return o;
  }
  // the execution history is recorded once a program uses the API
  function epHistoryOn() {
    if (dbgHistOn || !api || !api.dbgHistoryEnable) return;
    dbgHistOn = true;
    api.dbgHistoryEnable(1);
    if ($('dbg-hist-on')) $('dbg-hist-on').checked = true;
  }
  let epProf = null;                    // the cycle profiler runs
  function epProfileRows(o) {
    const n = api.dbgCycprof(), d = f64(api.dbgCycprofBuf(), n * 5);
    const frames = o.frames || 1;
    let total = 0;
    for (let i = 0; i < n; i++) total += d[i * 5 + 3];
    const groups = new Map();
    const add = (key, name, seg, start, end, i) => {
      let g = groups.get(key);
      if (!g) groups.set(key, g = { name, segment: seg, start, end, cycles: 0, waitCycles: 0, instructions: 0 });
      g.cycles += d[i * 5 + 3]; g.waitCycles += d[i * 5 + 4]; g.instructions += d[i * 5 + 2];
    };
    // ranges: [{name, start, end}] (addresses / symbols; 'seg:offset' start: that segment)
    const ranges = (o.ranges || []).map((r, k) => {
      const a = epAddr(r.start), e = r.end === undefined ? null : epAddr(r.end);
      return { name: r.name || ('range ' + k), seg: a.seg, start: a.segOffset ? a.addr : a.addr,
               end: e ? e.addr : 0xFFFF, segOffset: !!a.segOffset };
    });
    // symbols: sorted [address, name] (plain ones, and per segment)
    const bySym = o.bySymbol !== undefined ? !!o.bySymbol : !ranges.length && (dbgSyms.size + dbgSegSyms.size) > 0;
    const plain = [...dbgSyms].sort((x, y) => x[0] - y[0]);
    const segSyms = new Map();
    for (const [k, name] of dbgSegSyms) {
      const sg = Math.floor(k / 65536);
      if (!segSyms.has(sg)) segSyms.set(sg, []);
      segSyms.get(sg).push([k & 0xFFFF, name]);
    }
    for (const v of segSyms.values()) v.sort((x, y) => x[0] - y[0]);
    const below = (list, a) => {               // the last entry <= a, and the next one
      let lo = 0, hi = list.length - 1, r = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m][0] <= a) { r = m; lo = m + 1; } else hi = m - 1; }
      return r < 0 ? null : { s: list[r], next: list[r + 1] };
    };
    for (let i = 0; i < n; i++) {
      const seg = d[i * 5], a = d[i * 5 + 1];
      if (ranges.length) {
        const r = ranges.find((q) => (q.seg < 0 || q.seg === seg) &&
          (q.segOffset ? (a & 0x3FFF) >= q.start && (a & 0x3FFF) <= q.end : a >= q.start && a <= q.end));
        if (r) add('r:' + r.name, r.name, r.seg < 0 ? null : r.seg, r.start, r.end, i);
        else add('other', '(other)', null, null, null, i);
        continue;
      }
      if (bySym) {
        const p = below(plain, a), q = segSyms.has(seg) ? below(segSyms.get(seg), a) : null;
        const b = q && (!p || q.s[0] >= p.s[0]) ? q : p;
        // not too far from the symbol (code without symbols, e.g. the ROM)
        if (b && a - b.s[0] < (o.maxSymbolSize || 4096)) {
          const end = Math.min(b.next ? b.next[0] - 1 : 0xFFFF, b.s[0] + (o.maxSymbolSize || 4096) - 1);
          add('s:' + b.s[1] + ':' + seg, b.s[1], seg, b.s[0], end, i);
          continue;
        }
      }
      const st = a & 0xFF00;
      add('b:' + seg + ':' + st, hex(seg, 2) + ':' + hex(st, 4) + '-' + hex(st + 255, 4), seg, st, st + 255, i);
    }
    const rows = [...groups.values()].sort((x, y) => y.cycles - x.cycles);
    for (const g of rows) {
      g.perFrame = g.cycles / frames;
      g.percent = total ? Math.round(g.cycles / total * 10000) / 100 : 0;
      g.waitCycles = Math.round(g.waitCycles * 100) / 100;
    }
    return o.top ? rows.slice(0, o.top) : rows;
  }
  function epTimingVars() {
    if (!api.dbgTimingVars) return [];
    const n = api.dbgTimingVars(), p = api.dbgTimingVarsBuf();
    return Array.from(M.HEAPU8.subarray(p, p + n));
  }
  const f64 = (p, n) => new Float64Array(M.HEAPU8.buffer.slice(p, p + n * 8));
  let epMeasure = null;                 // a measurement started by ep.measure({frames: 0})
  function epMeasureResult(maxSamples) {
    const count = api.dbgMeasureCount(), kept = api.dbgMeasureKept();
    const d = kept ? f64(api.dbgMeasureSamples(), kept * 2) : [];
    let sum = 0, min = Infinity, max = -Infinity;
    for (let i = 1; i < d.length; i += 2) { sum += d[i]; if (d[i] < min) min = d[i]; if (d[i] > max) max = d[i]; }
    const lim = maxSamples === undefined ? 10000 : maxSamples;
    const samples = [];
    for (let i = 0; i < kept && i < lim; i++) samples.push({ startCycle: d[i * 2], cycles: d[i * 2 + 1] });
    return { count, avg: kept ? sum / kept : null, min: kept ? min : null, max: kept ? max : null,
             kept, samples };
  }

  const ep = {
    hex,
    regs: () => dbgRegObj(),
    setReg: (name, v) => {
      const i = DBG_REGS.indexOf(String(name).toUpperCase().replace('_', "'"));
      if (i < 0) throw new Error(T('ismeretlen regiszter: ') + name);
      api.dbgSetReg(i, v);
    },
    // an address: a number, hex text, a symbol, symbol+offset
    addr: (a) => epA(a),
    peek: (a) => dbgPeek(epA(a)),
    peek16: (a) => { a = epA(a); return dbgPeek(a) | (dbgPeek((a + 1) & 0xFFFF) << 8); },
    poke: (a, v) => api.dbgPoke(epA(a), v & 0xFF, 0),
    // src: 0 / 'cpu', 1 / 'phys', 2 / '2dfx', 3 / 'psram', 4 / 'cardram', or
    // 'vid': the video memory whatever the paging (TVC: offset in the video
    // page 'page' 0-3, default the one shown; Enterprise: video address 0-FFFF)
    read: (a, n, src, page) => {
      if (src === 'vid') {
        if (machine.type === 1) {
          if (page === undefined || page === null) page = epIoObj().vramSegment - 0xFC;
          a = (0xFC + (page & 3)) * 16384 + (epA(a) & 0x3FFF);
        } else {
          a = 0xFC * 16384 + epA(a);
        }
        src = 1;
      } else if (typeof src === 'string') {
        const k = { cpu: 0, phys: 1, physical: 1, '2dfx': 2, psram: 3, cardram: 4 }[src.toLowerCase()];
        if (k === undefined) throw new Error('read: source cpu, phys, vid, 2dfx, psram or cardram');
        src = k;
      }
      if (!src) a = epA(a);
      const out = [];
      for (let o = 0; o < n; o += 4096) {
        const k = Math.min(4096, n - o), p = api.dbgMem(src ? a + o : (a + o) & 0xFFFF, k, src || 0);
        for (let i = 0; i < k; i++) out.push(M.HEAPU8[p + i]);
      }
      return out;
    },
    out: (port, v) => api.dbgOut(port, v),
    // a: CPU address, or 'seg:offset' (that segment whatever the paging,
    // shown where it runs: see disasmRange)
    disasm: (a, n) => {
      const r = epAddr(a);
      if (r.segOffset) {
        const org = dbgSegOrg(r.seg);
        return dbgDisasmPhys(r.seg * 16384 + r.addr, n || 1, org + r.addr).map((l) => {
          const lbl = dbgSegLabel(r.seg, l.addr);
          return (lbl ? lbl + ': ' : '') + dbgSymText(l.text);
        });
      }
      return dbgDisasm(r.addr, n || 1).map((l) => {
        const lbl = dbgLabel(l.addr);
        return (lbl ? lbl + ': ' : '') + dbgSymText(l.text);
      });
    },
    // from .. to (inclusive): CPU addresses / symbols, or both 'seg:offset'
    // of the same segment; opts: org (the CPU address where the segment
    // runs, default: where it is paged in now, else EP: segment 0 at 0000,
    // the others at C000; TVC: 0000), max (instructions, default 100000),
    // file (the page: download as this file)
    disasmRange: (from, to, opts) => epDisasmOut(epDisasmRange(from, to, opts), opts),
    // a whole segment (offsets 0000-3FFF); opts as above
    disasmSegment: (seg, opts) => {
      const sg = typeof seg === 'number' ? seg : parseInt(String(seg).replace(/h$/i, ''), 16);
      if (!(sg >= 0 && sg <= 255)) throw new Error('segment: 0-FF');
      return epDisasmOut(dbgDisasmRange({ seg: sg, off: 0 }, { off: 0x3FFF }, opts && opts.org, (opts && opts.max) || 100000), opts);
    },
    // every segment that holds something (not all FFh), one after the
    // other, each with a header line; opts: segments (a list instead), file
    disasmAll: (opts) => {
      const segs = (opts && opts.segments) || dbgUsedSegments();
      const out = [];
      for (const sg of segs) {
        const org = dbgSegOrg(sg);
        out.push('; ===== segment ' + hex(sg, 2) + 'h at ' + hex(org, 4) + ' =====');
        out.push(...dbgDisasmRange({ seg: sg, off: 0 }, { off: 0x3FFF }, org, 100000));
        out.push('');
      }
      return epDisasmOut(out, opts);
    },
    usedSegments: () => dbgUsedSegments(),
    assemble: (a, text) => api.dbgAssemble('A ' + hex(epA(a), 4) + ' ' + String(text).toUpperCase()),
    bp: (a, cond) => {
      // a symbol loaded with a segment: a segment:offset breakpoint
      const sg = typeof a === 'string' ? dbgSymSeg.get(a.trim().toUpperCase()) : undefined;
      if (sg !== undefined) a = hex(sg, 2) + ':' + hex(dbgSymAddr.get(a.trim().toUpperCase()) & 0x3FFF, 4);
      const b = typeof a === 'string' ? dbgMakeBp('x', a, cond) : { type: 'x', addr: a & 0xFFFF, cond: cond || '', on: true, hits: 0 };
      if (!b) throw new Error(T('cím: C000, C000-FFFF vagy FF:0000-3FFF'));
      dbgBps.push(b); dbgApplyBps(); dbgRenderBps();
    },
    watch: (type, a, cond) => {
      if (!DBG_BP_NAMES[type]) throw new Error(T('típus: r w rw ior iow iorw'));
      const b = typeof a === 'string' ? dbgMakeBp(type, a, cond)
        : { type, addr: type.startsWith('io') ? a & 0xFF : a & 0xFFFF, cond: cond || '', on: true, hits: 0 };
      if (!b) throw new Error(T('cím: C000, C000-FFFF vagy FF:0000-3FFF (port: 5F vagy 50-5F)'));
      dbgBps.push(b);
      dbgApplyBps(); dbgRenderBps();
    },
    clearBps: () => { dbgBps = []; dbgApplyBps(); dbgRenderBps(); },
    onBreak: (fn) => { dbgOnBreakFn = typeof fn === 'function' ? fn : null; },
    pause: () => api.dbgPause(),
    cont: () => dbgResume(() => api.dbgContinue()),
    // in manual mode, step / stepOver / runTo run the machine until it stops
    // (runTo: at most opts.frames frames, default 500)
    step: () => { dbgResume(() => api.dbgStep()); if (manualMode) runFramesNow(1); return dbgStopped; },
    stepOver: (opts) => { dbgStepOver(); if (manualMode) runFramesNow((opts && opts.frames) || 500); return dbgStopped; },
    runTo: (a, opts) => {
      a = epA(a);
      dbgResume(() => api.dbgRunTo(a));
      if (manualMode) runFramesNow((opts && opts.frames) || 500);
      return dbgStopped;
    },
    stopped: () => dbgStopped,
    info: () => dbgInfo(),
    // ep.ioRegs(): text; ep.ioRegs(true) / ep.io(): an object
    ioRegs: (obj) => (obj ? epIoObj() : api.dbgIoRegs()),
    io: () => epIoObj(),
    sym: (name) => dbgSymAddr.get(String(name).toUpperCase()),
    label: (a) => dbgLabel(a),
    // the symbols: [{name, addr, segment}]
    syms: () => [...dbgSymAddr].map(([n, a]) => {
      const seg = dbgSymSeg.get(n);
      const name = (seg === undefined ? dbgSyms.get(a) : dbgSegSyms.get(seg * 65536 + a));
      return { name: name && name.toUpperCase() === n ? name : n, addr: a, segment: seg === undefined ? null : seg };
    }),
    // loads symbols (sjasmplus --sym "name: EQU 0x0000ABCD", also "name equ
    // 1234h", "1234 name"...) and adds them to the ones loaded; src: the text,
    // a URL / local path (MCP), a File / Blob. opts: {prefix, segment,
    // replace}. Returns the number of symbols (a Promise for a URL / file).
    loadSym: (src, opts) => {
      opts = opts || {};
      const add = (text) => {
        if (opts.replace) dbgLoadSymbols('');
        const n = dbgAddSymbols(dbgParseSymbols(text), opts);
        if (dbgOpen) dbgRefresh();
        return n;
      };
      if (src instanceof Blob) return src.text().then(add);
      if (src instanceof ArrayBuffer || ArrayBuffer.isView(src)) return add(new TextDecoder().decode(src));
      const t = String(src);
      if (/\n|\s(equ|=|defl)\s/i.test(t) || /:\s*equ\b/i.test(t)) return add(t);
      return epFetch(t).then((r) => r.text()).then(add);
    },
    // execution history: the last n PCs (the first call turns the recording on)
    // (recorded from the first ep.ready / machine / load / manual / history
    // call on; while it is still empty: the PCs of the trace, if it is on)
    history: (n) => {
      if (!api || !ready) return [];           // the emulator is not running yet
      epHistoryOn();
      n = n === undefined ? 64 : n;
      const h = api.dbgHistory(n).trim().split(/\s+/).filter(Boolean).map((x) => parseInt(x, 16));
      if (!h.length && dbgTraceOn && n > 0) return ep.traceDump(n).map((e) => e.pc);
      return h;
    },
    // the CPU cycles (T-states, with the wait states) since power on; in a
    // breakpoint, before the instruction stopped at
    cycles: () => api.dbgCycles(),
    // the beam: video line (from the vertical sync), the cycles since that
    // line started, the lines and cycles of the last whole frame
    beam: () => {
      const b = f64(api.dbgBeam(), 4);
      return { line: b[0], col: b[1], frameLines: b[2], frameCycles: b[3] };
    },
    // measures the cycles from 'start' to 'stop' (addresses or symbols;
    // 'seg:offset' for a segment) over opts.frames frames (default 50; 0:
    // only starts, ep.measureEnd() returns the result)
    measure: (o) => {
      o = o || {};
      if (o.start === undefined) throw new Error('measure: start is needed');
      const st = epCpuAddr(epAddr(o.start)), sp = epCpuAddr(epAddr(o.stop === undefined ? o.start : o.stop));
      api.dbgMeasureStart(st.addr, st.seg, sp.addr, sp.seg, o.excludeIrq ? 1 : 0);
      epMeasure = { maxSamples: o.maxSamples };
      if (o.frames === 0) return null;
      let frames = 0;
      try {
        frames = runFramesNow(o.frames || 50, { perFrame: o.perFrame });
      } catch (e) {
        api.dbgMeasureStop();
        epMeasure = null;
        throw e;
      }
      const r = ep.measureEnd();
      r.frames = frames;
      r.stopped = dbgStopped;
      return r;
    },
    measureEnd: () => {
      if (!epMeasure) return null;
      api.dbgMeasureStop();
      const r = epMeasureResult(epMeasure.maxSamples);
      epMeasure = null;
      return r;
    },
    // the wait states among ep.cycles() (video memory; Enterprise: port BFh)
    waitCycles: () => api.dbgWaitCycles(),
    // cycle profile of opts.frames frames (default 50; 0: only starts,
    // ep.profileEnd(opts) returns it): [{name, segment, start, end, cycles,
    // perFrame, percent, waitCycles, instructions}], most cycles first;
    // grouped by opts.ranges ([{name, start, end}]), else by symbol
    // (opts.bySymbol, default when symbols are loaded), else 256-byte blocks
    profile: (o) => {
      o = o || {};
      api.dbgCycprofStart();
      epProf = true;
      if (o.frames === 0) return null;
      let frames = 0;
      try {
        frames = runFramesNow(o.frames || 50, { perFrame: o.perFrame });
      } catch (e) {
        api.dbgCycprofStop();
        epProf = null;
        throw e;
      }
      return ep.profileEnd(Object.assign({}, o, { frames }));
    },
    profileEnd: (o) => {
      if (!epProf) return null;
      api.dbgCycprofStop();
      epProf = null;
      return epProfileRows(o || {});
    },
    // the picture's size (the coordinates of ep.pixel, as in ep.screenshot)
    frameSize: () => ({ width: imageData.width - 2 * cropX, height: imageData.height }),
    // a pixel of the last finished frame: {x, y, index (the video chip's
    // palette byte: TVC color, Enterprise color byte), r, g, b, hex}
    pixel: (x, y) => {
      const r = ep.pixels(x, y, 1, 1);
      return { x, y, index: r.index[0], r: r.rgb[0][0], g: r.rgb[0][1], b: r.rgb[0][2], hex: r.hex[0] };
    },
    // a rectangle of them, row by row: {x, y, w, h, index: [...], rgb: [[r, g, b]...], hex: ['#rrggbb'...]}
    pixels: (x, y, w, h) => {
      const fw = imageData.width, fh = imageData.height, sw = fw - 2 * cropX;
      x = Math.floor(x); y = Math.floor(y); w = Math.max(1, Math.floor(w) || 1); h = Math.max(1, Math.floor(h) || 1);
      if (x < 0 || y < 0 || x + w > sw || y + h > fh) throw new Error('pixels: outside the picture (' + sw + 'x' + fh + ')');
      const pi = api.frameIndex(), pb = api.frameBuffer();
      const out = { x, y, w, h, index: [], rgb: [], hex: [] };
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const o = (y + j) * fw + x + i + cropX;
          const c = M.HEAPU8.subarray(pb + o * 4, pb + o * 4 + 3);
          out.index.push(M.HEAPU8[pi + o]);
          out.rgb.push([c[0], c[1], c[2]]);
          out.hex.push('#' + [c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, '0')).join(''));
        }
      }
      return out;
    },
    // trace: the registers, segment and cycle count before each instruction
    // (the last 65536); opts: {from, to} only that address range
    trace: (on, opts) => {
      opts = opts || {};
      on = on !== false;
      if (on) api.dbgTraceRange(opts.from === undefined ? 0 : epA(opts.from), opts.to === undefined ? 0xFFFF : epA(opts.to));
      dbgTraceOn = on;
      api.dbgTraceEnable(on ? 1 : 0);
      if ($('dbg-trace-on')) $('dbg-trace-on').checked = on;
      return on;
    },
    // the last n trace entries, oldest first: {pc, segment, cycle, AF, BC, DE,
    // HL, IX, IY, SP} (opts.disasm: with the instruction's text)
    traceDump: (n, opts) => {
      n = Math.max(0, Math.min(65536, Math.floor(n) || 100));
      const cnt = api.dbgTrace(n);
      const w = new Uint16Array(M.HEAPU8.buffer.slice(api.dbgTraceBuf(), api.dbgTraceBuf() + cnt * 16));
      const cntX = api.dbgTraceExt(n);
      const x = f64(api.dbgTraceExtBuf(), cntX * 2);
      const out = [];
      const dis = new Map();
      for (let i = 0; i < cnt; i++) {
        const e = { pc: w[i * 8], segment: x[i * 2], cycle: x[i * 2 + 1], AF: w[i * 8 + 1], BC: w[i * 8 + 2], DE: w[i * 8 + 3],
                    HL: w[i * 8 + 4], IX: w[i * 8 + 5], IY: w[i * 8 + 6], SP: w[i * 8 + 7] };
        if (opts && opts.disasm) {
          if (!dis.has(e.pc)) { const l = dbgDisasm(e.pc, 1)[0]; dis.set(e.pc, l ? dbgSymText(l.text) : ''); }
          e.text = dis.get(e.pc);
        }
        out.push(e);
      }
      return out;
    },
    // runs a monitor command; returns its output as text
    monitor: (cmd) => {
      monCapture = [];
      try {
        monExec(String(cmd));
        return monCapture.join('\n');
      } finally {
        monCapture = null;
      }
    },
    log: (...a) => dbgScriptLog(a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')),
    // names: a system call code, a known address (with the current paging), an I/O port
    callName: (code) => machine.type === 1 ? dbgTvcFnName(code & 255) : 'EXOS ' + (code & 255) + ': ' + (EXOS_FN[code & 255] || '?'),
    addrName: (a) => dbgAddrNote(a, dbgRegObj().pages),
    portName: (port) => dbgPortName(port),
    // called after each display frame while the machine runs: fn(emulated µs)
    onFrame: (fn) => { dbgOnFrameFn = typeof fn === 'function' ? fn : null; },
    // types on the emulated keyboard ('\n' = Enter); resolves when typed
    type: async (text) => {
      await ep.until(() => !autoTask);          // after an earlier typing / autostart
      typeText(String(text));
      return ep.until(() => !autoTask);
    },
    // manual mode: the machine runs only in runFrames / step / runTo (and
    // for what an async call waits for, in whole frames); returns the mode
    manual: (on) => {
      if (on === undefined) return manualMode;
      epHistoryOn();
      return setManual(on !== false);
    },
    // keys held until ep.keyUp / ep.keysUp, at once (names: see aiKey)
    keyDown: (...names) => { for (const n of names.flat()) { aiKey(n); aiHeld.add(String(n)); } aiApply(); },
    keyUp: (...names) => { for (const n of names.flat()) aiHeld.delete(String(n)); aiApply(); },
    keysUp: () => { aiKeysReset(false); releaseAllKeys(); },
    // keys held in every frame of the next ep.runFrames (then released)
    input: (state) => { aiKeyNames(state).forEach(aiKey); aiInputNext = state || []; },
    // resolves after 'ms' milliseconds of emulated time
    wait: (ms) => new Promise((resolve) => dbgWaits.push({ at: emulatedUs + ms * 1000, resolve })),
    // resolves at the first frame where fn() is true
    until: (fn) => new Promise((resolve) => dbgWaits.push({ fn, resolve })),
    reset: (cold) => reset(!!cold),
    time: () => emulatedUs / 1000,

    // --- for programs and AIs (docs/AUTOMATION.md) ---
    version: () => { const m = document.querySelector('meta[name="build"]'); return m ? m.content : ''; },
    machines: () => MACHINES.map((m) => ({ id: m.id, name: m.name, type: m.type === 1 ? 'tvc' : 'ep' })),
    // resolves when the emulator runs; unless {prompt: false}, also waits for
    // BASIC's "ok" (pressing Space at the start-up logo)
    ready: (opts) => epPumped(async () => {
      opts = opts || {};
      await pageStarted();
      epHistoryOn();
      const limit = performance.now() + (opts.timeout || 60000);
      while (!ready) {
        if (performance.now() > limit) {
          const miss = machine ? missingROMs(machine) : [];
          throw new Error(miss.length ? 'ROMs missing: ' + miss.join(', ') + ' (ep.load the ROM package)' : 'the emulator is not running');
        }
        await sleepMs(50);
      }
      if (opts.prompt === false) return true;
      let keyAt = emulatedUs;
      // the start-up logos wait for a key: it is pressed only if no key has
      // been pressed since the reset (it never types into a running program)
      let ownKeys = 0;                  // keys pressed here (repeated if too early)
      const atLogo = () => (!keyedSinceReset || ownKeys > 0) && ownKeys < 10;
      while (performance.now() <= limit) {
        if (atPrompt()) return true;
        if (!autoTask && !dbgStopped && emulatedUs - keyAt > 3e6 && atLogo()) {
          keyAt = emulatedUs;
          ownKeys++;
          // the GameCard's menu goes on to BASIC with ESC
          const k = gameCardMenu() ? KEYMAP_TVC.Escape : KEYMAP.Space;
          keyDown(k);
          keyUp(k);
        }
        await sleepMs(50);
      }
      throw new Error('timeout: no BASIC prompt ("ok") on the screen');
    }),
    // switches to a machine (ids: ep.machines()), cold start; opts: TVC
    // cards {slots: [4 card names or ids]}, {fx: true} for the 2dfx card,
    // {wait: false} not to wait for the prompt
    machine: async (id, opts) => {
      opts = opts || {};
      await pageStarted();
      const m = MACHINES.find((x) => x.id === (MACHINE_ALIASES[id] || id));
      if (!m) throw new Error('unknown machine: ' + id + ' (see ep.machines())');
      if (opts.slots) {
        const v = opts.slots.map((c) => (typeof c === 'number' ? c : EP_CARD_IDS[String(c).toLowerCase()]));
        if (v.includes(SLOT_2DFX) && v.includes(SLOT_CARD256))
          throw new Error('slots: the 2dfx and the TVC256k++ cannot be in the machine together (on a real TVC they can destroy it)');
        if (!validTvcSlots(v)) throw new Error('slots: 4 of ' + Object.keys(EP_CARD_IDS).join(', '));
        tvcSlots = v;
        try { localStorage.setItem('ep128web.tvcSlots', JSON.stringify(tvcSlots)); } catch (e) { }
        refreshTvcSlotsUI();
      }
      if (opts.cpuClock !== undefined && m.type === 0) setCpuClock(opts.cpuClock);
      if (opts.card256fw !== undefined) setCard256Fw(String(opts.card256fw).replace(/^0\./, ''), true);
      if (opts.card256timing !== undefined) setCard256Timing(opts.card256timing);
      if (opts.fx !== undefined) {
        // TVC: the card goes into a free port, or out of its port
        if (m.type === 1 && !opts.fx && tvcSlotOf(SLOT_2DFX) >= 0) {
          tvcSlots = tvcSlots.slice();
          tvcSlots[tvcSlotOf(SLOT_2DFX)] = SLOT_EMPTY;
          try { localStorage.setItem('ep128web.tvcSlots', JSON.stringify(tvcSlots)); } catch (e) { }
          refreshTvcSlotsUI();
        } else {
          setFxFor(m, opts.fx);
        }
      }
      if (opts.sid !== undefined) setFxSidModel(opts.sid);
      autoTask = null;
      aiKeysReset(true);
      releaseAllKeys();
      applyMachine(m);
      if (opts.wait !== false) await epPumped(() => ep.ready(opts));
      return machine.id;
    },
    // loads files as if dropped on the screen: a program (started as usual),
    // a disk, a tape, a snapshot, ROMs; src: URL, ArrayBuffer, Uint8Array,
    // Blob / File, or an array of {name, bytes}; resolves when the start
    // command has been typed
    load: async (src, name) => {
      await pageStarted();
      epHistoryOn();
      let files;
      if (Array.isArray(src)) files = src.map((f) => new File([f.bytes], f.name));
      else if (typeof src === 'string') {
        const r = await epFetch(src);
        files = [new File([await r.blob()], name || decodeURIComponent(src.split(/[?#]/)[0].split(/[\\/]/).pop()) || 'program')];
      } else if (src instanceof Blob) files = [src instanceof File && !name ? src : new File([src], name || src.name || 'program')];
      else files = [new File([src], name || 'program')];
      await epPumped(async () => {
        await loadFiles(files);
        while (autoTask) await sleepMs(50);
      });
      return true;
    },
    // the text on the screen (EP: the character rows; TVC: read back with
    // the ROM font), lines joined with \n
    screenText: () => screenLines().join('\n'),
    screenLines: () => screenLines(),
    atPrompt: () => atPrompt(),
    // resolves when the screen text matches (a RegExp or a string), at most
    // after opts.timeout ms of real time (default 30 s)
    waitText: (what, opts) => epPumped(async () => {
      const re = what instanceof RegExp ? what : null;
      const limit = performance.now() + ((opts && opts.timeout) || 30000);
      for (;;) {
        const t = screenLines().join('\n');
        if (re ? re.test(t) : t.includes(String(what))) return t;
        if (performance.now() > limit) throw new Error('timeout waiting for ' + what + '; screen:\n' + t);
        await sleepMs(50);
      }
    }),
    // the picture as a PNG data URL
    screenshot: () => canvas.toDataURL('image/png'),
    // video recording (WebCodecs): every frame the machine runs from now on
    // exactly once, at 50 fps, with the emulated sound; in manual mode
    // too (ep.runFrames, ep.press...), whatever the real time it takes.
    // opts.format: 'mp4' (default; H.264 + AAC / Opus) or 'webm' (VP9 + Opus)
    videoStart: async (opts) => {
      opts = opts || {};
      await pageStarted();
      while (!ready) await sleepMs(50);
      if (vrec || videoRec || vrecStarting) throw new Error('a video recording is already running (ep.videoStop)');
      const fmt = opts.format === 'webm' ? 'webm' : 'mp4';
      vrecStarting = true;
      let ok = false;
      try {
        ok = await vrecStart(fmt);
      } finally {
        vrecStarting = false;
      }
      if (!ok) throw new Error('this browser cannot record ' + fmt + ' video (no WebCodecs encoder for it); try the other format');
      vrecButtonOn();
      return { format: fmt };
    },
    // stops it: {format, mime, frames, seconds, size, bytes (Uint8Array)}
    videoStop: async () => {
      if (!vrec) throw new Error('no video recording is running (ep.videoStart)');
      return vrecStop(true);
    },
    videoStatus: () => (vrec ? { recording: true, format: vrec.fmt, frames: vrec.n, seconds: vrec.n / 50 }
                             : { recording: !!videoRec, format: null, frames: 0, seconds: 0 }),
    // runs n frames (20 ms each) at once, as fast as possible; returns the
    // number run (fewer if the debugger stopped the machine)
    // opts.perFrame(i): the keys held in frame i
    runFrames: (n, opts) => runFramesNow(Math.max(1, Math.floor(n) || 1), opts),
    // presses a key for ms milliseconds of emulated time (released at the
    // end of the frame in which the time is up, also inside runFrames); key:
    // a KeyboardEvent.code (e.g. 'Space', 'KeyA', 'Enter', 'ArrowUp', 'F1')
    // or a joystick ('Joy1Fire'); the Promise resolves when it is released
    press: (key, ms) => {
      try { aiKey(key); } catch (e) { return Promise.reject(e); }
      return new Promise((resolve) => {
        aiPresses.push({ name: String(key), at: emulatedUs + (ms === undefined ? 100 : ms) * 1000, resolve });
        aiApply();
      });
    },
    // everything in one: machine, running state, registers, stop reason
    state: () => ({
      machine: machine && machine.id, type: machine && machine.type === 1 ? 'tvc' : 'ep',
      ready, paused, stopped: dbgStopped, typing: !!autoTask, timeMs: emulatedUs / 1000,
      manual: manualMode,
      cycles: ready ? api.dbgCycles() : null, beam: ready ? ep.beam() : null,
      regs: ready ? dbgRegObj() : null, stop: dbgStopped ? dbgInfo() : null,
      io: ready ? epIoObj() : null,
      keys: [...new Set([...aiHeld, ...aiFrame, ...aiPresses.map((p) => p.name)])],
      breakError: dbgBreakError,
      tvcSlots: machine && machine.type === 1 ? tvcSlots.slice() : null, fx: fxActive(),
      fxSid: fxSidModel ? 8580 : 6581,
      card256fw: machine && machine.type === 1 ? '0.' + card256Fw : null,
      card256early: ready && machine && machine.type === 1 && api.cardEarly
        ? { count: api.cardEarly(0), reg: api.cardEarly(1), pc: api.cardEarly(2) } : null,
      tvcBw: machine && machine.type === 1 ? tvcBw : null,
      cpuHz: cpuClockHz()
    }),
    // TVC: the mouse (mode 'card256': the TVC256k++ card's USB mouse,
    // 'gc3' / 'gc4': an Amiga mouse on GameCard joystick 3 / 4) and the
    // Amiga mouse's sensitivity (host pixels per quadrature step, 0.25-4)
    tvcMouse: (mode, sens) => { setTvcMouse(mode, sens); return { mode: tvcMouseMode(), setting: tvcMouse, sens: amigaSens }; },
    // the Amiga mouse (TVC, GameCard): moves it by dx, dy quadrature steps
    // (+: right / down; queued, the program's port reads take them one by
    // one), buttons bit 0 = the left button; plugs it in (ep.amigaMouse(null)
    // unplugs it, the joystick works again)
    amigaMouse: (dx, dy, buttons) => {
      if (!machine || machine.type !== 1 || tvcSlotOf(SLOT_GAMECARD) < 0) throw new Error('the Amiga mouse needs a TVC with the GameCard');
      if (dx === null) { amigaApiOn = false; applyAmigaMouse(document.pointerLockElement === canvas); return false; }
      if (!tvcMouseMode().startsWith('gc')) setTvcMouse('gc3');
      if (!amigaApiOn) { amigaApiOn = true; applyAmigaMouse(true); }
      api.amigaMouse(Math.round(dx || 0), Math.round(dy || 0), buttons ? 1 : 0);
      return true;
    },
    // the Z80 clock in Hz (Enterprise; turbo machines: e.g. 6e6, 7.12e6,
    // 10e6; 0 = the standard 4 MHz); without an argument: the current one
    cpuClock: (hz) => {
      if (hz !== undefined && hz !== null) {
        if (machine && machine.type === 1 && Number(hz) && Number(hz) !== 3125000) throw new Error('the TVC runs at 3.125 MHz; the Z80 clock can be set on the Enterprise');
        if (!machine || machine.type === 0) setCpuClock(hz);
      }
      return cpuClockHz();
    },
    tvcBw: (on) => {
      if (on !== undefined) {
        tvcBw = !!on;
        const el = $('tvc-bw');
        if (el) el.checked = tvcBw;
        try { localStorage.setItem('ep128web.tvcBw', tvcBw ? '1' : '0'); } catch (e) { }
        applyTvcBw();
      }
      return tvcBw;
    },
    // the machine's state (with the TVC256k++ / 2dfx cards), to restore later
    snapshot: () => {
      check(api.saveSnapshot('/tmp/ai.ep128s'), T('mentés'));
      return { machine: machine.id, slots: tvcSlots.slice(), fx: fxActive(), time: Date.now(),
               bytes: M.FS.readFile('/tmp/ai.ep128s'), card: saveCardState(),
               timing: Array.from(f64(api.dbgTiming(), 8)), timingVars: epTimingVars() };
    },
    // also releases every key and pending ep.press
    restore: (st) => {
      aiKeysReset(true);
      releaseAllKeys();
      loadSavedState(st);
      // the cycle counter, the beam and the time left over from the last
      // frame as they were: the same input runs the same way again
      const setVars = (v) => {
        M.HEAPU8.set(v, api.dbgTimingVarsBuf());
        api.dbgSetTimingVars(v.length);
      };
      // the machine clears its keyboard at its first run after a snapshot:
      // let it do that now (with no time left to run), not in the next
      // ep.runFrames, where it would clear the keys set before it
      if (api.dbgSetTimingVars) setVars(new Array(api.dbgTimingVars()).fill(0));
      check(api.run(0), T('emuláció'));
      if (st.timingVars && api.dbgSetTimingVars) setVars(st.timingVars);
      if (st.timing && api.dbgSetTiming) api.dbgSetTiming(...st.timing.concat([0, 0, 0, 0, 0, 0, 0, 0]).slice(0, 8));
      return true;
    }
  };
  window.ep = ep;
  // the "AI in control" indicator: a click lets the machine run by itself again
  if ($('ai-ind')) $('ai-ind').addEventListener('click', () => setManual(false));

  // script hooks run by the main loop after each frame
  let dbgOnFrameFn = null;
  let dbgWaits = [];
  function dbgScriptFrame(us) {
    dbgLuaPoll();
    if (dbgOnFrameFn) {
      try {
        dbgOnFrameFn(us);
      } catch (e) {
        dbgScriptLog(T('onFrame hiba: ') + e.message);
        dbgOnFrameFn = null;
      }
    }
    if (!dbgWaits.length) return;
    const left = [];
    for (const w of dbgWaits) {
      let done = false;
      try {
        done = w.fn ? !!w.fn() : emulatedUs >= w.at;
      } catch (e) {
        dbgScriptLog(T('until hiba: ') + e.message);
        done = true;
      }
      if (done) w.resolve();
      else left.push(w);
    }
    dbgWaits = left;
  }
  // the text printed by the Lua script (mprint, errors)
  function dbgLuaPoll() {
    if (!api || !api.luaOutput) return '';
    const t = api.luaOutput();
    if (t) dbgScriptLog(t.replace(/\n$/, ''));
    return t;
  }
  let dbgScriptLang = 'js';
  try { if (localStorage.getItem('ep128web.dbgScriptLang') === 'lua') dbgScriptLang = 'lua'; } catch (e) { }
  function dbgScriptLangUi() {
    const lua = dbgScriptLang === 'lua';
    $('dbg-script-lang').value = dbgScriptLang;
    for (const o of $('dbg-script-example').options) o.hidden = !!o.value && (o.dataset.lua === '1') !== lua;
    $('dbg-script').placeholder = lua ? DBG_LUA_PLACEHOLDER : DBG_JS_PLACEHOLDER;
  }
  function dbgScriptStop() {
    if (api && api.luaStop) api.luaStop();
    dbgOnBreakFn = null;
    dbgOnFrameFn = null;
    dbgWaits = [];
    dbgScriptLog(T('szkript leállítva (onBreak, onFrame, várakozások)'));
  }

  const DBG_JS_PLACEHOLDER = T(`// JavaScript az ep objektummal, pl.:
// ep.onBreak(info => { ep.log(ep.hex(ep.regs().HL, 4)); return true; })  // true: fut tovább
// ep.bp(0x0038)   ep.watch('w', 0xBFF0)   ep.poke(0x4000, 0xC9)   ep.step()
// await ep.type('LIST\\n');  await ep.wait(1000);  ep.onFrame(() => ep.poke(0x1234, 5))`);
  const DBG_LUA_PLACEHOLDER = T(`-- Lua, az ep128emu szkript API-jával (a desktop emulátor README-je szerint):
-- breakPointCallback(t, a, v), setBreakPoint(típus, cím, prioritás), clearBreakPoints(),
-- readMemory/writeMemory, readMemoryRaw, getPC(), getA() … setA(n) …, readIOPort,
-- getMemoryPage(n), getNextOpcodeAddr(a), mprint(...)`);
  const DBG_SCRIPT_EXAMPLES = {
    luaexos: T(`-- Az ep128emu README példája (Enterprise): megáll, amikor a 102-es
-- csatornát megnyitják, és kiírja a nevet
mprint("Running Lua script example...")
clearBreakPoints()
setBreakPoint(4, 0x0040, 2)   -- break on reading Z80 opcode at 0x0040
function breakPointCallback(t, a, v)
  if t == 3 then              -- allow stepping
    return true
  end
  -- check for EXOS 1 call with A=102
  if getPC() ~= 0x0040 or getA() ~= 1 or readMemory(0x005A) ~= 102 then
    return false
  end
  -- read name parameter from memory
  s = ""
  n = readMemory(getDE())
  for i = 1, n do
    s = s..string.char(readMemory(getDE() + i))
  end
  mprint("Channel #102 is opened with name '", s, "'")
  return true
end
mprint("done.")`),
    luatvc: T(`-- TVC: minden rendszerhívás (RST 30h) naplózása megállás nélkül
clearBreakPoints()
setBreakPoint(4, 0x0030, 2)
function breakPointCallback(t, a, v)
  if t ~= 0 or a ~= 0x0030 then return true end
  local ret = readWord(getSP())          -- a hívás utáni bájt: a funkciókód
  mprint(string.format("%04X  RST 30: %02X", ret - 1, readMemory(ret)))
  return false                           -- false: fut tovább
end`),
    luawatch: T(`-- Memóriaírás figyelése: kiírja, ki írt a címre, és csak 00 értéknél áll meg
clearBreakPoints()
local ADDR = 0x0B4F                      -- TVC: BORDER
setBreakPoint(2, ADDR, 2)
function breakPointCallback(t, a, v)
  if t ~= 2 then return true end
  mprint(string.format("%04X: (%04X) = %02X", getPC(), a, v))
  return v == 0
end`),
    calls: T(`// Minden rendszerhívás (RST 30h) naplózása, a gép közben fut tovább
ep.clearBps();
ep.bp(0x0030);
ep.onBreak((info) => {
  if (info.why !== 1 || info.pc !== 0x0030) return false;   // más megállás: maradjon
  const r = ep.regs();
  const ret = ep.peek16(r.SP);                // a hívás utáni cím: a funkciókód
  ep.log(ep.hex(ret - 1, 4), ep.hex(ep.peek(ret), 2), ep.callName(ep.peek(ret)));
  return true;                                // fut tovább
});`),
    type: T(`// Gépelés, várakozás, majd a képernyő utáni állapot
await ep.type('PRINT 6*7\\n');
await ep.wait(500);                           // 0,5 s emulált idő
ep.log('kész, PC =', ep.hex(ep.regs().PC, 4));`),
    watch: T(`// Egy memóriacím írásainak naplózása (cím, érték, ki írta)
const ADDR = 0x0B4F;                          // TVC: BORDER
ep.clearBps();
ep.watch('w', ADDR);
ep.onBreak((info) => {
  if (info.why !== 5) return false;
  ep.log(ep.hex(info.pc, 4), '→', ep.hex(info.addr, 4), '=', ep.hex(info.value, 2), ep.addrName(info.addr));
  return true;
});`),
    cheat: T(`// "Végtelen élet": képkockánként visszaírja az értéket
// (a címet a Kereső füllel lehet megtalálni)
const ADDR = 0x1234, VALUE = 5;
ep.onFrame(() => ep.poke(ADDR, VALUE));`),
    until: T(`// Futás addig, amíg egy feltétel teljesül, utána megállás
await ep.until(() => ep.peek(0x0B16) === 0xFF);   // TVC: STOP_FLAG (CTRL+ESC)
ep.pause();
ep.log('CTRL+ESC megnyomva');`)
  };

  let dbgTimer = 0;
  function dbgShow(on) {
    dbgOpen = on;
    $('debugger').hidden = !on;
    $('btn-debug').classList.toggle('on', on);
    try { localStorage.setItem('ep128web.debugger', on ? '1' : '0'); } catch (e) { }
    clearInterval(dbgTimer);
    if (on) {
      // while running, the views follow the machine a few times a second
      dbgTimer = setInterval(() => { if (!dbgStopped) dbgRefresh(); }, 400);
      dbgRenderBps();
      dbgRefresh();
    }
  }

  function setupDebugger() {
    $('btn-debug').onclick = () => dbgShow(!dbgOpen);
    $('dbg-run').onclick = () => dbgResume(() => api.dbgContinue());
    $('dbg-pause').onclick = () => { if (!dbgStopped) api.dbgPause(); };
    $('dbg-step').onclick = () => dbgResume(() => api.dbgStep());
    $('dbg-over').onclick = dbgStepOver;
    $('dbg-out').onclick = dbgStepOut;
    $('dbg-frame').onclick = dbgFrameStep;
    $('dbg-back').onclick = dbgStepBack;
    $('dbg-find-new').onclick = dbgFindNew;
    $('dbg-find-go').onclick = dbgFindFilter;
    $('dbg-cursor').onclick = () => { if (dbgCursor >= 0) dbgResume(() => api.dbgRunTo(dbgCursor)); };
    $('dbg-follow').onchange = () => dbgRefresh();
    $('dbg-dis-addr').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const a = dbgParseAddr(e.target.value);
      if (!a || a.phys) return;
      dbgDisStart = a.addr & 0xFFFF;
      $('dbg-follow').checked = false;
      dbgRefresh();
    });
    const setMem = () => {
      dbgMemSrc = Number($('dbg-mem-src').value);
      const a = dbgParseAddr($('dbg-mem-addr').value);
      if (!a) return;
      dbgMemAddr = a.addr;
      if (a.phys && dbgMemSrc !== 1) { dbgMemSrc = 1; $('dbg-mem-src').value = '1'; }
      dbgPrevMem = null;
      dbgRefresh();
    };
    $('dbg-mem-addr').addEventListener('keydown', (e) => { if (e.key === 'Enter') setMem(); });
    $('dbg-mem-src').onchange = setMem;
    $('dbg-bp-add').onclick = () => {
      const type = $('dbg-bp-type').value;
      if (type === 'ras') {
        const n = parseInt($('dbg-bp-addr').value, 10);
        if (isNaN(n) || n < 0 || n > 400) { setMessage(T('A raszter-töréspont a képsor száma decimálisan (0–400), a függőleges szinkrontól számolva'), true); return; }
        dbgBps = dbgBps.filter((b) => b.type !== 'ras');
        dbgBps.push({ type, addr: n, cond: $('dbg-bp-cond').value.trim(), on: true, hits: 0 });
        dbgApplyBps(); dbgRenderBps();
        return;
      }
      const cond = $('dbg-bp-cond').value.trim();
      const b = dbgMakeBp(type, $('dbg-bp-addr').value, cond);
      if (!b) {
        setMessage(type.startsWith('io')
          ? T('A port hexadecimális szám (pl. 5F) vagy tartomány (pl. 50-5F)')
          : T('A cím hexadecimális CPU cím (pl. C000) vagy címke, tartomány (pl. C000-FFFF), vagy szegmens:cím a szegmensen belül (pl. FF:0000-3FFF)'), true);
        return;
      }
      if (cond) {
        try { new Function('return (' + cond + ');'); } catch (e) { setMessage(T('Hibás feltétel: ') + e.message, true); return; }
      }
      dbgBps.push(b);
      dbgApplyBps();
      dbgRenderBps();
      dbgRenderDis();
    };
    for (const b of $('dbg-tabs').querySelectorAll('button')) b.onclick = () => dbgSelectTab(b.dataset.tab);
    $('dbg-hist-on').onchange = (e) => { dbgHistOn = e.target.checked; api.dbgHistoryEnable(dbgHistOn ? 1 : 0); dbgRenderTab(); };
    $('dbg-prof-on').onchange = (e) => { dbgProfOn = e.target.checked; api.dbgProfileEnable(dbgProfOn ? 1 : 0); dbgRenderTab(); };
    $('dbg-prof-clear').onclick = () => { api.dbgProfileClear(); dbgRenderTab(); };
    $('dbg-iolog-on').onchange = (e) => { dbgIoLogOn = e.target.checked; api.dbgIoLogEnable(dbgIoLogOn ? 1 : 0); dbgRenderTab(); };
    $('dbg-iolog-filter').oninput = () => dbgRenderTab();
    $('dbg-sym-filter').oninput = () => dbgRenderTab();
    $('dbg-sym-file').onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const text = await f.text();
      const n = dbgLoadSymbols(text);
      try { localStorage.setItem('ep128web.dbgSyms', text.length < 2000000 ? text : ''); } catch (er) { }
      setMessage(f.name + ': ' + n + T(' címke'));
      dbgRefresh();
    };
    $('dbg-sym-clear').onclick = () => {
      dbgLoadSymbols('');
      try { localStorage.removeItem('ep128web.dbgSyms'); } catch (e) { }
      dbgRefresh();
    };
    const monIn = $('dbg-mon-in');
    monIn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        monHistPos = Math.max(0, Math.min(monHist.length, monHistPos + (e.key === 'ArrowUp' ? -1 : 1)));
        monIn.value = monHist[monHistPos] || '';
        return;
      }
      if (e.key !== 'Enter') return;
      const line = monIn.value;
      if (line.trim()) { monHist.push(line); if (monHist.length > 100) monHist.shift(); }
      monHistPos = monHist.length;
      monIn.value = '';
      try {
        if (monExec(line) === 'keep') return;
      } catch (er) {
        monPrint(T('Hiba: ') + er.message);
      }
    });
    $('dbg-script-lang').onchange = (e) => {
      dbgScriptLang = e.target.value;
      try {
        localStorage.setItem('ep128web.dbgScriptLang', dbgScriptLang);
        $('dbg-script').value = localStorage.getItem('ep128web.dbgScript' + (dbgScriptLang === 'lua' ? 'Lua' : '')) || '';
      } catch (er) { }
      dbgScriptLangUi();
    };
    $('dbg-script-run').onclick = () => {
      const code = $('dbg-script').value;
      try { localStorage.setItem('ep128web.dbgScript' + (dbgScriptLang === 'lua' ? 'Lua' : ''), code); } catch (e) { }
      if (dbgScriptLang === 'lua') {
        // the Lua scripting of ep128emu: runs the script, its
        // breakPointCallback stays active until Stop
        const r = api.luaRun(code);
        const out = dbgLuaPoll();
        if (r === 1) dbgScriptLog(T('(breakPointCallback aktív)'));
        else if (r < 0) dbgScriptLog(T('Hiba: ') + lastError());
        else if (!/^Hiba:/m.test(out)) dbgScriptLog(T('(kész)'));
        dbgRenderBps();
        dbgRefresh();
        return;
      }
      // an async function: the script can 'await' ep.wait / ep.until / ep.type
      const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;
      let run;
      try {
        run = new AsyncFunction('ep', code);
      } catch (e) {
        dbgScriptLog(T('Hiba: ') + e.message);
        return;
      }
      run(ep).then((r) => {
        if (r !== undefined) dbgScriptLog(String(r));
        dbgRefresh();
      }, (e) => dbgScriptLog(T('Hiba: ') + (e && e.message || e)));
      dbgRefresh();
    };
    $('dbg-script-stop').onclick = dbgScriptStop;
    $('dbg-sw-reset').onclick = () => { dbgCycSw = api.dbgCycles(); dbgRenderTiming(); };
    const addWatch = () => {
      const t = $('dbg-watch-in').value.trim();
      if (!t) return;
      dbgWatches.push(t);
      dbgWatchSave();
      $('dbg-watch-in').value = '';
      dbgRenderWatch();
    };
    $('dbg-watch-add').onclick = addWatch;
    $('dbg-watch-in').addEventListener('keydown', (e) => { if (e.key === 'Enter') addWatch(); });
    $('dbg-trace-on').onchange = (e) => { dbgTraceOn = e.target.checked; api.dbgTraceEnable(dbgTraceOn ? 1 : 0); dbgRenderTab(); };
    $('dbg-trace-save').onclick = () => {
      const l = dbgTraceLines(65536, true);
      dbgDownload('nyomkovetes.txt', new Blob(['; ' + machine.name + T(' – az utolsó ') + l.length + T(' utasítás (a regiszterek az utasítás előtt)\n') + l.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
    };
    $('dbg-src-load').onclick = () => $('dbg-src-file').click();
    $('dbg-src-file').onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const t = await f.text();
      const n = dbgLoadListing(t);
      try { localStorage.setItem('ep128web.dbgListing', t); } catch (er) { }
      setMessage(f.name + ': ' + n + T(' cím a listában'));
      dbgRefresh();
      dbgRenderTab();
    };
    $('dbg-src-clear').onclick = () => { dbgSrc = null; try { localStorage.removeItem('ep128web.dbgListing'); } catch (e) { } dbgRefresh(); dbgRenderTab(); };
    setupGfx();
    $('dbg-script-example').onchange = (e) => {
      const t = DBG_SCRIPT_EXAMPLES[e.target.value];
      e.target.value = '';
      if (!t) return;
      const box = $('dbg-script');
      if (box.value.trim() && !confirm(T('Lecseréled a szkriptet a példára?'))) return;
      box.value = t;
    };
    $('dbg-script-save').onclick = () => {
      const blob = new Blob([$('dbg-script').value], { type: 'text/javascript' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ep128web-szkript.' + (dbgScriptLang === 'lua' ? 'lua' : 'js');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('dbg-script-load').onclick = () => $('dbg-script-file').click();
    $('dbg-script-file').onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) $('dbg-script').value = await f.text();
    };
    try { $('dbg-script').value = localStorage.getItem('ep128web.dbgScript' + (dbgScriptLang === 'lua' ? 'Lua' : '')) || ''; } catch (e) { }
    dbgScriptLangUi();
    // shortcuts while the focus is in the debugger
    $('debugger').addEventListener('keydown', (e) => {
      if (isTextInput(e.target)) return;
      const k = { F5: 'dbg-run', F10: 'dbg-over', F11: 'dbg-step', F4: 'dbg-cursor' }[e.code];
      if (k) {
        e.preventDefault();
        e.stopPropagation();
        $(k).click();
      } else if (e.code === 'F9' && dbgCursor >= 0) {
        e.preventDefault();
        e.stopPropagation();
        dbgToggleExecBp(dbgCursor);
      }
    });
    dbgApplyBps();
    let t = 'mon';
    try { t = localStorage.getItem('ep128web.dbgTab') || 'mon'; } catch (e) { }
    dbgSelectTab(t);
    monPrint(T('ep128emu monitor – ? = súgó'));
    let on = false;
    try { on = localStorage.getItem('ep128web.debugger') === '1'; } catch (e) { }
    if (on) dbgShow(true);
  }

  // --------------------------------------------------------------------------
  // Main loop

  let lastTime = 0;
  let lastTapePos = -1;
  let tapeFast = true;
  let speedAccUs = 0, speedAccMs = 0;
  let audioLevelSmooth = -1;      // seconds of audio buffered, smoothed
  // 50 Hz frame sync (View menu): the machine runs whole frames, each one
  // right before a refresh of the monitor (on a 50 / 100 Hz monitor every
  // frame is shown once); the time not run yet, the length of a frame
  let frameSync = false;
  try { frameSync = localStorage.getItem('ep128web.frameSync') === '1'; } catch (e) { }
  let tvcBw = false;
  try { tvcBw = localStorage.getItem('ep128web.tvcBw') === '1'; } catch (e) { }
  function applyTvcBw() {
    if (api && api.setTvcBw) api.setTvcBw(tvcBw ? 1 : 0);
    if (ready) drawVideo();
  }
  let syncAccUs = 0, syncFrameUs = 20000;
  let refreshMs = 0;              // the monitor's refresh interval, smoothed
  // runs n frames of the machine: each until its picture is ready
  function runSyncFrames(n) {
    let ran = 0;
    for (let k = 0; k < n; k++) {
      const fc = api.frameCount();
      let t = 0;
      while (api.frameCount() === fc && t < 40000 && !api.dbgState()) {
        check(api.run(1000), T('emuláció'));
        t += 1000;
      }
      if (t < 40000) syncFrameUs = syncFrameUs * 0.9 + t * 0.1;
      ran += t;
      if (api.dbgState()) break;
    }
    return ran;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = lastTime ? now - lastTime : 16.7;
    lastTime = now;
    if (dt > 100) dt = 100;             // tab was in the background
    refreshMs = refreshMs ? refreshMs * 0.98 + dt * 0.02 : dt;
    if (!ready || paused) return;
    if (manualMode) {
      // a program drives the machine (ep.manual): it runs only in
      // ep.runFrames(), and for what an async ep call waits for (typing,
      // ep.wait / until / press, the prompt), in whole 20 ms frames
      if (epPending()) runFramesNow(5);
      return;
    }
    if (dbgStopped) {
      // stopped in the debugger, until it continues (or a reset / new
      // machine / snapshot starts the machine again)
      if (api.dbgState()) return;
      dbgStopped = false;
      dbgRefresh();
    } else if (api.dbgState()) {
      dbgHandleStops();                 // a stop left from the last frame
      if (dbgStopped) return;
    }
    pollGamepads();

    let us = dt * 1000;
    if (speed !== 1 && !turbo) {
      us *= speed;                      // the sound is off at other speeds
    } else if (audioRunning && !turbo) {
      // keep about 60 ms of audio buffered. The speed is only nudged (at most
      // 0.5 %, from a smoothed buffer level): bigger steps change the pitch
      // audibly, like a dragging tape. Only an almost empty buffer (e.g.
      // after the tab was in the background) gets a faster catch-up.
      const buffered = audioLevel / sampleRate;
      audioLevelSmooth = audioLevelSmooth < 0 ? buffered : audioLevelSmooth * 0.95 + buffered * 0.05;
      if (buffered < 0.01) us *= 1.03;
      else us *= 1 + Math.max(-0.005, Math.min(0.005, (0.06 - audioLevelSmooth) * 0.1));
    }
    us = Math.round(us);

    // fast tape loading: run at full speed while the tape is moving
    let tapeMoving = false;
    if (tapeName && tapeFast) {
      const pos = api.tapePosition();
      tapeMoving = (pos !== lastTapePos);
      lastTapePos = pos;
    }

    try {
      if (turbo || autoTask || tapeMoving) {
        // run as fast as possible within a fixed time budget per frame
        const t0 = performance.now();
        us = 0;
        do {
          const done = autoTask ? runAutoTask(20000) : 0;
          if (done < 20000) check(api.run(20000 - done), T('emuláció'));
          vrecPump();
          api.audioClear();
          us += 20000;
          // the video encoder keeps up with turbo: a smaller step then
        } while (performance.now() - t0 < 14 && !api.dbgState() && !(vrec && vrec.venc.encodeQueueSize > 12));
      } else {
        if (frameSync && speed === 1) {
          // whole frames: as many as the time since the last refresh holds
          // (rounded: on a 50 Hz monitor one per refresh)
          // (with a wide dead band: a frame is skipped or doubled only when
          // the difference has grown to almost a whole frame, i.e. rarely)
          syncAccUs += us;
          const P = syncFrameUs;
          if (syncAccUs > 4 * P) syncAccUs = P;      // after a stall
          const n = syncAccUs < 0.1 * P ? 0 : syncAccUs < 1.9 * P ? 1 : Math.floor(syncAccUs / P + 0.1);
          us = n > 0 ? runSyncFrames(n) : 0;
          syncAccUs = Math.max(-P, syncAccUs - us);
        } else if (us > 0) {
          check(api.run(us), T('emuláció'));
        }
        if (speed !== 1) {
          vrecPump();
          api.audioClear();
        }
      }
    } catch (e) {
      // a WebAssembly error stops the emulator for good: say so
      console.error(e);
      paused = true;
      ready = false;
      $('btn-pause').classList.add('on');
      setMessage(T('Az emulátor hibára futott (') + T(String(e.message || e)).slice(0, 80) +
                 T(') – töltsd újra az oldalt. A pendrive tartalma megmarad.'), true);
      return;
    }
    emulatedUs += us;
    tvcDefDevTick();
    rewindTick(us);
    dbgFrameTick(us);
    dbgHandleStops();
    aiKeysTick();
    if (!dbgStopped) dbgScriptFrame(us);
    // ep128emu runs the floppy drives' motor-off timer (and writes the
    // buffered track to the image) when it is asked for the LED state, once
    // per 2 ms timeslice, like its own VM thread does
    ledAccUs += us;
    for (let k = 0; ledAccUs >= 2000 && k < 1000; k++) {
      ledAccUs -= 2000;
      ledState = api.ledState();
    }
    processKeyQueue();
    speedAccUs += us;
    speedAccMs += dt;

    // audio
    vrecPump();
    const nFrames = api.audioFrames();
    if (nFrames > 0 && audioRec) {
      // the full emulated sound, whatever the volume, mute or turbo
      const p = api.audioBuffer() >> 2;
      audioRec.chunks.push(M.HEAPF32.slice(p, p + nFrames * 2));
      audioRec.frames += nFrames;
    }
    if (nFrames > 0) {
      if (audioRunning && !turbo && !autoTask && !tapeMoving && audioNode) {
        const p = api.audioBuffer() >> 2;
        const samples = M.HEAPF32.slice(p, p + nFrames * 2);
        if (outGain < 1) for (let i = 0; i < samples.length; i++) samples[i] *= outGain;
        audioNode.port.postMessage(samples);
      }
      api.audioClear();
    }

    drawVideo();

    if (speedAccMs >= 500) {
      $('st-speed').textContent = T('Sebesség: ') + Math.round(speedAccUs / speedAccMs / 10) + '%';
      speedAccUs = 0;
      speedAccMs = 0;
      updateStatus();
    }
  }

  // the emulator's picture on the canvas (when a new frame is ready)
  function drawVideo() {
    const fc = api.frameCount();
    if (fc !== lastFrameCount) {
      lastFrameCount = fc;
      const p = api.frameBuffer();
      imageData.data.set(M.HEAPU8.subarray(p, p + imageData.data.length));
      ctx.putImageData(imageData, -cropX, 0);
      if (screenFxOn) screenFx.render(canvas);
      if (videoRec) drawRecCanvas();
    }
  }

  // ep.runFrames(): n frames of 20 ms emulated time at once, as fast as
  // possible (without sound), with everything a frame does; stops early when
  // the debugger stops the machine. Returns the number of frames run.
  // opts.perFrame(i): the keys held in frame i (see aiKeyNames); the keys
  // of ep.input() are held in every frame. Both are released at the end.
  function runFramesNow(n, opts) {
    if (epInBreak) throw new Error('runFrames / measure cannot run inside onBreak (return true to continue instead)');
    if (dbgStopped && !api.dbgState()) {
      dbgStopped = false;               // started again (reset, new machine, snapshot)
      dbgRefresh();
    }
    const perFrame = opts && typeof opts.perFrame === 'function' ? opts.perFrame : null;
    const input = aiInputNext;
    aiInputNext = null;
    if (input) aiSetFrameKeys(input);
    let i = 0;
    try {
      i = runFramesLoop(n, perFrame);
    } finally {
      if (input || perFrame) aiSetFrameKeys([]);
    }
    return i;
  }
  function runFramesLoop(n, perFrame) {
    let i = 0;
    while (i < n && ready && !dbgStopped) {
      if (api.dbgState()) {
        dbgHandleStops();
        if (dbgStopped) break;
      }
      if (perFrame) {
        const st = perFrame(i);
        if (st !== undefined && st !== null) aiSetFrameKeys(st);
      }
      const done = autoTask ? runAutoTask(20000) : 0;
      if (done < 20000) check(api.run(20000 - done), T('emuláció'));
      vrecPump();
      api.audioClear();
      i++;
      emulatedUs += 20000;
      tvcDefDevTick();
      rewindTick(20000);
      dbgFrameTick(20000);
      dbgHandleStops();
      aiKeysTick();
      if (!dbgStopped) dbgScriptFrame(20000);
      ledAccUs += 20000;
      for (let k = 0; ledAccUs >= 2000 && k < 1000; k++) {
        ledAccUs -= 2000;
        ledState = api.ledState();
      }
      processKeyQueue();
    }
    drawVideo();
    return i;
  }

  function updateStatus() {
    pollDemo();
    checkCard256Early();
    if (tapeName) {
      const pos = api.tapePosition(), len = api.tapeLength();
      const fmt = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
      $('st-tape').textContent = T('Magnó: ') + fmt(pos) + ' / ' + fmt(len);
      if ($('tape-pos')) $('tape-pos').textContent = fmt(pos) + ' / ' + fmt(len);
    } else {
      $('st-tape').textContent = '';
      if ($('tape-pos')) $('tape-pos').textContent = '';
    }
    showTapeState();
  }
  // the recorder's state on the tape panel: which button is pressed, and
  // whether the motor runs (the machine switches it: LOAD / SAVE)
  function showTapeState() {
    const el = $('tape-state');
    if (!el || !api || !api.tapeState) return;
    const st = tapeName && ready ? api.tapeState() : 0;
    const play = (st & 1) !== 0, rec = (st & 2) !== 0, motor = (st & 4) !== 0;
    let text = '', cls = '';
    if (tapeName) {
      if (rec) {
        text = motor ? T('● Felvétel – forog a szalag') : T('● Felvétel – vár: a motort a gép indítja (SAVE)');
        cls = motor ? 'rec' : '';
      } else if (play) {
        text = motor ? T('▶ Lejátszás – forog a szalag') : T('▶ Lejátszás – vár: a motort a gép indítja (LOAD)');
        cls = motor ? 'run' : '';
      } else {
        text = T('■ Áll');
      }
    }
    if (el.textContent !== text) el.textContent = text;
    el.className = 'tape-state' + (cls ? ' ' + cls : '');
    $('tape-play').classList.toggle('on', play && !rec);
    $('tape-rec').classList.toggle('on', rec);
  }

  // --------------------------------------------------------------------------
  // start counter (Help, last line): the page loads in a browser and through
  // the MCP server (its init script sets __ep128webLocal), counted at
  // abacus.jasoncameron.dev; only the live site counts (not PR previews or
  // local builds), the others only read the numbers
  const COUNTER = 'https://abacus.jasoncameron.dev/';
  const COUNTER_NS = 'kks2003-ep128web';
  async function startCounter() {
    const el = $('help-stats');
    if (!el || !window.fetch) return;
    const mine = window.__ep128webLocal ? 'mcp' : 'web';
    const live = location.hostname === 'kks2003.github.io' && /^\/Ep128web\/(index\.html)?$/.test(location.pathname);
    const one = async (key, hit) => {
      try {
        const r = await fetch(COUNTER + (hit ? 'hit/' : 'get/') + COUNTER_NS + '/' + key, { cache: 'no-store' });
        const j = await r.json();
        return typeof j.value === 'number' ? j.value : 0;
      } catch (e) { return null; }
    };
    const [web, mcp] = await Promise.all([one('web', live && mine === 'web'), one('mcp', live && mine === 'mcp')]);
    if (web === null && mcp === null) return;
    const n = (v) => (v === null ? '?' : v.toLocaleString(LOCALE));
    el.textContent = F(T('Indítások – weboldal / MCP: {0} / {1}'), n(web), n(mcp));
    el.title = T('Hányszor töltötték be az oldalt böngészőben, illetve az MCP-szerveren át (AI)');
    el.hidden = false;
  }

  async function main() {
    startCounter();
    // the build id makes the browser fetch the new .wasm after an update
    const buildMeta = document.querySelector('meta[name="build"]');
    const buildV = buildMeta && !buildMeta.content.startsWith('__') ? buildMeta.content : '';
    M = await createEp128Module({
      locateFile: (path, prefix) => prefix + path + (buildV ? '?v=' + buildV : ''),
      print: (s) => console.log(s),
      printErr: (s) => console.warn(s)
    });
    M.epPickFile = pickFileForMachine;
    setInterval(refreshFilesList, 2000);
    const c = (name, ret, args) => M.cwrap(name, ret, args);
    // TVC snapshots keep only the upper half of segments 2 and 4, but the
    // extension ROM and the FILE: card's ROM are in their lower half: they are
    // loaded again after a snapshot (else the IRQ routine, calling the cards'
    // ROMs, runs garbage: the machine froze after a quick load with FILE: and
    // VT-DOS in the ports)
    const withTvcRoms = (f) => (...a) => {
      const r = f(...a);
      if (r === 0 && machine && machine.type === 1) {
        for (const [file, segments] of machineROMs(machine)) {
          segments.forEach((seg, i) => {
            if (seg === 0x02 || seg === 0x04) api.loadRom(seg, '/roms/' + file, i * 16384);
          });
        }
      }
      return r;
    };
    // a new program / machine state: the debugger cannot step back past it
    const newState = (f) => (...a) => { dbgUndoClear(); return f(...a); };
    api = {
      lastError: c('ep_last_error', 'number', []),
      init: c('ep_init', 'number', ['number']),
      setMachineType: newState(c('ep_set_machine_type', 'number', ['number'])),
      fileMachineType: c('ep_file_machine_type', 'number', ['string']),
      resetMemory: c('ep_reset_memory', 'number', ['number']),
      loadRom: c('ep_load_rom', 'number', ['number', 'string', 'number']),
      reset: ((f) => (...a) => { const r = f(...a); scheduleTvcDefDev(); return r; })(newState(c('ep_reset', 'number', ['number']))),
      run: c('ep_run', 'number', ['number']),
      setKey: c('ep_set_key', null, ['number', 'number']),
      amigaMouse: c('ep_amiga_mouse', null, ['number', 'number', 'number']),
      amigaMouseEnable: c('ep_amiga_mouse_enable', null, ['number', 'number']),
      setCpuFrequency: c('ep_set_cpu_frequency', null, ['number']),
      epSdext: c('ep_ep_sdext', 'number', ['number', 'string']),
      frameBuffer: c('ep_frame_buffer', 'number', []),
      frameCount: c('ep_frame_count', 'number', []),
      frameIndex: c('ep_frame_index', 'number', []),
      dbgWaitCycles: c('ep_dbg_wait_cycles', 'number', []),
      dbgCycprofStart: c('ep_dbg_cycprof_start', null, []),
      dbgCycprofStop: c('ep_dbg_cycprof_stop', null, []),
      dbgCycprof: c('ep_dbg_cycprof', 'number', []),
      dbgCycprofBuf: c('ep_dbg_cycprof_buf', 'number', []),
      frameWidth: c('ep_frame_width', 'number', []),
      frameHeight: c('ep_frame_height', 'number', []),
      audioBuffer: c('ep_audio_buffer', 'number', []),
      audioFrames: c('ep_audio_frames', 'number', []),
      audioClear: c('ep_audio_clear', null, []),
      audioPos: c('ep_audio_pos', 'number', []),
      vcap: c('ep_vcap', null, ['number']),
      vcapCount: c('ep_vcap_count', 'number', []),
      vcapFrame: c('ep_vcap_frame', 'number', ['number']),
      vcapPos: c('ep_vcap_pos', 'number', ['number']),
      vcapDrop: c('ep_vcap_drop', null, ['number']),
      vcapLost: c('ep_vcap_lost', 'number', []),
      setVolume: c('ep_set_volume', null, ['number']),
      loadSnapshot: newState(withTvcRoms(c('ep_load_snapshot', 'number', ['string']))),
      saveCardState: c('ep_save_card_state', 'number', ['string']),
      loadCardState: newState(c('ep_load_card_state', 'number', ['string'])),
      loadSnapshotKeepUndo: withTvcRoms(c('ep_load_snapshot', 'number', ['string'])),
      saveSnapshot: c('ep_save_snapshot', 'number', ['string']),
      saveSnapshotWeb: c('ep_save_snapshot_web', 'number', ['string', 'string']),
      setDisk: c('ep_set_disk', 'number', ['number', 'string']),
      setTape: c('ep_set_tape', 'number', ['string']),
      tapeCommand: c('ep_tape_command', 'number', ['number']),
      tapePosition: c('ep_tape_position', 'number', []),
      tapeState: c('ep_tape_state', 'number', []),
      tapeLength: c('ep_tape_length', 'number', []),
      ledState: c('ep_led_state', 'number', []),
      readMemory: c('ep_read_memory', 'number', ['number']),
      writeMemory: c('ep_write_memory', null, ['number', 'number']),
      unpackRoms: c('ep_unpack_rom_package', 'number', ['string', 'string']),
      setTvcSlot: c('ep_set_tvc_slot', null, ['number', 'number']),
      loadTvcCardFlash: c('ep_load_tvc_card_flash', 'number', ['string']),
      cardPutFile: c('ep_tvc_card_put_file', 'number', ['string', 'string']),
      setMouse: c('ep_set_mouse', null, ['number', 'number', 'number', 'number']),
      cardMouse: c('ep_card_mouse', null, ['number']),
      cardFw: c('ep_card_fw', 'number', ['number']),
      cardTiming: c('ep_card_timing', 'number', ['number']),
      cardEarly: c('ep_card_early', 'number', ['number']),
      sdInsert: c('ep_sd_insert', 'number', ['number']),
      sdList: c('ep_sd_list', 'string', ['string']),
      sdPut: c('ep_sd_put', 'number', ['string', 'string']),
      sdGet: c('ep_sd_get', 'number', ['string', 'string']),
      sdMkdir: c('ep_sd_mkdir', 'number', ['string']),
      sdDelete: c('ep_sd_delete', 'number', ['string']),
      sdChdir: c('ep_sd_chdir', 'number', ['string']),
      sdInfo: c('ep_sd_info', 'number', ['number']),
      nanosdParam: c('ep_nanosd_param', 'number', ['number', 'number']),
      tapeCue: c('ep_tape_cue', 'number', ['number']),
      demoRecord: c('ep_demo_record', 'number', ['number', 'string']),
      demoState: c('ep_demo_state', 'number', []),
      cardUsb: c('ep_tvc_card_usb', 'number', ['number']),
      cardSelectDrive: c('ep_tvc_card_select_drive', null, ['number']),
      usbList: c('ep_usb_list', 'string', ['string']),
      usbPut: c('ep_usb_put', 'number', ['string', 'string']),
      usbGet: c('ep_usb_get', 'number', ['string', 'string']),
      usbMkdir: c('ep_usb_mkdir', 'number', ['string']),
      usbDelete: c('ep_usb_delete', 'number', ['string']),
      usbChdir: c('ep_usb_chdir', 'number', ['string']),
      usbInfo: c('ep_usb_info', 'number', ['number']),
      setTvcExtJoy: c('ep_set_tvc_ext_joy', null, ['number', 'number']),
      gamecardRom: c('ep_gamecard_rom', 'number', ['number']),
      setTvcBw: c('ep_set_tvc_bw', null, ['number']),
      getTvcBw: c('ep_get_tvc_bw', 'number', []),
      set2dfx: c('ep_set_2dfx', null, ['number']),
      set2dfxSid: c('ep_set_2dfx_sid_model', null, ['number']),
      dbgState: c('ep_dbg_state', 'number', []),
      dbgInfo: c('ep_dbg_info', 'string', []),
      dbgPause: c('ep_dbg_pause', null, []),
      dbgContinue: c('ep_dbg_continue', null, []),
      dbgStep: c('ep_dbg_step', null, []),
      dbgRunTo: c('ep_dbg_run_to', null, ['number']),
      dbgSetBp: c('ep_dbg_set_bp', null, ['number', 'number']),
      dbgClearBps: c('ep_dbg_clear_bps', null, []),
      dbgWatchClear: c('ep_dbg_watch_clear', null, []),
      dbgWatchAdd: c('ep_dbg_watch_add', null, ['number', 'number', 'number', 'number']),
      dbgSetBpRange: c('ep_dbg_set_bp_range', null, ['number', 'number', 'number']),
      dbgWatchRange: c('ep_dbg_watch_range', null, ['number', 'number', 'number', 'number', 'number', 'number']),
      dbgRegs: c('ep_dbg_regs', 'string', []),
      dbgSetReg: c('ep_dbg_set_reg', null, ['number', 'number']),
      dbgDisasm: c('ep_dbg_disasm', 'string', ['number', 'number']),
      dbgDisasmPhys: c('ep_dbg_disasm_phys', 'string', ['number', 'number', 'number']),
      dbgMem: c('ep_dbg_mem', 'number', ['number', 'number', 'number']),
      dbgPoke: c('ep_dbg_poke', null, ['number', 'number', 'number']),
      dbgMemValid: c('ep_dbg_mem_valid', 'number', ['number']),
      dbgAssemble: c('ep_dbg_assemble', 'number', ['string']),
      dbgIoRegs: c('ep_dbg_io_regs', 'string', []),
      dbgOut: c('ep_dbg_out', null, ['number', 'number']),
      dbgHistoryEnable: c('ep_dbg_history_enable', null, ['number']),
      dbgHistory: c('ep_dbg_history', 'string', ['number']),
      dbgProfileEnable: c('ep_dbg_profile_enable', null, ['number']),
      dbgProfileClear: c('ep_dbg_profile_clear', null, []),
      dbgProfile: c('ep_dbg_profile', 'number', []),
      dbgIoLogEnable: c('ep_dbg_iolog_enable', null, ['number']),
      dbgCard256Gfx: c('ep_dbg_card256_gfx', 'string', []),
      dbgCycles: c('ep_dbg_cycles', 'number', []),
      dbgVideoLine: c('ep_dbg_video_line', 'number', []),
      dbgVideoFrame: c('ep_dbg_video_frame', 'number', []),
      dbgRaster: c('ep_dbg_raster', null, ['number']),
      dbgTraceEnable: c('ep_dbg_trace_enable', null, ['number']),
      dbgTrace: c('ep_dbg_trace', 'number', ['number']),
      dbgTraceBuf: c('ep_dbg_trace_buf', 'number', []),
      dbgTraceExt: c('ep_dbg_trace_ext', 'number', ['number']),
      dbgTraceExtBuf: c('ep_dbg_trace_ext_buf', 'number', []),
      dbgTraceRange: c('ep_dbg_trace_range', null, ['number', 'number']),
      dbgBeam: c('ep_dbg_beam', 'number', []),
      dbgTiming: c('ep_dbg_timing', 'number', []),
      dbgSetTiming: c('ep_dbg_set_timing', null, ['number', 'number', 'number', 'number', 'number', 'number', 'number', 'number']),
      dbgTimingVars: c('ep_dbg_timing_vars', 'number', []),
      dbgTimingVarsBuf: c('ep_dbg_timing_vars_buf', 'number', []),
      dbgSetTimingVars: c('ep_dbg_set_timing_vars', null, ['number']),
      dbgMeasureStart: c('ep_dbg_measure_start', null, ['number', 'number', 'number', 'number', 'number']),
      dbgMeasureStop: c('ep_dbg_measure_stop', null, []),
      dbgMeasureCount: c('ep_dbg_measure_count', 'number', []),
      dbgMeasureKept: c('ep_dbg_measure_kept', 'number', []),
      dbgMeasureSamples: c('ep_dbg_measure_samples', 'number', []),
      luaRun: c('ep_lua_run', 'number', ['string']),
      luaStop: c('ep_lua_stop', null, []),
      luaActive: c('ep_lua_active', 'number', []),
      luaOutput: c('ep_lua_output', 'string', []),
      dbgIoLog: c('ep_dbg_iolog', 'string', ['number']),
      dbg2dfx: c('ep_dbg_2dfx', 'string', []),
      dbgCard256: c('ep_dbg_card256', 'string', []),
      dbgSound: c('ep_dbg_sound', 'string', [])
    };
    for (const d of ['/roms', '/files', '/tmp', '/disk', '/diskb', '/tape']) ensureDir(d);

    await setupAudio();
    check(api.init(sampleRate), T('indítás'));

    const w = api.frameWidth(), h = api.frameHeight();
    canvas.width = w;
    canvas.height = h;
    imageData = ctx.createImageData(w, h);
    $('screen-wrap').style.setProperty('--lines', String(h));
    updateScreenCrop();

    // ROMs: epfileio.rom ships with ep128emu (GPL); the rest come from the
    // user's ROM package, stored in IndexedDB, or from roms/ on the server
    for (const f of ['epfileio.rom', 'tvcfileio.rom']) {
      try {
        const r = await fetch(f);
        if (r.ok) M.FS.writeFile('/roms/' + f, new Uint8Array(await r.arrayBuffer()));
      } catch (e) { }
    }
    const stored = await db.getAll();
    for (const [key, value] of stored) {
      try {
        if (key === 'pkg') installROMPackage(value);
        else if (key.startsWith('rom:')) M.FS.writeFile('/roms/' + key.slice(4), value);
        else if (key === 'usbfiles') usbSaved = value;
        else if (key === 'sdfiles') sdSaved = value;
        else if (key.startsWith('disk:')) restoreDisk(key, value);
        else if (key.startsWith('qs:') && +key.slice(3) < QS_SLOTS) quickSaves[+key.slice(3)] = value;
        else if (key === 'resume') resumeState = value;
        else if (key === 'cardflash') {
          try { M.FS.mkdir('/card'); } catch (e) { }
          M.FS.writeFile('/card/flash.bin', value);
          cardFlashLoaded = (api.loadTvcCardFlash('/card/flash.bin') === 0);
        }
      } catch (e) { console.warn(e); }
    }
    renderQuickSaves();
    if (!fileExists('/roms/exos21.rom')) {
      // the ROM package: from the page's own site first (the GitHub build
      // puts it there, scripts/fetch_roms.sh), then from tvc.homeserver.hu
      const romUrls = [
        'roms/ep128emu_roms-2.0.11.bin',
        'https://tvc.homeserver.hu/dl.php?file=ep128emu_roms-2.0.11.bin'
      ];
      const fails = [];
      let got = false;
      for (const url of romUrls) {
        const host = /^https?:/.test(url) ? new URL(url).host : location.host;
        try {
          const r = await fetch(url);
          if (r.ok) {
            const buf = new Uint8Array(await r.arrayBuffer());
            if (installROMPackage(buf) > 0) {
              db.put('pkg', buf);
              got = true;
              break;
            }
            fails.push(host + ': ' + T('nem ROM-csomag'));
          } else {
            fails.push(host + ': HTTP ' + r.status);
          }
        } catch (e) {
          // the browser tells no more: no connection, the server's
          // certificate (e.g. an incomplete chain) or CORS
          fails.push(host + ': ' + T('nem érhető el'));
        }
      }
      if (!got) showRomDownloadFail(fails);
    }

    restoreDiskActive();
    renderDrives();

    const share = readShareHash();
    let id = null;
    try { id = localStorage.getItem('ep128web.machine'); } catch (e) { }
    id = MACHINE_ALIASES[id] || id;
    machine = MACHINES.find((m) => m.id === id) || MACHINES.find((m) => m.id === DEFAULT_TVC);
    if (machine.type === 1 && !machine.cart) userTvc = machine.id;
    setupUI();
    listFiles();
    loadNanoParams();                 // the NanoSD card's settings, before it starts
    applyMachine(machine);
    if (audioCtx && audioCtx.state !== 'running') $('click-hint').hidden = false;
    else resumeAudio();
    canvas.focus({ preventScroll: true });
    requestAnimationFrame(frame);
    setupPwa();
    resumeAfterReload();
    // the link's program: now, or once the ROMs are given (the "Missing
    // ROMs" window)
    if (share && ready) runShare(share);
    else if (share) pendingShare = share;
  }
  let pendingShare = null;

  // --- settings export / import ---
  // localStorage ep128web.* and optionally the stored disks, quick saves,
  // pendrive and card flash (not the ROMs); byte arrays as base64
  const CFG_FORMAT = 'ep128web-settings';
  const cfgDataKey = (k) => /^(disk:|qs:)/.test(k) || k === 'usbfiles' || k === 'sdfiles' || k === 'cardflash';
  function b64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(str) {
    const s = atob(str);
    const u8 = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }
  async function cfgExport(withData) {
    persistDrives();
    const settings = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith('ep128web.')) settings[k] = localStorage.getItem(k);
    }
    const out = { format: CFG_FORMAT, version: 1, time: new Date().toISOString(), settings };
    if (withData) {
      out.data = {};
      for (const [k, v] of await db.getAll()) if (cfgDataKey(k)) out.data[k] = v;
    }
    const json = JSON.stringify(out, (k, v) => (v instanceof Uint8Array ? { $u8: b64(v) } : v));
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    download(new TextEncoder().encode(json), 'ep128web-beallitasok-' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '.json');
  }
  async function cfgImport(file) {
    let cfg;
    try {
      cfg = JSON.parse(await file.text(), (k, v) => (v && typeof v === 'object' && typeof v.$u8 === 'string' ? unb64(v.$u8) : v));
    } catch (e) {
      throw new Error(T('nem olvasható JSON fájl'));
    }
    if (!cfg || cfg.format !== CFG_FORMAT || !cfg.settings) throw new Error(T('nem Ep128web beállításfájl'));
    const n = Object.keys(cfg.data || {}).length;
    if (!window.confirm(T('A mostani beállítások') + (n ? T(' és a fájlban lévő lemezek/mentések') : '') +
                        T(' felülíródnak, és az oldal újratöltődik. Mehet?'))) return;
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    for (const k of keys) if (k.startsWith('ep128web.')) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(cfg.settings)) if (k.startsWith('ep128web.')) localStorage.setItem(k, String(v));
    if (n) {
      // the disks and quick saves of the file replace the stored ones
      for (const [k] of await db.getAll()) if (cfgDataKey(k) && !(k in cfg.data)) await db.del(k);
      for (const [k, v] of Object.entries(cfg.data)) if (cfgDataKey(k)) await db.put(k, v);
    }
    db.freeze();
    location.reload();
  }
  function setupSettingsIO() {
    $('cfg-export').onclick = () => cfgExport($('cfg-data').checked).catch((e) => setMessage(T('Exportálás: ') + T(T(String(e.message || e))), true));
    $('cfg-import').onchange = (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) cfgImport(f).catch((err) => setMessage(T('Importálás: ') + T(T(String(err.message || err))), true));
    };
  }

  // --- shareable link: #m=machine&s=TVC slots&fx=1, and the program:
  // p=catalog file name, url=address of a file, or f=the file itself
  // (deflate-raw, base64url) with n=its name
  let shareSrc = null;
  const SHARE_MAX = 60000;          // characters of an embedded file
  async function zipStream(u8, how) {
    const s = new Blob([u8]).stream().pipeThrough(how === 'in' ? new DecompressionStream('deflate-raw') : new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  const b64url = (u8) => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = (str) => unb64(str.replace(/-/g, '+').replace(/_/g, '/'));
  // the parameters of the link the page was opened with (removed from the
  // address, so that a reload does not start the program again)
  function readShareHash() {
    if (location.hash.length < 3) return null;
    const q = new URLSearchParams(location.hash.slice(1));
    if (!['m', 'p', 'f', 'url'].some((k) => q.has(k))) return null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    const m = q.get('m');
    if (m && MACHINES.some((x) => x.id === m)) {
      try { localStorage.setItem('ep128web.machine', m); } catch (e) { }
    } else if (q.get('p')) {
      // a catalog program without a machine (e.g. from the game pages of
      // tvc.homeserver.hu): a TVC without a cartridge, the catalog item's
      // title then picks 64k+ / VT-DOS / UPM and the cards
      let cur = null;
      try { cur = localStorage.getItem('ep128web.machine'); } catch (e) { }
      const cm = MACHINES.find((x) => x.id === (MACHINE_ALIASES[cur] || cur));
      if (!cm || cm.type !== 1 || cm.cart) {
        try { localStorage.setItem('ep128web.machine', plainTvc().id); } catch (e) { }
      }
    }
    if (q.has('s')) {
      const v = q.get('s').split(',').map(Number);
      if (validTvcSlots(v)) {
        tvcSlots = v;
        try { localStorage.setItem('ep128web.tvcSlots', JSON.stringify(v)); } catch (e) { }
      }
    }
    if (q.has('fx')) {
      const lm = MACHINES.find((x) => x.id === (MACHINE_ALIASES[q.get('m')] || q.get('m')));
      setFxFor(lm || machine, q.get('fx') === '1');
    }
    return q;
  }
  async function runShare(q) {
    startWanted = q.get('start') || null;
    linkAutorun = q.has('ar') ? q.get('ar') === '1' : null;
    inShare = true;
    try {
      if (q.get('p')) {
        const name = q.get('p');
        for (let i = 0; i < 50 && !catalogState.items.length; i++) await new Promise((r) => setTimeout(r, 200));
        // with m= the link's machine and cards are kept (the catalog does not pick others)
        await launchCatalogItem(catalogState.items.find((x) => x.file_name === name) ||
                                { file_name: name, title: q.get('t') || name },   // t: the title (its tags pick the machine)
                                q.has('m'));
      } else if (q.get('f')) {
        const name = q.get('n') || 'program';
        await loadFiles([new File([await zipStream(unb64url(q.get('f')), 'in')], name)]);
      } else if (q.get('url')) {
        const url = q.get('url');
        setMessage(T('Program letöltése…'));
        let r;
        try {
          r = await fetchRemote(url);
        } catch (e) {
          if (!e.remote) throw e;
          remoteFail(url, e);
          return;
        }
        // the name: n=, the server's Content-Disposition (if it lets the
        // page read it), or the end of the address
        let cd = '';
        try { cd = r.headers.get('content-disposition') || ''; } catch (e) { }
        const cdName = (/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd) || [])[1];
        const name = q.get('n') || (cdName && decodeURIComponent(cdName)) ||
          decodeURIComponent(new URL(url, location.href).pathname.split('/').pop()) || 'program';
        await loadFiles([new File([await r.blob()], name)]);
        shareSrc = { url, name };
      }
    } catch (e) {
      setMessage(T('A link programja nem tölthető be: ') + T(T(String(e.message || e))), true);
    }
    if (q.get('start') && shareSrc) shareSrc.start = q.get('start');
    startWanted = null;
    inShare = false;
  }
  // downloads a file of another site; when it fails, why: the server does
  // not allow other sites to download it (CORS: the browser blocks the
  // response), an http:// address on the https page, an HTTP error, or the
  // server cannot be reached (a no-cors request tells the last from CORS)
  async function fetchRemote(url) {
    const fail = (kind, status) => {
      const e = new Error(kind + (status ? ' ' + status : ''));
      e.remote = kind;
      e.status = status;
      return e;
    };
    let abs;
    try { abs = new URL(url, location.href); } catch (e) { throw fail('address'); }
    if (location.protocol === 'https:' && abs.protocol === 'http:') throw fail('http-on-https');
    let r;
    try {
      r = await fetch(abs.href);
    } catch (e) {
      let reachable = false;
      try { await fetch(abs.href, { mode: 'no-cors' }); reachable = true; } catch (e2) { }
      throw fail(reachable ? 'cors' : 'unreachable');
    }
    if (!r.ok) throw fail('http', r.status);
    return r;
  }
  // the message of fetchRemote()'s error, in a window (with a button that
  // opens the address, to download the file by hand)
  function remoteFail(url, e) {
    let host = url;
    try { host = new URL(url, location.href).host || url; } catch (x) { }
    let text;
    if (e.remote === 'cors') {
      text = F('A(z) {0} szerver nem engedi, hogy más weboldal (így az emulátor) letöltse a fájljait: a válaszából hiányzik az Access-Control-Allow-Origin fejléc (CORS), ezért a böngésző letiltja. Megoldás: töltsd le a fájlt a lenti gombbal, majd húzd rá az emulátor képére. Ha a szerver a tiéd, engedélyezd a fejlécet (Apache: Header set Access-Control-Allow-Origin "*"). A GitHub (raw.githubusercontent.com) és a legtöbb CDN engedi; a Google Drive és a OneDrive megosztó linkje nem.', host);
    } else if (e.remote === 'http-on-https') {
      text = T('A cím http://-vel kezdődik: a https-es oldal nem tölthet le titkosítatlan címről (a böngésző tiltja). Próbáld https://-sel, vagy töltsd le a fájlt a lenti gombbal, és húzd rá az emulátor képére.');
    } else if (e.remote === 'http') {
      text = F('A(z) {0} szerver hibát adott (HTTP {1}): a cím rossz, vagy a fájl már nincs ott.', host, e.status);
    } else if (e.remote === 'address') {
      text = T('Ez nem érvényes cím.');
    } else {
      text = F('A(z) {0} szerver nem érhető el: rossz a cím, nincs internetkapcsolat, vagy a szerver nem működik.', host);
    }
    const title = T('A fájl nem tölthető le');
    setMessage(title + ': ' + text, true);
    const open = e.remote === 'cors' || e.remote === 'http-on-https';
    showAlert(title, text, open ? T('Letöltés kézzel (új lapon)') : null,
              () => window.open(url, '_blank', 'noopener'));
  }

  async function shareLink() {
    const q = new URLSearchParams();
    q.set('m', machine.id);
    if (machine.type === 1) q.set('s', tvcSlots.join(','));
    if (machine.type !== 1 && fxOn) q.set('fx', '1');
    let note = '';
    if (shareSrc && shareSrc.cat) q.set('p', shareSrc.cat);
    else if (shareSrc && shareSrc.url) { q.set('url', shareSrc.url); q.set('n', shareSrc.name); }
    else if (shareSrc && shareSrc.file) {
      const z = b64url(await zipStream(new Uint8Array(await shareSrc.file.arrayBuffer())));
      if (z.length <= SHARE_MAX) {
        q.set('n', shareSrc.file.name);
        q.set('f', z);
      } else {
        note = T(' (a program túl nagy a linkhez, csak a gép beállításai vannak benne)');
      }
    } else {
      note = T(' (program nélkül: tölts be egyet, és az is belekerül)');
    }
    if (shareSrc && shareSrc.start && (q.has('p') || q.has('url') || q.has('f'))) q.set('start', shareSrc.start);
    // the program starts at the receiver even if their Automatikus indítás is off
    if (machine.type === 1 && (q.has('p') || q.has('url') || q.has('f'))) q.set('ar', '1');
    const link = location.origin + location.pathname + '#' + q.toString();
    try {
      await navigator.clipboard.writeText(link);
      setMessage(T('A link a vágólapon') + note);
    } catch (e) {
      window.prompt(T('A megosztható link') + note + ':', link);
    }
  }

  // --- language: the page reloads in the new language; the machine's state
  // is kept (stored as 'resume', loaded after the restart)
  // the colour theme: auto (follows the system), light, dark; set before
  // the first paint by index.html
  const THEMES = [
    { id: 'auto', icon: '🌓', title: 'Téma: automatikus (a rendszeré)' },
    { id: 'light', icon: '☀️', title: 'Téma: világos' },
    { id: 'dark', icon: '🌙', title: 'Téma: sötét (éjszakai mód)' }
  ];
  function setupTheme() {
    const btn = $('btn-theme');
    if (!btn) return;
    let cur = document.documentElement.dataset.theme || 'auto';
    const show = () => {
      const t = THEMES.find((x) => x.id === cur) || THEMES[0];
      btn.textContent = t.icon + ' ' + T(t.title);    // in the View menu
      btn.title = T('kattintásra vált');
      const dark = cur === 'dark' || (cur === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
      const meta = document.querySelector('meta[name=theme-color]');
      if (meta) meta.content = dark ? '#161615' : '#1b1f45';
    };
    btn.onclick = () => {
      cur = THEMES[(THEMES.findIndex((x) => x.id === cur) + 1) % THEMES.length].id;
      if (cur === 'auto') delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = cur;
      try { localStorage.setItem('ep128web.theme', cur); } catch (e) { }
      show();
      setMessage(T((THEMES.find((x) => x.id === cur)).title));
    };
    if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', show);
    show();
  }

  let resumeState = null;
  function setupLang() {
    const sel = $('lang');
    if (!sel || !window.I18N) return;
    for (const l of window.I18N.LANGS) {
      const o = document.createElement('option');
      o.value = l.id;
      o.textContent = l.flag + ' ' + l.name;
      sel.append(o);
    }
    sel.value = window.I18N.lang;
    sel.onchange = async () => {
      try { localStorage.setItem('ep128web.lang', sel.value); } catch (e) { }
      if (ready) {
        try {
          if (api.saveSnapshot('/tmp/resume.ep128s') === 0) {
            await db.put('resume', { machine: machine.id, slots: tvcSlots.slice(), fx: fxActive(),
                                     bytes: M.FS.readFile('/tmp/resume.ep128s'), card: saveCardState() });
            // the pendrive as the TVC left it (it is saved every 5 s otherwise)
            if (usbPlugged) await saveUsb();
          }
        } catch (e) { }
      }
      location.reload();             // the disks are saved on pagehide, as always
    };
  }
  function resumeAfterReload() {
    if (!resumeState) return;
    const st = resumeState;
    resumeState = null;
    db.del('resume');
    try { loadSavedState(st); } catch (e) { console.warn(e); }
  }

  // how to install the page as an app where the browser gives no prompt
  function installSteps() {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const android = /Android/.test(ua);
    if (/FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|MicroMessenger/.test(ua))
      return [T('Ez egy alkalmazás beépített böngészője (pl. Facebook, Messenger), innen nem telepíthető.'),
              [T('A jobb felső ⋯ / ⋮ menüben válaszd: Megnyitás böngészőben (Safari / Chrome).'),
               T('Ott nyisd meg újra a Telepítés menüpontot.')]];
    if (ios)
      return [/CriOS|FxiOS|EdgiOS/.test(ua) ? T('iPhone / iPad: a böngésző Megosztás menüjéből (régebbi iOS-en csak Safariban).') : T('iPhone / iPad, Safari:'),
              [T('Koppints a Megosztás gombra (négyzet felfelé mutató nyíllal; alul vagy a címsor mellett).'),
               T('Görgess le, és válaszd: Főképernyőhöz adás.'),
               T('Koppints a Hozzáadás gombra: az ikon a főképernyőre kerül.')]];
    if (android && /SamsungBrowser/.test(ua))
      return [T('Android, Samsung Internet:'),
              [T('Koppints a ☰ menüre (alul).'), T('Válaszd: Oldal hozzáadása → Kezdőképernyő.')]];
    if (android && /Firefox/.test(ua))
      return [T('Android, Firefox:'),
              [T('Koppints a ⋮ menüre.'), T('Válaszd: Telepítés (vagy Hozzáadás a kezdőképernyőhöz).')]];
    if (android)
      return [T('Android (Chrome, Edge):'),
              [T('Koppints a ⋮ menüre (jobb felül).'), T('Válaszd: Telepítés alkalmazásként (vagy Hozzáadás a kezdőképernyőhöz).'),
               T('Ha nincs ilyen, az emulátor már telepítve van: keresd az ikonját.')]];
    if (/Firefox/.test(ua))
      return [T('A számítógépes Firefox nem telepít weboldalt alkalmazásként.'),
              [T('Nyisd meg az oldalt Chrome-ban vagy Edge-ben, és ott válaszd a Telepítést.')]];
    if (/Safari/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua))
      return [T('Mac, Safari:'), [T('Fájl menü → Hozzáadás a Dockhoz.')]];
    return [T('Chrome / Edge:'),
            [T('A címsor jobb végén lévő telepítés ikonra kattints (monitor lefelé mutató nyíllal),'),
             T('vagy a ⋮ / ⋯ menüben: Mentés és megosztás / Alkalmazások → Az oldal telepítése alkalmazásként.'),
             T('Ha nincs ilyen, az emulátor már telepítve van.')]];
  }
  function showInstallHelp() {
    const dlg = $('install-dlg');
    const [text, steps] = installSteps();
    if (!dlg) { setMessage(text + ' ' + steps.join(' '), true); return; }
    $('install-text').textContent = text;
    const ol = $('install-steps');
    ol.textContent = '';
    for (const s of steps) { const li = document.createElement('li'); li.textContent = s; ol.append(li); }
    $('install-ok').onclick = () => dlg.close();
    $('install-close').onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
  }

  // --- installable app (PWA): offline worker, install button, files opened from the OS ---
  function setupPwa() {
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker:', e));
    }
    // the Install item is always there (not in the installed app): where the
    // browser offers no install prompt (iPhone, Firefox, in-app browsers…)
    // it tells how to install on that phone / browser
    const btn = $('btn-install');
    let prompt = null;
    const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    btn.hidden = standalone();
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      prompt = e;
    });
    btn.onclick = async () => {
      if (prompt) {
        prompt.prompt();
        await prompt.userChoice.catch(() => { });
        prompt = null;
        return;
      }
      showInstallHelp();
    };
    window.addEventListener('appinstalled', () => { btn.hidden = true; setMessage(T('Az emulátor telepítve')); });
    if ('launchQueue' in window) {
      window.launchQueue.setConsumer(async (params) => {
        if (!params.files || !params.files.length) return;
        const files = await Promise.all(params.files.map((h) => h.getFile()));
        loadFiles(files);
      });
    }
  }

  main().catch((e) => {
    console.error(e);
    setMessage(T('Hiba: ') + T(T(String(e.message || e))), true);
  });
})();
