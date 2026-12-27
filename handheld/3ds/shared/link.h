#pragma once

#include "key.h"
#include "plat.h"

#include <mbedtls/ctr_drbg.h>
#include <mbedtls/ssl.h>
#include <mbedtls/x509_crt.h>
#include <stdatomic.h>

#define LINK_CONNECT_MS 2500
#define LINK_HELLO_MS 9000
#define LINK_HEAD 4096
#define CLOCK_SLACK_S (26 * 3600)

typedef enum { link_ok, link_dropped, link_slow, link_cut, link_no_hub, link_not_hub, link_bad_clock } link_end;

typedef struct {
  plat_lock lock;
  atomic_int last;
  int session_road;
  mbedtls_ssl_session session;
} roads;

typedef struct {
  int status;
  int size;
  int frame, age_ms;
  int64_t at;
} reply;

typedef struct {
  const key_file *key;
  roads *roads;
  atomic_int sock, made, cut, busy;
  int up, once, from_home;
  mbedtls_x509_crt root;
  mbedtls_ctr_drbg_context random;
  mbedtls_ssl_config config;
  mbedtls_ssl_context tls;
  char head[LINK_HEAD];
} hub_link;

void roads_make(roads *r);
void roads_free(roads *r);
int link_make(hub_link *l, const key_file *key, roads *r);
void link_free(hub_link *l);
void link_shut(hub_link *l);
link_end link_ask(hub_link *l, const char *method, const char *path, const char *body, reply *got, char *into, int most, int wait_ms);
