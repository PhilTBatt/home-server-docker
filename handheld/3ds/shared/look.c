#include "look.h"

#include "json.h"

#include <stdlib.h>
#include <string.h>

#define FAR 1e6

static int place_read(const json *j, int at, place *out) {
  *out = (place){ 0 };
  if (json_kind(j, at) == 'n') return 1;
  double x, y, turn;
  if (!json_only(j, at, "x,y,turn") || !json_number(j, json_get(j, at, "x"), -FAR, FAR, &x)) return 0;
  if (!json_number(j, json_get(j, at, "y"), -FAR, FAR, &y) || !json_number(j, json_get(j, at, "turn"), -360, 360, &turn)) return 0;
  *out = (place){ .known = 1, .x = (float)x, .y = (float)y, .turn = (float)turn };
  return 1;
}

static int age_read(const json *j, int at, int *out) {
  double age;
  *out = -1;
  if (json_kind(j, at) == 'n') return 1;
  if (!json_number(j, at, 0, 2e9, &age)) return 0;
  *out = (int)age;
  return 1;
}

static int stopped_read(const json *j, int at, int *out) {
  char name[16];
  *out = stop_none;
  if (json_kind(j, at) == 'n') return 1;
  if (!json_words(j, at, name, sizeof name)) return 0;
  *out = stop_named(name);
  return *out > 0;
}

static int view_read(const json *j, int at, char out[17]) {
  out[0] = 0;
  return json_kind(j, at) == 'n' || json_words(j, at, out, 17);
}

static int robot_read(const json *j, int at, look *out) {
  if (json_kind(j, at) == 'n') return 1;
  out->robot = 1;
  return json_yes(j, json_get(j, at, "there"), &out->robot_there) && json_words(j, json_get(j, at, "name"), out->robot_name, sizeof out->robot_name);
}

static int driver_read(const json *j, int at, look *out) {
  if (json_kind(j, at) == 'n') return 1;
  out->driver = 1;
  return json_words(j, json_get(j, at, "id"), out->driver_id, sizeof out->driver_id) && json_words(j, json_get(j, at, "name"), out->driver_name, sizeof out->driver_name) && json_yes(j, json_get(j, at, "go"), &out->driver_go);
}

static int eye_id(const char *id) {
  if (*id == 0) return 0;
  for (; *id != 0; id++)
    if (!((*id >= 'a' && *id <= 'z') || (*id >= '0' && *id <= '9') || *id == '-')) return 0;
  return 1;
}

static int eyes_read(const json *j, int list, look *out) {
  if (json_kind(j, list) != '[') return 0;
  int at = json_first(j, list);
  for (int i = 0; i < j->bits[list].count; i++, at = json_after(j, at)) {
    if (out->eye_count == EYES_MOST) return 1;
    eye *one = &out->eyes[out->eye_count++];
    int id = json_get(j, at, "id");
    if (json_kind(j, id) != '"' || j->bits[id].to - j->bits[id].from > 18) return 0;
    if (!json_words(j, id, one->id, sizeof one->id) || !eye_id(one->id)) return 0;
    if (!json_words(j, json_get(j, at, "name"), one->name, sizeof one->name)) return 0;
    if (!json_yes(j, json_get(j, at, "live"), &one->live) || !age_read(j, json_get(j, at, "ageMs"), &one->age_ms)) return 0;
  }
  return 1;
}

static int echoes_read(const json *j, int list, look *out) {
  if (json_kind(j, list) != '[' || j->bits[list].count > ECHOES_MOST) return 0;
  int at = json_first(j, list);
  for (int i = 0; i < j->bits[list].count; i++, at = json_after(j, at)) {
    echo *one = &out->echoes[out->echo_count++];
    double a, mm = 0;
    int far = json_get(j, at, "mm");
    if (!json_whole(j, json_get(j, at, "i"), 0, 9e15, &one->i) || !json_number(j, json_get(j, at, "a"), -180, 180, &a)) return 0;
    if (json_kind(j, far) != 'n' && !json_number(j, far, 0, 20000, &mm)) return 0;
    one->a = (float)a;
    one->mm = (float)mm;
    one->heard = json_kind(j, far) != 'n';
    if (!place_read(j, json_get(j, at, "at"), &one->at) || !age_read(j, json_get(j, at, "ageMs"), &one->age_ms)) return 0;
  }
  return 1;
}

int look_read(look *out, const char *text, int size) {
  json j;
  double version, top;
  memset(out, 0, sizeof *out);
  json_bit *bits = malloc(sizeof *bits * LOOK_BITS);
  if (bits == NULL) return 0;
  int good = json_read(&j, text, size, bits, LOOK_BITS) && json_only(&j, 0, "at,battery,cameras,driver,echoes,menu,n,on,robot,setup,stopped,v,view,want,wheels");
  int want = good ? json_get(&j, 0, "want") : -1;
  good = good && json_whole(&j, json_get(&j, 0, "v"), 1, 1, &version) && json_whole(&j, json_get(&j, 0, "n"), 0, 9e15, &out->n);
  good = good && json_yes(&j, json_get(&j, 0, "on"), &out->on) && json_yes(&j, json_get(&j, 0, "menu"), &out->menu);
  good = good && (json_same(&j, want, "real") || json_same(&j, want, "pretend"));
  good = good && json_whole(&j, json_get(&j, json_get(&j, 0, "setup"), "top"), TOP_LEAST, TOP_MOST, &top);
  good = good && robot_read(&j, json_get(&j, 0, "robot"), out) && driver_read(&j, json_get(&j, 0, "driver"), out);
  good = good && stopped_read(&j, json_get(&j, 0, "stopped"), &out->stopped) && view_read(&j, json_get(&j, 0, "view"), out->view);
  good = good && eyes_read(&j, json_get(&j, 0, "cameras"), out) && place_read(&j, json_get(&j, 0, "at"), &out->at) && echoes_read(&j, json_get(&j, 0, "echoes"), out);
  if (good) {
    out->pretend = json_same(&j, want, "pretend");
    out->top = (int)top;
    if (out->view[0] != 0 && !eye_id(out->view)) good = 0;
  }
  free(bits);
  return good;
}

int answer_read(answer *out, const char *text, int size) {
  json j;
  json_bit bits[32];
  double version, top;
  memset(out, 0, sizeof *out);
  if (!json_read(&j, text, size, bits, 32) || !json_only(&j, 0, "v,on,yours,top,wheels,menu,view,stopped,near")) return 0;
  if (!json_whole(&j, json_get(&j, 0, "v"), 1, 1, &version) || !json_whole(&j, json_get(&j, 0, "top"), TOP_LEAST, TOP_MOST, &top)) return 0;
  if (!json_yes(&j, json_get(&j, 0, "on"), &out->on) || !json_yes(&j, json_get(&j, 0, "yours"), &out->yours) || !json_yes(&j, json_get(&j, 0, "menu"), &out->menu)) return 0;
  out->top = (int)top;
  return stopped_read(&j, json_get(&j, 0, "stopped"), &out->stopped);
}

int look_eye(const look *from, const char *id) {
  for (int i = 0; i < from->eye_count; i++)
    if (strcmp(from->eyes[i].id, id) == 0) return i;
  return -1;
}
