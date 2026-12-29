// ep128web -- WebAssembly front end for the ep128emu Enterprise 128 and
// Videoton TVC emulator
// https://github.com/istvan-v/ep128emu/
//
// The emulated machine (Z80, NICK, DAVE, WD177x, ...) is the unmodified
// ep128emu core; this file only replaces the FLTK / PortAudio front end with
// a small C API that is driven from JavaScript (web/shell/ep128.js).
//
// This program is free software; you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation; either version 2 of the License, or
// (at your option) any later version.

#include <algorithm>
#include "ep128emu.hpp"
#include "display.hpp"
#include "soundio.hpp"
#include "fileio.hpp"
#include "vm.hpp"
#include "ep128vm.hpp"
#include "nick.hpp"
#include "tvc64vm.hpp"
#include "tvc_soundcards.hpp"
#include "tvc256kpp.hpp"
#include "tvc_nanosd.hpp"
#include "tvc256kpp_fs.hpp"
#include "card/sprite.h"
#include "twodfx_bridge.hpp"
#include "webdebug.hpp"
#include "webscript.hpp"
#include "bplist.hpp"
#include "debuglib.hpp"
extern "C" {
#include "twodfx_emu.h"
}
#include "decompm2.hpp"

#include <emscripten/emscripten.h>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace {

  const int frameWidth = 768;
  const int frameHeight = 288;

  // --------------------------------------------------------------------------

  class WebDisplay : public Ep128Emu::VideoDisplay {
   private:
    DisplayParameters displayParameters;
    uint32_t  palette[256];
    std::vector< uint32_t > backBuffer;
    std::vector< uint32_t > frontBuffer;
    std::vector< uint8_t >  backIndex;      // the palette indices
    std::vector< uint8_t >  frontIndex;
    int       curLine;
    int       vsyncCnt;
    bool      vsyncState;
    bool      oddFrame;
    uint32_t  frameCount;
    unsigned char lineBuf[frameWidth + 16];
    // ----------------
    void updatePalette()
    {
      for (int i = 0; i < 256; i++) {
        float   r = float(i) / 255.0f;
        float   g = r;
        float   b = r;
        if (displayParameters.indexToRGBFunc)
          displayParameters.indexToRGBFunc(uint8_t(i), r, g, b);
        displayParameters.applyColorCorrection(r, g, b);
        int ri = int(r * 255.0f + 0.5f);
        int gi = int(g * 255.0f + 0.5f);
        int bi = int(b * 255.0f + 0.5f);
        ri = (ri < 0 ? 0 : (ri > 255 ? 255 : ri));
        gi = (gi < 0 ? 0 : (gi > 255 ? 255 : gi));
        bi = (bi < 0 ? 0 : (bi > 255 ? 255 : bi));
        // little endian RGBA, as expected by canvas ImageData
        palette[i] = 0xFF000000U | (uint32_t(bi) << 16) | (uint32_t(gi) << 8)
                     | uint32_t(ri);
      }
    }
    // Decodes the compressed line format documented in display.hpp
    // (adapted from FLTKDisplay_::decodeLine() in ep128emu's fldisp.cpp).
    void decodeLine(unsigned char *outBuf, const unsigned char *bufp)
    {
      unsigned char *endp = outBuf + frameWidth;
      do {
        unsigned char c0, c1, b;
        switch (bufp[0]) {
        case 0x00:
          std::memset(outBuf, 0, 16);
          bufp += 1;
          break;
        case 0x01:
          std::memset(outBuf, bufp[1], 16);
          bufp += 2;
          break;
        case 0x02:
          std::memset(outBuf, bufp[1], 8);
          std::memset(outBuf + 8, bufp[2], 8);
          bufp += 3;
          break;
        case 0x03:
          c0 = bufp[1];
          c1 = bufp[2];
          b = bufp[3];
          for (int i = 0; i < 8; i++)
            outBuf[i * 2] = outBuf[i * 2 + 1] = ((b << i) & 0x80) ? c1 : c0;
          bufp += 4;
          break;
        case 0x04:
          for (int i = 0; i < 4; i++)
            std::memset(outBuf + i * 4, bufp[i + 1], 4);
          bufp += 5;
          break;
        case 0x06:
          for (int j = 0; j < 2; j++) {
            c0 = bufp[j * 3 + 1];
            c1 = bufp[j * 3 + 2];
            b = bufp[j * 3 + 3];
            for (int i = 0; i < 8; i++)
              outBuf[j * 8 + i] = ((b << i) & 0x80) ? c1 : c0;
          }
          bufp += 7;
          break;
        case 0x08:
          for (int i = 0; i < 8; i++)
            outBuf[i * 2] = outBuf[i * 2 + 1] = bufp[i + 1];
          bufp += 9;
          break;
        default:                        // invalid flag byte
          std::memset(outBuf, 0, size_t(endp - outBuf));
          return;
        }
        outBuf += 16;
      } while (outBuf < endp);
    }
    void frameDone()
    {
      frontBuffer = backBuffer;
      frontIndex = backIndex;
      frameCount++;
      if (captureOn)
        captureFrame();
    }
    void captureFrame();
   public:
    // video recording: every finished frame is kept (with the audio sample
    // position of its end) until JavaScript takes it, at most 8 of them
    struct CapturedFrame {
      std::vector< uint32_t > pixels;
      double  audioPos;
    };
    bool    captureOn = false;
    std::vector< CapturedFrame >  captured;
    uint32_t  captureLost = 0U;
   public:
    WebDisplay()
      : VideoDisplay(),
        backBuffer(size_t(frameWidth * frameHeight), 0xFF000000U),
        frontBuffer(size_t(frameWidth * frameHeight), 0xFF000000U),
        backIndex(size_t(frameWidth * frameHeight), 0),
        frontIndex(size_t(frameWidth * frameHeight), 0),
        curLine(0),
        vsyncCnt(0),
        vsyncState(false),
        oddFrame(false),
        frameCount(0U)
    {
      updatePalette();
    }
    virtual ~WebDisplay()
    {
    }
    virtual void setDisplayParameters(const DisplayParameters& dp)
    {
      displayParameters = dp;
      updatePalette();
    }
    virtual const DisplayParameters& getDisplayParameters() const
    {
      return displayParameters;
    }
    void setMonochrome(bool mono)
    {
      float sat = (mono ? 0.0f : 1.0f);
      if (displayParameters.saturation == sat)
        return;
      displayParameters.saturation = sat;
      updatePalette();
      const size_t n = frontBuffer.size();
      for (size_t i = 0; i < n; i++)
        frontBuffer[i] = palette[frontIndex[i]];
      const size_t nb = backBuffer.size();
      for (size_t i = 0; i < nb; i++)
        backBuffer[i] = palette[backIndex[i]];
      frameCount++;
    }
    // Line counting / vsync logic follows FLTKDisplay_::drawLine().
    virtual void drawLine(const uint8_t *buf, size_t nBytes)
    {
      (void) nBytes;
      // curLine counts interlaced lines (0 to 577); fold the two fields
      // into one progressive 768x288 image
      int   y = ((curLine + 1) >> 1) - 1;
      if (y >= 0 && y < frameHeight) {
        decodeLine(&(lineBuf[0]), buf);
        // TVC256k++ card: its overlay replaces the TVC's pixels
        const uint8_t *ov = TVC256kpp::currentOverlay();
        if (ov) {
          for (int x = 0; x < frameWidth && x < 768; x++) {
            if (ov[x] != 0xFF)
              lineBuf[x] = ov[x];
          }
        }
        // 2dfx card: its covered pixels replace the machine's pixels
        const uint8_t *fx = TwoDfx::currentOverlay();
        if (fx) {
          const uint8_t *cov = TwoDfx::currentCoverage();
          for (int x = 0; x < frameWidth && x < 768; x++) {
            if (cov[x])
              lineBuf[x] = fx[x];
          }
        }
        uint32_t  *p = &(backBuffer[size_t(y) * size_t(frameWidth)]);
        for (int x = 0; x < frameWidth; x++)
          p[x] = palette[lineBuf[x]];
        std::memcpy(&(backIndex[size_t(y) * size_t(frameWidth)]), &(lineBuf[0]), size_t(frameWidth));
      }
      if (vsyncCnt != 0) {
        curLine += 2;
        if (vsyncCnt >= (EP128EMU_VSYNC_MIN_LINES + 2 - EP128EMU_VSYNC_OFFSET) &&
            (vsyncState || vsyncCnt >= (EP128EMU_VSYNC_MAX_LINES
                                        + 2 - EP128EMU_VSYNC_OFFSET))) {
          vsyncCnt = 2 - EP128EMU_VSYNC_OFFSET;
        }
        vsyncCnt++;
      }
      else {
        curLine = (oddFrame ? -1 : 0);
        vsyncCnt++;
        oddFrame = false;
        frameDone();
      }
    }
    virtual void vsyncStateChange(bool newState, unsigned int currentSlot_)
    {
      vsyncState = newState;
      if (newState &&
          vsyncCnt >= (EP128EMU_VSYNC_MIN_LINES + 2 - EP128EMU_VSYNC_OFFSET)) {
        vsyncCnt = 2 - EP128EMU_VSYNC_OFFSET;
        oddFrame = (currentSlot_ >= 20U && currentSlot_ < 48U);
      }
    }
    inline const uint32_t *getFrameBuffer() const
    {
      return &(frontBuffer.front());
    }
    inline const uint8_t *getFrameIndex() const
    {
      return &(frontIndex.front());
    }
    inline uint32_t getFrameCount() const
    {
      return frameCount;
    }
  };

  // --------------------------------------------------------------------------

  // Collects stereo float samples; JavaScript drains the buffer after each
  // call to ep_run() and forwards it to an AudioWorklet.
  class WebAudioOutput : public Ep128Emu::AudioOutput {
   private:
    std::vector< float >  buf;
    size_t  nFrames;
   public:
    WebAudioOutput()
      : AudioOutput(),
        buf(size_t(48000 * 2), 0.0f),
        nFrames(0)
    {
    }
    virtual ~WebAudioOutput()
    {
    }
    // all the sample frames made so far (also those JavaScript cleared or
    // that did not fit): the emulated time of the video recording
    double  totalFrames = 0.0;
    virtual void sendAudioData(const int16_t *inBuf, size_t nFrames_)
    {
      totalFrames += double(nFrames_);
      for (size_t i = 0; i < nFrames_; i++) {
        if (nFrames >= (buf.size() >> 1))
          return;               // JavaScript is not reading the buffer
        buf[nFrames * 2] = float(inBuf[i * 2]) * (1.0f / 32768.0f);
        buf[nFrames * 2 + 1] = float(inBuf[i * 2 + 1]) * (1.0f / 32768.0f);
        nFrames++;
      }
    }
    inline const float *getBuffer() const
    {
      return &(buf.front());
    }
    inline size_t getFrameCount() const
    {
      return nFrames;
    }
    inline void clear()
    {
      nFrames = 0;
    }
  };

  // --------------------------------------------------------------------------

  WebDisplay      *display = (WebDisplay *) 0;
  WebAudioOutput  *audioOutput = (WebAudioOutput *) 0;

  void WebDisplay::captureFrame()
  {
    if (captured.size() >= 8) {
      captured.erase(captured.begin());
      captureLost++;
    }
    CapturedFrame f;
    f.pixels = frontBuffer;
    f.audioPos = (audioOutput ? audioOutput->totalFrames : 0.0);
    captured.push_back(std::move(f));
  }
  Ep128Emu::VirtualMachine  *vm = (Ep128Emu::VirtualMachine *) 0;
  int             machineType = -1;
  std::string     lastError;
  // TVC: card in each expansion slot (TVC64VM::SLOT_*), as in ep128emu by
  // default: VT-DOS in slot 0, FILE: in slot 1
  int             tvcSlotCards[4] = {
    TVC64::TVC64VM::SLOT_VTDOS, TVC64::TVC64VM::SLOT_FILEIO,
    TVC64::TVC64VM::SLOT_EMPTY, TVC64::TVC64VM::SLOT_EMPTY
  };
  uint8_t         tvcJoy3State = 0xFF;
  uint8_t         tvcJoy4State = 0xFF;
  bool            tvcBwMode = false;

  int handleException()
  {
    try {
      throw;
    }
    catch (std::exception& e) {
      lastError = e.what();
    }
    catch (...) {
      lastError = "unknown error";
    }
    return -1;
  }

}       // namespace

// ----------------------------------------------------------------------------
// C API used by ep128.js; functions returning int return 0 on success and -1
// on error (the message can be queried with ep_last_error())

extern "C" {

// the demo being recorded (the machine's state, then the keyboard / mouse
// events), or null
static Ep128Emu::File *demoRecFile = (Ep128Emu::File *) 0;

// debugger: memory and I/O watchpoints, set on each new machine
static Ep128Emu::BreakPointList debugWatchPoints;

// the Lua script of the debugger (made for the current machine)
static WebLuaScript *luaScript = (WebLuaScript *) 0;

static void applyDebugWatchPoints()
{
  if (!vm)
    return;
  vm->clearBreakPoints();
  Ep128Emu::BreakPointList  bpl(debugWatchPoints);
  if (luaScript)
    luaScript->addBreakPoints(bpl);
  if (WebDebug::ioLogEnabled()) {
    // the I/O log sees the accesses through breakpoints on every port
    for (int i = 0; i < 256; i++)
      bpl.addIOBreakPoint(uint16_t(i), true, true, 0);
  }
  vm->setBreakPoints(bpl);
  vm->setBreakPointPriorityThreshold(0);
  vm->setBreakPointCallback(&WebDebug::breakPointCallback, (void *) vm);
}

// 2dfx card (Enterprise and TVC), on ports F8h, F9h
static bool twoDfxWanted = false;

EMSCRIPTEN_KEEPALIVE void ep_set_2dfx(int enabled)
{
  twoDfxWanted = (enabled != 0);
  TwoDfx::configure(twoDfxWanted, machineType);
}

// the 2dfx card's SID on the TVC: 0 = MOS 6581, 1 = MOS 8580
EMSCRIPTEN_KEEPALIVE void ep_set_2dfx_sid_model(int model)
{
  TwoDfx::setSidModel(model);
}

EMSCRIPTEN_KEEPALIVE const char *ep_last_error()
{
  return lastError.c_str();
}

// machine type 0: Enterprise 128, 1: Videoton TVC
// A program that opens a file on the FILE: device with an empty name (e.g.
// PT3PLAY.COM) gets it from the user: ep128emu's desktop version shows a file
// selector there. The page answers through ep_file_pick_result() while its
// Module.epPickFile() runs (synchronously, with the machine stopped).
static std::string filePickResult;

EMSCRIPTEN_KEEPALIVE void ep_file_pick_result(const char *name)
{
  filePickResult = (name ? name : "");
}

static void webFileNameCallback(void *userData, std::string& fileName)
{
  (void) userData;
  filePickResult.clear();
  EM_ASM({ if (Module.epPickFile) Module.epPickFile(); });
  fileName.clear();
  if (filePickResult.empty())
    return;                             // cancelled: invalid file name error
  fileName = std::string("/files/") + filePickResult;
  filePickResult.clear();
}

EMSCRIPTEN_KEEPALIVE int ep_set_machine_type(int type)
{
  try {
    if (type == machineType && vm)
      return 0;
    if (luaScript) {
      delete luaScript;                 // it belongs to the old machine
      luaScript = (WebLuaScript *) 0;
    }
    if (demoRecFile) {
      if (vm)
        vm->stopDemo();
      delete demoRecFile;               // the old machine's demo is dropped
      demoRecFile = (Ep128Emu::File *) 0;
    }
    if (vm) {
      delete vm;
      vm = (Ep128Emu::VirtualMachine *) 0;
    }
    machineType = -1;
    if (type == 1) {
      // clock frequencies as set by ep128emu's EmulatorConfiguration for TVC
      TVC64::TVC64VM *tvc = new TVC64::TVC64VM(*display, *audioOutput);
      tvc->setCPUFrequency(3125000);
      tvc->setVideoFrequency(1562500);
      tvc->setSoundClockFrequency(390625);
      for (int i = 0; i < 4; i++)
        tvc->setSlotCard(i, tvcSlotCards[i]);
      tvc->setExtJoyState(0, tvcJoy3State);
      tvc->setExtJoyState(1, tvcJoy4State);
      tvc->setColorMode(!tvcBwMode);
      display->setMonochrome(tvcBwMode);
      vm = tvc;
    }
    else {
      vm = new Ep128::Ep128VM(*display, *audioOutput);
      vm->setCPUFrequency(4000000);
      vm->setVideoFrequency(889846);
      vm->setSoundClockFrequency(500000);
      display->setMonochrome(false);
    }
    machineType = (type == 1 ? 1 : 0);
    WebDebug::setVM(vm);
    WebDebug::clearStop();              // a new machine runs
    applyDebugWatchPoints();
    TwoDfx::configure(twoDfxWanted, machineType);
    vm->setEnableMemoryTimingEmulation(true);
    vm->setAudioOutputHighQuality(true);
    vm->setEnableDisplay(true);
    vm->setEnableAudioOutput(true);
    vm->setWorkingDirectory("/files");
    vm->setFileNameCallback(&webFileNameCallback, (void *) 0);
    vm->setEnableFileIO(true);
    vm->setDefaultTapeSampleRate(48000L);
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE int ep_init(int sampleRate)
{
  try {
    display = new WebDisplay();
    audioOutput = new WebAudioOutput();
    audioOutput->setParameters(0, float(sampleRate));
  }
  catch (...) {
    return handleException();
  }
  return ep_set_machine_type(0);
}

EMSCRIPTEN_KEEPALIVE void ep_set_sample_rate(int sampleRate)
{
  audioOutput->setParameters(0, float(sampleRate));
}

EMSCRIPTEN_KEEPALIVE int ep_reset_memory(int ramKB)
{
  try {
    vm->resetMemoryConfiguration(size_t(ramKB));
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

// Enterprise: the SDEXT card (SD card with a flash ROM in segment 07h) on or
// off, as ep128emu's sdext.enabled / sdext.romFile ("": no ROM file)
EMSCRIPTEN_KEEPALIVE int ep_ep_sdext(int enabled, const char *romFile)
{
  if (machineType != 0)
    return 0;
  try {
    vm->configureSDCard(enabled != 0, std::string(romFile ? romFile : ""));
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE int ep_load_rom(int segment, const char *fileName,
                                     int offset)
{
  try {
    vm->loadROMSegment(uint8_t(segment), fileName, size_t(offset));
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE int ep_reset(int isColdReset)
{
  try {
    vm->reset(isColdReset != 0);
    WebDebug::clearStop();              // the machine starts again
    // the machine's RESET line is wired to the 2dfx microcontroller's reset
    // pin: a warm reset restarts the card just like switching it on
    TwoDfx::powerCycle();
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE int ep_run(int microseconds)
{
  try {
    if (WebDebug::stopReason() != WebDebug::RUNNING)
      return 0;                         // stopped in the debugger
    vm->run(size_t(microseconds));
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE void ep_set_key(int keyCode, int isPressed)
{
  vm->setKeyboardState(keyCode, isPressed != 0);
}

EMSCRIPTEN_KEEPALIVE void ep_set_mouse(int dX, int dY, int buttons, int wheel)
{
  if (machineType == 1) {
    // TVC: the TVC256k++ card's USB mouse (buttons: 1 left, 2 middle, 4 right)
    TVC256kpp::mouseInput(dX, dY, buttons);
    return;
  }
  vm->setMouseState(int8_t(dX), int8_t(dY), uint8_t(buttons), uint8_t(wheel));
}

// TVC256k++: the browser's mouse is captured (1) or released (0); while it is
// captured the mouse is in the card's USB port instead of the pendrive
EMSCRIPTEN_KEEPALIVE void ep_card_mouse(int on)
{
  TVC256kpp::setMouseConnected(on != 0);
}

// TVC256k++: the firmware version emulated (24 or 25); v < 0: only reads it.
// A loaded card state brings its own version.
extern "C" int card_fw_minor;
EMSCRIPTEN_KEEPALIVE int ep_card_fw(int v)
{
  if (v >= 0)
    card_fw_minor = (v <= 24 ? 24 : 25);
  return card_fw_minor;
}

static uint16_t cardGetPC()
{
  return (vm ? vm->getProgramCounter() : 0);
}

// TVC256k++: the built-in functions take time, as on the card (1), or are
// finished at once (0); -1: only the query
EMSCRIPTEN_KEEPALIVE int ep_card_timing(int v)
{
  TVC256kpp::getPC = &cardGetPC;
  if (v >= 0)
    TVC256kpp::realTiming = (v != 0);
  return (TVC256kpp::realTiming ? 1 : 0);
}

// how many times the program did not wait for the end of a function since
// the power-on; what: 0: the count, 1: the register of the last one, 2: its PC
EMSCRIPTEN_KEEPALIVE uint32_t ep_card_early(int what)
{
  return (what == 1 ? uint32_t(TVC256kpp::earlyRegister)
          : what == 2 ? uint32_t(TVC256kpp::earlyPC) : TVC256kpp::earlyCount);
}

EMSCRIPTEN_KEEPALIVE const uint32_t *ep_frame_buffer()
{
  return display->getFrameBuffer();
}

EMSCRIPTEN_KEEPALIVE uint32_t ep_frame_count()
{
  return display->getFrameCount();
}

// video recording: every frame of the machine with its time (ep_vcap_pos:
// the audio sample position of its end, see ep_audio_pos). on: starts it
// (empty), 0: stops it
EMSCRIPTEN_KEEPALIVE void ep_vcap(int on)
{
  display->captured.clear();
  display->captured.shrink_to_fit();
  display->captureLost = 0U;
  display->captureOn = (on != 0);
}

EMSCRIPTEN_KEEPALIVE int ep_vcap_count()
{
  return int(display->captured.size());
}

EMSCRIPTEN_KEEPALIVE const uint32_t *ep_vcap_frame(int n)
{
  return &(display->captured[size_t(n)].pixels.front());
}

EMSCRIPTEN_KEEPALIVE double ep_vcap_pos(int n)
{
  return display->captured[size_t(n)].audioPos;
}

// the frames taken: removed from the queue
EMSCRIPTEN_KEEPALIVE void ep_vcap_drop(int n)
{
  size_t  k = std::min(size_t(n < 0 ? 0 : n), display->captured.size());
  display->captured.erase(display->captured.begin(), display->captured.begin() + k);
}

// frames that did not fit into the queue
EMSCRIPTEN_KEEPALIVE uint32_t ep_vcap_lost()
{
  return display->captureLost;
}

// the audio sample frames made so far
EMSCRIPTEN_KEEPALIVE double ep_audio_pos()
{
  return audioOutput->totalFrames;
}

EMSCRIPTEN_KEEPALIVE int ep_frame_width()
{
  return frameWidth;
}

EMSCRIPTEN_KEEPALIVE int ep_frame_height()
{
  return frameHeight;
}

EMSCRIPTEN_KEEPALIVE const float *ep_audio_buffer()
{
  return audioOutput->getBuffer();
}

EMSCRIPTEN_KEEPALIVE int ep_audio_frames()
{
  return int(audioOutput->getFrameCount());
}

EMSCRIPTEN_KEEPALIVE void ep_audio_clear()
{
  audioOutput->clear();
}

EMSCRIPTEN_KEEPALIVE void ep_set_volume(float volume)
{
  vm->setAudioOutputVolume(volume);
}

EMSCRIPTEN_KEEPALIVE void ep_set_cpu_frequency(int freq)
{
  vm->setCPUFrequency(size_t(freq));
}

EMSCRIPTEN_KEEPALIVE int ep_load_snapshot(const char *fileName)
{
  try {
    Ep128Emu::File  f(fileName);
    vm->registerChunkTypes(f);
    f.processAllChunks();
    WebDebug::clearStop();
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

namespace {

  // records which machine specific chunk types are present in a file
  class ChunkTypeProbe : public Ep128Emu::File::ChunkTypeHandler {
   private:
    Ep128Emu::File::ChunkType type;
    int&    result;
    int     machine;
   public:
    ChunkTypeProbe(Ep128Emu::File::ChunkType type_, int& result_, int machine_)
      : ChunkTypeHandler(), type(type_), result(result_), machine(machine_)
    {
    }
    virtual ~ChunkTypeProbe()
    {
    }
    virtual Ep128Emu::File::ChunkType getChunkType() const
    {
      return type;
    }
    virtual void processChunk(Ep128Emu::File::Buffer& buf)
    {
      (void) buf;
      result = machine;
    }
  };

}       // namespace

// Returns the machine type (0: Enterprise, 1: TVC) of an ep128emu snapshot
// or demo file, or -1 if it cannot be determined.
EMSCRIPTEN_KEEPALIVE int ep_file_machine_type(const char *fileName)
{
  try {
    int   result = -1;
    Ep128Emu::File  f(fileName);
    f.registerChunkType(new ChunkTypeProbe(
        Ep128Emu::File::EP128EMU_CHUNKTYPE_NICK_STATE, result, 0));
    f.registerChunkType(new ChunkTypeProbe(
        Ep128Emu::File::EP128EMU_CHUNKTYPE_DAVE_STATE, result, 0));
    f.registerChunkType(new ChunkTypeProbe(
        Ep128Emu::File::EP128EMU_CHUNKTYPE_TVCVM_STATE, result, 1));
    f.registerChunkType(new ChunkTypeProbe(
        Ep128Emu::File::EP128EMU_CHUNKTYPE_TVC_DEMO, result, 1));
    f.processAllChunks();
    return result;
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE int ep_save_snapshot(const char *fileName)
{
  try {
    Ep128Emu::File  f;
    vm->saveState(f);
    f.writeFile(fileName);
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

// the same, with a chunk of the page's own after the machine's: 'extraFile'
// (the machine, the TVC slots and the cards' state, see ep128.js); ep128emu
// skips chunk types it does not know, so the file still loads there
static const uint32_t kChunkWebState = 0x45505701U;

EMSCRIPTEN_KEEPALIVE int ep_save_snapshot_web(const char *fileName, const char *extraFile)
{
  try {
    Ep128Emu::File  f;
    vm->saveState(f);
    std::FILE *x = std::fopen(extraFile, "rb");
    if (x) {
      Ep128Emu::File::Buffer  buf;
      unsigned char tmp[16384];
      size_t  k;
      while ((k = std::fread(tmp, 1, sizeof(tmp), x)) > 0)
        buf.writeData(tmp, k);
      std::fclose(x);
      f.addChunk(Ep128Emu::File::ChunkType(kChunkWebState), buf);
    }
    f.writeFile(fileName);
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

namespace {

  // card state files: zero runs are packed (most of the cards' memory is
  // empty): repeated [literal count, literal bytes, zero count], all 32 bit
  void packZeros(const std::vector<uint8_t>& in, std::vector<uint8_t>& out)
  {
    size_t i = 0, n = in.size();
    auto put32 = [&out](uint32_t v) {
      for (int k = 0; k < 4; k++) out.push_back(uint8_t(v >> (k * 8)));
    };
    put32(0x5A575045U);                 // "EPWZ"
    put32(uint32_t(n));
    while (i < n) {
      size_t lit = i;
      // a literal ends at a run of at least 16 zero bytes
      while (lit < n) {
        if (in[lit] == 0) {
          size_t z = lit;
          while (z < n && in[z] == 0 && z - lit < 16) z++;
          if (z - lit >= 16 || z == n) break;
          lit = z;
        }
        else {
          lit++;
        }
      }
      size_t z = lit;
      while (z < n && in[z] == 0) z++;
      put32(uint32_t(lit - i));
      out.insert(out.end(), in.begin() + i, in.begin() + lit);
      put32(uint32_t(z - lit));
      i = z;
    }
  }

  bool unpackZeros(const std::vector<uint8_t>& in, std::vector<uint8_t>& out)
  {
    size_t pos = 0;
    auto get32 = [&in, &pos](uint32_t& v) {
      if (in.size() - pos < 4) return false;
      v = uint32_t(in[pos]) | (uint32_t(in[pos + 1]) << 8) | (uint32_t(in[pos + 2]) << 16) | (uint32_t(in[pos + 3]) << 24);
      pos += 4;
      return true;
    };
    uint32_t magic = 0, n = 0;
    if (!get32(magic) || magic != 0x5A575045U || !get32(n))
      return false;
    out.clear();
    out.reserve(n);
    while (out.size() < n) {
      uint32_t lit = 0, z = 0;
      if (!get32(lit) || in.size() - pos < lit) return false;
      out.insert(out.end(), in.begin() + pos, in.begin() + pos + lit);
      pos += lit;
      if (!get32(z) || out.size() + z > n) return false;
      out.insert(out.end(), z, uint8_t(0));
    }
    return out.size() == n;
  }

  void putChunk(std::vector<uint8_t>& out, uint32_t tag, const std::vector<uint8_t>& data)
  {
    for (int k = 0; k < 4; k++) out.push_back(uint8_t(tag >> (k * 8)));
    uint32_t n = uint32_t(data.size());
    for (int k = 0; k < 4; k++) out.push_back(uint8_t(n >> (k * 8)));
    out.insert(out.end(), data.begin(), data.end());
  }

  const uint32_t kChunkCard256 = 1U, kChunk2dfx = 2U, kChunkSound = 3U,
                 kChunkSid = 4U;

}       // namespace

// The state of the expansion cards that ep128emu's snapshots do not have
// (TVC256k++, 2dfx, the TVC sound cards' chips), for the quick saves (and
// the reload when the language changes). Returns 1 if a file was written,
// 0 if there is no such card in the machine, -1 on error.
EMSCRIPTEN_KEEPALIVE int ep_save_card_state(const char *fileName)
{
  std::vector<uint8_t> raw, data;
  if (machineType == 1 && TVC256kpp::current && TVC256kpp::current->isEnabled()) {
    data.clear();
    TVC256kpp::current->saveState(data);
    putChunk(raw, kChunkCard256, data);
  }
  twodfx_emu *d = (twodfx_emu *) TwoDfx::device();
  if (d && TwoDfx::isEnabled()) {
    data.assign(twodfx_emu_snapshot_size(), 0);
    if (data.empty() || !twodfx_emu_save_snapshot(d, &data[0], data.size()))
      return -1;
    putChunk(raw, kChunk2dfx, data);
    TwoDfx::sidSaveState(data);         // the card's SID (TVC), if used
    if (!data.empty())
      putChunk(raw, kChunkSid, data);
  }
  TVCSoundCards *sc = TVCSoundCards::current;
  if (machineType == 1 && sc && (sc->isGameCardEnabled() || sc->isMultiSoundEnabled())) {
    data.clear();
    sc->saveState(data);
    putChunk(raw, kChunkSound, data);
  }
  if (raw.empty())
    return 0;
  std::vector<uint8_t> packed;
  packZeros(raw, packed);
  std::FILE *f = std::fopen(fileName, "wb");
  if (!f)
    return -1;
  bool ok = std::fwrite(&packed[0], 1, packed.size(), f) == packed.size();
  ok = (std::fclose(f) == 0) && ok;
  return ok ? 1 : -1;
}

// Loads a file of ep_save_card_state() into the cards of the machine (after
// the snapshot). Returns 0 if every saved card was restored, -1 if not.
EMSCRIPTEN_KEEPALIVE int ep_load_card_state(const char *fileName)
{
  std::vector<uint8_t> packed, raw;
  std::FILE *f = std::fopen(fileName, "rb");
  if (!f)
    return -1;
  std::vector<uint8_t> buf(65536);
  size_t k;
  while ((k = std::fread(&buf[0], 1, buf.size(), f)) > 0)
    packed.insert(packed.end(), buf.begin(), buf.begin() + k);
  std::fclose(f);
  if (!unpackZeros(packed, raw))
    return -1;
  bool ok = true;
  size_t pos = 0;
  while (raw.size() - pos >= 8) {
    uint32_t tag = uint32_t(raw[pos]) | (uint32_t(raw[pos + 1]) << 8) | (uint32_t(raw[pos + 2]) << 16) | (uint32_t(raw[pos + 3]) << 24);
    uint32_t n = uint32_t(raw[pos + 4]) | (uint32_t(raw[pos + 5]) << 8) | (uint32_t(raw[pos + 6]) << 16) | (uint32_t(raw[pos + 7]) << 24);
    pos += 8;
    if (raw.size() - pos < n)
      return -1;
    const uint8_t *p = &raw[pos];
    if (tag == kChunkCard256) {
      if (!(machineType == 1 && TVC256kpp::current && TVC256kpp::current->isEnabled() &&
            TVC256kpp::current->loadState(p, n)))
        ok = false;
    }
    else if (tag == kChunk2dfx) {
      twodfx_emu *d = (twodfx_emu *) TwoDfx::device();
      if (!(d && TwoDfx::isEnabled() && twodfx_emu_load_snapshot(d, p, n)))
        ok = false;
      TwoDfx::clearOverlay();
    }
    else if (tag == kChunkSid) {
      if (!TwoDfx::sidLoadState(p, n))
        ok = false;
    }
    else if (tag == kChunkSound) {
      TVCSoundCards *sc = TVCSoundCards::current;
      if (!(machineType == 1 && sc && sc->loadState(p, n)))
        ok = false;
    }
    pos += n;
  }
  return ok ? 0 : -1;
}

EMSCRIPTEN_KEEPALIVE int ep_set_disk(int n, const char *fileName)
{
  try {
    std::string imageFileName(fileName);
    if (machineType == 1 && !imageFileName.empty()) {
      try {
        vm->setDiskImageFile(n, imageFileName, -1, -1, -1);
      }
      catch (...) {
        std::FILE *f = std::fopen(imageFileName.c_str(), "rb");
        if (!f)
          throw;
        long fileSize = -1L;
        if (std::fseek(f, 0L, SEEK_END) >= 0)
          fileSize = std::ftell(f);
        std::fclose(f);
        if (fileSize == (40L * 2L * 9L * 512L))
          vm->setDiskImageFile(n, imageFileName, 40, 2, 9);
        else if (fileSize == (80L * 2L * 9L * 512L))
          vm->setDiskImageFile(n, imageFileName, 80, 2, 9);
        else
          vm->setDiskImageFile(n, imageFileName);
      }
    }
    else {
      vm->setDiskImageFile(n, imageFileName);
    }
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE int ep_set_tape(const char *fileName)
{
  try {
    vm->setTapeFileName(std::string(fileName));
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE int ep_tape_command(int cmd)
{
  try {
    switch (cmd) {
    case 0:
      vm->tapeStop();
      break;
    case 1:
      vm->tapePlay();
      break;
    case 2:
      vm->tapeSeek(0.0);
      break;
    case 3:
      vm->tapeRecord();
      break;
    }
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

// the tape recorder: bit 0 PLAY, bit 1 RECORD, bit 2 the motor runs, bit 3 a
// tape is in
EMSCRIPTEN_KEEPALIVE int ep_tape_state()
{
  return vm->getTapeState();
}

EMSCRIPTEN_KEEPALIVE double ep_tape_position()
{
  return vm->getTapePosition();
}

EMSCRIPTEN_KEEPALIVE double ep_tape_length()
{
  return vm->getTapeLength();
}

// tape cue points (markers, stored in ep128emu .tap files): 0 add one at the
// current position, 1 delete the nearest one, 2 delete all, 3 seek to the
// previous one, 4 to the next one (by 10 s if there is none)
EMSCRIPTEN_KEEPALIVE int ep_tape_cue(int cmd)
{
  try {
    switch (cmd) {
    case 0: vm->tapeAddCuePoint(); break;
    case 1: vm->tapeDeleteNearestCuePoint(); break;
    case 2: vm->tapeDeleteAllCuePoints(); break;
    case 3: vm->tapeSeekToCuePoint(false, 10.0); break;
    case 4: vm->tapeSeekToCuePoint(true, 10.0); break;
    }
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

// demo recording: start = 1 starts it, 0 stops it and writes the demo file
EMSCRIPTEN_KEEPALIVE int ep_demo_record(int start, const char *fileName)
{
  try {
    if (start) {
      if (demoRecFile) {
        vm->stopDemo();
        delete demoRecFile;
        demoRecFile = (Ep128Emu::File *) 0;
      }
      demoRecFile = new Ep128Emu::File();
      vm->recordDemo(*demoRecFile);
      return 0;
    }
    if (!demoRecFile)
      return -1;
    Ep128Emu::File *f = demoRecFile;
    demoRecFile = (Ep128Emu::File *) 0;
    try {
      vm->stopDemo();
      f->writeFile(fileName);
    }
    catch (...) {
      delete f;
      throw;
    }
    delete f;
    return 0;
  }
  catch (...) {
    return handleException();
  }
}

// bit 0: recording a demo, bit 1: playing one, bit 2: a recorded demo is
// waiting to be saved (the recording stopped by itself, e.g. at tape I/O)
EMSCRIPTEN_KEEPALIVE int ep_demo_state()
{
  if (!vm)
    return 0;
  bool rec = vm->getIsRecordingDemo();
  return (rec ? 1 : 0) | (vm->getIsPlayingDemo() ? 2 : 0) | (demoRecFile && !rec ? 4 : 0);
}

EMSCRIPTEN_KEEPALIVE int ep_pc()
{
  return vm->getProgramCounter();
}

EMSCRIPTEN_KEEPALIVE int ep_read_memory(int addr)
{
  return vm->readMemory(uint32_t(addr), true);
}

EMSCRIPTEN_KEEPALIVE void ep_write_memory(int addr, int value)
{
  if (!vm)
    return;
  vm->writeMemory(uint32_t(addr), uint8_t(value), true);
  if (machineType == 1 && (addr == 2821 || addr == 2829)) {
    vm->writeMemory((0xF8U << 14) | uint32_t(addr), uint8_t(value), false);
  }
}

EMSCRIPTEN_KEEPALIVE uint32_t ep_led_state()
{
  return vm->getFloppyDriveLEDState();
}

// Unpacks an ep128emu ROM package (ep128emu_roms-*.bin, compressed with
// epcompress) into 'outDir'. Returns the number of files, or -1 on error.
EMSCRIPTEN_KEEPALIVE int ep_unpack_rom_package(const char *pkgName,
                                               const char *outDir)
{
  try {
    std::vector< unsigned char >  inBuf;
    {
      std::FILE *f = std::fopen(pkgName, "rb");
      if (!f)
        throw Ep128Emu::Exception("cannot open ROM package");
      int   c;
      while ((c = std::fgetc(f)) != EOF)
        inBuf.push_back((unsigned char) c);
      std::fclose(f);
    }
    if (inBuf.size() < 4)
      throw Ep128Emu::Exception("invalid compressed ROM data size");
    std::vector< unsigned char >  buf;
    Ep128Emu::decompressData(buf, &(inBuf.front()), inBuf.size());
    if (buf.size() < 0x4000 || buf.size() > 0x00300000)
      throw Ep128Emu::Exception("invalid packed ROM data size");
    // same format as handled by unpackROMFiles() in installer/makecfg.cpp
    size_t  nFiles = (size_t(buf[0]) << 24) | (size_t(buf[1]) << 16)
                     | (size_t(buf[2]) << 8) | size_t(buf[3]);
    if (nFiles < 1 || nFiles > 128)
      throw Ep128Emu::Exception("invalid number of files in packed ROM data");
    size_t  offs = nFiles * 32 + 4;
    if (offs > buf.size())
      throw Ep128Emu::Exception("unexpected end of packed ROM data");
    for (size_t i = 0; i < nFiles; i++) {
      size_t  fileSize =
          (size_t(buf[i * 32 + 4]) << 24) | (size_t(buf[i * 32 + 5]) << 16)
          | (size_t(buf[i * 32 + 6]) << 8) | size_t(buf[i * 32 + 7]);
      if (fileSize < 8192 || fileSize > 65536 || (fileSize & 0x1FFF) != 0)
        throw Ep128Emu::Exception("invalid ROM file size");
      std::string fName(outDir);
      fName += '/';
      for (size_t j = 0; j < 28; j++) {
        unsigned char c = buf[i * 32 + 8 + j];
        if (c == 0x00) {
          if (j == 0)
            throw Ep128Emu::Exception("invalid ROM file name");
          break;
        }
        if (c >= 0x41 && c <= 0x5A)
          c = c | 0x20;
        if (!((c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x7A) ||
              c == 0x2B || c == 0x2D || (c == 0x2E && j != 0))) {
          c = 0x5F;
        }
        fName += char(c);
      }
      if ((offs + fileSize) > buf.size())
        throw Ep128Emu::Exception("unexpected end of packed ROM data");
      std::FILE *f = std::fopen(fName.c_str(), "wb");
      if (!f)
        throw Ep128Emu::Exception("error writing ROM file");
      std::fwrite(&(buf[offs]), 1, fileSize, f);
      std::fclose(f);
      offs += fileSize;
    }
    return int(nFiles);
  }
  catch (...) {
    return handleException();
  }
}

// TVC: installs a card in an expansion slot (0..3). card: 0 empty,
// 1 VT-DOS, 2 FILE:, 3 GameCard, 4 Multichip Soundcard, 5 TVC256k++. A card
// type can only be in one slot (it is removed from the others). The TVC has
// to be reset (cold) afterwards so that its OS detects the cards.
EMSCRIPTEN_KEEPALIVE void ep_set_tvc_slot(int slot, int card)
{
  if (slot < 0 || slot > 3)
    return;
  if (card < TVC64::TVC64VM::SLOT_EMPTY || card > TVC64::TVC64VM::SLOT_NANOSD || card == 6)
    card = TVC64::TVC64VM::SLOT_EMPTY;
  if (card != TVC64::TVC64VM::SLOT_EMPTY) {
    for (int i = 0; i < 4; i++) {
      if (tvcSlotCards[i] == card)
        tvcSlotCards[i] = TVC64::TVC64VM::SLOT_EMPTY;
    }
  }
  tvcSlotCards[slot] = card;
  if (vm && machineType == 1) {
    TVC64::TVC64VM *tvc = static_cast<TVC64::TVC64VM *>(vm);
    for (int i = 0; i < 4; i++)
      tvc->setSlotCard(i, tvcSlotCards[i]);
  }
}

// Loads the flash drive image of the TVC256k++ card (flash-root-*.bin, a 15 MB
// littlefs image) from a file of the virtual file system. The image is shared
// by all card instances. Returns 0 on success, -1 on error.
EMSCRIPTEN_KEEPALIVE int ep_load_tvc_card_flash(const char *path)
{
  std::FILE *f = std::fopen(path, "rb");
  if (!f) {
    lastError = std::string("cannot open ") + path;
    return -1;
  }
  std::vector<unsigned char> buf;
  static unsigned char chunk[65536];   // not on the stack: 64 kB is the whole wasm stack
  size_t n;
  while ((n = std::fread(chunk, 1, sizeof(chunk), f)) > 0)
    buf.insert(buf.end(), chunk, chunk + n);
  std::fclose(f);
  if (!TVC256kpp::loadFlashImage(&buf[0], buf.size())) {
    lastError = "not a valid littlefs flash image";
    return -1;
  }
  return 0;
}

// Copies a file of the virtual file system to the TVC256k++ card's USB
// pendrive if one is plugged in, else to its PSRAM drive (formatted first if
// needed), and makes that the card's current drive.
// Returns 0 on success, -1 on error.
EMSCRIPTEN_KEEPALIVE int ep_tvc_card_put_file(const char *name, const char *path)
{
  std::FILE *f = std::fopen(path, "rb");
  if (!f) {
    lastError = std::string("cannot open ") + path;
    return -1;
  }
  std::vector<unsigned char> buf;
  static unsigned char chunk[65536];   // not on the stack: 64 kB is the whole wasm stack
  size_t n;
  while ((n = std::fread(chunk, 1, sizeof(chunk), f)) > 0)
    buf.insert(buf.end(), chunk, chunk + n);
  std::fclose(f);
  const uint8_t *data = buf.empty() ? (const uint8_t *) "" : &buf[0];
  if (TVC256kpp::usbPendrivePresent()) {
    // with a pendrive plugged in, the files go there (the boot selects it)
    if (!TVC256kpp::putUsbFile(name, data, buf.size())) {
      lastError = "the pendrive is full";
      return -1;
    }
    return 0;
  }
  if (!TVC256kpp::putPsramFile(name, data, buf.size())) {
    lastError = "the card's PSRAM drive is full";
    return -1;
  }
  return 0;
}

// Selects the TVC256k++ card's current drive (0 USB, 1 PSRAM, 2 flash, 3 DSK)
EMSCRIPTEN_KEEPALIVE void ep_tvc_card_select_drive(int drive)
{
  TVC256kpp::selectDrive(drive);
}

// Plugs an empty USB pendrive of sizeMB megabytes into the TVC256k++ card
// (formatted FAT), or unplugs it (0). Returns 0 on success.
EMSCRIPTEN_KEEPALIVE int ep_tvc_card_usb(int sizeMB)
{
  if (!TVC256kpp::setUsbPendrive(uint32_t(sizeMB < 0 ? 0 : sizeMB))) {
    lastError = "cannot create the pendrive";
    return -1;
  }
  return 0;
}

// TVC256k++ USB pendrive file manager (paths relative to the root, '/')
static bool readVfsFile(const char *path, std::vector<unsigned char> &buf)
{
  std::FILE *f = std::fopen(path, "rb");
  if (!f)
    return false;
  static unsigned char chunk[65536];   // not on the (64 kB) wasm stack
  size_t n;
  buf.clear();
  while ((n = std::fread(chunk, 1, sizeof(chunk), f)) > 0)
    buf.insert(buf.end(), chunk, chunk + n);
  std::fclose(f);
  return true;
}

EMSCRIPTEN_KEEPALIVE const char *ep_usb_list(const char *path)
{
  static std::string s;
  s = TVC256kppFS::usbList(path);
  return s.c_str();
}

EMSCRIPTEN_KEEPALIVE int ep_usb_put(const char *path, const char *src)
{
  std::vector<unsigned char> buf;
  if (!readVfsFile(src, buf)) {
    lastError = std::string("cannot open ") + src;
    return -1;
  }
  if (!TVC256kppFS::putUsbFile(path, buf.empty() ? (const uint8_t *) "" : &buf[0], buf.size())) {
    lastError = "the pendrive is full, or the name is not valid";
    return -1;
  }
  return 0;
}

EMSCRIPTEN_KEEPALIVE int ep_usb_get(const char *path, const char *dst)
{
  std::vector<uint8_t> data;
  if (!TVC256kppFS::usbGetFile(path, data)) {
    lastError = std::string("cannot read ") + path;
    return -1;
  }
  std::FILE *f = std::fopen(dst, "wb");
  if (!f)
    return -1;
  bool ok = data.empty() || std::fwrite(&data[0], 1, data.size(), f) == data.size();
  std::fclose(f);
  return ok ? 0 : -1;
}

EMSCRIPTEN_KEEPALIVE int ep_usb_mkdir(const char *path)
{
  return TVC256kppFS::usbMkdirs(path) ? 0 : -1;
}

// the pendrive's current directory, as the card's CD command sets it
EMSCRIPTEN_KEEPALIVE int ep_usb_chdir(const char *path)
{
  return TVC256kppFS::usbChdir(path) ? 0 : -1;
}

EMSCRIPTEN_KEEPALIVE int ep_usb_delete(const char *path)
{
  return TVC256kppFS::usbDelete(path) ? 0 : -1;
}

extern uint32_t card_usb_writes;        // card/diskio-emu.c

// TVC-NanoSD card (tvc_nanosd.cpp): its SD card, inserted with sizeMB
// megabytes (empty, formatted FAT) or removed (0); returns 0 on success
EMSCRIPTEN_KEEPALIVE int ep_sd_insert(int sizeMB)
{
  if (sizeMB <= 0) {
    TVCNanoSD::sdRemove();
    return 0;
  }
  if (!TVCNanoSD::sdInsert(uint32_t(sizeMB))) {
    lastError = "cannot create the SD card";
    return -1;
  }
  return 0;
}

EMSCRIPTEN_KEEPALIVE const char *ep_sd_list(const char *path)
{
  static std::string s;
  s = TVCNanoSD::sdList(path);
  return s.c_str();
}

EMSCRIPTEN_KEEPALIVE int ep_sd_put(const char *path, const char *src)
{
  std::vector<unsigned char> buf;
  if (!readVfsFile(src, buf)) {
    lastError = std::string("cannot open ") + src;
    return -1;
  }
  if (!TVCNanoSD::sdPutFile(path, buf.empty() ? (const uint8_t *) "" : &buf[0], buf.size())) {
    lastError = "the SD card is full, or the name is not valid";
    return -1;
  }
  return 0;
}

EMSCRIPTEN_KEEPALIVE int ep_sd_get(const char *path, const char *dst)
{
  std::vector<uint8_t> data;
  if (!TVCNanoSD::sdGetFile(path, data)) {
    lastError = std::string("cannot read ") + path;
    return -1;
  }
  std::FILE *f = std::fopen(dst, "wb");
  if (!f)
    return -1;
  bool ok = data.empty() || std::fwrite(&data[0], 1, data.size(), f) == data.size();
  std::fclose(f);
  return ok ? 0 : -1;
}

EMSCRIPTEN_KEEPALIVE int ep_sd_mkdir(const char *path)
{
  return TVCNanoSD::sdMkdirs(path) ? 0 : -1;
}

EMSCRIPTEN_KEEPALIVE int ep_sd_delete(const char *path)
{
  return TVCNanoSD::sdDelete(path) ? 0 : -1;
}

// the Nano's current directory (to start a program from it)
EMSCRIPTEN_KEEPALIVE int ep_sd_chdir(const char *path)
{
  return TVCNanoSD::setCurrentDir(path) ? 0 : -1;
}

// 0: size in kB, 1: free space in kB, 2: number of sector writes so far
EMSCRIPTEN_KEEPALIVE double ep_sd_info(int which)
{
  if (which == 2)
    return double(TVCNanoSD::sdWrites());
  uint32_t total = 0, freeKB = 0;
  if (!TVCNanoSD::sdSpace(total, freeKB))
    return -1;
  return which == 0 ? double(total) : double(freeKB);
}

// the Nano's two EEPROM settings (0: menu at boot, 1: sort order);
// value < 0: only reads it
// GameCard: its real EPROM (boot menu and games) on or off; on < 0: only
// reads it. Takes effect at once (the next reset shows the menu).
EMSCRIPTEN_KEEPALIVE int ep_gamecard_rom(int on)
{
  if (on >= 0)
    TVCSoundCards::setGameCardRom(on != 0);
  return TVCSoundCards::gameCardRom() ? 1 : 0;
}

EMSCRIPTEN_KEEPALIVE int ep_nanosd_param(int n, int value)
{
  if (value >= 0)
    TVCNanoSD::setParam(n, uint8_t(value));
  return TVCNanoSD::getParam(n);
}

// the overlay graphics of the TVC256k++ card (card/tvc-graphics.c,
// card/tvc-io-regs.c)
extern sprite_t sprites[SPRITES_NUM];
extern volatile int8_t videoMode;
extern uint8_t registerSpriteBaseAddress, registerScreenBaseAddr;
extern uint8_t registerScreenColorBaseAddr, registerFontBaseAddr;
extern volatile uint8_t registerBitmapBaseAddr;

// the card's overlay: "mode spriteBase bitmapBase screenBase colorBase
// fontBase" (card RAM addresses), then a line per sprite: "x y enabled
// foreground colour phase fullColour"
// the TVC256k++ card is in one of the TVC's expansion slots
static bool card256Present()
{
  return machineType == 1 && TVC256kpp::current && TVC256kpp::current->isEnabled();
}

EMSCRIPTEN_KEEPALIVE const char *ep_dbg_card256_gfx()
{
  static std::string out;
  out.clear();
  if (!card256Present())
    return out.c_str();
  char    tmp[96];
  std::snprintf(tmp, sizeof(tmp), "%d %u %u %u %u %u\n", int(videoMode),
                unsigned(registerSpriteBaseAddress & 0x07) * 0x4000U,
                unsigned(registerBitmapBaseAddr & 0x03) * 0x8000U,
                unsigned(registerScreenBaseAddr & 0x7F) * 0x0400U,
                unsigned(registerScreenColorBaseAddr & 0x7F) * 0x0400U,
                unsigned(registerFontBaseAddr & 0x3F) * 0x0800U);
  out += tmp;
  for (int i = 0; i < SPRITES_NUM; i++) {
    const sprite_t& sp = sprites[i];
    std::snprintf(tmp, sizeof(tmp), "%u %u %d %d %u %u %d\n",
                  unsigned(sp.x), unsigned(sp.y), int(sp.enabled),
                  int(sp.foreground), unsigned(sp.color), unsigned(sp.phase),
                  int(sp.fullColor));
    out += tmp;
  }
  return out.c_str();
}

// 0: size in kB, 1: free space in kB, 2: number of sector writes so far
EMSCRIPTEN_KEEPALIVE double ep_usb_info(int which)
{
  if (which == 2)
    return double(card_usb_writes);
  uint32_t total = 0, freeKB = 0;
  if (!TVC256kppFS::usbSpace(total, freeKB))
    return -1;
  return which == 0 ? double(total) : double(freeKB);
}

// Counters of the card's file system (0: files opened, 1: bytes read), for tests
EMSCRIPTEN_KEEPALIVE int ep_tvc_card_fs_stat(int which)
{
  return int(TVC256kpp::fsStat(which));
}

// Enables (in the given slot, 0..3) or removes the TVC256k++ card; kept for
// the native tests, the web page uses ep_set_tvc_slot().
EMSCRIPTEN_KEEPALIVE void ep_set_tvc_card256(int enabled, int slot)
{
  if (enabled) {
    ep_set_tvc_slot(slot, TVC64::TVC64VM::SLOT_CARD256);
  }
  else {
    for (int i = 0; i < 4; i++) {
      if (tvcSlotCards[i] == TVC64::TVC64VM::SLOT_CARD256)
        ep_set_tvc_slot(i, TVC64::TVC64VM::SLOT_EMPTY);
    }
  }
}

EMSCRIPTEN_KEEPALIVE void ep_set_tvc_ext_joy(int joyIndex, int state)
{
  if (joyIndex == 0) tvcJoy3State = (uint8_t)state;
  else if (joyIndex == 1) tvcJoy4State = (uint8_t)state;
  if (vm && machineType == 1) {
    TVC64::TVC64VM *tvc = static_cast<TVC64::TVC64VM *>(vm);
    tvc->setExtJoyState(joyIndex, (uint8_t)state);
  }
}

// Amiga mouse on a GameCard joystick connector (joy 0: GameCard 3 = base+2,
// 1: GameCard 4 = base+3); on = 0 unplugs it (the joystick works again)
EMSCRIPTEN_KEEPALIVE void ep_amiga_mouse_enable(int on, int joy)
{
  TVCSoundCards::setAmigaMouse(on != 0, joy);
}

// the host mouse's movement in quadrature steps (+dx: right, +dy: down),
// buttons bit 0: left
EMSCRIPTEN_KEEPALIVE void ep_amiga_mouse(int dx, int dy, int buttons)
{
  if (machineType == 1 && TVCSoundCards::current)
    TVCSoundCards::current->amigaMouseMove(dx, dy, buttons);
}

// TVC color / black-and-white switch: sets port 59h/5Dh bit 6 (0 = B&W)
// and switches the video palette between color and luminance grayscale.
EMSCRIPTEN_KEEPALIVE void ep_set_tvc_bw(int bw)
{
  tvcBwMode = (bw != 0);
  if (vm && machineType == 1) {
    TVC64::TVC64VM *tvc = static_cast<TVC64::TVC64VM *>(vm);
    tvc->setColorMode(!tvcBwMode);
    if (display)
      display->setMonochrome(tvcBwMode);
  }
}

EMSCRIPTEN_KEEPALIVE int ep_get_tvc_bw()
{
  return tvcBwMode ? 1 : 0;
}

// ----------------------------------------------------------------------------
// Debugger (see webdebug.hpp)

// 0: running, else the reason of the stop (WebDebug::StopReason)
EMSCRIPTEN_KEEPALIVE int ep_dbg_state()
{
  return WebDebug::stopReason();
}

// "reason pc addr value" of the stop
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_info()
{
  static char buf[64];
  std::snprintf(buf, sizeof(buf), "%d %d %d %d",
                WebDebug::stopReason(), int(WebDebug::stopPC()),
                int(WebDebug::stopAddr()), int(WebDebug::stopValue()));
  return buf;
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_pause()
{
  WebDebug::pause();
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_continue()
{
  WebDebug::resume(false, -1);
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_step()
{
  WebDebug::resume(true, -1);
}

// runs until 'addr' (run to cursor, step over)
EMSCRIPTEN_KEEPALIVE void ep_dbg_run_to(int addr)
{
  WebDebug::resume(false, int32_t(addr & 0xFFFF));
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_set_bp(int addr, int enabled)
{
  WebDebug::setBreakPoint(uint16_t(addr & 0xFFFF), enabled != 0);
}

// execution breakpoints on a range of CPU addresses, or on segment:offset
// addresses (segment >= 0, offsets 0000-3FFF)
EMSCRIPTEN_KEEPALIVE void ep_dbg_set_bp_range(int segment, int first, int last)
{
  if (segment >= 0)
    WebDebug::setSegmentBreakPoint(uint8_t(segment), uint16_t(first & 0x3FFF), uint16_t(last & 0x3FFF));
  else
    WebDebug::setBreakPointRange(uint16_t(first & 0xFFFF), uint16_t(last & 0xFFFF));
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_clear_bps()
{
  WebDebug::clearBreakPoints();
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_watch_clear()
{
  debugWatchPoints = Ep128Emu::BreakPointList();
  WebDebug::clearWatchPoints();
  applyDebugWatchPoints();
}

// a memory (CPU address) or I/O port watchpoint, for reads and/or writes
EMSCRIPTEN_KEEPALIVE void ep_dbg_watch_add(int isIO, int addr, int r, int w)
{
  WebDebug::setWatchPoint(isIO != 0, uint16_t(addr & 0xFFFF), r != 0, w != 0);
  if (isIO)
    debugWatchPoints.addIOBreakPoint(uint16_t(addr & 0xFFFF), r != 0, w != 0, 0);
  else
    debugWatchPoints.addMemoryBreakPoint(uint16_t(addr & 0xFFFF),
                                         r != 0, w != 0, false, false, 0);
  applyDebugWatchPoints();
}

// memory or I/O watchpoints on an address range; memory: segment >= 0
// for segment:offset addresses (offsets 0000-3FFF)
EMSCRIPTEN_KEEPALIVE void ep_dbg_watch_range(int isIO, int segment, int first, int last, int r, int w)
{
  if (isIO) {
    for (int a = first & 0xFF; a <= (last & 0xFF); a++) {
      WebDebug::setWatchPoint(true, uint16_t(a), r != 0, w != 0);
      debugWatchPoints.addIOBreakPoint(uint16_t(a), r != 0, w != 0, 0);
    }
  }
  else if (segment >= 0) {
    for (int a = first & 0x3FFF; a <= (last & 0x3FFF); a++)
      debugWatchPoints.addMemoryBreakPoint(uint8_t(segment), uint16_t(a), r != 0, w != 0, false, false, 0);
  }
  else {
    for (int a = first & 0xFFFF; a <= (last & 0xFFFF); a++) {
      WebDebug::setWatchPoint(false, uint16_t(a), r != 0, w != 0);
      debugWatchPoints.addMemoryBreakPoint(uint16_t(a), r != 0, w != 0, false, false, 0);
    }
  }
  applyDebugWatchPoints();
}

// the Z80 registers: PC AF BC DE HL IX IY SP AF' BC' DE' HL' I R IM IFF1
// IFF2, then the segments of the 4 pages (space separated decimal numbers)
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_regs()
{
  static char buf[256];
  const Ep128::Z80_REGISTERS& r =
      static_cast< const Ep128Emu::VirtualMachine * >(vm)->getZ80Registers();
  std::snprintf(buf, sizeof(buf),
                "%d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d",
                int(r.PC.W.l), int(r.AF.W), int(r.BC.W), int(r.DE.W),
                int(r.HL.W), int(r.IX.W), int(r.IY.W), int(r.SP.W),
                int(r.altAF.W), int(r.altBC.W), int(r.altDE.W),
                int(r.altHL.W), int(r.I),
                int((r.R & 0x7F) | (r.RBit7 & 0x80)), int(r.IM),
                int(r.IFF1 != 0), int(r.IFF2 != 0),
                int(vm->getMemoryPage(0)), int(vm->getMemoryPage(1)),
                int(vm->getMemoryPage(2)), int(vm->getMemoryPage(3)));
  return buf;
}

// sets a register, in the order of ep_dbg_regs()
EMSCRIPTEN_KEEPALIVE void ep_dbg_set_reg(int n, int value)
{
  Ep128::Z80_REGISTERS& r = vm->getZ80Registers();
  uint16_t  v = uint16_t(value & 0xFFFF);
  switch (n) {
  case 0:
    // the Z80 would take a new PC only after an instruction; stopped at an
    // instruction boundary it can be set at once (and shown at once)
    r.PC.W.l = v;
    vm->setProgramCounter(v);           // drops a PC change still pending
    break;
  case 1: r.AF.W = v; break;
  case 2: r.BC.W = v; break;
  case 3: r.DE.W = v; break;
  case 4: r.HL.W = v; break;
  case 5: r.IX.W = v; break;
  case 6: r.IY.W = v; break;
  case 7: r.SP.W = v; break;
  case 8: r.altAF.W = v; break;
  case 9: r.altBC.W = v; break;
  case 10: r.altDE.W = v; break;
  case 11: r.altHL.W = v; break;
  case 12: r.I = uint8_t(v); break;
  case 13: r.R = uint8_t(v & 0x7F); r.RBit7 = uint8_t(v & 0x80); break;
  case 14: r.IM = uint8_t(v < 3 ? v : 2); break;
  case 15: r.IFF1 = uint8_t(v ? 1 : 0); break;
  case 16: r.IFF2 = uint8_t(v ? 1 : 0); break;
  }
}

// 'count' disassembled lines from 'addr' (CPU address), one per line
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_disasm(int addr, int count)
{
  static std::string out;
  out.clear();
  uint32_t  a = uint32_t(addr & 0xFFFF);
  std::string line;
  for (int i = 0; i < count; i++) {
    line.clear();
    a = vm->disassembleInstruction(line, a, true) & 0xFFFF;
    out += line;
    out += '\n';
  }
  return out.c_str();
}

// 'count' lines from the physical address 'phys' (segment * 16384 + offset),
// whatever the paging, shown at the CPU address 'base' (where the segment
// runs): the addresses and the relative jumps' targets are base-relative
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_disasm_phys(int phys, int count, int base)
{
  static std::string out;
  out.clear();
  uint32_t  a = uint32_t(phys) & 0x3FFFFFU;
  std::string line;
  for (int i = 0; i < count; i++) {
    line.clear();
    uint32_t  nx = vm->disassembleInstruction(line, a, false,
                                              int32_t(base) - int32_t(phys)) & 0x3FFFFFU;
    char  buf[16];
    std::snprintf(buf, sizeof(buf), "%06X\n", (unsigned int) nx);
    out += line;
    out += '\t';
    out += buf;                         // the physical address of the next one
    a = nx;
  }
  return out.c_str();
}

// memory of the debugger's memory view: 0: CPU address, 1: physical
// (segment * 16384 + offset), 2: 2dfx resource RAM, 3: TVC256k++ PSRAM
static int debugMemRead(int src, uint32_t a)
{
  switch (src) {
  case 0:
    return vm->readMemory(a & 0xFFFF, true);
  case 1:
    return vm->readMemory(a & 0x3FFFFF, false);
  case 2:
    {
      const twodfx_emu  *d = static_cast< const twodfx_emu * >(TwoDfx::device());
      return (d ? twodfx_emu_resource_byte(d, a) : -1);
    }
  case 3:
    if (card256Present() && a < TVC256kpp::current->psramSize())
      return TVC256kpp::current->psram()[a];
    return -1;
  case 4:                               // TVC256k++: the card's fast RAM
    if (card256Present() && a < 0x48000U)     // TVC_RAM_SIZE (card_shim.h)
      return TVC256kppFS::fastRam()[a];
    return -1;
  }
  return -1;
}

// 'len' bytes (max. 4096) from 'addr' of memory 'src' (see above); bytes
// that do not exist read as 0
EMSCRIPTEN_KEEPALIVE const uint8_t *ep_dbg_mem(int addr, int len, int src)
{
  static uint8_t buf[4096];
  if (len > 4096)
    len = 4096;
  for (int i = 0; i < len; i++) {
    int     v = debugMemRead(src, uint32_t(addr) + uint32_t(i));
    buf[i] = uint8_t(v < 0 ? 0 : v);
  }
  return buf;
}

// 1 if memory 'src' exists (the card is in use)
EMSCRIPTEN_KEEPALIVE int ep_dbg_mem_valid(int src)
{
  return (debugMemRead(src, 0) >= 0 ? 1 : 0);
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_poke(int addr, int value, int src)
{
  uint32_t  a = uint32_t(addr);
  if (src == 0 || src == 1) {
    vm->writeMemory(src ? (a & 0x3FFFFF) : (a & 0xFFFF), uint8_t(value), src == 0);
  }
  else if (src == 3 && card256Present() &&
           a < TVC256kpp::current->psramSize()) {
    TVC256kpp::current->psram()[a] = uint8_t(value);
  }
  else if (src == 4 && card256Present() && a < 0x48000U) {
    TVC256kppFS::fastRam()[a] = uint8_t(value);
  }
}

// assembles one line of the monitor's A command ("A 1234 LD A,5") to CPU
// memory; returns the address after the instruction, or -1 on error
// (ep_last_error())
EMSCRIPTEN_KEEPALIVE int ep_dbg_assemble(const char *line)
{
  try {
    std::vector< std::string >  args;
    Ep128Emu::tokenizeString(args, line);
    uint32_t  a = Ep128::Z80Disassembler::assembleInstruction(args, *vm, true, 0);
    return int(Ep128::Z80Disassembler::getNextInstructionAddr(*vm, a, true) & 0xFFFF);
  }
  catch (std::exception& e) {
    lastError = e.what();
    return -1;
  }
}

// monitor O command: writes an I/O port
EMSCRIPTEN_KEEPALIVE void ep_dbg_out(int port, int value)
{
  vm->writeIOPort(uint16_t(port & 0xFFFF), uint8_t(value));
}

// the I/O registers of the machine (NICK / DAVE / CRTC ...), as text
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_io_regs()
{
  static std::string buf;
  buf.clear();
  vm->listIORegisters(buf);
  return buf.c_str();
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_history_enable(int on)
{
  WebDebug::enableHistory(on != 0);
}

// the PCs of the last 'n' instructions (oldest first), as hex numbers
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_history(int n)
{
  static std::string out;
  static std::vector< uint16_t >  buf;
  if (n < 0)
    n = 0;
  buf.resize(size_t(n) + 1);
  n = WebDebug::getHistory(&(buf[0]), n);
  out.clear();
  char    tmp[8];
  for (int i = 0; i < n; i++) {
    std::snprintf(tmp, sizeof(tmp), "%04X ", unsigned(buf[i]));
    out += tmp;
  }
  return out.c_str();
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_profile_enable(int on)
{
  WebDebug::enableProfiler(on != 0);
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_profile_clear()
{
  WebDebug::clearProfiler();
}

// the 65536 instruction counters of the profiler
EMSCRIPTEN_KEEPALIVE const uint32_t *ep_dbg_profile()
{
  return WebDebug::profilerCounts();
}

// Lua debugger script (the scripting of ep128emu): runs 'code'; the text
// printed is returned by ep_lua_output()
EMSCRIPTEN_KEEPALIVE int ep_lua_run(const char *code)
{
  if (!vm)
    return -1;
  try {
    if (!luaScript) {
      luaScript = new WebLuaScript(*vm);
      WebLuaScript::breakPointsChanged = &applyDebugWatchPoints;
    }
    luaScript->run(code);
    return (luaScript->hasCallback() ? 1 : 0);
  }
  catch (...) {
    return handleException();
  }
}

EMSCRIPTEN_KEEPALIVE void ep_lua_stop()
{
  if (luaScript)
    luaScript->stop();
}

// 1: a breakpoint callback is active
EMSCRIPTEN_KEEPALIVE int ep_lua_active()
{
  return (luaScript && luaScript->hasCallback() ? 1 : 0);
}

EMSCRIPTEN_KEEPALIVE const char *ep_lua_output()
{
  static std::string  s;
  s = (luaScript ? luaScript->takeOutput() : std::string());
  return s.c_str();
}

// CPU cycles (T-states, with wait states) since power on
EMSCRIPTEN_KEEPALIVE double ep_dbg_cycles()
{
  return double(WebDebug::getCycles());
}

// the video line counted from the vertical sync, and the frame number
EMSCRIPTEN_KEEPALIVE int ep_dbg_video_line()
{
  return WebDebug::videoLineNumber();
}

EMSCRIPTEN_KEEPALIVE double ep_dbg_video_frame()
{
  return double(WebDebug::videoFrameNumber());
}

// the beam: line, cycles since the line started, lines and cycles of the
// last frame (4 doubles)
EMSCRIPTEN_KEEPALIVE const double *ep_dbg_beam()
{
  static double b[4];
  WebDebug::getBeam(b);
  return b;
}

// the cycle and video counters (7 doubles, see WebDebug::getTiming)
// (8 doubles: see WebDebug::getTiming, [7]: the odd TVC half cycle)
EMSCRIPTEN_KEEPALIVE const double *ep_dbg_timing()
{
  static double t[8];
  WebDebug::getTiming(t);
  return t;
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_set_timing(double c, double line, double frame, double lineAgo,
                                            double frameAgo, double frameLines, double frameCycles,
                                            double oddHalf)
{
  double  t[8] = { c, line, frame, lineAgo, frameAgo, frameLines, frameCycles, oddHalf };
  WebDebug::setTiming(t);
}

// the VM's time left over from the last run: the bytes into the buffer
// returned by ep_dbg_timing_vars_buf(), returns their number
static uint8_t  timingVarsBuf[16];

EMSCRIPTEN_KEEPALIVE int ep_dbg_timing_vars()
{
  return WebDebug::readTimingVars(timingVarsBuf);
}

EMSCRIPTEN_KEEPALIVE uint8_t *ep_dbg_timing_vars_buf()
{
  return timingVarsBuf;
}

// writes back the bytes put in the buffer
EMSCRIPTEN_KEEPALIVE void ep_dbg_set_timing_vars(int n)
{
  WebDebug::writeTimingVars(timingVarsBuf, n);
}

// the wait states among the cycles (video memory, Enterprise port BFh)
EMSCRIPTEN_KEEPALIVE double ep_dbg_wait_cycles()
{
  return WebDebug::getWaitCycles();
}

// cycle profiler, see webdebug.hpp
EMSCRIPTEN_KEEPALIVE void ep_dbg_cycprof_start()
{
  WebDebug::cycleProfileStart();
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_cycprof_stop()
{
  WebDebug::cycleProfileStop();
}

static std::vector< double >  cycProfBuf;

// the addresses run (5 doubles each, see webdebug.hpp) into the buffer
// returned by ep_dbg_cycprof_buf(); returns their number
EMSCRIPTEN_KEEPALIVE int ep_dbg_cycprof()
{
  int     n = WebDebug::cycleProfileGet(cycProfBuf);
  if (cycProfBuf.empty())
    cycProfBuf.push_back(0.0);
  return n;
}

EMSCRIPTEN_KEEPALIVE const double *ep_dbg_cycprof_buf()
{
  return cycProfBuf.data();
}

// the palette indices of the last finished frame (frameWidth * frameHeight)
EMSCRIPTEN_KEEPALIVE const uint8_t *ep_frame_index()
{
  return display->getFrameIndex();
}

// measuring from 'start' to 'stop' (segment -1: any), see webdebug.hpp
EMSCRIPTEN_KEEPALIVE void ep_dbg_measure_start(int start, int startSeg, int stop, int stopSeg, int excludeIrq)
{
  WebDebug::measureStart(start, startSeg, stop, stopSeg, excludeIrq != 0);
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_measure_stop()
{
  WebDebug::measureStop();
}

EMSCRIPTEN_KEEPALIVE int ep_dbg_measure_count()
{
  return WebDebug::measureCount();
}

EMSCRIPTEN_KEEPALIVE int ep_dbg_measure_kept()
{
  return WebDebug::measureKept();
}

// the kept samples: start cycle, cycles (two doubles each)
EMSCRIPTEN_KEEPALIVE const double *ep_dbg_measure_samples()
{
  return WebDebug::measureSamples();
}

// raster breakpoint at video line 'n' (-1: off)
EMSCRIPTEN_KEEPALIVE void ep_dbg_raster(int n)
{
  WebDebug::setRasterBreak(n);
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_trace_enable(int on)
{
  WebDebug::enableTrace(on != 0);
}

// the last 'n' trace entries (8 words each: PC AF BC DE HL IX IY SP) into
// the buffer returned by ep_dbg_trace_buf(); returns their number
static std::vector< uint16_t >  traceBuf;

EMSCRIPTEN_KEEPALIVE int ep_dbg_trace(int n)
{
  if (n < 0)
    n = 0;
  traceBuf.resize(size_t(n) * 8U + 8U);
  return WebDebug::getTrace(&(traceBuf[0]), n);
}

EMSCRIPTEN_KEEPALIVE const uint16_t *ep_dbg_trace_buf()
{
  return &(traceBuf[0]);
}

// the segment and the cycle count of the last 'n' trace entries (two doubles
// each) into the buffer returned by ep_dbg_trace_ext_buf()
static std::vector< double >  traceExtBuf;

EMSCRIPTEN_KEEPALIVE int ep_dbg_trace_ext(int n)
{
  if (n < 0)
    n = 0;
  traceExtBuf.resize(size_t(n) * 2U + 2U);
  return WebDebug::getTraceExt(&(traceExtBuf[0]), n);
}

EMSCRIPTEN_KEEPALIVE const double *ep_dbg_trace_ext_buf()
{
  return &(traceExtBuf[0]);
}

// trace only the instructions at lo..hi (lo > hi: all)
EMSCRIPTEN_KEEPALIVE void ep_dbg_trace_range(int lo, int hi)
{
  WebDebug::setTraceRange(lo, hi);
}

EMSCRIPTEN_KEEPALIVE void ep_dbg_iolog_enable(int on)
{
  WebDebug::enableIOLog(on != 0);
  WebDebug::clearIOLog();
  applyDebugWatchPoints();
}

// the last 'n' I/O accesses: "pc port value w" lines (hex, w: 1 = OUT)
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_iolog(int n)
{
  static std::string out;
  static std::vector< WebDebug::IOLogEntry >  buf;
  if (n < 0)
    n = 0;
  buf.resize(size_t(n) + 1);
  n = WebDebug::getIOLog(&(buf[0]), n);
  out.clear();
  char    tmp[32];
  for (int i = 0; i < n; i++) {
    std::snprintf(tmp, sizeof(tmp), "%04X %02X %02X %d\n", unsigned(buf[i].pc),
                  unsigned(buf[i].port & 0xFF), unsigned(buf[i].value),
                  int(buf[i].isWrite));
    out += tmp;
  }
  return out.c_str();
}

// 2dfx card state, as text
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_2dfx()
{
  static std::string out;
  static const char *const ops[32] = {
    "NOP", "SET_COLOR", "PLOT", "LINE", "ERASE_LINE", "BUCKET_FILL", "RECT",
    "FILL_RECT", "ROUND_RECT", "FILL_ROUND_RECT", "ELLIPSE", "FILL_ELLIPSE",
    "ARC", "PIE", "SET_XY_OFFSET", "SKIP_NEXT", "DRAW_TEXT", "BLIT",
    "PATTERN_FILL", "TILEMAP", "PATTERN_BUCKET_FILL", "TRIANGLE",
    "FILL_TRIANGLE", "CROP_BLIT", "STRETCH_BLIT", "SET_CLIP_RECT",
    "DRAW_MESH_WIREFRAME", "DRAW_MESH_FILLED", "DRAW_MESH_FWE", "7Dh", "7Eh",
    "RET" };
  static const char *const modes[3] = { "OFF", "NORMAL", "FORCED" };
  out.clear();
  const twodfx_emu  *d = static_cast< const twodfx_emu * >(TwoDfx::device());
  if (!d) {
    out = "A 2dfx kártya nincs bekapcsolva.\n";
    return out.c_str();
  }
  char    tmp[200];
  int     mode = int(twodfx_emu_engine_mode(d));
  std::snprintf(tmp, sizeof(tmp),
                "Gép: %s  Motor: %s  F8h státusz: %02X  Átlátszó szín: %u  FPS: %u\n"
                "Képkocka: %u  Raszter IRQ: %02X  Ütközés: %s  Demó: %s\n",
                twodfx_emu_machine(d) == TWODFX_EMU_TVC ? "TVC" : "Enterprise",
                (mode >= 0 && mode < 3) ? modes[mode] : "?",
                unsigned(twodfx_emu_peek_f8(d)),
                unsigned(twodfx_emu_transparent_colour(d)),
                unsigned(twodfx_emu_fps(d)),
                unsigned(twodfx_emu_video_frame_count(d)),
                unsigned(twodfx_emu_raster_pending(d)),
                twodfx_emu_collision_detected(d) ? "igen" : "nem",
                twodfx_emu_egg_active(d) ? "fut" : "nincs");
  out += tmp;
  if (twodfx_emu_egg_active(d)) {
    std::snprintf(tmp, sizeof(tmp), "Demó: %02Xh\n", 0xC0U + twodfx_emu_egg_id(d));
    out += tmp;
  }
  out += "Sprite-ok (bekapcsoltak):\n";
  int     nSpr = 0;
  for (unsigned i = 0; i < TWODFX_EMU_SPRITE_COUNT; i++) {
    uint8_t b[9];
    for (unsigned j = 0; j < 9; j++)
      b[j] = twodfx_emu_sprite_active_byte(d, i, j);
    if (!(b[0] & 0x80))
      continue;
    nSpr++;
    unsigned  x = (unsigned(b[0] & 0x30) << 4) | b[1];
    unsigned  y = (unsigned(b[0] & 0x08) << 5) | b[2];
    unsigned  w = (unsigned(b[0] & 0x06) << 7) | b[7];
    unsigned  h = (unsigned(b[0] & 0x01) << 8) | b[8];
    unsigned  a = unsigned(b[3]) | (unsigned(b[4]) << 8) | (unsigned(b[5] & 0x7F) << 16);
    std::snprintf(tmp, sizeof(tmp),
                  "  #%02u  X:%3u Y:%3u  %3ux%-3u  cím: %06X  %s%s%s%s%s\n",
                  i, x, y, w, h, a, (b[0] & 0x40) ? "ütk " : "",
                  (b[6] & 0x80) ? "2xX " : "", (b[6] & 0x40) ? "2xY " : "",
                  (b[6] & 0x20) ? "tükörX " : "", (b[6] & 0x10) ? "tükörY" : "");
    out += tmp;
  }
  if (!nSpr)
    out += "  nincs\n";
  // the slots of both tables up to the last one that is not RET, with the
  // RET after it (every slot holds RET after a reset; a RET in between
  // still counts: SKIP_NEXT may jump over it)
  for (unsigned fg = 0; fg < 2; fg++) {
    out += (fg ? "Előtér 2DPT:\n" : "Háttér 2DPT:\n");
    unsigned  last = 0;
    for (unsigned slot = 0; slot < TWODFX_EMU_2DPT_SLOTS; slot++) {
      twodfx_2dpt_entry e;
      if (twodfx_emu_get_2dpt(d, fg, slot, 1, &e) && (e.opcode & 0x1F) != 0x1F)
        last = slot + 1;
    }
    for (unsigned slot = 0; slot <= last && slot < TWODFX_EMU_2DPT_SLOTS; slot++) {
      twodfx_2dpt_entry e;
      if (!twodfx_emu_get_2dpt(d, fg, slot, 1, &e))
        break;
      unsigned  op = e.opcode & 0x1F;
      std::snprintf(tmp, sizeof(tmp), "  %3u  %-20s", slot, ops[op]);
      out += tmp;
      for (unsigned j = 0; j < e.nbytes && j < 11; j++) {
        std::snprintf(tmp, sizeof(tmp), " %02X", unsigned(e.payload[j]));
        out += tmp;
      }
      out += '\n';
    }
  }
  return out.c_str();
}

// TVC256k++ card state, as text
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_card256()
{
  static std::string out;
  out.clear();
  TVC256kpp *c = TVC256kpp::current;
  if (machineType != 1 || !c || !c->isEnabled()) {
    out = "A TVC256k++ kártya nincs bent egyik bővítőportban sem.\n";
    return out.c_str();
  }
  char    tmp[480];
  std::snprintf(tmp, sizeof(tmp),
                "Port: %d (I/O %02X-%02X)  Kiválasztott regiszter: %02X / %02X  Border: %02X\n"
                "Lapok: P2 %02X  P3 %02X  8M P2: %02X%02X  8M P3: %02X%02X  ROM lap: %02X\n"
                "PSRAM: %u MB  Firmware: %u.%u  Meghajtó: %02X  USB: %02X\n",
                c->getSlot(), 0x10 + 0x10 * c->getSlot(), 0x1F + 0x10 * c->getSlot(),
                unsigned(c->baseRegister(0)), unsigned(c->baseRegister(1)),
                unsigned(c->borderColor()),
                unsigned(c->debugRegister(0xB0)), unsigned(c->debugRegister(0xB1)),
                unsigned(c->debugRegister(0xB3)), unsigned(c->debugRegister(0xB2)),
                unsigned(c->debugRegister(0xB5)), unsigned(c->debugRegister(0xB4)),
                unsigned(c->debugRegister(0xB7)),
                unsigned(c->psramSize() >> 20),
                unsigned(c->debugRegister(0xC3)), unsigned(c->debugRegister(0xC4)),
                unsigned(c->debugRegister(0xC5)), unsigned(c->debugRegister(0xD0)));
  out += tmp;
  if (TVC256kpp::earlyCount) {
    std::snprintf(tmp, sizeof(tmp),
                  "Nem várta meg a kártyafüggvény végét: %u  (utoljára: regiszter %02X, PC %04X)\n",
                  unsigned(TVC256kpp::earlyCount), unsigned(TVC256kpp::earlyRegister),
                  unsigned(TVC256kpp::earlyPC));
    out += tmp;
  }
  out += "Regiszterek:\n    ";
  for (int i = 0; i < 16; i++) {
    std::snprintf(tmp, sizeof(tmp), " %X ", i);
    out += tmp;
  }
  for (int r = 0; r < 256; r++) {
    if (!(r & 15)) {
      std::snprintf(tmp, sizeof(tmp), "\n%02X: ", r);
      out += tmp;
    }
    std::snprintf(tmp, sizeof(tmp), " %02X", unsigned(c->debugRegister(r)));
    out += tmp;
  }
  out += '\n';
  return out.c_str();
}

// TVC sound cards (GameCard, Multichip): the chips' registers, as text
EMSCRIPTEN_KEEPALIVE const char *ep_dbg_sound()
{
  static std::string out;
  if (machineType != 1 || !TVCSoundCards::current)
    out = "Csak TVC-n: GameCard és Multichip hangkártya.\n";
  else
    out = TVCSoundCards::current->debugInfo();
  return out.c_str();
}

}       // extern "C"

int main()
{
  return 0;
}
