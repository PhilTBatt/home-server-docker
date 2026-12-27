#include "../shared/app.h"
#include "plat_3ds.h"

#include <3ds.h>
#include <citro2d.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

#define FOLDER "sdmc:/3ds/home-hub-drive"
#define SPAN 512
#define TALL 256
#define DEGREES 57.29578f

u32 __stacksize__ = 128 * 1024;

typedef struct {
  C3D_Tex tex;
  uint32_t *dots;
} sheet;

static app all;
static sheet top_sheet, bottom_sheet;
static C3D_Tex photo;

static int sheet_make(sheet *s) {
  s->dots = linearAlloc(SPAN * TALL * 4);
  if (s->dots == NULL || !C3D_TexInit(&s->tex, SPAN, TALL, GPU_RGBA8)) return 0;
  C3D_TexSetFilter(&s->tex, GPU_NEAREST, GPU_NEAREST);
  memset(s->dots, 0, SPAN * TALL * 4);
  return 1;
}

static void upload(const void *dots, C3D_Tex *tex, int tall, GX_TRANSFER_FORMAT format, u32 size) {
  u32 span = GX_BUFFER_DIM(SPAN, tall);
  GSPGPU_FlushDataCache(dots, size);
  C3D_SyncDisplayTransfer((u32 *)dots, span, (u32 *)tex->data, span, GX_TRANSFER_FLIP_VERT(0) | GX_TRANSFER_OUT_TILED(1) | GX_TRANSFER_RAW_COPY(0) | GX_TRANSFER_IN_FORMAT(format) | GX_TRANSFER_OUT_FORMAT(format) | GX_TRANSFER_SCALING(GX_TRANSFER_SCALE_NO));
}

static void show(C3D_Tex *tex, float left, float top, float wide, float tall, float x, float y, int across, int down, float depth) {
  Tex3DS_SubTexture part = {
    .width = (u16)across,
    .height = (u16)down,
    .left = left / tex->width,
    .right = (left + wide) / tex->width,
    .top = 1 - top / tex->height,
    .bottom = 1 - (top + tall) / tex->height,
  };
  C2D_DrawImageAt((C2D_Image){ tex, &part }, x, y, depth, NULL, 1, 1);
}

static void draw(C3D_RenderTarget *top, C3D_RenderTarget *bottom, const picture *seen) {
  C3D_FrameBegin(C3D_FRAME_SYNCDRAW);
  C2D_TargetClear(top, C2D_Color32(0, 0, 0, 255));
  C2D_SceneBegin(top);
  if (seen != NULL) {
    fitted f = picture_fit(seen->wide, seen->tall, TOP_WIDE, SCREEN_TALL);
    show(&photo, f.left, f.top, f.wide, f.tall, f.x, f.y, (int)(f.across + 0.5f), (int)(f.down + 0.5f), 0);
  }
  show(&top_sheet.tex, 0, 0, TOP_WIDE, SCREEN_TALL, 0, 0, TOP_WIDE, SCREEN_TALL, 0.5f);
  C2D_TargetClear(bottom, C2D_Color32(0, 0, 0, 255));
  C2D_SceneBegin(bottom);
  show(&bottom_sheet.tex, 0, 0, BOTTOM_WIDE, SCREEN_TALL, 0, 0, BOTTOM_WIDE, SCREEN_TALL, 0.5f);
  C3D_FrameEnd(0);
}

static float lean_of(void) {
  accelVector pull;
  hidAccelRead(&pull);
  float x = pull.x, y = pull.y, z = pull.z;
  float whole = sqrtf(x * x + y * y + z * z);
  return whole < 100 ? 0 : -asinf(x / whole) * DEGREES;
}

static input read_input(void) {
  circlePosition pad;
  touchPosition touch;
  hidScanInput();
  u32 held = hidKeysHeld();
  hidCircleRead(&pad);
  hidTouchRead(&touch);
  return (input){
    .go = (held & (KEY_L | KEY_R)) != 0,
    .across = pad.dx,
    .up = pad.dy,
    .dpad_x = ((held & KEY_DRIGHT) != 0) - ((held & KEY_DLEFT) != 0),
    .dpad_y = ((held & KEY_DUP) != 0) - ((held & KEY_DDOWN) != 0),
    .a = (held & KEY_A) != 0,
    .b = (held & KEY_B) != 0,
    .x = (held & KEY_X) != 0,
    .start = (held & KEY_START) != 0,
    .touch = (held & KEY_TOUCH) != 0,
    .touch_x = touch.px,
    .touch_y = touch.py,
    .lean = lean_of(),
  };
}

static void hooked(APT_HookType what, void *unused) {
  (void)unused;
  if (what == APTHOOK_ONSUSPEND || what == APTHOOK_ONSLEEP) app_sleep(&all);
  if (what == APTHOOK_ONRESTORE || what == APTHOOK_ONWAKEUP) app_wake(&all);
}

static void sorry(const char *words) {
  consoleInit(GFX_BOTTOM, NULL);
  printf("\n\n  %s\n\n  Press Start to close.\n", words);
  while (aptMainLoop()) {
    hidScanInput();
    if (hidKeysDown() & KEY_START) break;
    gfxFlushBuffers();
    gfxSwapBuffers();
    gspWaitForVBlank();
  }
}

static void run(C3D_RenderTarget *top, C3D_RenderTarget *bottom) {
  aptHookCookie cookie;
  const picture *seen = NULL;
  int first = 1;
  aptHook(&cookie, hooked, NULL);
  while (aptMainLoop()) {
    int fresh;
    input now = read_input();
    const picture *found = hub_picture(&all.hub, &fresh);
    int drew = app_step(&all, &now, found != NULL);
    if (drew & app_done) break;
    if (found != NULL && fresh) upload(found->dots, &photo, PICTURE_TALL, GX_TRANSFER_FMT_RGB565, PICTURE_SIZE);
    if (drew & drew_top) upload(top_sheet.dots, &top_sheet.tex, TALL, GX_TRANSFER_FMT_RGBA8, SPAN * TALL * 4);
    if (drew & drew_bottom) upload(bottom_sheet.dots, &bottom_sheet.tex, TALL, GX_TRANSFER_FMT_RGBA8, SPAN * TALL * 4);
    if (first || drew != 0 || fresh || (seen != NULL) != (found != NULL)) draw(top, bottom, found);
    else gspWaitForVBlank();
    seen = found;
    first = 0;
  }
  aptUnhook(&cookie);
}

int main(void) {
  gfxInitDefault();
  C3D_Init(C3D_DEFAULT_CMDBUF_SIZE);
  C2D_Init(C2D_DEFAULT_MAX_OBJECTS);
  C2D_Prepare();
  C3D_AlphaBlend(GPU_BLEND_ADD, GPU_BLEND_ADD, GPU_ONE, GPU_ONE_MINUS_SRC_ALPHA, GPU_ONE, GPU_ONE_MINUS_SRC_ALPHA);
  C3D_RenderTarget *top = C2D_CreateScreenTarget(GFX_TOP, GFX_LEFT);
  C3D_RenderTarget *bottom = C2D_CreateScreenTarget(GFX_BOTTOM, GFX_LEFT);
  int ready = sheet_make(&top_sheet) && sheet_make(&bottom_sheet) && C3D_TexInit(&photo, PICTURE_SPAN, PICTURE_TALL, GPU_RGB565);
  int net = plat_open();
  if (ready) C3D_TexSetFilter(&photo, GPU_LINEAR, GPU_LINEAR);
  HIDUSER_EnableAccelerometer();
  if (!ready || !net) sorry(ready ? "The wireless couldn't be started." : "There isn't enough memory.");
  else if (!app_open(&all, FOLDER, plat_quick(), top_sheet.dots, bottom_sheet.dots, SPAN)) sorry("There isn't enough memory.");
  else {
    run(top, bottom);
    app_close(&all);
  }
  HIDUSER_DisableAccelerometer();
  plat_close();
  C2D_Fini();
  C3D_Fini();
  gfxExit();
  return 0;
}
