#pragma once

#include <stddef.h>

#define KEY_NAME "home-hub-drive.json"
#define KEY_ADDRESSES 4

typedef struct {
  char id[33];
  char hub[65];
  char addresses[KEY_ADDRESSES][16];
  int address_count, port, relay_port;
  char token[257];
  unsigned char root[2048];
  size_t root_size;
} key_file;

typedef enum { key_good, key_missing, key_bad } key_state;

int key_read(key_file *key, const char *text, int size);
key_state key_load(key_file *key, const char *folder);
