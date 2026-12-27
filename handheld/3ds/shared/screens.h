#pragma once

#include "hub.h"
#include "paint.h"

#define TOP_WIDE 400
#define BOTTOM_WIDE 320
#define SCREEN_TALL 240
#define KEYS_MOST 12

typedef enum { do_nothing, do_again, do_real, do_pretend, do_stop_now, do_slower, do_faster, do_view, do_next, do_menu_shut, do_tilt, do_leave_app } doing;

typedef enum { key_quiet, key_plain, key_chosen, key_main, key_stop } key_look;

typedef struct {
  int x, y, wide, tall;
  doing does;
  char words[40];
  char view[17];
  key_look look;
  int can;
} key;

typedef struct {
  key keys[KEYS_MOST];
  int count;
} keys;

typedef struct {
  int at, showing, touched;
} pointer;

void screens_keys(const scene *s, keys *out);
int screens_mode(const scene *s);
void screens_move(pointer *p, const keys *all, const scene *s, int across, int down);
int screens_touch(const keys *all, int x, int y);
void screens_top(canvas *c, const scene *s, int picture_shown);
void screens_bottom(canvas *c, const scene *s, const keys *all, const pointer *p);
