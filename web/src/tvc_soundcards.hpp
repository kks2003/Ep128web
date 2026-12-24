#ifndef TVC_SOUNDCARDS_HPP_INCLUDED
#define TVC_SOUNDCARDS_HPP_INCLUDED

#include <cstdint>
#include <string>
#include <vector>
#include <cstddef>

class TVCSoundCards {
public:
  TVCSoundCards();
  ~TVCSoundCards();

  // Expansion slot (0..3) of each card, or -1 if the card is not installed.
  void setGameCardSlot(int slot);
  void setMultiSoundSlot(int slot);
  bool isGameCardEnabled() const { return m_gameCardSlot >= 0; }
  bool isMultiSoundEnabled() const { return m_multiSoundSlot >= 0; }

  // Ext joystick state: bit 0: UP, 1: DOWN, 2: LEFT, 3: RIGHT, 4: FIRE
  // Active LOW: 0 = pressed, 1 = released.
  void setExtJoyState(int joyIndex, uint8_t state);

  bool handleRead(uint16_t addr, uint8_t &val);
  bool handleWrite(uint16_t addr, uint8_t val);
  bool handleSlotROMRead(uint16_t addr, uint16_t slotPaging, uint8_t &val);

  void renderAudio(int32_t &outLeft, int32_t &outRight);
  void reset();

  // GameCard with its real EPROM (tvc_gamecard_rom.cpp): the boot menu and
  // the games, eight 8 kB pages chosen by bits 0-2 of the control register
  // at +0Fh (07h after a reset). Off: a ROM with only the card's ID. With
  // either, bit 3 turns on the SN76489's clock, as on the card: a program
  // has to turn it on.
  static void setGameCardRom(bool on) { s_gameCardRom = on; }
  static bool gameCardRom() { return s_gameCardRom; }

  // the chips' registers (and the GameCard's control register) for the
  // quick saves, which ep128emu's snapshots do not have: loadState() writes
  // them into the chips again (after the snapshot)
  void saveState(std::vector<uint8_t> &out) const;
  bool loadState(const uint8_t *p, size_t n);

  // Amiga mouse on a GameCard joystick connector (joy 0: base+2 = the
  // TVC's joystick 3, 1: base+3 = joystick 4): the programs read it as
  // quadrature signals on the direction lines (active low: bit 0 V, 1 H,
  // 2 VQ, 3 HQ, 4 left button). The host's movement is queued; every read
  // of the port makes at most one phase step per axis (and at most one per
  // minStep cycles), so that the programs sampling it never see two steps
  // at once (they would count the wrong direction).
  static void setAmigaMouse(bool on, int joy);
  static bool amigaMouseOn() { return s_amigaOn; }
  static int amigaMouseJoy() { return s_amigaJoy; }
  void amigaMouseMove(int dx, int dy, int buttons);

  // debugger: the chips' registers as written by the programs
  std::string debugInfo() const;
  static TVCSoundCards *current;        // the cards of the running TVC

private:
  int m_gameCardSlot;
  int m_multiSoundSlot;
  uint8_t m_joy3State;
  uint8_t m_joy4State;

  void *m_sng; // SNG* from emu76489 (Multichip Soundcard, 3.579545 MHz)
  void *m_sngGc; // the GameCard's SN76489: the TVC's 3.125 MHz clock
  uint8_t m_gcReg; // the GameCard's control register
  static bool s_gameCardRom;
  void *m_opl; // opl3_chip* from Nuked-OPL3
  void *m_saa; // SAA1099*

  uint8_t m_oplSelectedReg;
  // register shadows (debugger, quick saves): [0] the Multichip Soundcard's
  // SN76489, [1] the GameCard's
  uint16_t m_snRegs[2][8];              // tone 0, vol 0, tone 1, ..., noise, vol 3
  uint8_t m_snLatch[2];
  uint8_t m_saaRegs[32];
  uint8_t m_saaSelected;
  uint8_t m_oplRegs[256];
  void snWrite(int chip, uint8_t val);

  int gameCardPort() const;

  // the Amiga mouse (see setAmigaMouse)
  static bool s_amigaOn;
  static int s_amigaJoy;
  int m_amPhase[2];                     // X (H, HQ), Y (V, VQ): Gray phase 0-3
  int m_amPend[2];                      // queued steps (+: right / down)
  bool m_amBtn;
  uint64_t m_amLastStep[2];
  uint64_t m_amLastRead;
  uint64_t m_amLastMove;
  void amigaMouseReset();
  uint8_t amigaMouseRead();
  int multiSoundPort() const;
};

#endif // TVC_SOUNDCARDS_HPP_INCLUDED
