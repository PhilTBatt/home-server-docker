#include "here.h"

#include <stdio.h>
#include <stdlib.h>
#include <zlib.h>

static void word(unsigned char *to, unsigned long value) {
  for (int i = 0; i < 4; i++) to[i] = (unsigned char)(value >> (24 - 8 * i));
}

static void chunk(FILE *file, const char *name, const unsigned char *data, unsigned long size) {
  unsigned char number[4];
  word(number, size);
  fwrite(number, 1, 4, file);
  fwrite(name, 1, 4, file);
  if (size > 0) fwrite(data, 1, size, file);
  unsigned long sum = crc32(crc32(0, (const unsigned char *)name, 4), data, (unsigned)size);
  word(number, size > 0 ? sum : crc32(0, (const unsigned char *)name, 4));
  fwrite(number, 1, 4, file);
}

static void colours(const picture *p, int x, int y, float out[3]) {
  x = x < 0 ? 0 : x >= p->wide ? p->wide - 1 : x;
  y = y < 0 ? 0 : y >= p->tall ? p->tall - 1 : y;
  unsigned dot = p->dots[y * PICTURE_SPAN + x];
  out[0] = (float)(dot >> 11) * 255 / 31;
  out[1] = (float)(dot >> 5 & 63) * 255 / 63;
  out[2] = (float)(dot & 31) * 255 / 31;
}

static void under_at(const picture *p, const fitted *f, int x, int y, float out[3]) {
  out[0] = out[1] = out[2] = 0;
  float px = (float)x + 0.5f - f->x, py = (float)y + 0.5f - f->y;
  if (px < 0 || py < 0 || px >= f->across || py >= f->down) return;
  float sx = f->left + px * f->wide / f->across - 0.5f, sy = f->top + py * f->tall / f->down - 0.5f;
  int ix = (int)(sx + 1) - 1, iy = (int)(sy + 1) - 1;
  float ax = sx - (float)ix, ay = sy - (float)iy;
  for (int i = 0; i < 4; i++) {
    float one[3], share = (i & 1 ? ax : 1 - ax) * (i & 2 ? ay : 1 - ay);
    colours(p, ix + (i & 1), iy + (i >> 1), one);
    for (int k = 0; k < 3; k++) out[k] += one[k] * share;
  }
}

int here_png(const char *path, const canvas *over, const picture *under) {
  size_t row = (size_t)over->wide * 3 + 1;
  unsigned char *raw = malloc(row * (size_t)over->tall);
  fitted f = under == NULL ? (fitted){ 0 } : picture_fit(under->wide, under->tall, over->wide, over->tall);
  for (int y = 0; y < over->tall; y++) {
    unsigned char *to = raw + row * (size_t)y;
    *to++ = 0;
    for (int x = 0; x < over->wide; x++) {
      uint32_t dot = over->dots[y * over->span + x];
      float back[3] = { 0, 0, 0 };
      if (under != NULL) under_at(under, &f, x, y, back);
      for (int k = 0; k < 3; k++) {
        float mixed = (float)(dot >> (24 - 8 * k) & 255) + back[k] * (float)(255 - (dot & 255)) / 255;
        *to++ = (unsigned char)(mixed > 255 ? 255 : mixed);
      }
    }
  }
  unsigned long size = compressBound(row * (size_t)over->tall);
  unsigned char *packed = malloc(size), head[13] = { 0 };
  compress(packed, &size, raw, row * (size_t)over->tall);
  word(head, (unsigned long)over->wide);
  word(head + 4, (unsigned long)over->tall);
  head[8] = 8;
  head[9] = 2;
  FILE *file = fopen(path, "wb");
  if (file != NULL) {
    fwrite("\x89PNG\r\n\x1a\n", 1, 8, file);
    chunk(file, "IHDR", head, 13);
    chunk(file, "IDAT", packed, size);
    chunk(file, "IEND", NULL, 0);
    fclose(file);
  }
  free(raw);
  free(packed);
  return file != NULL;
}
