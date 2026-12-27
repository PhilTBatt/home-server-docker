#include "plat_3ds.h"

#include "../shared/plat.h"

#include <3ds.h>
#include <arpa/inet.h>
#include <malloc.h>
#include <stdio.h>
#include <string.h>

#define NET_PAGE 0x1000
#define NET_SIZE 0x100000
#define STACK_SIZE (96 * 1024)
#define ROUTES_MOST 16

static u32 *net_memory;
static bool newer, net_up;

int plat_open(void) {
  APT_CheckNew3DS(&newer);
  osSetSpeedupEnable(true);
  net_memory = memalign(NET_PAGE, NET_SIZE);
  if (net_memory == NULL || R_FAILED(acInit()) || R_FAILED(sslcInit(0))) return 0;
  plat_net_again();
  return 1;
}

void plat_close(void) {
  if (net_up) socExit();
  sslcExit();
  acExit();
  free(net_memory);
}

int plat_quick(void) {
  return newer;
}

int64_t plat_ms(void) {
  return (int64_t)((double)svcGetSystemTick() / CPU_TICKS_PER_MSEC);
}

time_t plat_clock(void) {
  return time(NULL);
}

void plat_sleep(int ms) {
  svcSleepThread((s64)ms * 1000000);
}

int plat_random(void *unused, unsigned char *out, size_t size) {
  (void)unused;
  return R_FAILED(sslcGenerateRandomData(out, size)) ? -1 : 0;
}

int plat_wifi(void) {
  u32 joined = 0;
  return R_SUCCEEDED(ACU_GetWifiStatus(&joined)) && joined != 0;
}

int plat_gateway(char out[16]) {
  SOCU_RoutingTableEntry routes[ROUTES_MOST];
  socklen_t size = sizeof routes;
  struct in_addr found = { 0 };
  memset(routes, 0, sizeof routes);
  if (SOCU_GetNetworkOpt(SOL_CONFIG, NETOPT_ROUTING_TABLE, routes, &size) == 0)
    for (size_t i = 0; i < size / sizeof routes[0] && i < ROUTES_MOST; i++)
      if ((routes[i].flags & ROUTING_FLAG_G) && routes[i].dest_ip.s_addr == 0) found = routes[i].gateway;
  if (found.s_addr == 0) {
    struct in_addr mine = { 0 }, mask = { 0 }, all = { 0 };
    if (SOCU_GetIPInfo(&mine, &mask, &all) != 0 || mine.s_addr == 0) return 0;
    found.s_addr = (mine.s_addr & mask.s_addr) | htonl(1);
  }
  u32 parts = ntohl(found.s_addr);
  snprintf(out, 16, "%lu.%lu.%lu.%lu", parts >> 24, parts >> 16 & 255, parts >> 8 & 255, parts & 255);
  return 1;
}

int plat_net_up(void) {
  return net_up;
}

int plat_net_again(void) {
  if (net_up) socExit();
  net_up = R_SUCCEEDED(socInit(net_memory, NET_SIZE));
  return net_up;
}

void plat_lock_make(plat_lock *lock) {
  LightLock_Init(lock);
}

void plat_take(plat_lock *lock) {
  LightLock_Lock(lock);
}

void plat_give(plat_lock *lock) {
  LightLock_Unlock(lock);
}

int plat_begin(plat_thread *thread, void (*work)(void *), void *with, plat_rank rank) {
  s32 mine = 0x30;
  svcGetThreadPriority(&mine, CUR_THREAD_HANDLE);
  int turn = mine + (rank == plat_first ? -1 : rank == plat_second ? 1 : 2);
  *thread = NULL;
  if (rank == plat_last && newer) *thread = threadCreate(work, with, STACK_SIZE, turn, 2, false);
  if (*thread == NULL) *thread = threadCreate(work, with, STACK_SIZE, turn, -2, false);
  return *thread != NULL;
}

void plat_join(plat_thread *thread) {
  threadJoin(*thread, U64_MAX);
  threadFree(*thread);
}

void *plat_picture_memory(size_t size) {
  void *memory = linearAlloc(size);
  if (memory != NULL) memset(memory, 0, size);
  return memory;
}

void plat_picture_free(void *memory) {
  if (memory != NULL) linearFree(memory);
}
