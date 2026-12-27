#include "json.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

#define DEEPEST 8

static void space(json *j) {
  while (j->at < j->size && strchr(" \t\r\n", j->text[j->at]) != NULL && j->text[j->at] != 0) j->at++;
}

static int digit(const json *j) {
  return j->at < j->size && j->text[j->at] >= '0' && j->text[j->at] <= '9';
}

static int here(const json *j, char letter) {
  return j->at < j->size && j->text[j->at] == letter;
}

static int digits(json *j) {
  if (!digit(j)) return 0;
  while (digit(j)) j->at++;
  return 1;
}

static int hex(char letter) {
  if (letter >= '0' && letter <= '9') return letter - '0';
  if (letter >= 'a' && letter <= 'f') return letter - 'a' + 10;
  if (letter >= 'A' && letter <= 'F') return letter - 'A' + 10;
  return -1;
}

static int string(json *j) {
  j->at++;
  while (j->at < j->size && j->text[j->at] != '"') {
    unsigned char letter = (unsigned char)j->text[j->at];
    if (letter < 32) return 0;
    if (letter == '\\') {
      j->at++;
      if (j->at >= j->size) return 0;
      if (j->text[j->at] == 'u') {
        if (j->at + 4 >= j->size) return 0;
        for (int i = 1; i <= 4; i++)
          if (hex(j->text[j->at + i]) < 0) return 0;
        j->at += 4;
      } else if (j->text[j->at] == 0 || strchr("\"\\/bfnrt", j->text[j->at]) == NULL) return 0;
    }
    j->at++;
  }
  if (!here(j, '"')) return 0;
  j->at++;
  return 1;
}

static int number(json *j) {
  if (here(j, '-')) j->at++;
  if (here(j, '0')) j->at++;
  else if (!digits(j)) return 0;
  if (here(j, '.')) {
    j->at++;
    if (!digits(j)) return 0;
  }
  if (here(j, 'e') || here(j, 'E')) {
    j->at++;
    if (here(j, '-') || here(j, '+')) j->at++;
    if (!digits(j)) return 0;
  }
  return 1;
}

static int word(json *j, const char *words) {
  int size = (int)strlen(words);
  if (j->size - j->at < size || memcmp(j->text + j->at, words, (size_t)size) != 0) return 0;
  j->at += size;
  return 1;
}

static int value(json *j, int deep) {
  space(j);
  if (j->at >= j->size || j->used >= j->most || deep > DEEPEST) return 0;
  int me = j->used++;
  char kind = j->text[j->at];
  json_bit *bit = &j->bits[me];
  *bit = (json_bit){ .kind = kind, .from = j->at, .count = 0 };
  int good = 1;
  if (kind == '{' || kind == '[') {
    char end = kind == '{' ? '}' : ']';
    j->at++;
    space(j);
    if (here(j, end)) j->at++;
    else
      for (;;) {
        if (kind == '{') {
          space(j);
          if (!here(j, '"') || !value(j, deep + 1)) return 0;
          space(j);
          if (!here(j, ':')) return 0;
          j->at++;
        }
        if (!value(j, deep + 1)) return 0;
        bit->count++;
        space(j);
        if (here(j, end)) {
          j->at++;
          break;
        }
        if (!here(j, ',')) return 0;
        j->at++;
      }
  } else if (kind == '"') good = string(j);
  else if (kind == 't') good = word(j, "true");
  else if (kind == 'f') good = word(j, "false");
  else if (kind == 'n') good = word(j, "null");
  else {
    bit->kind = '0';
    good = number(j);
  }
  bit->to = j->at;
  bit->next = j->used;
  return good;
}

int json_read(json *j, const char *text, int size, json_bit *bits, int most) {
  *j = (json){ .text = text, .size = size, .bits = bits, .most = most };
  if (!value(j, 0)) return 0;
  space(j);
  return j->at == j->size;
}

int json_kind(const json *j, int at) {
  return at < 0 ? 0 : j->bits[at].kind;
}

int json_first(const json *j, int list) {
  return j->bits[list].count == 0 ? -1 : list + 1;
}

int json_after(const json *j, int at) {
  return j->bits[at].next;
}

static int named(const json *j, int key, const char *name, int size) {
  const json_bit *bit = &j->bits[key];
  return bit->to - bit->from - 2 == size && memcmp(j->text + bit->from + 1, name, (size_t)size) == 0;
}

static int find(const json *j, int object, const char *name, int size) {
  if (json_kind(j, object) != '{') return -1;
  int at = object + 1;
  for (int i = 0; i < j->bits[object].count; i++) {
    if (named(j, at, name, size)) return at + 1;
    at = j->bits[at + 1].next;
  }
  return -1;
}

int json_get(const json *j, int object, const char *name) {
  return find(j, object, name, (int)strlen(name));
}

int json_only(const json *j, int object, const char *names) {
  if (json_kind(j, object) != '{') return 0;
  int count = 0;
  while (*names != 0) {
    int size = (int)strcspn(names, ",");
    if (find(j, object, names, size) < 0) return 0;
    count++;
    names += size;
    if (*names == ',') names++;
  }
  return count == j->bits[object].count;
}

int json_yes(const json *j, int at, int *out) {
  int kind = json_kind(j, at);
  if (kind != 't' && kind != 'f') return 0;
  *out = kind == 't';
  return 1;
}

int json_number(const json *j, int at, double low, double high, double *out) {
  char text[40];
  if (json_kind(j, at) != '0') return 0;
  int size = j->bits[at].to - j->bits[at].from;
  if (size >= (int)sizeof text) return 0;
  memcpy(text, j->text + j->bits[at].from, (size_t)size);
  text[size] = 0;
  double found = strtod(text, NULL);
  if (!isfinite(found) || found < low || found > high) return 0;
  *out = found;
  return 1;
}

int json_whole(const json *j, int at, double low, double high, double *out) {
  return json_number(j, at, low, high, out) && floor(*out) == *out;
}

int json_same(const json *j, int at, const char *words) {
  return json_kind(j, at) == '"' && named(j, at, words, (int)strlen(words));
}

static int put(char *out, int most, int used, unsigned code) {
  if (code < 32) code = ' ';
  int size = code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
  if (used + size >= most) return 0;
  if (size == 1) out[used] = (char)code;
  else if (size == 2) {
    out[used] = (char)(0xc0 | code >> 6);
    out[used + 1] = (char)(0x80 | (code & 63));
  } else {
    out[used] = (char)(0xe0 | code >> 12);
    out[used + 1] = (char)(0x80 | (code >> 6 & 63));
    out[used + 2] = (char)(0x80 | (code & 63));
  }
  return size;
}

int json_words(const json *j, int at, char *out, int most) {
  if (json_kind(j, at) != '"') return 0;
  int used = 0;
  const char *from = j->text + j->bits[at].from + 1;
  const char *to = j->text + j->bits[at].to - 1;
  while (from < to) {
    int size;
    if (*from != '\\') {
      int whole = 1;
      unsigned char first = (unsigned char)*from;
      if (first >= 0xf0) whole = 4;
      else if (first >= 0xe0) whole = 3;
      else if (first >= 0xc0) whole = 2;
      if (from + whole > to) whole = (int)(to - from);
      if (used + whole >= most) break;
      memcpy(out + used, from, (size_t)whole);
      from += whole;
      size = whole;
    } else if (from[1] == 'u') {
      unsigned code = (unsigned)(hex(from[2]) << 12 | hex(from[3]) << 8 | hex(from[4]) << 4 | hex(from[5]));
      if (code >= 0xd800 && code <= 0xdfff) code = '?';
      size = put(out, most, used, code);
      if (size == 0) break;
      from += 6;
    } else {
      const char *known = "bfnrt";
      size = put(out, most, used, strchr(known, from[1]) != NULL ? ' ' : (unsigned char)from[1]);
      if (size == 0) break;
      from += 2;
    }
    used += size;
  }
  out[used] = 0;
  return 1;
}
