#pragma once

#include <stdint.h>

#define PAD_DEAD 18
#define PAD_FULL 145
#define HAND_OLD_MS 200

typedef struct {
  int go, across, up, turn, held;
  float lean;
  int64_t at;
} hand;

typedef struct {
  char boot[9];
  int n;
  int needs_letting_go;
  int tilt;
  int was_go;
  float lean, level;
  int64_t leaned_at;
  int sent, waiting[5];
} sticks;

typedef struct {
  int go;
  float drive, slide, spin;
  int buttons;
} push;

void sticks_make(sticks *s, uint32_t boot);
void sticks_let_go(sticks *s);
void sticks_press(sticks *s, int button);
void sticks_forget_presses(sticks *s);
push sticks_push(sticks *s, const hand *from, int64_t now, int picture_age_ms, int menu);
int push_busy(const push *one);
int push_changed(const push *a, const push *b);
int sticks_write(sticks *s, const push *from, char *out, int most);
