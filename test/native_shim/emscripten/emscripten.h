// shim for native test builds only
#define EMSCRIPTEN_KEEPALIVE
#define EM_ASM(...) ((void) 0)
