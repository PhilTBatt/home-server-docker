#include "settings.h"

#include "json.h"

#include <stdio.h>

static void path_to(char *out, int most, const char *folder) {
  snprintf(out, (size_t)most, "%s/settings.json", folder);
}

int settings_tilt(const char *folder) {
  char path[256], text[128];
  json j;
  json_bit bits[8];
  int tilt = 0;
  path_to(path, sizeof path, folder);
  FILE *file = fopen(path, "rb");
  if (file == NULL) return 0;
  int size = (int)fread(text, 1, sizeof text, file);
  fclose(file);
  if (!json_read(&j, text, size, bits, 8) || !json_yes(&j, json_get(&j, 0, "tilt"), &tilt)) return 0;
  return tilt;
}

void settings_save(const char *folder, int tilt) {
  char path[256];
  path_to(path, sizeof path, folder);
  FILE *file = fopen(path, "wb");
  if (file == NULL) return;
  fprintf(file, "{ \"v\": 1, \"tilt\": %s }\n", tilt ? "true" : "false");
  fclose(file);
}
