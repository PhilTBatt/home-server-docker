#include "key.h"

#include "json.h"

#include <mbedtls/base64.h>
#include <mbedtls/x509_crt.h>
#include <stdio.h>
#include <string.h>

#define FILE_MOST 8192

static int address(const char *text) {
  int parts = 0;
  while (parts < 4) {
    int part = 0, size = 0;
    while (*text >= '0' && *text <= '9' && size < 4) {
      part = part * 10 + (*text++ - '0');
      size++;
    }
    if (size == 0 || part > 255) return 0;
    parts++;
    if (parts == 4) return *text == 0;
    if (*text++ != '.') return 0;
  }
  return 0;
}

static int plain(const char *text, const char *more) {
  if (*text == 0) return 0;
  for (; *text != 0; text++) {
    int letter = (*text >= 'a' && *text <= 'z') || (*text >= 'A' && *text <= 'Z') || (*text >= '0' && *text <= '9');
    if (!letter && strchr(more, *text) == NULL) return 0;
  }
  return 1;
}

int key_read(key_file *key, const char *text, int size) {
  json j;
  json_bit bits[64];
  char root[2800];
  double version, port, relay;
  memset(key, 0, sizeof *key);
  if (!json_read(&j, text, size, bits, 64) || !json_whole(&j, json_get(&j, 0, "v"), 1, 1, &version)) return 0;
  if (!json_words(&j, json_get(&j, 0, "id"), key->id, sizeof key->id) || !plain(key->id, "-")) return 0;
  if (!json_words(&j, json_get(&j, 0, "hub"), key->hub, sizeof key->hub) || !plain(key->hub, ".-")) return 0;
  if (!json_words(&j, json_get(&j, 0, "token"), key->token, sizeof key->token) || !plain(key->token, "-._~+/=")) return 0;
  if (!json_whole(&j, json_get(&j, 0, "port"), 1, 65535, &port) || !json_whole(&j, json_get(&j, 0, "relayPort"), 1, 65535, &relay)) return 0;
  key->port = (int)port;
  key->relay_port = (int)relay;
  int list = json_get(&j, 0, "addresses");
  if (json_kind(&j, list) != '[' || bits[list].count < 1 || bits[list].count > KEY_ADDRESSES) return 0;
  int at = json_first(&j, list);
  for (int i = 0; i < bits[list].count; i++, at = json_after(&j, at))
    if (!json_words(&j, at, key->addresses[i], sizeof key->addresses[i]) || !address(key->addresses[i])) return 0;
  key->address_count = bits[list].count;
  if (!json_words(&j, json_get(&j, 0, "root"), root, sizeof root)) return 0;
  if (mbedtls_base64_decode(key->root, sizeof key->root, &key->root_size, (const unsigned char *)root, strlen(root)) != 0) return 0;
  mbedtls_x509_crt cert;
  mbedtls_x509_crt_init(&cert);
  int good = mbedtls_x509_crt_parse_der(&cert, key->root, key->root_size) == 0;
  mbedtls_x509_crt_free(&cert);
  return good;
}

key_state key_load(key_file *key, const char *folder) {
  char path[256];
  char text[FILE_MOST];
  snprintf(path, sizeof path, "%s/" KEY_NAME, folder);
  FILE *file = fopen(path, "rb");
  if (file == NULL) return key_missing;
  int size = (int)fread(text, 1, sizeof text, file);
  fclose(file);
  if (size >= FILE_MOST) return key_bad;
  int skip = size >= 3 && memcmp(text, "\xef\xbb\xbf", 3) == 0 ? 3 : 0;
  return key_read(key, text + skip, size - skip) ? key_good : key_bad;
}
