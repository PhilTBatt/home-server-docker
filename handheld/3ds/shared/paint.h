#pragma once

#include <stdint.h>

typedef uint32_t colour;

#define COLOUR(r, g, b) ((colour)(r) << 24 | (colour)(g) << 16 | (colour)(b) << 8 | 255)

typedef struct {
  uint32_t *dots;
  int wide, tall, span;
  int left, top, right, bottom;
} canvas;

typedef enum { small_words, middle_words, large_words, words_sizes } words_size;
typedef enum { to_left, to_middle, to_right } words_side;

canvas canvas_of(uint32_t *dots, int wide, int tall, int span);
void canvas_clear(canvas *c, colour with, int strength);
void canvas_within(canvas *c, int x, int y, int wide, int tall);
void canvas_whole(canvas *c);
void paint_dot(canvas *c, int x, int y, colour with, int strength);
void paint_box(canvas *c, int x, int y, int wide, int tall, int round, colour with, int strength);
void paint_frame(canvas *c, int x, int y, int wide, int tall, int round, colour with, colour inside);
void paint_line(canvas *c, float x1, float y1, float x2, float y2, float thick, colour with, int strength);
void paint_disc(canvas *c, float x, float y, float size, colour with, int strength);
void paint_ring(canvas *c, float x, float y, float size, float thick, colour with, int strength);
int words_ready(void);
int words_wide(words_size size, const char *text);
int words_tall(words_size size);
void paint_words(canvas *c, words_size size, int x, int y, int most, words_side side, colour with, const char *text);
int paint_lines(canvas *c, words_size size, int x, int y, int wide, words_side side, colour with, const char *text);
