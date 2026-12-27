#include "paint.h"

#include <math.h>
#include <string.h>

extern const unsigned char letters_bin[];

__asm__(
  ".section .rodata\n"
  ".balign 4\n"
  ".global letters_bin\n"
  "letters_bin:\n"
  ".incbin \"" LETTERS "\"\n"
  ".balign 4\n"
  ".previous\n"
);

#define DOTS "\xe2\x80\xa6"

typedef struct {
  const unsigned char *letters;
  const unsigned char *dots;
  int tall, rise, first, count;
} face;

static face faces[words_sizes];

canvas canvas_of(uint32_t *dots, int wide, int tall, int span) {
  return (canvas){ .dots = dots, .wide = wide, .tall = tall, .span = span, .right = wide, .bottom = tall };
}

void canvas_within(canvas *c, int x, int y, int wide, int tall) {
  c->left = x;
  c->top = y;
  c->right = x + wide;
  c->bottom = y + tall;
}

void canvas_whole(canvas *c) {
  canvas_within(c, 0, 0, c->wide, c->tall);
}

static uint32_t thinned(colour with, int strength) {
  uint32_t red = (with >> 24) * (uint32_t)strength / 255, green = (with >> 16 & 255) * (uint32_t)strength / 255, blue = (with >> 8 & 255) * (uint32_t)strength / 255;
  return red << 24 | green << 16 | blue << 8 | (uint32_t)strength;
}

static void over(uint32_t *dot, colour with, int strength) {
  if (strength >= 255) {
    *dot = with | 255;
    return;
  }
  uint32_t was = *dot, rest = 256 - (uint32_t)strength;
  uint32_t even = ((was & 0x00ff00ff) * rest >> 8) & 0x00ff00ff;
  uint32_t odd = ((was >> 8 & 0x00ff00ff) * rest) & 0xff00ff00;
  *dot = (even | odd) + thinned(with, strength);
}

void canvas_clear(canvas *c, colour with, int strength) {
  uint32_t dot = thinned(with, strength);
  for (int y = 0; y < c->tall; y++)
    for (int x = 0; x < c->wide; x++) c->dots[y * c->span + x] = dot;
}

void paint_dot(canvas *c, int x, int y, colour with, int strength) {
  if (x < c->left || y < c->top || x >= c->right || y >= c->bottom || strength <= 0) return;
  over(&c->dots[y * c->span + x], with, strength);
}

static int part(float value, int strength) {
  return value <= 0 ? 0 : value >= 1 ? strength : (int)(value * (float)strength);
}

void paint_box(canvas *c, int x, int y, int wide, int tall, int round, colour with, int strength) {
  for (int row = 0; row < tall; row++) {
    int from_end = row < tall - 1 - row ? row : tall - 1 - row;
    int curved = from_end < round;
    int inset = 0;
    if (curved) {
      float down = (float)round - (float)from_end - 0.5f;
      float edge = (float)round - sqrtf((float)(round * round) - down * down);
      inset = (int)edge + 1;
      for (int i = (int)edge; i < inset; i++) {
        int some = part((float)(i + 1) - edge, strength);
        paint_dot(c, x + i, y + row, with, some);
        paint_dot(c, x + wide - 1 - i, y + row, with, some);
      }
    }
    for (int i = inset; i < wide - inset; i++) paint_dot(c, x + i, y + row, with, strength);
  }
}

void paint_frame(canvas *c, int x, int y, int wide, int tall, int round, colour with, colour inside) {
  paint_box(c, x, y, wide, tall, round, with, 255);
  paint_box(c, x + 1, y + 1, wide - 2, tall - 2, round > 0 ? round - 1 : 0, inside, 255);
}

void paint_line(canvas *c, float x1, float y1, float x2, float y2, float thick, colour with, int strength) {
  float dx = x2 - x1, dy = y2 - y1, half = thick / 2;
  float far = dx * dx + dy * dy;
  int left = (int)floorf((x1 < x2 ? x1 : x2) - half - 1), right = (int)ceilf((x1 > x2 ? x1 : x2) + half + 1);
  int top = (int)floorf((y1 < y2 ? y1 : y2) - half - 1), bottom = (int)ceilf((y1 > y2 ? y1 : y2) + half + 1);
  if (left < c->left) left = c->left;
  if (top < c->top) top = c->top;
  if (right > c->right - 1) right = c->right - 1;
  if (bottom > c->bottom - 1) bottom = c->bottom - 1;
  for (int y = top; y <= bottom; y++)
    for (int x = left; x <= right; x++) {
      float px = (float)x + 0.5f - x1, py = (float)y + 0.5f - y1;
      float along = far == 0 ? 0 : (px * dx + py * dy) / far;
      along = along < 0 ? 0 : along > 1 ? 1 : along;
      px -= along * dx;
      py -= along * dy;
      float edge = half + 0.5f;
      float away = px * px + py * py;
      if (away < edge * edge) paint_dot(c, x, y, with, part(edge - sqrtf(away), strength));
    }
}

void paint_disc(canvas *c, float x, float y, float size, colour with, int strength) {
  paint_line(c, x, y, x, y, size * 2, with, strength);
}

void paint_ring(canvas *c, float x, float y, float size, float thick, colour with, int strength) {
  int steps = size < 20 ? 24 : 64;
  float px = x + size, py = y;
  for (int i = 1; i <= steps; i++) {
    float angle = 6.2831853f * (float)i / (float)steps;
    float nx = x + size * cosf(angle), ny = y + size * sinf(angle);
    paint_line(c, px, py, nx, ny, thick, with, strength);
    px = nx;
    py = ny;
  }
}

static int two(const unsigned char *from) {
  return from[0] | from[1] << 8;
}

int words_ready(void) {
  if (faces[0].letters != NULL) return 1;
  const unsigned char *at = letters_bin;
  if (memcmp(at, "HHL1", 4) != 0) return 0;
  at += 4;
  for (int i = 0; i < words_sizes; i++) {
    int count = two(at + 2), dots = two(at + 4) | two(at + 6) << 16;
    faces[i] = (face){ .tall = at[0], .rise = at[1], .count = count, .letters = at + 8, .dots = at + 8 + count * 10 };
    at = faces[i].dots + dots;
  }
  return 1;
}

static unsigned next_letter(const char **text) {
  const unsigned char *from = (const unsigned char *)*text;
  unsigned code = *from++;
  int more = code >= 0xf0 ? 3 : code >= 0xe0 ? 2 : code >= 0xc0 ? 1 : 0;
  if (more > 0) code &= 0x3fu >> more;
  else if (code >= 0x80) code = '?';
  while (more-- > 0 && (*from & 0xc0) == 0x80) code = code << 6 | (*from++ & 63);
  *text = (const char *)from;
  return code;
}

static const unsigned char *letter_of(const face *f, unsigned code) {
  int low = 0, high = f->count - 1;
  while (low <= high) {
    int middle = (low + high) / 2;
    const unsigned char *one = f->letters + middle * 10;
    unsigned found = (unsigned)two(one);
    if (found == code) return one;
    if (found < code) low = middle + 1;
    else high = middle - 1;
  }
  return code == '?' ? f->letters : letter_of(f, '?');
}

static int some_wide(words_size size, const char *text, const char *end) {
  int wide = 0;
  words_ready();
  while (*text != 0 && (end == NULL || text < end)) wide += letter_of(&faces[size], next_letter(&text))[7];
  return wide;
}

int words_wide(words_size size, const char *text) {
  return some_wide(size, text, NULL);
}

int words_tall(words_size size) {
  words_ready();
  return faces[size].tall;
}

static int draw(canvas *c, const face *f, int x, int y, colour with, const char *text, const char *end) {
  while (*text != 0 && (end == NULL || text < end)) {
    const unsigned char *one = letter_of(f, next_letter(&text));
    const unsigned char *dots = f->dots + (two(one + 2));
    int wide = one[4], tall = one[5];
    int left = x + (signed char)one[6], top = y + one[8];
    for (int row = 0; row < tall; row++)
      for (int i = 0; i < wide; i++) {
        int spot = row * wide + i;
        int strength = (dots[spot / 2] >> (spot % 2 ? 4 : 0) & 15) * 17;
        paint_dot(c, left + i, top + row, with, strength);
      }
    x += one[7];
  }
  return x;
}

void paint_words(canvas *c, words_size size, int x, int y, int most, words_side side, colour with, const char *text) {
  int wide = words_wide(size, text);
  const char *end = NULL;
  int cut = wide > most;
  if (cut) {
    int room = most - words_wide(size, DOTS);
    const char *at = text;
    wide = 0;
    for (;;) {
      const char *after = at;
      int more = letter_of(&faces[size], next_letter(&after))[7];
      if (wide + more > room) break;
      wide += more;
      at = after;
    }
    end = at;
    wide += words_wide(size, DOTS);
  }
  if (side == to_middle) x -= wide / 2;
  if (side == to_right) x -= wide;
  if (!cut) draw(c, &faces[size], x, y, with, text, NULL);
  else draw(c, &faces[size], draw(c, &faces[size], x, y, with, text, end), y, with, DOTS, NULL);
}

int paint_lines(canvas *c, words_size size, int x, int y, int wide, words_side side, colour with, const char *text) {
  int tall = words_tall(size) + 2;
  while (*text != 0) {
    const char *end = text, *at = text;
    for (;;) {
      const char *stop = at;
      while (*stop != 0 && *stop != ' ') stop++;
      if (some_wide(size, text, stop) > wide && end != text) break;
      end = stop;
      if (*stop == 0) break;
      at = stop + 1;
    }
    int across = some_wide(size, text, end);
    draw(c, &faces[size], side == to_middle ? x - across / 2 : side == to_right ? x - across : x, y, with, text, end);
    y += tall;
    text = *end == ' ' ? end + 1 : end;
  }
  return y;
}
