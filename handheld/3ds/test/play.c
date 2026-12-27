#include "here.h"

#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static uint32_t top[TOP_WIDE * SCREEN_TALL], bottom[TOP_WIDE * SCREEN_TALL];
static app a;
static input now;
static int lid, frames, frozen;
static const picture *seen;

static void say_state(void) {
  const scene *s = &a.scene;
  counts c = hub_counts(&a.hub);
  printf("{\"trouble\":%d,\"mode\":%d,\"on\":%d,\"pretend\":%d,\"yours\":%d,\"go\":%d,\"soon\":%d,\"stopped\":\"%s\",\"menu\":%d,\"top\":%d,\"view\":\"%s\",\"eyes\":%d,\"robot\":%d,\"x\":%.0f,\"y\":%.0f,\"turn\":%.1f,\"walls\":%d,\"picture\":%d,\"tilt\":%d,\"note\":%d,\"away\":%d,\"starting\":%d,\"stopping\":%d,\"sent\":%d,\"slowest\":%d,\"pictures\":%d,\"bad\":%d,\"eighths\":%d,\"links\":%d,\"frames\":%d,\"driver\":\"%s\"}\n",
    s->trouble, screens_mode(s), s->look.on, s->look.pretend, s->yours, s->go, s->held_too_soon, s->look.stopped < 0 ? "?" : stop_names[s->look.stopped], s->look.menu, s->look.top, s->look.view, s->look.eye_count, s->look.robot_there, (double)s->look.at.x, (double)s->look.at.y, (double)s->look.at.turn, s->map.count, s->picture_age_ms, s->tilt, s->note, s->away, s->starting, s->stopping, c.sticks_sent, c.sticks_slowest_ms, c.pictures, c.pictures_bad, c.eighths, c.links_made, frames, s->look.driver_name);
  fflush(stdout);
}

static void shoot(const char *name) {
  char path[300];
  snprintf(path, sizeof path, "%s-top.png", name);
  int shown = a.scene.trouble == trouble_none && a.scene.look.on && a.picture_shown;
  here_png(path, &a.top, shown ? seen : NULL);
  snprintf(path, sizeof path, "%s-bottom.png", name);
  here_png(path, &a.bottom, NULL);
  printf("{\"shot\":true}\n");
  fflush(stdout);
}

static int command(char *line) {
  char word[32] = "", with[256] = "";
  int x = 0, y = 0;
  float lean;
  if (sscanf(line, "%31s %255[^\n]", word, with) < 1) return 0;
  if (strcmp(word, "quit") == 0) return 1;
  if (strcmp(word, "state") == 0) say_state();
  if (strcmp(word, "shot") == 0) shoot(with);
  if (strcmp(word, "go") == 0) now.go = atoi(with);
  if (strcmp(word, "pad") == 0 && sscanf(with, "%d %d", &x, &y) == 2) {
    now.across = x;
    now.up = y;
  }
  if (strcmp(word, "dpad") == 0 && sscanf(with, "%d %d", &x, &y) == 2) {
    now.dpad_x = x;
    now.dpad_y = y;
  }
  if (strcmp(word, "lean") == 0 && sscanf(with, "%f", &lean) == 1) now.lean = lean;
  if (strcmp(word, "a") == 0) now.a = atoi(with);
  if (strcmp(word, "b") == 0) now.b = atoi(with);
  if (strcmp(word, "x") == 0) now.x = atoi(with);
  if (strcmp(word, "start") == 0) now.start = atoi(with);
  if (strcmp(word, "touch") == 0 && sscanf(with, "%d %d", &x, &y) == 2) {
    now.touch = 1;
    now.touch_x = x;
    now.touch_y = y;
  }
  if (strcmp(word, "untouch") == 0) now.touch = 0;
  if (strcmp(word, "wifi") == 0) here_wifi = atoi(with);
  if (strcmp(word, "clock") == 0) here_clock_off = atol(with);
  if (strcmp(word, "gateway") == 0) snprintf(here_gateway, sizeof here_gateway, "%.15s", strcmp(with, "none") == 0 ? "" : with);
  if (strcmp(word, "netfails") == 0) here_net_fails = atoi(with);
  if (strcmp(word, "freeze") == 0) frozen = atoi(with);
  if (strcmp(word, "lid") == 0) {
    lid = strcmp(with, "shut") == 0;
    if (lid) app_sleep(&a);
    else app_wake(&a);
  }
  return 0;
}

int main(int count, char **words) {
  static char kept[4096];
  int have = 0;
  if (count < 2) return 2;
  if (count > 2) snprintf(here_gateway, sizeof here_gateway, "%.15s", words[2]);
  if (getenv("HERE_CLOCK") != NULL) here_clock_off = atol(getenv("HERE_CLOCK"));
  if (!app_open(&a, words[1], count > 3, top, bottom, TOP_WIDE)) return 3;
  int ending = 0;
  while (!ending) {
    struct pollfd in = { .fd = 0, .events = POLLIN };
    while (!ending && poll(&in, 1, 0) > 0) {
      int came = (int)read(0, kept + have, sizeof kept - 1 - (size_t)have);
      if (came <= 0) {
        ending = 1;
        break;
      }
      have += came;
      kept[have] = 0;
      char *end;
      while (!ending && (end = strchr(kept, '\n')) != NULL) {
        *end = 0;
        ending = command(kept);
        have -= (int)(end + 1 - kept);
        memmove(kept, end + 1, (size_t)have + 1);
      }
    }
    if (!lid && !frozen) {
      int fresh;
      const picture *found = hub_picture(&a.hub, &fresh);
      if (found != NULL) seen = found;
      frames += fresh;
      if (app_step(&a, &now, found != NULL) & app_done) ending = 1;
    }
    plat_sleep(16);
  }
  app_close(&a);
  printf("{\"closed\":true}\n");
  return 0;
}
