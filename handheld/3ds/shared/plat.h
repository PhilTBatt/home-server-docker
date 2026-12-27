#pragma once

#include <stddef.h>
#include <stdint.h>
#include <time.h>

#ifdef __3DS__
#include <3ds.h>
#define PLAT_WRITABLE 0x18
typedef LightLock plat_lock;
typedef Thread plat_thread;
#else
#include <pthread.h>
#define PLAT_WRITABLE POLLOUT
typedef pthread_mutex_t plat_lock;
typedef pthread_t plat_thread;
#endif

typedef enum { plat_first, plat_second, plat_last } plat_rank;

int64_t plat_ms(void);
time_t plat_clock(void);
void plat_sleep(int ms);
int plat_random(void *unused, unsigned char *out, size_t size);
int plat_wifi(void);
int plat_gateway(char out[16]);
int plat_net_up(void);
int plat_net_again(void);
void plat_lock_make(plat_lock *lock);
void plat_take(plat_lock *lock);
void plat_give(plat_lock *lock);
int plat_begin(plat_thread *thread, void (*work)(void *), void *with, plat_rank rank);
void plat_join(plat_thread *thread);
void *plat_picture_memory(size_t size);
void plat_picture_free(void *memory);
