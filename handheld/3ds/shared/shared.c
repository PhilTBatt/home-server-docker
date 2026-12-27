#include "shared.h"

#include <math.h>
#include <string.h>

const char *const stop_names[stop_count] = { "", "off", "no-robot", "quiet", "near", "tipped", "low", "menu", "let-go" };

const char *const stop_words[stop_count] = {
  "",
  "Drive mode is off",
  "Can't hear the robot",
  "Stopped: lost the signal",
  "Something's in the way",
  "It's tipped over",
  "Its battery is low",
  "Stopped while the menu's open",
  "Hold to drive",
};

static float clamp(float value, float low, float high) {
  return value < low ? low : value > high ? high : value;
}

float tidy(float value) {
  if (!isfinite(value)) return 0;
  float near = floorf(clamp(value, -1, 1) * 1000 + 0.5f) / 1000;
  return near == 0 ? 0 : near;
}

float bend(float value, float dead, float full, float curve) {
  float size = fabsf(value);
  if (!(size > dead)) return 0;
  float x = clamp((size - dead) / (full - dead), 0, 1);
  float bent = (1 - curve) * x + curve * x * x * x;
  return tidy(value < 0 ? -bent : bent);
}

float calm(int age_ms) {
  if (age_ms < 0) return 1;
  return floorf(clamp(1 - 0.6f * (float)(age_ms - 250) / 550, 0.4f, 1) * 100 + 0.5f) / 100;
}

int sight(int age_ms, int watching) {
  if (age_ms >= 0 && age_ms <= PICTURE_FORGET_MS) return age_ms;
  return watching ? PICTURE_FORGET_MS : -1;
}

int stop_named(const char *name) {
  for (int i = 1; i < stop_count; i++)
    if (strcmp(name, stop_names[i]) == 0) return i;
  return -1;
}
