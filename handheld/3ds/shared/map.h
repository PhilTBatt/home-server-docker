#pragma once

#include "look.h"

#include <stdint.h>

#define MAP_MOST 220
#define MAP_KEPT_MS 90000
#define MAP_NEAR_MM 110

typedef struct {
  float x, y, toward, mm;
  int64_t at;
} wall;

typedef struct {
  wall walls[MAP_MOST];
  int count;
  double last;
  place robot;
} map;

void map_clear(map *m);
void map_take(map *m, const look *from, int64_t now);
