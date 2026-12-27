#pragma once

typedef struct {
  char kind;
  int from, to, next, count;
} json_bit;

typedef struct {
  const char *text;
  int size, at, used, most;
  json_bit *bits;
} json;

int json_read(json *j, const char *text, int size, json_bit *bits, int most);
int json_only(const json *j, int object, const char *names);
int json_get(const json *j, int object, const char *name);
int json_kind(const json *j, int at);
int json_yes(const json *j, int at, int *out);
int json_number(const json *j, int at, double low, double high, double *out);
int json_whole(const json *j, int at, double low, double high, double *out);
int json_words(const json *j, int at, char *out, int most);
int json_same(const json *j, int at, const char *words);
int json_first(const json *j, int list);
int json_after(const json *j, int at);
