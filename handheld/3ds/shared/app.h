#pragma once

#include "hub.h"
#include "paint.h"
#include "screens.h"

typedef struct {
  int go, across, up, dpad_x, dpad_y;
  int a, b, x, start;
  int touch, touch_x, touch_y;
  float lean;
} input;

typedef struct {
  hub hub;
  scene scene;
  keys keys;
  pointer pointer;
  input was;
  canvas top, bottom;
  char top_told[160], bottom_told[160];
  int64_t bottom_at, age_at;
  int age_told, picture_shown;
} app;

enum { drew_top = 1, drew_bottom = 2, app_done = 4 };

int app_open(app *a, const char *folder, int quick, uint32_t *top, uint32_t *bottom, int span);
int app_step(app *a, const input *now, int picture_shown);
void app_sleep(app *a);
void app_wake(app *a);
void app_close(app *a);
