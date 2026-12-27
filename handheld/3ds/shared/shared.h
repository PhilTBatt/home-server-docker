#pragma once

#define STICKS_EVERY_MS 50
#define STICKS_REST_MS 500
#define STICKS_LEAST_MS 30
#define HAND_OVER_MS 500
#define LOOK_EVERY_MS 100
#define LOOK_WAIT_MS 10000
#define PICTURE_WAIT_MS 2000
#define PICTURE_OLD_MS 1500
#define PICTURE_FORGET_MS 5000
#define PICTURE_BYTES (200 * 1024)
#define ECHOES_MOST 60
#define TOP_LEAST 20
#define TOP_MOST 100

enum { button_swap = 1, button_menu = 2, button_slower = 4, button_faster = 8, button_leave = 16 };

typedef enum { stop_none, stop_off, stop_no_robot, stop_quiet, stop_near, stop_tipped, stop_low, stop_menu, stop_let_go, stop_count } stop;

extern const char *const stop_names[stop_count];
extern const char *const stop_words[stop_count];

float tidy(float value);
float bend(float value, float dead, float full, float curve);
float calm(int age_ms);
int sight(int age_ms, int watching);
int stop_named(const char *name);
