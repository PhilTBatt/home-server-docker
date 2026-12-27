#include "app.h"

#include <stdio.h>
#include <string.h>

#define BOTTOM_EVERY_MS 200
#define AGE_EVERY_MS 400

int app_open(app *a, const char *folder, int quick, uint32_t *top, uint32_t *bottom, int span) {
  memset(a, 0, sizeof *a);
  a->was = (input){ .a = 1, .b = 1, .x = 1, .start = 1, .touch = 1 };
  a->top = canvas_of(top, TOP_WIDE, SCREEN_TALL, span);
  a->bottom = canvas_of(bottom, BOTTOM_WIDE, SCREEN_TALL, span);
  return words_ready() && hub_open(&a->hub, folder, quick);
}

static int act(app *a, int which) {
  const key *one = &a->keys.keys[which];
  hub *h = &a->hub;
  if (which < 0 || which >= a->keys.count || !one->can) return 0;
  if (one->does == do_again) hub_look_again(h);
  if (one->does == do_real) hub_start(h, 0);
  if (one->does == do_pretend) hub_start(h, 1);
  if (one->does == do_stop_now) hub_stop(h);
  if (one->does == do_slower) hub_press(h, button_slower);
  if (one->does == do_faster) hub_press(h, button_faster);
  if (one->does == do_view) hub_view(h, one->view);
  if (one->does == do_next) hub_view(h, "next");
  if (one->does == do_menu_shut) hub_menu(h, 0);
  if (one->does == do_tilt) hub_tilt(h, !a->scene.tilt);
  return one->does == do_leave_app ? app_done : 0;
}

static int went(int now, int was) {
  return now != 0 && now != was ? now : 0;
}

static int told_new(char *was, const char *now, int most) {
  if (strncmp(was, now, (size_t)most) == 0) return 0;
  snprintf(was, (size_t)most, "%s", now);
  return 1;
}

static int draw(app *a) {
  scene *s = &a->scene;
  char told[160];
  int drew = 0;
  int old = s->picture_age_ms > PICTURE_OLD_MS;
  if (s->now - a->age_at >= AGE_EVERY_MS || old != (a->age_told > PICTURE_OLD_MS) || a->age_told < 0) {
    a->age_at = s->now;
    a->age_told = s->picture_age_ms;
  }
  int age = s->picture_age_ms;
  s->picture_age_ms = a->age_told;
  snprintf(told, sizeof told, "%d %d %d %d %d %d %d %d %d %d %d %d %d %d %.40s", s->trouble, s->look.on, s->note, a->picture_shown, a->picture_shown ? a->age_told / 10 : 0, s->look.stopped, s->yours, s->go, s->held_too_soon, s->look.driver, s->look.driver_go, s->look.eye_count, s->starting, s->trouble == trouble_bad_clock ? (int)(s->clock / 86400) : 0, s->look.driver_name);
  if (told_new(a->top_told, told, sizeof a->top_told)) {
    screens_top(&a->top, s, a->picture_shown);
    drew |= drew_top;
  }
  s->picture_age_ms = age;
  snprintf(told, sizeof told, "%d %d %d %d %d %d %d %d %d %d %d %.16s", s->trouble, s->look.on, s->look.menu, a->pointer.at, a->pointer.touched, s->look.top, s->tilt, s->starting, s->stopping, s->look.eye_count, a->keys.count > 1 ? a->keys.keys[a->keys.count - 2].can : 0, s->look.view);
  int new_words = told_new(a->bottom_told, told, sizeof a->bottom_told);
  int moving = screens_mode(s) == 0 && s->now - a->bottom_at >= BOTTOM_EVERY_MS;
  if (new_words || moving) {
    a->bottom_at = s->now;
    screens_bottom(&a->bottom, s, &a->keys, &a->pointer);
    drew |= drew_bottom;
  }
  return drew;
}

int app_step(app *a, const input *now, int picture_shown) {
  const input *was = &a->was;
  hub *h = &a->hub;
  int done = 0;
  a->picture_shown = picture_shown;
  hub_hand(h, &(hand){
    .go = now->go,
    .across = now->across,
    .up = now->up,
    .turn = now->dpad_x,
    .held = (now->x ? button_swap : 0) | (now->start ? button_menu : 0) | (now->b ? button_leave : 0),
    .lean = now->lean,
  });
  if (now->x && !was->x) hub_press(h, button_swap);
  if (now->start && !was->start) hub_press(h, button_menu);
  if (now->b && !was->b) hub_press(h, button_leave);
  hub_scene(h, &a->scene);
  screens_keys(&a->scene, &a->keys);
  screens_move(&a->pointer, &a->keys, &a->scene, went(now->dpad_x, was->dpad_x), -went(now->dpad_y, was->dpad_y));
  if (now->a && !was->a && screens_mode(&a->scene) != 0) done |= act(a, a->pointer.at);
  if (now->touch && !was->touch) {
    int which = screens_touch(&a->keys, now->touch_x, now->touch_y);
    a->pointer.touched = which + 1;
    done |= act(a, which);
  } else if (!now->touch) a->pointer.touched = 0;
  a->was = *now;
  hub_scene(h, &a->scene);
  screens_keys(&a->scene, &a->keys);
  screens_move(&a->pointer, &a->keys, &a->scene, 0, 0);
  return done | draw(a);
}

void app_sleep(app *a) {
  hub_sleep(&a->hub);
}

void app_wake(app *a) {
  a->was = (input){ .a = 1, .b = 1, .x = 1, .start = 1, .touch = 1 };
  hub_wake(&a->hub);
}

void app_close(app *a) {
  hub_close(&a->hub);
}
