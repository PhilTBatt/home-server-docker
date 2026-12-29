#include "hub.h"

#include "settings.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define ANSWER_WAIT_MS 1500
#define ASK_WAIT_MS 4000
#define BUSY_LOOK_MS 2500
#define NOTE_MS 6000
#define WIFI_EVERY_MS 1000

static trouble trouble_of(link_end end) {
  if (end == link_not_hub) return trouble_not_hub;
  if (end == link_bad_clock) return trouble_bad_clock;
  return end == link_no_hub ? trouble_no_hub : trouble_looking;
}

static trouble refused(int status) {
  if (status == 401 || status == 403) return trouble_wrong_key;
  if (status == 404) return trouble_switched_off;
  if (status == 423) return trouble_locked;
  if (status >= 502 && status <= 504) return trouble_no_hub;
  return trouble_ill;
}

static void rest(hub *h, int ms) {
  int64_t until = plat_ms() + ms;
  while (!h->quit && plat_ms() < until) plat_sleep(until - plat_ms() < 20 ? 5 : 20);
}

static int driving_on(const scene *s) {
  return s->trouble == trouble_none && s->look.on;
}

static void off_now(hub *h) {
  h->scene.look.on = 0;
  h->scene.yours = 0;
  h->scene.picture_age_ms = -1;
  h->fresh = 0;
  h->ready = -1;
  h->waits = 0;
  h->refused_at = 0;
  map_clear(&h->scene.map);
  sticks_let_go(&h->sticks);
  sticks_forget_presses(&h->sticks);
}

static void in_trouble(hub *h, trouble what) {
  plat_take(&h->lock);
  h->scene.trouble = what;
  h->want_start = 0;
  h->scene.starting = 0;
  off_now(h);
  plat_give(&h->lock);
}

static void say_note(hub *h, note what) {
  plat_take(&h->lock);
  h->scene.note = what;
  h->note_at = plat_ms();
  plat_give(&h->lock);
}

static int take_look(hub *h, const char *text, int size) {
  look *fresh = malloc(sizeof *fresh);
  if (fresh == NULL) return 0;
  int good = look_read(fresh, text, size);
  if (good) {
    plat_take(&h->lock);
    int was = driving_on(&h->scene);
    h->scene.trouble = trouble_none;
    h->scene.look = *fresh;
    if (!fresh->on) off_now(h);
    else if (!was) sticks_let_go(&h->sticks);
    if (fresh->driver && strcmp(fresh->driver_id, h->key.id) != 0) h->scene.yours = 0;
    map_take(&h->scene.map, fresh, plat_ms());
    plat_give(&h->lock);
  }
  free(fresh);
  return good;
}

static void look_work(void *with) {
  hub *h = with;
  char *text = malloc(LOOK_BYTES);
  char path[64];
  reply got;
  double after = -1;
  while (!h->quit && text != NULL) {
    h->look_link.cut = 0;
    if (h->asleep || h->quit) {
      if (h->look_link.up) link_shut(&h->look_link);
      after = -1;
      plat_sleep(20);
      continue;
    }
    if (!plat_wifi()) {
      in_trouble(h, trouble_no_wifi);
      link_shut(&h->look_link);
      h->renew = 1;
      after = -1;
      rest(h, 300);
      continue;
    }
    if (h->renew) {
      if (h->drive_link.busy || h->eye_link.busy) {
        plat_sleep(10);
        continue;
      }
      link_shut(&h->look_link);
      if (!plat_net_again()) {
        in_trouble(h, trouble_no_wifi);
        rest(h, 500);
        continue;
      }
      h->renew = 0;
    }
    int64_t began = plat_ms();
    if (after < 0) snprintf(path, sizeof path, "/api/drive");
    else snprintf(path, sizeof path, "/api/drive/live?after=%.0f", after);
    plat_take(&h->lock);
    int on = driving_on(&h->scene);
    plat_give(&h->lock);
    link_end end = link_ask(&h->look_link, "GET", path, NULL, &got, text, LOOK_BYTES, after < 0 || on ? BUSY_LOOK_MS : LOOK_WAIT_MS + 3000);
    if (h->asleep) continue;
    if (end == link_slow && on && after >= 0) {
      after = -1;
      continue;
    }
    if (end != link_ok) {
      after = -1;
      in_trouble(h, trouble_of(end));
      rest(h, end == link_cut || end == link_dropped || end == link_slow ? 50 : 700);
      continue;
    }
    if (got.status == 429) {
      rest(h, 1000);
      continue;
    }
    if (got.status == 409) {
      after = -1;
      in_trouble(h, trouble_none);
      say_note(h, note_guests);
      rest(h, 2000);
      continue;
    }
    if (got.status != 200 || !take_look(h, text, got.size)) {
      after = -1;
      in_trouble(h, refused(got.status));
      rest(h, 1500);
      continue;
    }
    plat_take(&h->lock);
    after = h->scene.look.n;
    plat_give(&h->lock);
    int64_t spent = plat_ms() - began;
    if (spent < LOOK_EVERY_MS) rest(h, LOOK_EVERY_MS - (int)spent);
  }
  free(text);
}

static int ask_small(hub *h, const char *path, const char *body, char *text, int most, reply *got) {
  return link_ask(&h->drive_link, "POST", path, body, got, text, most, ASK_WAIT_MS) == link_ok;
}

static void do_stop(hub *h, char *text) {
  reply got;
  plat_take(&h->lock);
  sticks_let_go(&h->sticks);
  plat_give(&h->lock);
  if (!ask_small(h, "/api/drive/stop", "{}", text, LOOK_BYTES, &got) || got.status == 429 || got.status >= 500) return;
  plat_take(&h->lock);
  h->want_stop = 0;
  h->scene.stopping = 0;
  off_now(h);
  plat_give(&h->lock);
}

static void do_start(hub *h, char *text, int which) {
  reply got;
  int answered = ask_small(h, "/api/drive/start", which == 2 ? "{\"robot\":\"pretend\"}" : "{\"robot\":\"real\"}", text, LOOK_BYTES, &got);
  plat_take(&h->lock);
  h->want_start = 0;
  h->scene.starting = 0;
  plat_give(&h->lock);
  if (answered && got.status == 200 && take_look(h, text, got.size)) return;
  say_note(h, answered && got.status == 409 ? note_guests : answered && got.status == 423 ? note_locked : note_failed);
}

errand hub_errand(hub *h) {
  plat_take(&h->lock);
  errand one = { .stop = h->want_stop, .start = h->want_start, .menu = h->want_menu };
  memcpy(one.view, h->want_view, sizeof one.view);
  h->want_view[0] = 0;
  if (one.stop || one.start || one.view[0] == 0) h->want_menu = 0;
  plat_give(&h->lock);
  return one;
}

static int errands(hub *h, char *text) {
  char body[48] = "";
  reply got;
  errand one = hub_errand(h);
  if (one.stop) do_stop(h, text);
  else if (one.start) do_start(h, text, one.start);
  else if (one.view[0] != 0) {
    snprintf(body, sizeof body, "{\"to\":\"%s\"}", one.view);
    if (ask_small(h, "/api/drive/view", body, text, LOOK_BYTES, &got) && got.status == 200) take_look(h, text, got.size);
  } else if (one.menu != 0) {
    if (ask_small(h, "/api/drive/menu", one.menu > 0 ? "{\"open\":true}" : "{\"open\":false}", text, LOOK_BYTES, &got) && got.status == 200) take_look(h, text, got.size);
  } else return 0;
  return 1;
}

static int picture_age(const hub *h, int64_t now) {
  if (h->ready < 0) return -1;
  int64_t age = now - h->pictures[h->ready].taken;
  return age < 0 ? 0 : age > 3600000 ? 3600000 : (int)age;
}

static void forget_picture(hub *h, int64_t now) {
  if (picture_age(h, now) > PICTURE_FORGET_MS) h->ready = -1;
}

int hub_waits(hub *h, int refused, int64_t now) {
  if (!refused) h->refused_at = 0;
  else if (h->refused_at == 0) h->refused_at = now;
  return h->refused_at != 0 && now - h->refused_at > HAND_OVER_MS;
}

static push push_now(hub *h) {
  plat_take(&h->lock);
  int64_t now = plat_ms();
  push one = sticks_push(&h->sticks, &h->hand, now, sight(picture_age(h, now), h->scene.look.view[0] != 0), h->scene.look.menu);
  h->scene.go = one.go;
  h->scene.held_too_soon = h->hand.go && (!one.go || h->waits);
  plat_give(&h->lock);
  return one;
}

static void drive_work(void *with) {
  hub *h = with;
  char *text = malloc(LOOK_BYTES);
  char body[256];
  reply got;
  push last = { 0 };
  int64_t sent = 0, looked = 0;
  while (!h->quit && text != NULL) {
    h->drive_link.cut = 0;
    h->drive_link.busy = 1;
    if (plat_ms() - looked >= WIFI_EVERY_MS) {
      looked = plat_ms();
      if (!plat_wifi()) h->look_link.cut = 1;
    }
    plat_take(&h->lock);
    int on = driving_on(&h->scene) && !h->asleep;
    int reachable = h->scene.trouble == trouble_none;
    plat_give(&h->lock);
    if (h->asleep || h->renew || h->quit || (!reachable && !h->want_stop)) {
      if (h->drive_link.up) link_shut(&h->drive_link);
      h->drive_link.busy = 0;
      plat_sleep(10);
      continue;
    }
    if (errands(h, text)) {
      if (h->want_stop) rest(h, 200);
      continue;
    }
    if (!on) {
      plat_sleep(10);
      continue;
    }
    int64_t now = plat_ms();
    if (now - sent < STICKS_LEAST_MS) {
      plat_sleep(5);
      continue;
    }
    if (!h->drive_link.up) {
      plat_take(&h->lock);
      sticks_let_go(&h->sticks);
      plat_give(&h->lock);
    }
    push one = push_now(h);
    int every = push_busy(&one) || push_busy(&last) ? STICKS_EVERY_MS : STICKS_REST_MS;
    if (now - sent < every && !push_changed(&one, &last)) {
      plat_sleep(5);
      continue;
    }
    plat_take(&h->lock);
    sticks_write(&h->sticks, &one, body, sizeof body);
    plat_give(&h->lock);
    h->drive_link.once = 1;
    link_end end = link_ask(&h->drive_link, "POST", "/api/drive/sticks", body, &got, text, LOOK_BYTES, ANSWER_WAIT_MS);
    h->drive_link.once = 0;
    int spent = (int)(plat_ms() - now);
    sent = now;
    last = one;
    if (end != link_ok) {
      last = (push){ 0 };
      plat_take(&h->lock);
      if ((one.buttons & button_leave) && (h->scene.yours || !h->scene.look.driver_go)) h->want_stop = h->scene.stopping = 1;
      plat_give(&h->lock);
      if (end != link_cut && end != link_slow) h->look_link.cut = 1;
      continue;
    }
    answer said;
    plat_take(&h->lock);
    h->counts.sticks_sent++;
    if (spent > h->counts.sticks_slowest_ms) h->counts.sticks_slowest_ms = spent;
    if (got.status == 200 && answer_read(&said, text, got.size)) {
      h->scene.yours = said.on && said.yours;
      h->scene.look.top = said.top;
      h->scene.look.menu = said.menu;
      h->scene.look.stopped = said.stopped;
      h->waits = hub_waits(h, one.go && !said.yours && said.stopped == stop_let_go, plat_ms());
      if (!said.on) off_now(h);
    }
    plat_give(&h->lock);
    if (got.status == 429) plat_sleep(100);
    else if (got.status != 200) {
      h->look_link.cut = 1;
      rest(h, 300);
    }
  }
  free(text);
}

static int free_slot(hub *h) {
  for (int i = 0; i < 3; i++)
    if (i != h->ready && i != h->shown) return i;
  return 0;
}

static void eye_work(void *with) {
  hub *h = with;
  char *data = malloc(PICTURE_BYTES);
  char path[80], view[17] = "", want[17];
  int after = -1, streak = 0;
  int most = h->quick ? EIGHTHS_MOST : EIGHTHS_MOST - 1;
  int eighths = most;
  reply got;
  while (!h->quit && data != NULL) {
    h->eye_link.cut = 0;
    h->eye_link.busy = 1;
    plat_take(&h->lock);
    int on = driving_on(&h->scene) && !h->asleep && !h->renew && !h->quit;
    memcpy(want, h->scene.look.view, sizeof want);
    if (strcmp(want, view) != 0) {
      memcpy(view, want, sizeof view);
      after = -1;
      h->ready = -1;
    }
    plat_give(&h->lock);
    if (!on || view[0] == 0) {
      if (!on && h->eye_link.up) link_shut(&h->eye_link);
      if (!on) h->eye_link.busy = 0;
      plat_sleep(20);
      continue;
    }
    snprintf(path, sizeof path, "/api/drive/cameras/%s/frame?after=%d", view, after);
    link_end end = link_ask(&h->eye_link, "GET", path, NULL, &got, data, PICTURE_BYTES, PICTURE_WAIT_MS + 1500);
    if (end != link_ok) {
      after = -1;
      rest(h, 200);
      continue;
    }
    if (got.status != 200) {
      after = -1;
      if (got.status != 204) rest(h, 400);
      continue;
    }
    after = got.frame;
    plat_take(&h->lock);
    int slot = free_slot(h);
    plat_give(&h->lock);
    int64_t began = plat_ms();
    int good = picture_read(&h->pictures[slot], (const unsigned char *)data, got.size, eighths);
    int spent = (int)(plat_ms() - began);
    eighths = picture_step(eighths, spent, h->quick ? 30 : 50, most, &streak);
    plat_take(&h->lock);
    if (good) h->counts.pictures++;
    else h->counts.pictures_bad++;
    h->counts.eighths = eighths;
    if (good && driving_on(&h->scene) && strcmp(h->scene.look.view, view) == 0) {
      h->pictures[slot].n = got.frame;
      h->pictures[slot].taken = got.at - (got.age_ms < 0 ? 0 : got.age_ms);
      memcpy(h->pictures[slot].eye, view, sizeof view);
      h->ready = slot;
      h->fresh = 1;
    }
    plat_give(&h->lock);
  }
  free(data);
}

static void run(hub *h) {
  h->key_state = key_load(&h->key, h->folder);
  if (h->key_state != key_good) {
    h->scene.trouble = h->key_state == key_missing ? trouble_no_file : trouble_bad_file;
    return;
  }
  h->scene.trouble = trouble_looking;
  roads_make(&h->roads);
  int good = link_make(&h->look_link, &h->key, &h->roads);
  good = link_make(&h->drive_link, &h->key, &h->roads) && good;
  good = link_make(&h->eye_link, &h->key, &h->roads) && good;
  if (!good) {
    h->scene.trouble = trouble_broken;
    return;
  }
  h->look_link.from_home = 1;
  h->renew = !plat_net_up();
  h->quit = 0;
  h->running = plat_begin(&h->drive_thread, drive_work, h, plat_first);
  h->running += plat_begin(&h->look_thread, look_work, h, plat_second) * 2;
  h->running += plat_begin(&h->eye_thread, eye_work, h, plat_last) * 4;
  if (h->running != 7) {
    h->quit = 1;
    h->scene.trouble = trouble_broken;
  }
}

int hub_open(hub *h, const char *folder, int quick) {
  uint32_t boot = 0;
  memset(h, 0, sizeof *h);
  h->look_link.sock = h->drive_link.sock = h->eye_link.sock = -1;
  h->ready = h->shown = -1;
  h->quick = quick;
  h->scene.picture_age_ms = -1;
  snprintf(h->folder, sizeof h->folder, "%s", folder);
  plat_lock_make(&h->lock);
  for (int i = 0; i < 3; i++)
    if ((h->pictures[i].dots = plat_picture_memory(PICTURE_SIZE)) == NULL) return 0;
  if (plat_random(NULL, (unsigned char *)&boot, sizeof boot) != 0) return 0;
  sticks_make(&h->sticks, boot);
  h->sticks.tilt = settings_tilt(h->folder);
  run(h);
  return 1;
}

void hub_look_again(hub *h) {
  if (h->running == 0 && h->key_state != key_good) run(h);
}

void hub_close(hub *h) {
  h->quit = 1;
  h->look_link.cut = h->drive_link.cut = h->eye_link.cut = 1;
  for (int i = 0; i < 3; i++) {
    plat_thread *each[] = { &h->drive_thread, &h->look_thread, &h->eye_thread };
    if (h->running & 1 << i) {
      h->look_link.cut = h->drive_link.cut = h->eye_link.cut = 1;
      plat_join(each[i]);
    }
  }
  if (h->key_state == key_good) {
    link_free(&h->look_link);
    link_free(&h->drive_link);
    link_free(&h->eye_link);
    roads_free(&h->roads);
  }
  for (int i = 0; i < 3; i++) plat_picture_free(h->pictures[i].dots);
}

void hub_hand(hub *h, const hand *from) {
  plat_take(&h->lock);
  h->hand = *from;
  h->hand.at = plat_ms();
  plat_give(&h->lock);
}

void hub_press(hub *h, int button) {
  plat_take(&h->lock);
  if (driving_on(&h->scene)) sticks_press(&h->sticks, button);
  plat_give(&h->lock);
}

void hub_start(hub *h, int pretend) {
  plat_take(&h->lock);
  h->want_stop = 0;
  h->scene.stopping = 0;
  h->want_start = pretend ? 2 : 1;
  h->scene.starting = 1;
  h->scene.note = note_none;
  plat_give(&h->lock);
}

void hub_stop(hub *h) {
  plat_take(&h->lock);
  h->want_stop = 1;
  h->want_start = 0;
  h->scene.starting = 0;
  h->scene.stopping = 1;
  sticks_let_go(&h->sticks);
  plat_give(&h->lock);
}

void hub_view(hub *h, const char *id) {
  plat_take(&h->lock);
  snprintf(h->want_view, sizeof h->want_view, "%s", id);
  plat_give(&h->lock);
}

void hub_menu(hub *h, int open) {
  plat_take(&h->lock);
  h->want_menu = open ? 1 : -1;
  plat_give(&h->lock);
}

void hub_tilt(hub *h, int on) {
  plat_take(&h->lock);
  h->sticks.tilt = on;
  sticks_let_go(&h->sticks);
  plat_give(&h->lock);
  settings_save(h->folder, on);
}

void hub_sleep(hub *h) {
  plat_take(&h->lock);
  h->asleep = 1;
  h->hand = (hand){ 0 };
  sticks_let_go(&h->sticks);
  sticks_forget_presses(&h->sticks);
  h->scene.trouble = h->scene.trouble == trouble_none ? trouble_looking : h->scene.trouble;
  off_now(h);
  plat_give(&h->lock);
  h->renew = 1;
  h->look_link.cut = h->drive_link.cut = h->eye_link.cut = 1;
}

void hub_wake(hub *h) {
  h->asleep = 0;
}

void hub_scene(hub *h, scene *out) {
  plat_take(&h->lock);
  int64_t now = plat_ms();
  h->scene.now = now;
  h->scene.clock = plat_clock();
  h->scene.tilt = h->sticks.tilt;
  forget_picture(h, now);
  h->scene.picture_age_ms = picture_age(h, now);
  h->scene.away = h->roads.last >= h->key.address_count && h->key.address_count > 0;
  if (h->scene.note != note_none && now - h->note_at > NOTE_MS) h->scene.note = note_none;
  *out = h->scene;
  plat_give(&h->lock);
}

const picture *hub_picture(hub *h, int *fresh) {
  plat_take(&h->lock);
  forget_picture(h, plat_ms());
  if (h->ready >= 0) h->shown = h->ready;
  *fresh = h->fresh;
  h->fresh = 0;
  const picture *found = h->ready < 0 ? NULL : &h->pictures[h->ready];
  plat_give(&h->lock);
  return found;
}

counts hub_counts(hub *h) {
  plat_take(&h->lock);
  counts out = h->counts;
  h->counts.sticks_slowest_ms = 0;
  out.links_made = h->look_link.made + h->drive_link.made + h->eye_link.made;
  plat_give(&h->lock);
  return out;
}
