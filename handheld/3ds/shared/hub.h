#pragma once

#include "key.h"
#include "link.h"
#include "look.h"
#include "map.h"
#include "picture.h"
#include "plat.h"
#include "sticks.h"

typedef enum {
  trouble_none,
  trouble_no_file,
  trouble_bad_file,
  trouble_no_wifi,
  trouble_looking,
  trouble_no_hub,
  trouble_not_hub,
  trouble_bad_clock,
  trouble_wrong_key,
  trouble_switched_off,
  trouble_locked,
  trouble_ill,
  trouble_broken,
  trouble_count,
} trouble;

typedef enum { note_none, note_guests, note_locked, note_failed } note;

typedef struct {
  trouble trouble;
  look look;
  map map;
  int yours, go, held_too_soon;
  int picture_age_ms, away;
  int tilt, starting, stopping;
  note note;
  int64_t now;
  time_t clock;
} scene;

typedef struct {
  int sticks_sent, sticks_slowest_ms, pictures, pictures_bad, eighths, links_made;
} counts;

typedef struct {
  key_file key;
  key_state key_state;
  roads roads;
  hub_link look_link, drive_link, eye_link;
  plat_thread look_thread, drive_thread, eye_thread;
  plat_lock lock;
  atomic_int quit, asleep, renew;
  int running, quick;
  char folder[128];
  scene scene;
  hand hand;
  sticks sticks;
  int want_start, want_stop, want_menu;
  int waits;
  int64_t refused_at;
  char want_view[17];
  int64_t note_at;
  picture pictures[3];
  int ready, shown, fresh;
  counts counts;
} hub;

typedef struct {
  int stop, start, menu;
  char view[17];
} errand;

int hub_open(hub *h, const char *folder, int quick);
void hub_look_again(hub *h);
void hub_close(hub *h);
void hub_hand(hub *h, const hand *from);
void hub_press(hub *h, int button);
void hub_start(hub *h, int pretend);
void hub_stop(hub *h);
void hub_view(hub *h, const char *id);
void hub_menu(hub *h, int open);
void hub_tilt(hub *h, int on);
void hub_sleep(hub *h);
void hub_wake(hub *h);
void hub_scene(hub *h, scene *out);
const picture *hub_picture(hub *h, int *fresh);
errand hub_errand(hub *h);
int hub_waits(hub *h, int refused, int64_t now);
counts hub_counts(hub *h);
