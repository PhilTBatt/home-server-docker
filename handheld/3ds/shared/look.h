#pragma once

#include "shared.h"

#define EYES_MOST 8
#define LOOK_BITS 1400
#define LOOK_BYTES 24576

typedef struct {
  int known;
  float x, y, turn;
} place;

typedef struct {
  double i;
  float a, mm;
  int heard, age_ms;
  place at;
} echo;

typedef struct {
  char id[17];
  char name[40];
  int live, age_ms;
} eye;

typedef struct {
  double n;
  int on, pretend, menu;
  int robot, robot_there;
  char robot_name[40];
  int driver, driver_go;
  char driver_id[40], driver_name[40];
  int stopped, top;
  char view[17];
  eye eyes[EYES_MOST];
  int eye_count;
  place at;
  echo echoes[ECHOES_MOST];
  int echo_count;
} look;

typedef struct {
  int on, yours, top, menu, stopped;
} answer;

int look_read(look *out, const char *text, int size);
int answer_read(answer *out, const char *text, int size);
int look_eye(const look *from, const char *id);
