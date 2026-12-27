#include "screens.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

#define GROUND COLOUR(8, 12, 19)
#define PANEL COLOUR(13, 21, 34)
#define RAISED COLOUR(17, 26, 40)
#define LINE COLOUR(34, 49, 74)
#define TEXT COLOUR(228, 236, 245)
#define MUTED COLOUR(169, 184, 202)
#define FAINT COLOUR(96, 112, 134)
#define ACCENT COLOUR(95, 212, 244)
#define WARM COLOUR(255, 159, 90)
#define MINT COLOUR(94, 227, 176)
#define CHOSEN COLOUR(24, 40, 63)
#define STOP_RED COLOUR(196, 52, 58)
#define STOP_DARK COLOUR(120, 34, 42)
#define MAP_X 8
#define MAP_Y 28
#define MAP_WIDE 192
#define MAP_TALL 152
#define MAP_SCALE 0.048f
#define TURN (3.14159265f / 180)

typedef struct {
  const char *head, *words;
} telling;

static const telling tellings[trouble_count] = {
  [trouble_no_file] = { "No key on the SD card", "On your phone, add a gadget of the kind Handheld. Put the file it gives you, home-hub-drive.json, in the card's 3ds/home-hub-drive folder." },
  [trouble_bad_file] = { "That key can't be read", "Get a new home-hub-drive.json from the Gadgets page on your phone and put it in place of the old one." },
  [trouble_no_wifi] = { "No Wi-Fi", "Check wireless is switched on, and that this Wi-Fi is set up in System Settings. It carries on by itself once it's joined." },
  [trouble_looking] = { "Looking for the hub", "This can take a few seconds." },
  [trouble_no_hub] = { "Can't reach the hub", "At home, check the hub is on. Out of the house, join your phone's or laptop's hotspot with its relay running. It keeps trying." },
  [trouble_not_hub] = { "That isn't your hub", "Something answered but couldn't prove it's the hub, so it was told nothing. If the hub was set up again, get a new key from your phone." },
  [trouble_wrong_key] = { "The hub refused this key", "It was removed, or a newer one was made. Get a new home-hub-drive.json from the Gadgets page on your phone." },
  [trouble_switched_off] = { "Drive mode isn't set up", "The hub has it switched off. Set DRIVE_MODE to on in the hub's settings, and this carries on by itself." },
  [trouble_locked] = { "The hub is locked down", "Nothing can be driven until the lockdown ends." },
  [trouble_broken] = { "This app couldn't start", "Close it and open it again. If it says the same, turn the 3DS off and on." },
  [trouble_ill] = { "The hub had a problem", "It answered with something this app can't use. It keeps trying." },
};

int screens_mode(const scene *s) {
  if (s->trouble != trouble_none) return 1;
  if (!s->look.on) return 2;
  return s->look.menu ? 3 : 0;
}

static key *add(keys *out, int x, int y, int wide, int tall, doing does, key_look looks, const char *words) {
  key *one = &out->keys[out->count++];
  *one = (key){ .x = x, .y = y, .wide = wide, .tall = tall, .does = does, .look = looks, .can = 1 };
  snprintf(one->words, sizeof one->words, "%s", words);
  return one;
}

static int mine(const scene *s) {
  return !s->look.driver || s->yours || !s->look.driver_go;
}

static void views(const scene *s, keys *out) {
  const look *l = &s->look;
  if (l->eye_count == 0) return;
  int shown = l->eye_count > 2 ? 1 : l->eye_count;
  for (int i = 0; i < shown; i++) {
    int at = l->eye_count > 2 ? look_eye(l, l->view) : i;
    const eye *one = &l->eyes[at < 0 ? 0 : at];
    key *made = add(out, 208, MAP_Y + i * 48, 104, 44, do_view, strcmp(one->id, l->view) == 0 ? key_chosen : key_plain, one->name);
    snprintf(made->view, sizeof made->view, "%s", one->id);
  }
  if (l->eye_count > 2) add(out, 208, MAP_Y + 48, 104, 44, do_next, key_plain, "Next view");
}

void screens_keys(const scene *s, keys *out) {
  memset(out, 0, sizeof *out);
  int mode = screens_mode(s);
  if (mode == 1) {
    int again = s->trouble == trouble_no_file || s->trouble == trouble_bad_file;
    if (again) add(out, 24, 116, 272, 48, do_again, key_main, "Look again");
    add(out, 24, 176, 272, 48, do_leave_app, key_plain, "Close the app");
    return;
  }
  if (mode == 2) {
    add(out, 24, 62, 272, 52, do_real, key_main, s->starting ? "Turning it on" : "Drive the robot")->can = !s->starting;
    add(out, 24, 122, 272, 52, do_pretend, key_plain, "Practise with the pretend one")->can = !s->starting;
    add(out, 24, 182, 272, 44, do_leave_app, key_plain, "Close the app");
    return;
  }
  if (mode == 3) {
    add(out, MAP_X, 28, MAP_WIDE, 46, do_menu_shut, key_main, "Back to driving");
    add(out, MAP_X, 80, MAP_WIDE, 46, do_tilt, s->tilt ? key_chosen : key_plain, s->tilt ? "Turn by tilting: on" : "Turn by tilting: off");
    add(out, MAP_X, 132, MAP_WIDE, 46, do_leave_app, key_plain, "Close the app");
  }
  views(s, out);
  int can = mine(s);
  add(out, MAP_X, 188, 66, 48, do_slower, key_plain, "Slower")->can = can && s->look.top > TOP_LEAST;
  add(out, MAP_X + 126, 188, 66, 48, do_faster, key_plain, "Faster")->can = can && s->look.top < TOP_MOST;
  add(out, 208, 128, 104, 108, do_stop_now, key_stop, s->stopping ? "Stopping" : "Stop");
}

void screens_move(pointer *p, const keys *all, const scene *s, int across, int down) {
  int mode = screens_mode(s);
  if (mode != p->showing) {
    p->showing = mode;
    p->at = 0;
  }
  if (p->at >= all->count) p->at = 0;
  if (mode == 0 || (across == 0 && down == 0) || all->count == 0) return;
  const key *from = &all->keys[p->at];
  int best = -1, least = 0;
  for (int i = 0; i < all->count; i++) {
    const key *to = &all->keys[i];
    int dx = to->x + to->wide / 2 - from->x - from->wide / 2, dy = to->y + to->tall / 2 - from->y - from->tall / 2;
    int along = across != 0 ? dx * across : dy * down;
    int aside = across != 0 ? dy : dx;
    if (i == p->at || along <= 0) continue;
    int far = along + 2 * (aside < 0 ? -aside : aside);
    if (best < 0 || far < least) {
      best = i;
      least = far;
    }
  }
  if (best >= 0) p->at = best;
}

int screens_touch(const keys *all, int x, int y) {
  for (int i = 0; i < all->count; i++) {
    const key *one = &all->keys[i];
    if (x >= one->x && y >= one->y && x < one->x + one->wide && y < one->y + one->tall) return i;
  }
  return -1;
}

static void pill(canvas *c, int middle, int y, words_size size, colour with, const char *words) {
  int wide = words_wide(size, words) + 24, tall = words_tall(size) + 10;
  if (wide > c->wide - 16) wide = c->wide - 16;
  paint_box(c, middle - wide / 2, y, wide, tall, tall / 2, GROUND, 215);
  paint_words(c, size, middle, y + 5, wide - 20, to_middle, with, words);
}

static void told(canvas *c, const telling *what, const char *words) {
  canvas_clear(c, GROUND, 255);
  paint_box(c, 40, 70, 28, 3, 1, ACCENT, 255);
  paint_words(c, large_words, 40, 80, 340, to_left, TEXT, what->head);
  paint_lines(c, middle_words, 40, 116, 320, to_left, MUTED, words);
}

static void clock_words(const scene *s, char *out, int most) {
  struct tm when;
  char date[40];
  if (gmtime_r(&s->clock, &when) == NULL) memset(&when, 0, sizeof when);
  strftime(date, sizeof date, "%d %B %Y", &when);
  snprintf(out, (size_t)most, "This console thinks it's %s, so it can't check the hub is really the hub. Put the date and time right in System Settings.", date[0] == '0' ? date + 1 : date);
}

static void who(const scene *s, char *out, int most) {
  const look *l = &s->look;
  if (s->yours && s->go) snprintf(out, (size_t)most, "You're driving");
  else if (l->driver && l->driver_go && !s->yours) snprintf(out, (size_t)most, "%s is driving", l->driver_name);
  else snprintf(out, (size_t)most, "Nobody's driving");
}

static void delay(const scene *s, char *out, int most, colour *with) {
  int age = s->picture_age_ms;
  *with = age <= 250 ? MINT : age <= PICTURE_OLD_MS ? WARM : STOP_RED;
  if (age < 1000) snprintf(out, (size_t)most, "%d ms", age / 10 * 10);
  else snprintf(out, (size_t)most, "%d.%d s", age / 1000, age / 100 % 10);
}

static const char *stop_line(const scene *s) {
  int stopped = s->look.stopped;
  if (s->held_too_soon && (stopped == stop_none || stopped == stop_let_go)) return "Let go of L and R, then hold again";
  if (stopped == stop_let_go) return "Hold L or R to drive";
  if (stopped <= stop_none || stopped >= stop_count) return "";
  return stop_words[stopped];
}

void screens_top(canvas *c, const scene *s, int picture_shown) {
  char words[220];
  canvas_whole(c);
  if (s->trouble == trouble_bad_clock) {
    clock_words(s, words, sizeof words);
    told(c, &(telling){ "Check the date", "" }, words);
    return;
  }
  if (s->trouble != trouble_none) {
    told(c, &tellings[s->trouble], tellings[s->trouble].words);
    return;
  }
  if (!s->look.on) {
    static const char *const notes[] = { "Turn it on below, or press A.", "Not while guests are here. It can be turned on once they've gone.", "Not while the hub is locked down.", "The hub couldn't turn it on. Try again." };
    told(c, &(telling){ "Drive mode is off", "" }, notes[s->note]);
    return;
  }
  if (!picture_shown) {
    canvas_clear(c, GROUND, 255);
    int none = s->look.eye_count == 0;
    paint_words(c, large_words, 200, 92, 380, to_middle, TEXT, none ? "No camera yet" : "Waiting for a picture");
    paint_lines(c, middle_words, 200, 124, 330, to_middle, MUTED, none && s->look.pretend ? "The pretend robot runs on a phone or laptop, not on here. Open hub.home/drive-pretend.html on one." : none ? "Open the camera page on the phone that rides on the robot, or one that watches the room." : "The camera is there. Its picture should show in a moment.");
  } else if (s->picture_age_ms > PICTURE_OLD_MS) canvas_clear(c, GROUND, 130);
  else canvas_clear(c, GROUND, 0);
  who(s, words, sizeof words);
  int wide = words_wide(small_words, words) + 16;
  if (wide > 240) wide = 240;
  paint_box(c, 6, 6, wide, 22, 6, GROUND, 200);
  paint_words(c, small_words, 14, 10, wide - 16, to_left, s->yours && s->go ? MINT : TEXT, words);
  if (picture_shown) {
    colour with;
    delay(s, words, sizeof words, &with);
    wide = words_wide(small_words, words) + 28;
    paint_box(c, 394 - wide, 6, wide, 22, 6, GROUND, 200);
    paint_disc(c, 394 - (float)wide + 11, 17, 3, with, 255);
    paint_words(c, small_words, 386, 10, wide, to_right, TEXT, words);
    if (s->picture_age_ms > PICTURE_OLD_MS) pill(c, 200, 106, middle_words, WARM, "This picture is old");
  }
  const char *line = stop_line(s);
  if (line[0] != 0) pill(c, 200, 208, middle_words, s->look.stopped == stop_let_go || s->look.stopped == stop_menu ? TEXT : WARM, line);
}

static void key_draw(canvas *c, const key *one, int lit) {
  colour edge = LINE, inside = RAISED, words = one->can ? TEXT : FAINT;
  words_size size = one->look == key_stop ? large_words : one->wide < 90 ? small_words : middle_words;
  if (one->look == key_chosen) {
    edge = ACCENT;
    inside = CHOSEN;
  } else if (one->look == key_main) {
    edge = ACCENT;
    inside = CHOSEN;
    if (one->can) words = ACCENT;
  } else if (one->look == key_stop) {
    edge = STOP_DARK;
    inside = STOP_RED;
    words = COLOUR(255, 255, 255);
  }
  if (lit) paint_box(c, one->x - 3, one->y - 3, one->wide + 6, one->tall + 6, 13, TEXT, 255);
  paint_frame(c, one->x, one->y, one->wide, one->tall, 10, edge, inside);
  if (words_wide(size, one->words) > one->wide - 10 && size > small_words) size--;
  paint_words(c, size, one->x + one->wide / 2, one->y + (one->tall - words_tall(size)) / 2, one->wide - 10, to_middle, words, one->words);
}

static void on_map(const place *robot, float x, float y, float *px, float *py) {
  float dx = x - robot->x, dy = y - robot->y;
  float turn = robot->turn * TURN;
  *px = MAP_X + MAP_WIDE / 2.0f + (dx * cosf(turn) - dy * sinf(turn)) * MAP_SCALE;
  *py = MAP_Y + MAP_TALL * 0.7f - (dx * sinf(turn) + dy * cosf(turn)) * MAP_SCALE;
}

static void arc(canvas *c, const place *robot, const wall *one, int64_t now) {
  float from_x = one->x - one->mm * sinf(one->toward * TURN), from_y = one->y - one->mm * cosf(one->toward * TURN);
  float age = (float)(now - one->at);
  int fresh = age < 3000;
  int strength = fresh ? 255 : 150 - (int)(110 * age / MAP_KEPT_MS);
  float px, py, was_x = 0, was_y = 0;
  for (int i = -3; i <= 3; i++) {
    float angle = (one->toward + (float)i * 5) * TURN;
    on_map(robot, from_x + one->mm * sinf(angle), from_y + one->mm * cosf(angle), &px, &py);
    int off = i < 0 ? -i : i;
    if (i > -3) paint_line(c, was_x, was_y, px, py, 2, fresh ? ACCENT : MUTED, off == 3 || i == -2 ? strength / 3 : strength);
    was_x = px;
    was_y = py;
  }
}

static void draw_map(canvas *c, const scene *s) {
  const map *m = &s->map;
  float middle = MAP_X + MAP_WIDE / 2.0f, foot = MAP_Y + MAP_TALL * 0.7f;
  paint_frame(c, MAP_X, MAP_Y, MAP_WIDE, MAP_TALL, 10, LINE, PANEL);
  canvas_within(c, MAP_X + 2, MAP_Y + 2, MAP_WIDE - 4, MAP_TALL - 4);
  paint_ring(c, middle, foot, 1000 * MAP_SCALE, 1, LINE, 255);
  paint_ring(c, middle, foot, 2000 * MAP_SCALE, 1, LINE, 255);
  paint_words(c, small_words, (int)middle + 4, (int)(foot - 1000 * MAP_SCALE) + 1, 40, to_left, FAINT, "1 m");
  place here = m->robot;
  for (int i = 0; i < m->count; i++) arc(c, &here, &m->walls[i], s->now);
  if (s->look.robot_there) {
    paint_line(c, middle - 6, foot + 6, middle, foot - 8, 3, TEXT, 255);
    paint_line(c, middle + 6, foot + 6, middle, foot - 8, 3, TEXT, 255);
    paint_line(c, middle - 6, foot + 6, middle + 6, foot + 6, 3, TEXT, 255);
    if (m->count == 0) paint_words(c, small_words, (int)middle, MAP_Y + 10, MAP_WIDE - 16, to_middle, FAINT, "Nothing on the map yet");
  } else if (m->count == 0) paint_words(c, small_words, (int)middle, MAP_Y + 10, MAP_WIDE - 16, to_middle, FAINT, "No robot, so no map");
  canvas_whole(c);
}

void screens_bottom(canvas *c, const scene *s, const keys *all, const pointer *p) {
  char words[80];
  int mode = screens_mode(s);
  canvas_whole(c);
  canvas_clear(c, GROUND, 255);
  if (mode == 1) {
    paint_words(c, middle_words, 160, 40, 300, to_middle, MUTED, "Home Hub drive");
  } else if (mode == 2) {
    paint_words(c, middle_words, 160, 20, 300, to_middle, TEXT, "Which one?");
  } else {
    if (mode == 3) snprintf(words, sizeof words, "Menu");
    else snprintf(words, sizeof words, "%s%s", s->look.robot ? s->look.robot_name : s->look.pretend ? "Pretend robot" : "Robot", s->away ? ", away from home" : "");
    paint_words(c, small_words, MAP_X + 2, 7, 230, to_left, MUTED, words);
    paint_words(c, small_words, 312, 7, 80, to_right, FAINT, mode == 3 ? "D-pad and A" : "Start: menu");
    if (mode == 0) draw_map(c, s);
    if (s->look.eye_count == 0) {
      paint_frame(c, 208, MAP_Y, 104, 92, 10, LINE, GROUND);
      paint_words(c, small_words, 260, MAP_Y + 38, 96, to_middle, FAINT, "No camera");
    }
    snprintf(words, sizeof words, "%d%%", s->look.top);
    paint_words(c, middle_words, MAP_X + MAP_WIDE / 2, 198, 58, to_middle, TEXT, words);
    paint_words(c, small_words, MAP_X + MAP_WIDE / 2, 216, 58, to_middle, FAINT, "speed");
  }
  for (int i = 0; i < all->count; i++) key_draw(c, &all->keys[i], (mode != 0 && p->at == i) || p->touched == i + 1);
}
