// Native test driver: the sound of the Multichip Soundcard (slot 1) and of the
// TVC256k++ card's vSID (slot 2) through the whole mixer of the web build.
// Writes 0.5 s of mono 48 kHz float samples to stdout.
// See audio_checks() in test/native_card_test.py.
#include <cstdio>
#include <cstdlib>
#include <cstring>
extern "C" {
const char *ep_last_error();
int ep_init(int);
int ep_set_machine_type(int);
int ep_reset_memory(int);
int ep_load_rom(int, const char *, int);
int ep_reset(int);
int ep_run(int);
void ep_set_tvc_slot(int, int);
void ep_dbg_out(int, int);
const float *ep_audio_buffer();
int ep_audio_frames();
void ep_audio_clear();
}

static void opl(int reg, int v) { ep_dbg_out(0x24, reg); ep_dbg_out(0x25, v); }
static void sid(int reg, int v) { ep_dbg_out(0x30, 0xE0 + reg); ep_dbg_out(0x31, v); }

int main(int argc, char **argv)
{
  if (argc < 4) {
    std::fprintf(stderr, "usage: %s rom card opl|oplvol|sid|digi|pulse\n", argv[0]);
    return 2;
  }
  const char *what = argv[3];
  if (ep_init(48000) != 0 || ep_set_machine_type(1) != 0) {
    std::fprintf(stderr, "init: %s\n", ep_last_error()); return 1; }
  ep_reset_memory(128);
  if (ep_load_rom(0, argv[1], 0) != 0) {
    std::fprintf(stderr, "rom: %s\n", ep_last_error()); return 1; }
  ep_set_tvc_slot(1, 4);                        // Multichip Soundcard
  if (std::atoi(argv[2]))
    ep_set_tvc_slot(2, 5);                      // TVC256k++
  ep_reset(1);
  ep_run(20000);
  if (!std::strcmp(what, "oplvol"))
    sid(24, 15);                                // volume, no voice
  for (int i = 0; i < 100; i++) {               // 2 s: the DC levels settle
    ep_run(20000);
    ep_audio_clear();
  }
  if (!std::strncmp(what, "opl", 3)) {
    for (int ch = 0; ch < 3; ch++) {            // a loud chord
      static const int fnum[3] = { 0x159, 0x1B3, 0x205 };
      opl(0x20 + ch, 0x21); opl(0x23 + ch, 0x21);
      opl(0x40 + ch, 0x10); opl(0x43 + ch, 0x00);
      opl(0x60 + ch, 0xF0); opl(0x63 + ch, 0xF0);
      opl(0x80 + ch, 0x0F); opl(0x83 + ch, 0x0F);
      opl(0xC0 + ch, 0x06);
      opl(0xA0 + ch, fnum[ch] & 0xFF);
      opl(0xB0 + ch, 0x20 | (4 << 2) | (fnum[ch] >> 8));
    }
  }
  else if (!std::strcmp(what, "sid")) {
    sid(24, 15); sid(0, 0x00); sid(1, 0x20);    // ~490 Hz
    sid(5, 0x00); sid(6, 0xF0);
    sid(4, 0x20); ep_run(1000); sid(4, 0x21);   // sawtooth, gate 0 -> 1
  }
  bool digi = !std::strcmp(what, "digi");
  if (digi || !std::strcmp(what, "pulse")) {
    // digi: constant level (pulse with the test bit), played with the volume;
    // pulse: the three voices together, 94% duty cycle (the highest level)
    sid(24, 15);
    for (int v = 0; v < 21; v += 7) {
      sid(v + 1, 0x20); sid(v + 3, digi ? 0 : 1);
      sid(v + 5, 0x00); sid(v + 6, 0xF0); sid(v + 4, 0x40);
    }
    ep_run(1000);
    for (int v = 0; v < 21; v += 7)
      sid(v + 4, digi ? 0x49 : 0x41);
  }
  for (int i = 0; i < 1000; i++) {              // 0.5 s
    if (digi)
      sid(24, i & 1 ? 15 : 0);                  // 1 kHz with the volume
    ep_run(500);
  }
  const float *p = ep_audio_buffer();
  for (int i = 0; i < ep_audio_frames(); i++)
    std::fwrite(p + i * 2, sizeof(float), 1, stdout);
  return 0;
}
