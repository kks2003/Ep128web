#include "tvc_soundcards.hpp"
#include "twodfx_bridge.hpp"
#include "emu76489.h"
#include "opl3.h"
#include "saa1099.hpp"
#include "webdebug.hpp"
#include <cstring>
#include <cstdio>

TVCSoundCards *TVCSoundCards::current = nullptr;
bool TVCSoundCards::s_gameCardRom = false;
bool TVCSoundCards::s_amigaOn = false;
int TVCSoundCards::s_amigaJoy = 0;

extern const uint8_t tvc_gamecard_rom_data[65536];

TVCSoundCards::TVCSoundCards()
  : m_gameCardSlot(-1),
    m_multiSoundSlot(-1),
    m_joy3State(0xFF),
    m_joy4State(0xFF),
    m_sng(nullptr),
    m_sngGc(nullptr),
    m_gcReg(0x07),
    m_opl(nullptr),
    m_saa(nullptr),
    m_oplSelectedReg(0),
    m_saaSelected(0)
{
  current = this;
  amigaMouseReset();
  for (int c = 0; c < 2; c++) {
    for (int i = 0; i < 8; i++) m_snRegs[c][i] = (i & 1) ? 15 : 0;
    m_snLatch[c] = 0;
  }
  std::memset(m_saaRegs, 0, sizeof(m_saaRegs));
  std::memset(m_oplRegs, 0, sizeof(m_oplRegs));
  m_sng = (void*)SNG_new(3579545, 390625);
  m_sngGc = (void*)SNG_new(3125000, 390625);
  opl3_chip *opl = new opl3_chip();
  OPL3_Reset(opl, 390625);
  m_opl = (void*)opl;
  m_saa = (void*)(new SAA1099());
}

TVCSoundCards::~TVCSoundCards()
{
  if (current == this)
    current = nullptr;
  if (m_sng) {
    SNG_delete((SNG*)m_sng);
    m_sng = nullptr;
  }
  if (m_sngGc) {
    SNG_delete((SNG*)m_sngGc);
    m_sngGc = nullptr;
  }
  if (m_opl) {
    delete (opl3_chip*)m_opl;
    m_opl = nullptr;
  }
  if (m_saa) {
    delete (SAA1099*)m_saa;
    m_saa = nullptr;
  }
}

void TVCSoundCards::setGameCardSlot(int slot)
{
  m_gameCardSlot = (slot >= 0 && slot <= 3) ? slot : -1;
}

void TVCSoundCards::setMultiSoundSlot(int slot)
{
  m_multiSoundSlot = (slot >= 0 && slot <= 3) ? slot : -1;
}

void TVCSoundCards::setExtJoyState(int joyIndex, uint8_t state)
{
  if (joyIndex == 0)
    m_joy3State = state;
  else if (joyIndex == 1)
    m_joy4State = state;
}

void TVCSoundCards::reset()
{
  if (m_sng) SNG_reset((SNG*)m_sng);
  if (m_sngGc) SNG_reset((SNG*)m_sngGc);
  m_gcReg = 0x07;                       // the reset sets xxxx0111
  for (int c = 0; c < 2; c++) {
    for (int i = 0; i < 8; i++) m_snRegs[c][i] = (i & 1) ? 15 : 0;
    m_snLatch[c] = 0;
  }
  std::memset(m_saaRegs, 0, sizeof(m_saaRegs));
  std::memset(m_oplRegs, 0, sizeof(m_oplRegs));
  m_saaSelected = 0;
  if (m_opl) OPL3_Reset((opl3_chip*)m_opl, 390625);
  if (m_saa) ((SAA1099*)m_saa)->reset();
  m_oplSelectedReg = 0;
  m_joy3State = 0xFF;
  m_joy4State = 0xFF;
}

// I/O ports of extension slot n are 0x10 + 0x10 * n .. 0x1F + 0x10 * n.
// GameCard:  +0: SN76489, +2/+3: joystick 3/4 (read), +0Fh: control register
// MultiSound: +0: SN76489, +2/+3: SAA1099 data/address, +4/+5: OPL2
int TVCSoundCards::gameCardPort() const
{
  return m_gameCardSlot >= 0 ? 0x10 + 0x10 * m_gameCardSlot : -1;
}

int TVCSoundCards::multiSoundPort() const
{
  return m_multiSoundSlot >= 0 ? 0x10 + 0x10 * m_multiSoundSlot : -1;
}

bool TVCSoundCards::handleWrite(uint16_t addr, uint8_t val)
{
  addr = addr & 0x7F;

  int gc = gameCardPort();
  if (gc >= 0 && addr == gc) {
    // bit 3 of the control register gates the chip's clock: while it is
    // off (after a reset), the chip takes no command; a program has to turn
    // it on, as on the card
    if (!(m_gcReg & 0x08))
      return true;
    if (m_sngGc) SNG_writeIO((SNG*)m_sngGc, val);
    snWrite(1, val);
    return true;
  }
  if (gc >= 0 && addr == gc + 0x0F) {   // control register (write only)
    m_gcReg = val;
    return true;
  }

  int ms = multiSoundPort();
  if (ms >= 0) {
    switch (int(addr) - ms) {
    case 0:
      if (m_sng) SNG_writeIO((SNG*)m_sng, val);
      snWrite(0, val);
      return true;
    case 2:
      if (m_saa) ((SAA1099*)m_saa)->writeData(val);
      m_saaRegs[m_saaSelected & 31] = val;
      return true;
    case 3:
      if (m_saa) ((SAA1099*)m_saa)->writeAddress(val);
      m_saaSelected = val;
      return true;
    case 4:
      m_oplSelectedReg = val;
      return true;
    case 5:
      if (m_opl) OPL3_WriteReg((opl3_chip*)m_opl, m_oplSelectedReg, val);
      m_oplRegs[m_oplSelectedReg] = val;
      return true;
    }
  }

  return false;
}

bool TVCSoundCards::handleRead(uint16_t addr, uint8_t &val)
{
  addr = addr & 0x7F;

  int gc = gameCardPort();
  if (gc >= 0) {
    if (addr == gc + 2 || addr == gc + 3) {
      int joy = addr - gc - 2;
      if (s_amigaOn && s_amigaJoy == joy)
        val = amigaMouseRead();         // the mouse is in this connector
      else
        val = joy ? m_joy4State : m_joy3State;
      return true;
    }
  }

  int ms = multiSoundPort();
  if (ms >= 0 && addr == ms + 4) {
    val = 0x00;                         // OPL2 status
    return true;
  }

  return false;
}

// --- the Amiga mouse on a GameCard joystick connector -----------------------
// tunables, in T-states of the TVC's 3.125 MHz clock
static const uint64_t kAmMinStep = 3125;     // 1 ms between two steps of an axis
static const int kAmMaxPend = 64;            // queued movement per axis: +-64 steps
static const uint64_t kAmIdleClear = 312500; // 100 ms without a read: the queue is dropped

void TVCSoundCards::setAmigaMouse(bool on, int joy)
{
  s_amigaOn = on;
  s_amigaJoy = joy ? 1 : 0;
  if (current) current->amigaMouseReset();
}

void TVCSoundCards::amigaMouseReset()
{
  m_amPhase[0] = m_amPhase[1] = 0;
  m_amPend[0] = m_amPend[1] = 0;
  m_amBtn = false;
  m_amLastStep[0] = m_amLastStep[1] = 0;
  m_amLastRead = 0;
  m_amLastMove = 0;
}

void TVCSoundCards::amigaMouseMove(int dx, int dy, int buttons)
{
  // nobody read the port for a while (e.g. loading, a program not using
  // the mouse): the movement made meanwhile is lost, as on the machine
  uint64_t now = WebDebug::getCycles();
  if (now - m_amLastRead > kAmIdleClear)
    m_amPend[0] = m_amPend[1] = 0;
  auto clamp = [](int v) { return v > kAmMaxPend ? kAmMaxPend : (v < -kAmMaxPend ? -kAmMaxPend : v); };
  m_amPend[0] = clamp(m_amPend[0] + dx);
  m_amPend[1] = clamp(m_amPend[1] + dy);
  m_amBtn = (buttons & 1) != 0;
  if (dx || dy) m_amLastMove = now;
}

uint8_t TVCSoundCards::amigaMouseRead()
{
  uint64_t now = WebDebug::getCycles();
  // the first read after a pause: movement queued long ago (while nobody
  // read the port) is dropped, fresh movement is kept
  if (now - m_amLastRead > kAmIdleClear && now - m_amLastMove > kAmIdleClear)
    m_amPend[0] = m_amPend[1] = 0;
  m_amLastRead = now;
  for (int a = 0; a < 2; a++) {
    if (m_amPend[a] != 0 && now - m_amLastStep[a] >= kAmMinStep) {
      int d = m_amPend[a] > 0 ? 1 : -1;
      m_amPhase[a] = (m_amPhase[a] + d) & 3;   // one step per axis and read
      m_amPend[a] -= d;
      m_amLastStep[a] = now;
    }
  }
  // (H, HQ) / (V, VQ) for the phases 0-3; +1 = right / down
  static const uint8_t gray[4][2] = { { 0, 0 }, { 1, 0 }, { 1, 1 }, { 0, 1 } };
  uint8_t h = gray[m_amPhase[0]][0], hq = gray[m_amPhase[0]][1];
  uint8_t v = gray[m_amPhase[1]][0], vq = gray[m_amPhase[1]][1];
  uint8_t active = uint8_t(v | (h << 1) | (vq << 2) | (hq << 3) | ((m_amBtn ? 1 : 0) << 4));
  return uint8_t(~active);              // active low, bits 5-7 read as 1
}

// Extension ROM of a card with ID 3 (port 0x5A), as read by the IOS at
// boot (see tvc12_ext.rom at 0xF050): "MOPS", name length and a name of
// at most 4 characters (copied to the slot's RAM area at
// 0x0040 + 0x30 * slot), IRQ vector at 0x09, init vector at 0x0B, number of
// device functions at 0x0D. The init routine is called with IX pointing to
// the slot's RAM area, and it stores the full name of the card there, which
// is where programs look for the cards. Everything else reads as RET.
static uint8_t makeROMByte(const char *name, int len, uint16_t offset)
{
  if (offset < 4) return (uint8_t)"MOPS"[offset];
  if (offset == 4) return 4;
  if (offset < 9) return (uint8_t)name[offset - 5];
  switch (offset) {
  case 0x09: return 0x1F;               // IRQ vector: 0xC01F (RET)
  case 0x0A: return 0xC0;
  case 0x0B: return 0x20;               // init vector: 0xC020
  case 0x0C: return 0xC0;
  case 0x0D: return 0x00;               // no device functions
  }
  if (offset < 0x20) return 0xC9;
  // init routine at 0xC020
  static const uint8_t prologue[] = {
    0xDD, 0xE5,                         // PUSH IX
    0xE3,                               // EX (SP), HL
    0x7D,                               // LD A, L
    0xE6, 0xF0,                         // AND 0F0H
    0x6F                                // LD L, A
  };
  uint16_t n = offset - 0x20;
  if (n < sizeof(prologue)) return prologue[n];
  n -= sizeof(prologue);
  // LD (HL), len / name[i]; INC L
  if (n < uint16_t((len + 1) * 3)) {
    uint16_t i = n / 3;
    switch (n % 3) {
    case 0: return 0x36;
    case 1: return i == 0 ? (uint8_t)len : (uint8_t)name[i - 1];
    default: return 0x2C;
    }
  }
  n -= uint16_t((len + 1) * 3);
  static const uint8_t epilogue[] = {
    0xE1,                               // POP HL
    0xAF,                               // XOR A
    0xC9                                // RET
  };
  if (n < sizeof(epilogue)) return epilogue[n];
  return 0xC9;
}

bool TVCSoundCards::handleSlotROMRead(uint16_t addr, uint16_t slotPaging, uint8_t &val)
{
  int slot = int(slotPaging >> 14);
  uint16_t offset = addr & 0x3FFF;
  if (slot == m_gameCardSlot) {
    if (s_gameCardRom)                  // the EPROM page chosen by bits 0-2
      val = tvc_gamecard_rom_data[(uint32_t(m_gcReg & 0x07) << 13) | (addr & 0x1FFF)];
    else
      val = makeROMByte("JOY+SN", 6, offset);
    return true;
  }
  if (slot == m_multiSoundSlot) {
    val = makeROMByte("SndMx", 5, offset);
    return true;
  }
  return false;
}

void TVCSoundCards::renderAudio(int32_t &outLeft, int32_t &outRight)
{
  outLeft = 0;
  outRight = 0;
  // the 2dfx card's SID (ports FCh, FDh)
  TwoDfx::sidRender(outLeft, outRight);
  if (m_gameCardSlot < 0 && m_multiSoundSlot < 0)
    return;

  // SN76489 of the GameCard (silent while the real card stops its clock)
  if (m_gameCardSlot >= 0 && m_sngGc) {
    int32_t sngLevel = int32_t(SNG_calc((SNG*)m_sngGc)) * 2;
    if (m_gcReg & 0x08) {
      outLeft += sngLevel;
      outRight += sngLevel;
    }
  }

  // SAA1099 & OPL2 (Multichip Soundcard), and its SN76489
  if (m_multiSoundSlot >= 0) {
    if (m_sng) {
      int32_t sngLevel = int32_t(SNG_calc((SNG*)m_sng)) * 2;
      outLeft += sngLevel;
      outRight += sngLevel;
    }
    if (m_saa) {
      int32_t saaL = 0, saaR = 0;
      ((SAA1099*)m_saa)->render(saaL, saaR);
      outLeft += saaL;
      outRight += saaR;
    }
    if (m_opl) {
      int16_t oplSamples[2] = {0, 0};
      OPL3_GenerateResampled((opl3_chip*)m_opl, oplSamples);
      outLeft += int32_t(oplSamples[0]);
      outRight += int32_t(oplSamples[1]);
    }
  }
}

// SN76489: latch bytes (bit 7 set) select a register and write its low 4
// bits, data bytes write the high 6 bits of a tone register
void TVCSoundCards::snWrite(int chip, uint8_t val)
{
  uint16_t *regs = m_snRegs[chip];
  uint8_t &latch = m_snLatch[chip];
  if (val & 0x80) {
    latch = uint8_t((val >> 4) & 7);
    if (latch & 1 || latch == 6)
      regs[latch] = uint16_t(val & 15);
    else
      regs[latch] = uint16_t((regs[latch] & 0x3F0) | (val & 15));
  }
  else if (!(latch & 1) && latch != 6) {
    regs[latch] = uint16_t((regs[latch] & 15) | ((val & 0x3F) << 4));
  }
  else {
    regs[latch] = uint16_t(val & 15);
  }
}

// state: 'S', 'C', version 1, the GameCard's control register, the two
// SN76489s (8 registers of 16 bits and the latch each), the SAA1099 (32
// registers, the selected one), the OPL2 (256 registers, the selected one)
void TVCSoundCards::saveState(std::vector<uint8_t> &out) const
{
  out.push_back('S');
  out.push_back('C');
  out.push_back(1);
  out.push_back(m_gcReg);
  for (int c = 0; c < 2; c++) {
    for (int i = 0; i < 8; i++) {
      out.push_back(uint8_t(m_snRegs[c][i] & 0xFF));
      out.push_back(uint8_t(m_snRegs[c][i] >> 8));
    }
    out.push_back(m_snLatch[c]);
  }
  out.insert(out.end(), m_saaRegs, m_saaRegs + 32);
  out.push_back(m_saaSelected);
  out.insert(out.end(), m_oplRegs, m_oplRegs + 256);
  out.push_back(m_oplSelectedReg);
}

bool TVCSoundCards::loadState(const uint8_t *p, size_t n)
{
  const size_t size = 4 + 2 * 17 + 33 + 257;
  if (n < size || p[0] != 'S' || p[1] != 'C' || p[2] != 1)
    return false;
  m_gcReg = p[3];
  p += 4;
  // the SN76489s: every register written again (a latch byte, and the high
  // bits of a tone), then the latched register once more
  for (int c = 0; c < 2; c++) {
    SNG *sng = (SNG*)(c ? m_sngGc : m_sng);
    uint16_t regs[8];
    for (int i = 0; i < 8; i++)
      regs[i] = uint16_t(p[i * 2] | (p[i * 2 + 1] << 8));
    uint8_t latch = uint8_t(p[16] & 7);
    p += 17;
    if (sng) SNG_reset(sng);
    auto put = [&](uint8_t v) { if (sng) SNG_writeIO(sng, v); snWrite(c, v); };
    for (int i = 0; i < 8; i++) {
      put(uint8_t(0x80 | (i << 4) | (regs[i] & 15)));
      if (!(i & 1) && i != 6)
        put(uint8_t((regs[i] >> 4) & 0x3F));
    }
    put(uint8_t(0x80 | (latch << 4) | (regs[latch] & 15)));
  }
  // the SAA1099: its sound enable / reset register (1Ch) last
  if (m_saa) {
    SAA1099 *saa = (SAA1099*)m_saa;
    saa->reset();
    for (int i = 0; i < 32; i++) {
      if (i == 0x1C) continue;
      saa->writeAddress(uint8_t(i));
      saa->writeData(p[i]);
    }
    saa->writeAddress(0x1C);
    saa->writeData(p[0x1C]);
    saa->writeAddress(p[32]);
  }
  std::memcpy(m_saaRegs, p, 32);
  m_saaSelected = p[32];
  p += 33;
  // the OPL2: all its registers in order (the key-on bits of B0h-B8h after
  // the frequencies in A0h-A8h)
  if (m_opl) {
    OPL3_Reset((opl3_chip*)m_opl, 390625);
    for (int i = 1; i < 256; i++)
      OPL3_WriteReg((opl3_chip*)m_opl, uint16_t(i), p[i]);
  }
  std::memcpy(m_oplRegs, p, 256);
  m_oplSelectedReg = p[256];
  return true;
}

std::string TVCSoundCards::debugInfo() const
{
  std::string s;
  char buf[160];
  if (m_gameCardSlot < 0 && m_multiSoundSlot < 0)
    return "Nincs hangkártya a bővítőportokban.\n";
  if (m_gameCardSlot >= 0) {
    std::snprintf(buf, sizeof(buf), "GameCard: %d. port\n", m_gameCardSlot);
    s += buf;
    std::snprintf(buf, sizeof(buf), "  vezérlőregiszter %02X (%sEPROM-lap %d, hangchip %s)\n",
                  m_gcReg, s_gameCardRom ? "valódi ROM, " : "", m_gcReg & 7, (m_gcReg & 8) ? "be" : "ki");
    s += buf;
  }
  if (m_multiSoundSlot >= 0) {
    std::snprintf(buf, sizeof(buf), "Multichip hangkártya: %d. port\n", m_multiSoundSlot);
    s += buf;
  }
  for (int c = 1; c >= 0; c--) {
    if ((c ? m_gameCardSlot : m_multiSoundSlot) < 0)
      continue;
    const uint16_t *r = m_snRegs[c];
    std::snprintf(buf, sizeof(buf),
                  "SN76489%s  hang: %03X %03X %03X  zaj: %X  hangerő (0=max): %X %X %X %X\n",
                  (m_gameCardSlot >= 0 && m_multiSoundSlot >= 0) ? (c ? " (GameCard)" : " (Multichip)") : "",
                  r[0], r[2], r[4], r[6], r[1], r[3], r[5], r[7]);
    s += buf;
  }
  if (m_multiSoundSlot >= 0) {
    s += "SAA1099 ";
    for (int i = 0; i < 32; i++) {
      std::snprintf(buf, sizeof(buf), "%s%02X", (i & 7) ? " " : (i ? "\n        " : ""), m_saaRegs[i]);
      s += buf;
    }
    s += "\nOPL     ";
    for (int i = 0; i < 256; i++) {
      std::snprintf(buf, sizeof(buf), "%s%02X", (i & 15) ? " " : (i ? "\n        " : ""), m_oplRegs[i]);
      s += buf;
    }
    s += "\n";
  }
  return s;
}
