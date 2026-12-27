#include "../shared/plat.h"
#include "here.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

atomic_int here_wifi = 1;
atomic_long here_clock_off = 0;
atomic_int here_renewed = 0;
atomic_int here_net_fails = 2;
char here_gateway[16] = "";

int64_t plat_ms(void) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return (int64_t)now.tv_sec * 1000 + now.tv_nsec / 1000000;
}

time_t plat_clock(void) {
  return time(NULL) + here_clock_off;
}

void plat_sleep(int ms) {
  usleep((useconds_t)ms * 1000);
}

int plat_random(void *unused, unsigned char *out, size_t size) {
  (void)unused;
  FILE *file = fopen("/dev/urandom", "rb");
  if (file == NULL) return -1;
  size_t got = fread(out, 1, size, file);
  fclose(file);
  return got == size ? 0 : -1;
}

int plat_wifi(void) {
  return here_wifi;
}

int plat_gateway(char out[16]) {
  memcpy(out, here_gateway, 16);
  return out[0] != 0;
}

int plat_net_up(void) {
  return here_renewed > 0;
}

int plat_net_again(void) {
  if (here_net_fails > 0) {
    here_net_fails--;
    return 0;
  }
  here_renewed++;
  return 1;
}

void plat_lock_make(plat_lock *lock) {
  pthread_mutex_init(lock, NULL);
}

void plat_take(plat_lock *lock) {
  pthread_mutex_lock(lock);
}

void plat_give(plat_lock *lock) {
  pthread_mutex_unlock(lock);
}

typedef struct {
  void (*work)(void *);
  void *with;
} job;

static void *begun(void *with) {
  job mine = *(job *)with;
  free(with);
  mine.work(mine.with);
  return NULL;
}

int plat_begin(plat_thread *thread, void (*work)(void *), void *with, plat_rank rank) {
  (void)rank;
  job *mine = malloc(sizeof *mine);
  *mine = (job){ work, with };
  return pthread_create(thread, NULL, begun, mine) == 0;
}

void plat_join(plat_thread *thread) {
  pthread_join(*thread, NULL);
}

void *plat_picture_memory(size_t size) {
  return calloc(1, size);
}

void plat_picture_free(void *memory) {
  free(memory);
}
