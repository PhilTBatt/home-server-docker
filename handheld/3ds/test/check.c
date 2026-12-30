#include "here.h"
#include "../shared/json.h"
#include "../shared/settings.h"

#include <assert.h>
#include <jpeglib.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static json_bit bits[6000];

static char *whole(const char *path, int *size) {
  FILE *file = fopen(path, "rb");
  assert(file != NULL);
  fseek(file, 0, SEEK_END);
  *size = (int)ftell(file);
  rewind(file);
  char *text = malloc((size_t)*size + 1);
  assert(fread(text, 1, (size_t)*size, file) == (size_t)*size);
  text[*size] = 0;
  fclose(file);
  return text;
}

static int reads(const char *text) {
  json j;
  return json_read(&j, text, (int)strlen(text), bits, 6000);
}

static void check_json(void) {
  const char *good[] = { "{}", "[]", " [1, -0.5, 1e3, \"a\\u00e9\\n\", true, false, null] ", "{\"a\":{\"b\":[{}]}}" };
  const char *bad[] = { "", "{", "[1,]", "{\"a\"}", "{\"a\":}", "{a:1}", "01", "1.", "-", "\"a", "\"\\x\"", "\"\\u12\"", "[1] 2", "tru", "[[[[[[[[[[1]]]]]]]]]]", "\"a\nb\"", "{\"a\":1,}" };
  for (size_t i = 0; i < sizeof good / sizeof *good; i++) assert(reads(good[i]));
  for (size_t i = 0; i < sizeof bad / sizeof *bad; i++) assert(!reads(bad[i]));
  json j;
  char words[16];
  const char *text = "{\"n\":\"caf\\u00e9 \\ud83d\\ude00\",\"long\":\"abcdefghijklmnopqrstuvwxyz\",\"n2\":7}";
  assert(json_read(&j, text, (int)strlen(text), bits, 6000));
  assert(json_only(&j, 0, "n,long,n2") && !json_only(&j, 0, "n,long") && !json_only(&j, 0, "n,long,n2,more"));
  assert(json_words(&j, json_get(&j, 0, "n"), words, sizeof words) && strcmp(words, "caf\xc3\xa9 ??") == 0);
  assert(json_words(&j, json_get(&j, 0, "long"), words, sizeof words) && strcmp(words, "abcdefghijklmno") == 0);
  assert(json_get(&j, 0, "gone") == -1 && !json_words(&j, -1, words, sizeof words));
}

static void check_bend(const char *examples) {
  int size, count = 0;
  char *text = whole(examples, &size);
  json j;
  assert(json_read(&j, text, size, bits, 6000));
  int list = json_get(&j, 0, "bend");
  int at = json_first(&j, list);
  for (int i = 0; i < j.bits[list].count; i++, at = json_after(&j, at), count++) {
    double value, dead, full, curve, want;
    assert(json_number(&j, json_get(&j, at, "value"), -1e3, 1e3, &value) && json_number(&j, json_get(&j, at, "dead"), 0, 1e3, &dead));
    assert(json_number(&j, json_get(&j, at, "full"), 0, 1e3, &full) && json_number(&j, json_get(&j, at, "curve"), 0, 1, &curve) && json_number(&j, json_get(&j, at, "want"), -1, 1, &want));
    assert(fabs(bend((float)value, (float)dead, (float)full, (float)curve) - want) < 0.0006);
  }
  assert(count >= 10);
  free(text);
  assert(calm(-1) == 1 && calm(250) == 1 && fabsf(calm(525) - 0.7f) < 0.001f && fabsf(calm(5000) - 0.4f) < 0.001f);
  assert(tidy(NAN) == 0 && tidy(4) == 1 && tidy(-4) == -1);
}

static hand held(int64_t at, int go, int across, int up, int turn, int buttons, float lean) {
  return (hand){ .go = go, .across = across, .up = up, .turn = turn, .held = buttons, .lean = lean, .at = at };
}

static push now_push(sticks *s, hand h, int age, int menu) {
  return sticks_push(s, &h, h.at, age, menu);
}

static void check_sticks(void) {
  sticks s;
  char text[256];
  sticks_make(&s, 0x9f3a1c2e);
  push p = now_push(&s, held(1000, 1, 0, 150, 0, 0, 0), -1, 0);
  assert(!p.go);
  p = now_push(&s, held(1020, 0, 0, 150, 0, 0, 0), -1, 0);
  assert(!p.go && p.drive == 1);
  p = now_push(&s, held(1040, 1, 0, 150, 0, 0, 0), -1, 0);
  assert(p.go && p.drive == 1 && p.slide == 0);
  assert(sticks_write(&s, &p, text, sizeof text) > 0);
  assert(strcmp(text, "{\"v\":1,\"boot\":\"9f3a1c2e\",\"n\":1,\"kind\":\"handheld\",\"go\":true,\"drive\":1.000,\"slide\":0.000,\"spin\":0.000,\"buttons\":0}") == 0);
  p = now_push(&s, held(1060, 1, -100, 0, -1, 0, 0), -1, 0);
  assert(p.slide < -0.3f && p.drive == 0 && p.spin == -1);
  sticks_write(&s, &p, text, sizeof text);
  assert(strstr(text, "\"n\":2,") != NULL && strstr(text, "\"slide\":-0.") != NULL && strstr(text, "\"spin\":-1.000") != NULL);
  p = now_push(&s, held(1080, 1, 10, 10, 0, 0, 0), -1, 0);
  assert(p.drive == 0 && p.slide == 0);
  p = now_push(&s, held(1100, 1, 0, 150, 1, 0, 0), 2000, 0);
  assert(fabsf(p.drive - 0.4f) < 0.001f && fabsf(p.spin - 0.4f) < 0.001f);
  p = now_push(&s, held(1120, 1, 0, 150, 1, 0, 0), -1, 1);
  assert(p.spin == 0 && p.drive == 1);
  hand old = held(1120, 1, 0, 150, 0, 0, 0);
  p = sticks_push(&s, &old, 1120 + HAND_OLD_MS + 1, -1, 0);
  assert(!p.go && p.drive == 0);
  p = now_push(&s, held(1500, 1, 0, 150, 0, 0, 0), -1, 0);
  assert(!p.go);
  now_push(&s, held(1520, 0, 0, 0, 0, 0, 0), -1, 0);
  assert(now_push(&s, held(1540, 1, 0, 0, 0, 0, 0), -1, 0).go);
  sticks_let_go(&s);
  assert(!now_push(&s, held(1560, 1, 0, 0, 0, 0, 0), -1, 0).go);
}

static int sent_buttons(sticks *s, int64_t at, int down) {
  char text[256];
  push p = now_push(s, held(at, 0, 0, 0, 0, down, 0), -1, 0);
  sticks_write(s, &p, text, sizeof text);
  return p.buttons;
}

static void check_buttons(void) {
  sticks s;
  sticks_make(&s, 1);
  sticks_press(&s, button_faster);
  sticks_press(&s, button_faster);
  int seen[6];
  for (int i = 0; i < 6; i++) seen[i] = sent_buttons(&s, 100 + i * 20, 0);
  int want[6] = { 8, 0, 8, 0, 0, 0 };
  assert(memcmp(seen, want, sizeof want) == 0);
  sticks_press(&s, button_menu);
  assert(sent_buttons(&s, 300, button_menu) == 2 && sent_buttons(&s, 320, button_menu) == 2 && sent_buttons(&s, 340, 0) == 0);
  assert(sent_buttons(&s, 360, button_menu) == 0);
  sticks_press(&s, button_swap);
  sticks_press(&s, button_leave);
  now_push(&s, held(380, 0, 0, 0, 0, 0, 0), -1, 0);
  assert(sent_buttons(&s, 400, 0) == 17);
}

static void check_tilt(void) {
  sticks s;
  sticks_make(&s, 1);
  s.tilt = 1;
  push p = { 0 };
  int64_t at = 100;
  for (int i = 0; i < 60; i++) p = now_push(&s, held(at += 16, 0, 0, 0, 0, 0, 20), -1, 0);
  assert(p.spin == 0);
  p = now_push(&s, held(at += 16, 1, 0, 0, 0, 0, 20), -1, 0);
  assert(p.go && p.spin == 0);
  for (int i = 0; i < 60; i++) p = now_push(&s, held(at += 16, 1, 0, 0, 0, 0, 55), -1, 0);
  assert(p.spin > 0.95f);
  for (int i = 0; i < 60; i++) p = now_push(&s, held(at += 16, 1, 0, 0, 0, 0, 0), -1, 0);
  assert(p.spin < -0.3f && p.spin > -0.4f);
  p = now_push(&s, held(at += 16, 1, 0, 0, 0, 0, 90), -1, 0);
  assert(p.spin < 0.1f);
}

static const char *plain_look = "{\"v\":1,\"n\":4183,\"on\":true,\"want\":\"real\",\"robot\":{\"id\":\"robot-1\",\"name\":\"Robot\",\"pretend\":false,\"there\":true,\"ageMs\":40,\"backMs\":35},\"driver\":{\"id\":\"nunchuk-1\",\"name\":\"Nunchuk\",\"kind\":\"nunchuk\",\"go\":true,\"drive\":0.62,\"slide\":-0.2,\"spin\":0},\"stopped\":null,\"setup\":{\"wheels\":\"two\",\"top\":60,\"trim\":[0,0,0],\"flip\":[false,false,false]},\"menu\":false,\"view\":\"robot\",\"cameras\":[{\"id\":\"robot\",\"name\":\"Robot\",\"kind\":\"phone\",\"live\":true,\"ageMs\":70}],\"wheels\":[0.4,0.4],\"at\":{\"x\":120,\"y\":-40,\"turn\":85},\"battery\":null,\"echoes\":[{\"i\":51,\"a\":-30,\"mm\":412,\"at\":{\"x\":120,\"y\":-40,\"turn\":85},\"ageMs\":120},{\"i\":52,\"a\":0,\"mm\":null,\"at\":null,\"ageMs\":20}]}";

static void check_look(void) {
  look l;
  answer a;
  int size = (int)strlen(plain_look);
  assert(look_read(&l, plain_look, size));
  assert(l.n == 4183 && l.on && l.robot_there && strcmp(l.driver_id, "nunchuk-1") == 0 && l.top == 60 && l.stopped == stop_none);
  assert(l.eye_count == 1 && strcmp(l.view, "robot") == 0 && l.echo_count == 2 && l.echoes[0].heard && !l.echoes[1].heard);
  const char *swaps[][2] = { { "\"v\":1", "\"v\":2" }, { "\"on\":true", "\"on\":1" }, { "\"menu\":false", "\"extra\":1,\"menu\":false" }, { "\"stopped\":null", "\"stopped\":\"tired\"" }, { "\"top\":60", "\"top\":600" }, { "\"id\":\"robot\"", "\"id\":\"../../x\"" }, { "\"view\":\"robot\"", "\"view\":\"a/b\"" }, { "\"mm\":412", "\"mm\":\"far\"" }, { "\"want\":\"real\"", "\"want\":\"both\"" }, { "\"n\":4183", "\"n\":4183.5" } };
  for (size_t i = 0; i < sizeof swaps / sizeof *swaps; i++) {
    char text[2000];
    const char *at = strstr(plain_look, swaps[i][0]);
    assert(at != NULL);
    snprintf(text, sizeof text, "%.*s%s%s", (int)(at - plain_look), plain_look, swaps[i][1], at + strlen(swaps[i][0]));
    assert(!look_read(&l, text, (int)strlen(text)));
  }
  for (int i = 0; i < size; i++) assert(!look_read(&l, plain_look, i));
  srand(7);
  for (int i = 0; i < 20000; i++) {
    char text[2000];
    memcpy(text, plain_look, (size_t)size);
    for (int k = 0; k < 3; k++) text[rand() % size] = (char)(rand() % 256);
    look_read(&l, text, size);
    answer_read(&a, text, size);
  }
  const char *said = "{\"v\":1,\"on\":true,\"yours\":true,\"top\":80,\"wheels\":\"two\",\"menu\":false,\"view\":null,\"stopped\":\"near\",\"near\":120}";
  assert(answer_read(&a, said, (int)strlen(said)) && a.on && a.yours && a.top == 80 && a.stopped == stop_near);
  assert(!answer_read(&a, plain_look, size));
}

static int says_up_top(const scene *s, colour with, const char *words) {
  static uint32_t dots[2][TOP_WIDE * SCREEN_TALL];
  canvas drawn = canvas_of(dots[0], TOP_WIDE, SCREEN_TALL, TOP_WIDE), want = canvas_of(dots[1], TOP_WIDE, SCREEN_TALL, TOP_WIDE);
  scene nobody = *s;
  nobody.look.driver = nobody.yours = 0;
  screens_top(&drawn, s, 0);
  screens_top(&want, &nobody, 0);
  paint_box(&want, 0, 0, 260, 34, 0, COLOUR(8, 12, 19), 255);
  int wide = words_wide(small_words, words) + 16;
  paint_box(&want, 6, 6, wide, 22, 6, COLOUR(8, 12, 19), 200);
  paint_words(&want, small_words, 14, 10, wide - 16, to_left, with, words);
  return memcmp(dots[0], dots[1], TOP_WIDE * 34 * sizeof dots[0][0]) == 0;
}

static void check_jarvis(void) {
  static scene s;
  char text[2000];
  const char *was = "{\"id\":\"nunchuk-1\",\"name\":\"Nunchuk\",\"kind\":\"nunchuk\"", *at = strstr(plain_look, was);
  assert(at != NULL);
  snprintf(text, sizeof text, "%.*s{\"id\":\"jarvis\",\"name\":\"Jarvis\",\"kind\":\"controller\"%s", (int)(at - plain_look), plain_look, at + strlen(was));
  memset(&s, 0, sizeof s);
  assert(look_read(&s.look, text, (int)strlen(text)));
  assert(s.look.driver && s.look.driver_go && strcmp(s.look.driver_id, "jarvis") == 0 && strcmp(s.look.driver_name, "Jarvis") == 0);
  assert(says_up_top(&s, COLOUR(228, 236, 245), "Jarvis is driving") && !says_up_top(&s, COLOUR(228, 236, 245), "Nunchuk is driving"));
  s.yours = s.go = 1;
  assert(says_up_top(&s, COLOUR(94, 227, 176), "You're driving"));
}

static look one_echo(double i, float x, float y, float turn, float a, float mm) {
  look l = { .on = 1, .robot = 1, .robot_there = 1, .at = { 1, x, y, turn }, .echo_count = 1 };
  l.echoes[0] = (echo){ .i = i, .a = a, .mm = mm, .heard = 1, .at = l.at };
  return l;
}

static void check_map(void) {
  static map m;
  look l = one_echo(1, 0, 0, 90, 0, 1000);
  map_clear(&m);
  map_take(&m, &l, 1000);
  assert(m.count == 1 && fabsf(m.walls[0].x - 1000) < 1 && fabsf(m.walls[0].y) < 1);
  map_take(&m, &l, 1100);
  assert(m.count == 1);
  l = one_echo(2, 100, 0, 90, 0, 900);
  map_take(&m, &l, 1200);
  assert(m.count == 1 && m.walls[0].at == 1200);
  l = one_echo(3, 100, 0, 90, -90, 500);
  map_take(&m, &l, 1300);
  assert(m.count == 2 && fabsf(m.walls[1].y - 500) < 1);
  l.echo_count = 0;
  map_take(&m, &l, 1300 + MAP_KEPT_MS + 1);
  assert(m.count == 0);
  l = one_echo(4, 100, 0, 90, 0, 900);
  map_take(&m, &l, 200000);
  l = one_echo(5, 2000, 2000, 0, 0, 900);
  map_take(&m, &l, 200100);
  assert(m.count == 1);
  l = one_echo(1, 2000, 2000, 0, 45, 700);
  map_take(&m, &l, 200200);
  assert(m.count == 1 && m.last == 1);
  for (int i = 2; i < 700; i++) {
    l = one_echo(i, 2000 + (float)(i % 40) * 150, 2000, 0, (float)(i % 7) * 15 - 45, 300 + (float)(i * 37 % 3000));
    l.at.x = 2000;
    map_take(&m, &l, 200200 + i);
  }
  assert(m.count == MAP_MOST);
  l.on = 0;
  map_take(&m, &l, 300000);
  assert(m.count == 0);
}

static unsigned char *jpeg_of(int wide, int tall, int progressive, unsigned long *size) {
  struct jpeg_compress_struct jpeg;
  struct jpeg_error_mgr errors;
  unsigned char *out = NULL, row[2000 * 3];
  jpeg.err = jpeg_std_error(&errors);
  jpeg_create_compress(&jpeg);
  jpeg_mem_dest(&jpeg, &out, size);
  jpeg.image_width = (unsigned)wide;
  jpeg.image_height = (unsigned)tall;
  jpeg.input_components = 3;
  jpeg.in_color_space = JCS_RGB;
  jpeg_set_defaults(&jpeg);
  if (progressive) jpeg_simple_progression(&jpeg);
  jpeg_start_compress(&jpeg, TRUE);
  while (jpeg.next_scanline < jpeg.image_height) {
    for (int x = 0; x < wide; x++) {
      row[x * 3] = x < wide / 2 ? 250 : 5;
      row[x * 3 + 1] = (int)jpeg.next_scanline < tall / 2 ? 250 : 5;
      row[x * 3 + 2] = 5;
    }
    JSAMPROW rows = row;
    jpeg_write_scanlines(&jpeg, &rows, 1);
  }
  jpeg_finish_compress(&jpeg);
  jpeg_destroy_compress(&jpeg);
  return out;
}

static void check_picture(void) {
  picture p = { .dots = calloc(1, PICTURE_SIZE) };
  int sizes[][3] = { { 640, 480, 4 }, { 640, 480, 2 }, { 480, 640, 5 }, { 320, 240, 5 }, { 1600, 1200, 5 }, { 17, 9, 3 } };
  for (size_t i = 0; i < sizeof sizes / sizeof *sizes; i++) {
    unsigned long size = 0;
    unsigned char *data = jpeg_of(sizes[i][0], sizes[i][1], 0, &size);
    assert(picture_read(&p, data, (int)size, sizes[i][2]));
    assert(p.wide > 0 && p.wide <= PICTURE_SPAN && p.tall > 0 && p.tall <= PICTURE_TALL);
    if (i < 2) {
      unsigned dot = p.dots[2 * PICTURE_SPAN + 2], other = p.dots[2 * PICTURE_SPAN + p.wide - 3], low = p.dots[(p.tall - 3) * PICTURE_SPAN + 2];
      assert(dot >> 11 > 28 && (dot >> 5 & 63) > 56 && other >> 11 < 3 && (low >> 5 & 63) < 6);
      assert(!picture_read(&p, data, (int)size / 2, 4));
    }
    srand((unsigned)i);
    for (int k = 0; k < 60; k++) {
      unsigned char *hurt = malloc(size);
      memcpy(hurt, data, size);
      for (int n = 0; n < 6; n++) hurt[2 + rand() % (int)(size - 2)] = (unsigned char)rand();
      picture_read(&p, hurt, (int)size, 4);
      free(hurt);
    }
    free(data);
  }
  unsigned long size = 0;
  unsigned char *data = jpeg_of(1604, 20, 0, &size);
  assert(!picture_read(&p, data, (int)size, 4));
  free(data);
  size = 0;
  data = jpeg_of(64, 48, 1, &size);
  assert(!picture_read(&p, data, (int)size, 4));
  free(data);
  assert(!picture_read(&p, (const unsigned char *)"hello there", 11, 4));
  free(p.dots);
  fitted f = picture_fit(320, 240, 400, 240);
  assert(f.x == 0 && f.y == 0 && f.across == 400 && f.down == 240 && f.left == 0 && fabsf(f.top - 24) < 0.01f && fabsf(f.tall - 192) < 0.01f);
  f = picture_fit(240, 320, 400, 240);
  assert(f.down == 240 && fabsf(f.across - 180) < 0.01f && fabsf(f.x - 110) < 0.01f && f.wide == 240 && f.tall == 320);
  int streak = 0, eighths = 5;
  for (int i = 0; i < 6; i++) eighths = picture_step(eighths, 90, 50, 5, &streak);
  assert(eighths == 4);
  for (int i = 0; i < 100; i++) eighths = picture_step(eighths, 90, 50, 5, &streak);
  assert(eighths == EIGHTHS_LEAST);
  for (int i = 0; i < 40; i++) eighths = picture_step(eighths, 10, 50, 5, &streak);
  assert(eighths == EIGHTHS_LEAST + 1);
  for (int i = 0; i < 100; i++) eighths = picture_step(eighths, 40, 50, 5, &streak);
  assert(eighths == EIGHTHS_LEAST + 1);
}

static void check_key(const char *folder, const char *root) {
  key_file key;
  char text[4000];
  const char *shape = "{\"v\":1,\"id\":\"handheld-1\",\"hub\":\"%s\",\"addresses\":[\"%s\"],\"port\":443,\"relayPort\":%s,\"token\":\"%s\",\"root\":\"%s\"}";
  struct { const char *hub, *address, *relay, *token, *root; int good; } tries[] = {
    { "hub.home", "192.168.50.2", "8443", "made-up_token", root, 1 },
    { "hub.home", "192.168.50", "8443", "made-up_token", root, 0 },
    { "hub.home", "192.168.50.256", "8443", "made-up_token", root, 0 },
    { "hub.home", "192.168.50.2 ", "8443", "made-up_token", root, 0 },
    { "hub.home\\r\\nX: y", "192.168.50.2", "8443", "made-up_token", root, 0 },
    { "hub.home", "192.168.50.2", "0", "made-up_token", root, 0 },
    { "hub.home", "192.168.50.2", "\\\"x", "made-up_token", root, 0 },
    { "hub.home", "192.168.50.2", "8443", "a\\r\\nb", root, 0 },
    { "hub.home", "192.168.50.2", "8443", "", root, 0 },
    { "hub.home", "192.168.50.2", "8443", "made-up_token", "bm90IGEgY2VydA==", 0 },
    { "hub.home", "192.168.50.2", "8443", "made-up_token", "%%%", 0 },
  };
  for (size_t i = 0; i < sizeof tries / sizeof *tries; i++) {
    snprintf(text, sizeof text, shape, tries[i].hub, tries[i].address, tries[i].relay, tries[i].token, tries[i].root);
    assert(key_read(&key, text, (int)strlen(text)) == tries[i].good);
  }
  char path[300];
  assert(key_load(&key, folder) == key_missing);
  snprintf(path, sizeof path, "%s/" KEY_NAME, folder);
  FILE *file = fopen(path, "wb");
  fputs("\xef\xbb\xbf", file);
  fprintf(file, shape, "hub.home", "192.168.50.2", "8443", "made-up_token", root);
  fclose(file);
  assert(key_load(&key, folder) == key_good && key.address_count == 1 && key.port == 443 && key.relay_port == 8443);
  file = fopen(path, "wb");
  for (int i = 0; i < 9000; i++) fputc(' ', file);
  fclose(file);
  assert(key_load(&key, folder) == key_bad);
  assert(settings_tilt(folder) == 0);
  settings_save(folder, 1);
  assert(settings_tilt(folder) == 1);
  settings_save(folder, 0);
  assert(settings_tilt(folder) == 0);
}

static void check_keys_fit(void) {
  static scene s;
  keys all;
  int names[] = { 0, 1, 2, 3, EYES_MOST };
  for (int mode = 0; mode < 4; mode++)
    for (size_t e = 0; e < 5; e++) {
      memset(&s, 0, sizeof s);
      s.trouble = mode == 1 ? trouble_no_file : trouble_none;
      s.look.on = mode != 2;
      s.look.menu = mode == 3;
      s.look.top = 60;
      s.look.eye_count = names[e];
      for (int i = 0; i < names[e]; i++) {
        snprintf(s.look.eyes[i].id, sizeof s.look.eyes[i].id, "eye-%d", i);
        snprintf(s.look.eyes[i].name, sizeof s.look.eyes[i].name, "A camera with a long name %d", i);
      }
      snprintf(s.look.view, sizeof s.look.view, "%s", names[e] > 0 ? "eye-0" : "");
      screens_keys(&s, &all);
      int stops = 0;
      for (int i = 0; i < all.count; i++) {
        const key *a = &all.keys[i];
        assert(a->x >= 3 && a->y >= 3 && a->x + a->wide <= BOTTOM_WIDE - 3 && a->y + a->tall <= SCREEN_TALL - 3 && a->wide >= 44 && a->tall >= 44);
        assert(screens_touch(&all, a->x + 1, a->y + 1) == i);
        stops += a->does == do_stop_now;
        for (int k = 0; k < i; k++) {
          const key *b = &all.keys[k];
          assert(a->x >= b->x + b->wide || b->x >= a->x + a->wide || a->y >= b->y + b->tall || b->y >= a->y + a->tall);
        }
      }
      assert(stops == (mode == 0 || mode == 3));
      pointer p = { 0 };
      int reached[KEYS_MOST] = { 0 };
      for (int i = 0; i < 400; i++) {
        int way = rand() % 4;
        screens_move(&p, &all, &s, way == 0 ? 1 : way == 1 ? -1 : 0, way == 2 ? 1 : way == 3 ? -1 : 0);
        reached[p.at] = 1;
      }
      for (int i = 0; mode != 0 && i < all.count; i++) assert(reached[i]);
    }
}

static void check_words(void) {
  static uint32_t dots[TOP_WIDE * SCREEN_TALL + 2];
  assert(words_ready());
  dots[0] = dots[TOP_WIDE * SCREEN_TALL + 1] = 0x12345678;
  canvas c = canvas_of(dots + 1, TOP_WIDE, SCREEN_TALL, TOP_WIDE);
  canvas_clear(&c, 0, 255);
  for (int size = 0; size < words_sizes; size++) {
    paint_words(&c, size, -30, -8, 900, to_left, COLOUR(255, 255, 255), "Off the edge \xe2\x82\xac \xf0\x9f\x98\x80 \xff");
    paint_words(&c, size, 380, 232, 60, to_left, COLOUR(255, 255, 255), "Off the other edge");
    assert(words_wide(size, "Home Hub") > 20 && words_wide(size, "") == 0);
  }
  paint_line(&c, -50, -50, 900, 900, 5, COLOUR(255, 0, 0), 200);
  paint_box(&c, -5, 230, 500, 50, 8, COLOUR(0, 255, 0), 90);
  paint_disc(&c, 399, 239, 9, COLOUR(0, 0, 255), 255);
  assert(dots[0] == 0x12345678 && dots[TOP_WIDE * SCREEN_TALL + 1] == 0x12345678);
}

static void states(const char *folder, const char *photo_path) {
  static uint32_t top[TOP_WIDE * SCREEN_TALL], bottom[TOP_WIDE * SCREEN_TALL];
  static scene s;
  static picture p;
  canvas t = canvas_of(top, TOP_WIDE, SCREEN_TALL, TOP_WIDE), b = canvas_of(bottom, BOTTOM_WIDE, SCREEN_TALL, TOP_WIDE);
  int size;
  char *photo = whole(photo_path, &size);
  p.dots = calloc(1, PICTURE_SIZE);
  assert(picture_read(&p, (const unsigned char *)photo, size, 4));
  const char *names[] = { "near", "tipped", "low", "quiet", "slow-picture", "three-cameras", "long-names", "starting", "stopping", "couldnt-start", "lockdown-start", "looking", "broken", "a-new-date", "no-pretend" };
  for (size_t i = 0; i < sizeof names / sizeof *names; i++) {
    memset(&s, 0, sizeof s);
    assert(look_read(&s.look, plain_look, (int)strlen(plain_look)));
    s.now = 100000;
    s.look.driver = 0;
    s.picture_age_ms = 90;
    s.yours = s.go = 1;
    map_take(&s.map, &s.look, s.now);
    if (i < 4) s.look.stopped = (int[]){ stop_near, stop_tipped, stop_low, stop_quiet }[i];
    if (i == 4) s.picture_age_ms = 640;
    if (i == 5) {
      s.look.eye_count = 3;
      s.look.eyes[1] = s.look.eyes[2] = s.look.eyes[0];
      strcpy(s.look.eyes[1].id, "room");
    }
    if (i == 6) {
      strcpy(s.look.eyes[0].name, "Window side of the room");
      strcpy(s.look.driver_name, "The controller with the long name");
      strcpy(s.look.robot_name, "A robot whose name goes on and on");
      s.look.driver = s.look.driver_go = 1;
      s.yours = 0;
      s.away = 1;
    }
    if (i == 7 || i == 9 || i == 10) s.look.on = 0;
    s.starting = i == 7;
    s.stopping = i == 8;
    if (i == 9) s.note = note_failed;
    if (i == 10) s.note = note_locked;
    if (i == 14) {
      s.look.pretend = 1;
      s.look.eye_count = s.look.robot_there = 0;
      s.look.stopped = stop_no_robot;
    } else if (i >= 11) s.trouble = (int[]){ trouble_looking, trouble_broken, trouble_bad_clock }[i - 11];
    keys all;
    pointer q = { 0 };
    screens_keys(&s, &all);
    screens_move(&q, &all, &s, 0, 0);
    int seen = i != 7 && i < 9;
    screens_top(&t, &s, seen);
    screens_bottom(&b, &s, &all, &q);
    char path[300];
    snprintf(path, sizeof path, "%s/%02d-%s-top.png", folder, 30 + (int)i, names[i]);
    assert(here_png(path, &t, seen ? &p : NULL));
    snprintf(path, sizeof path, "%s/%02d-%s-bottom.png", folder, 30 + (int)i, names[i]);
    assert(here_png(path, &b, NULL));
  }
  free(photo);
  free(p.dots);
}

static int apart_up_top(const scene *a, const scene *b) {
  static uint32_t dots[2][TOP_WIDE * SCREEN_TALL];
  const scene *both[] = { a, b };
  for (int i = 0; i < 2; i++) {
    canvas c = canvas_of(dots[i], BOTTOM_WIDE, SCREEN_TALL, TOP_WIDE);
    keys all;
    pointer p = { 0 };
    screens_keys(both[i], &all);
    screens_bottom(&c, both[i], &all, &p);
  }
  return memcmp(dots[0], dots[1], TOP_WIDE * 60 * sizeof dots[0][0]) != 0;
}

static void check_old_map(void) {
  static scene there, gone;
  assert(look_read(&there.look, plain_look, (int)strlen(plain_look)));
  there.now = 100000;
  map_take(&there.map, &there.look, there.now);
  gone = there;
  gone.look.robot_there = 0;
  assert(there.map.count > 0 && !apart_up_top(&there, &gone));
  there.map.count = gone.map.count = 0;
  assert(apart_up_top(&there, &gone));
}

static void check_sight(void) {
  assert(sight(0, 1) == 0 && sight(PICTURE_FORGET_MS, 1) == PICTURE_FORGET_MS);
  assert(sight(PICTURE_FORGET_MS + 1, 1) == PICTURE_FORGET_MS && sight(-1, 1) == PICTURE_FORGET_MS);
  assert(sight(-1, 0) == -1);
  assert(calm(sight(-1, 1)) == calm(PICTURE_FORGET_MS) && calm(sight(-1, 1)) < 0.41f);
}

static void check_forgotten(void) {
  static hub h;
  static scene s;
  int fresh;
  memset(&h, 0, sizeof h);
  plat_lock_make(&h.lock);
  h.shown = -1;
  h.ready = 1;
  h.fresh = 1;
  h.pictures[1].taken = plat_ms() - (PICTURE_FORGET_MS - 1000);
  assert(hub_picture(&h, &fresh) == &h.pictures[1] && fresh);
  hub_scene(&h, &s);
  assert(s.picture_age_ms >= PICTURE_FORGET_MS - 1000 && s.picture_age_ms <= PICTURE_FORGET_MS);
  h.pictures[1].taken = plat_ms() - (PICTURE_FORGET_MS + 10);
  assert(hub_picture(&h, &fresh) == NULL);
  h.ready = 1;
  hub_scene(&h, &s);
  assert(s.picture_age_ms == -1 && hub_picture(&h, &fresh) == NULL);
}

static void check_waits(void) {
  static hub h;
  assert(!hub_waits(&h, 1, 1000) && !hub_waits(&h, 1, 1000 + HAND_OVER_MS));
  assert(hub_waits(&h, 1, 1001 + HAND_OVER_MS));
  assert(!hub_waits(&h, 0, 2000) && !hub_waits(&h, 1, 2050) && !hub_waits(&h, 1, 2100));
}

static void check_errands(void) {
  static hub h;
  plat_lock_make(&h.lock);
  hub_view(&h, "front");
  hub_menu(&h, 0);
  errand first = hub_errand(&h), second = hub_errand(&h), third = hub_errand(&h);
  assert(strcmp(first.view, "front") == 0);
  assert(second.view[0] == 0 && second.menu == -1);
  assert(third.view[0] == 0 && third.menu == 0);
  hub_view(&h, "front");
  hub_menu(&h, 0);
  h.want_start = 1;
  first = hub_errand(&h);
  h.want_start = 0;
  second = hub_errand(&h);
  assert(first.start == 1 && second.view[0] == 0 && second.menu == 0);
}

int main(int count, char **words) {
  assert(count >= 4);
  char folder[] = "/tmp/hub-3ds-XXXXXX";
  assert(mkdtemp(folder) != NULL);
  check_json();
  check_bend(words[1]);
  check_sticks();
  check_sight();
  check_forgotten();
  check_waits();
  check_errands();
  check_buttons();
  check_tilt();
  check_look();
  check_jarvis();
  check_map();
  check_picture();
  check_key(folder, words[2]);
  check_keys_fit();
  check_words();
  check_old_map();
  if (count > 4) states(words[3], words[4]);
  char path[100];
  snprintf(path, sizeof path, "%s/" KEY_NAME, folder);
  unlink(path);
  snprintf(path, sizeof path, "%s/settings.json", folder);
  unlink(path);
  rmdir(folder);
  puts("Every check passed");
  return 0;
}
