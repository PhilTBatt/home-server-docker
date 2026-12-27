#pragma once

#include <stdint.h>

#define PICTURE_SPAN 512
#define PICTURE_TALL 512
#define PICTURE_SIZE (PICTURE_SPAN * PICTURE_TALL * 2)
#define EIGHTHS_MOST 5
#define EIGHTHS_LEAST 2

typedef struct {
  uint16_t *dots;
  int wide, tall;
  int n;
  int64_t taken;
  char eye[17];
} picture;

typedef struct {
  float left, top, wide, tall;
  float x, y, across, down;
} fitted;

int picture_read(picture *into, const unsigned char *data, int size, int eighths);
fitted picture_fit(int wide, int tall, int across, int down);
int picture_step(int eighths, int spent_ms, int aim_ms, int most, int *streak);
