#include "sticks.h"

#include "shared.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

void sticks_make(sticks *s, uint32_t boot) {
  *s = (sticks){ .needs_letting_go = 1 };
  snprintf(s->boot, sizeof s->boot, "%08lx", (unsigned long)boot);
}

void sticks_let_go(sticks *s) {
  s->needs_letting_go = 1;
}

void sticks_press(sticks *s, int button) {
  for (int i = 0; i < 5; i++)
    if (button == 1 << i && s->waiting[i] < 5) s->waiting[i]++;
}

void sticks_forget_presses(sticks *s) {
  memset(s->waiting, 0, sizeof s->waiting);
}

static int buttons_now(const sticks *s, int held) {
  int out = 0;
  for (int i = 0; i < 5; i++) {
    int bit = 1 << i;
    int on = s->sent & bit ? (held & bit) && s->waiting[i] == 0 : s->waiting[i] > 0;
    if (on) out |= bit;
  }
  return out;
}

static void lean_to(sticks *s, const hand *from) {
  if (from->at == s->leaned_at) return;
  float tens = (float)(from->at - s->leaned_at) / 10;
  float share = s->leaned_at == 0 || tens > 50 ? 1 : 1 - powf(0.8f, tens);
  s->lean += share * (from->lean - s->lean);
  s->leaned_at = from->at;
}

push sticks_push(sticks *s, const hand *from, int64_t now, int picture_age_ms, int menu) {
  int fresh = from->at != 0 && now - from->at <= HAND_OLD_MS;
  hand mine = fresh ? *from : (hand){ 0 };
  if (fresh) lean_to(s, from);
  if (!mine.go) s->needs_letting_go = !fresh;
  int go = mine.go && !s->needs_letting_go;
  if (go && !s->was_go) s->level = s->lean;
  s->was_go = go;
  float across = (float)mine.across, up = (float)mine.up;
  float far = sqrtf(across * across + up * up);
  float pull = far == 0 ? 0 : bend(far, PAD_DEAD, PAD_FULL, 0.5f) / far;
  float spin = menu ? 0 : (float)mine.turn;
  if (s->tilt && go && !menu) spin += bend(s->lean - s->level, 4, 35, 0.5f);
  float slow = menu ? 1 : calm(picture_age_ms);
  return (push){
    .go = go,
    .drive = tidy(up * pull * slow),
    .slide = tidy(across * pull * slow),
    .spin = tidy(tidy(spin) * slow),
    .buttons = buttons_now(s, mine.held),
  };
}

int push_busy(const push *one) {
  return one->go || one->buttons != 0 || one->drive != 0 || one->slide != 0 || one->spin != 0;
}

int push_changed(const push *a, const push *b) {
  return a->go != b->go || a->buttons != b->buttons;
}

static void share(char out[8], float value) {
  int thousandths = (int)lroundf(value * 1000);
  int size = thousandths < 0 ? -thousandths : thousandths;
  snprintf(out, 8, "%s%d.%03d", thousandths < 0 ? "-" : "", size / 1000 % 10, size % 1000);
}

int sticks_write(sticks *s, const push *from, char *out, int most) {
  char drive[8], slide[8], spin[8];
  share(drive, from->drive);
  share(slide, from->slide);
  share(spin, from->spin);
  s->n++;
  for (int i = 0; i < 5; i++)
    if ((from->buttons & 1 << i) && !(s->sent & 1 << i) && s->waiting[i] > 0) s->waiting[i]--;
  s->sent = from->buttons;
  return snprintf(out, (size_t)most, "{\"v\":1,\"boot\":\"%s\",\"n\":%d,\"kind\":\"handheld\",\"go\":%s,\"drive\":%s,\"slide\":%s,\"spin\":%s,\"buttons\":%d}", s->boot, s->n, from->go ? "true" : "false", drive, slide, spin, from->buttons);
}
