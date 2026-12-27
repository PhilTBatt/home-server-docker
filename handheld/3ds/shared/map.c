#include "map.h"

#include <math.h>
#include <string.h>

#define TURN (3.14159265f / 180)

void map_clear(map *m) {
  memset(m, 0, sizeof *m);
}

static float apart(float a, float b) {
  float by = fmodf(fabsf(a - b), 360);
  return by > 180 ? 360 - by : by;
}

static void add(map *m, wall one) {
  int spot = -1, oldest = 0;
  for (int i = 0; i < m->count; i++) {
    float x = m->walls[i].x - one.x, y = m->walls[i].y - one.y;
    if (x * x + y * y < MAP_NEAR_MM * MAP_NEAR_MM && apart(m->walls[i].toward, one.toward) < 30) spot = i;
    if (m->walls[i].at < m->walls[oldest].at) oldest = i;
  }
  if (spot < 0) spot = m->count < MAP_MOST ? m->count++ : oldest;
  m->walls[spot] = one;
}

static void drop_old(map *m, int64_t now) {
  int kept = 0;
  for (int i = 0; i < m->count; i++)
    if (now - m->walls[i].at <= MAP_KEPT_MS) m->walls[kept++] = m->walls[i];
  m->count = kept;
}

static int jumped(const place *was, const place *now) {
  float x = was->x - now->x, y = was->y - now->y;
  return was->known && (!now->known || x * x + y * y > 700.0f * 700.0f);
}

void map_take(map *m, const look *from, int64_t now) {
  if (!from->on) {
    map_clear(m);
    return;
  }
  double newest = from->echo_count > 0 ? from->echoes[from->echo_count - 1].i : m->last;
  if (newest < m->last) map_clear(m);
  if (from->robot_there && jumped(&m->robot, &from->at)) {
    double last = m->last;
    map_clear(m);
    m->last = last;
  }
  if (from->robot_there) m->robot = from->at;
  for (int i = 0; i < from->echo_count; i++) {
    const echo *one = &from->echoes[i];
    if (one->i <= m->last) continue;
    m->last = one->i;
    if (!one->heard) continue;
    float toward = one->at.turn + one->a;
    add(m, (wall){ .x = one->at.x + one->mm * sinf(toward * TURN), .y = one->at.y + one->mm * cosf(toward * TURN), .toward = toward, .mm = one->mm, .at = now - one->age_ms });
  }
  drop_old(m, now);
}
