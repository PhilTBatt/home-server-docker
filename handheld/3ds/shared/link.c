#include "link.h"

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <mbedtls/error.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <unistd.h>

#ifdef MSG_NOSIGNAL
#define SEND_HOW MSG_NOSIGNAL
#else
#define SEND_HOW 0
#endif

typedef struct {
  hub_link *link;
  int64_t until;
  char kept[1024];
  int have, at;
} stream;

void roads_make(roads *r) {
  plat_lock_make(&r->lock);
  r->last = -1;
  r->session_road = -1;
  mbedtls_ssl_session_init(&r->session);
}

void roads_free(roads *r) {
  mbedtls_ssl_session_free(&r->session);
}

static int64_t seconds_of(const mbedtls_x509_time *when) {
  int64_t year = when->mon <= 2 ? when->year - 1 : when->year;
  int64_t era = year / 400;
  int64_t of_era = year - era * 400;
  int64_t of_year = (153 * (when->mon + (when->mon > 2 ? -3 : 9)) + 2) / 5 + when->day - 1;
  int64_t days = era * 146097 + of_era * 365 + of_era / 4 - of_era / 100 + of_year - 719468;
  return days * 86400 + when->hour * 3600 + when->min * 60 + when->sec;
}

static int checked(void *with, mbedtls_x509_crt *cert, int depth, uint32_t *flags) {
  (void)depth;
  (void)with;
  int64_t now = (int64_t)plat_clock();
  *flags &= ~(uint32_t)(MBEDTLS_X509_BADCERT_EXPIRED | MBEDTLS_X509_BADCERT_FUTURE);
  int late = now > seconds_of(&cert->valid_to) + CLOCK_SLACK_S;
  int early = now < seconds_of(&cert->valid_from) - CLOCK_SLACK_S;
  if (late) *flags |= MBEDTLS_X509_BADCERT_EXPIRED;
  if (early) *flags |= MBEDTLS_X509_BADCERT_FUTURE;
  return 0;
}

int link_make(hub_link *l, const key_file *key, roads *r) {
  memset(l, 0, sizeof *l);
  l->key = key;
  l->roads = r;
  l->sock = -1;
  mbedtls_x509_crt_init(&l->root);
  mbedtls_ctr_drbg_init(&l->random);
  mbedtls_ssl_config_init(&l->config);
  mbedtls_ssl_init(&l->tls);
  if (mbedtls_x509_crt_parse_der(&l->root, key->root, key->root_size) != 0) return 0;
  if (mbedtls_ctr_drbg_seed(&l->random, plat_random, NULL, (const unsigned char *)key->id, strlen(key->id)) != 0) return 0;
  if (mbedtls_ssl_config_defaults(&l->config, MBEDTLS_SSL_IS_CLIENT, MBEDTLS_SSL_TRANSPORT_STREAM, MBEDTLS_SSL_PRESET_DEFAULT) != 0) return 0;
  mbedtls_ssl_conf_min_version(&l->config, MBEDTLS_SSL_MAJOR_VERSION_3, MBEDTLS_SSL_MINOR_VERSION_3);
  mbedtls_ssl_conf_authmode(&l->config, MBEDTLS_SSL_VERIFY_REQUIRED);
  mbedtls_ssl_conf_ca_chain(&l->config, &l->root, NULL);
  mbedtls_ssl_conf_verify(&l->config, checked, NULL);
  mbedtls_ssl_conf_rng(&l->config, mbedtls_ctr_drbg_random, &l->random);
  mbedtls_ssl_conf_session_tickets(&l->config, MBEDTLS_SSL_SESSION_TICKETS_ENABLED);
  return mbedtls_ssl_setup(&l->tls, &l->config) == 0;
}

void link_shut(hub_link *l) {
  struct linger at_once = { .l_onoff = 1, .l_linger = 0 };
  if (l->sock >= 0) {
    setsockopt(l->sock, SOL_SOCKET, SO_LINGER, &at_once, sizeof at_once);
    close(l->sock);
  }
  l->sock = -1;
  l->up = 0;
}

void link_free(hub_link *l) {
  link_shut(l);
  mbedtls_ssl_free(&l->tls);
  mbedtls_ssl_config_free(&l->config);
  mbedtls_ctr_drbg_free(&l->random);
  mbedtls_x509_crt_free(&l->root);
}

static int waiting(void) {
  return errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR;
}

static int out(void *with, const unsigned char *data, size_t size) {
  int sent = (int)send(((hub_link *)with)->sock, data, size, SEND_HOW);
  if (sent >= 0) return sent;
  return waiting() ? MBEDTLS_ERR_SSL_WANT_WRITE : -1;
}

static int in(void *with, unsigned char *data, size_t size) {
  int came = (int)recv(((hub_link *)with)->sock, data, size, 0);
  if (came > 0) return came;
  if (came == 0) return MBEDTLS_ERR_SSL_CONN_EOF;
  return waiting() ? MBEDTLS_ERR_SSL_WANT_READ : -1;
}

static int again(int code) {
  return code == MBEDTLS_ERR_SSL_WANT_READ || code == MBEDTLS_ERR_SSL_WANT_WRITE;
}

static link_end patience(const hub_link *l, int64_t until) {
  if (l->cut) return link_cut;
  if (plat_ms() >= until) return link_slow;
  plat_sleep(2);
  return link_ok;
}

static link_end reach(hub_link *l, const char *address, int port) {
  struct sockaddr_in to = { .sin_family = AF_INET, .sin_port = htons((uint16_t)port) };
  if (inet_aton(address, &to.sin_addr) == 0) return link_no_hub;
  l->sock = socket(AF_INET, SOCK_STREAM, 0);
  if (l->sock < 0) return link_no_hub;
  int now = 1, room = 0x8000;
  setsockopt(l->sock, IPPROTO_TCP, TCP_NODELAY, &now, sizeof now);
  setsockopt(l->sock, SOL_SOCKET, SO_RCVBUF, &room, sizeof room);
  int flags = fcntl(l->sock, F_GETFL, 0);
  if (fcntl(l->sock, F_SETFL, (flags < 0 ? 0 : flags) | O_NONBLOCK) != 0) return link_no_hub;
  int64_t until = plat_ms() + LINK_CONNECT_MS;
  if (connect(l->sock, (struct sockaddr *)&to, sizeof to) == 0) return link_ok;
  if (errno != EINPROGRESS && !waiting()) return link_no_hub;
  for (;;) {
    struct pollfd one = { .fd = l->sock, .events = PLAT_WRITABLE };
    int ready = poll(&one, 1, 0);
    if (ready < 0 && !waiting()) return link_no_hub;
    if (ready > 0) {
      int bad = 0;
      socklen_t size = sizeof bad;
      if (getsockopt(l->sock, SOL_SOCKET, SO_ERROR, &bad, &size) == 0 && bad != 0) return link_no_hub;
      return one.revents & PLAT_WRITABLE ? link_ok : link_no_hub;
    }
    link_end end = patience(l, until);
    if (end != link_ok) return end == link_cut ? end : link_no_hub;
  }
}

static link_end hello(hub_link *l, int road) {
  roads *r = l->roads;
  int64_t until = plat_ms() + LINK_HELLO_MS;
  if (mbedtls_ssl_session_reset(&l->tls) != 0 || mbedtls_ssl_set_hostname(&l->tls, l->key->hub) != 0) return link_no_hub;
  mbedtls_ssl_set_bio(&l->tls, l, out, in, NULL);
  plat_take(&r->lock);
  if (r->session_road == road) mbedtls_ssl_set_session(&l->tls, &r->session);
  plat_give(&r->lock);
  int code;
  while ((code = mbedtls_ssl_handshake(&l->tls)) != 0) {
    if (!again(code)) {
      plat_take(&r->lock);
      if (r->session_road == road) r->session_road = -1;
      plat_give(&r->lock);
      if (code != MBEDTLS_ERR_X509_CERT_VERIFY_FAILED) return link_no_hub;
      uint32_t flags = mbedtls_ssl_get_verify_result(&l->tls);
      return flags & ~(uint32_t)(MBEDTLS_X509_BADCERT_EXPIRED | MBEDTLS_X509_BADCERT_FUTURE) ? link_not_hub : link_bad_clock;
    }
    link_end end = patience(l, until);
    if (end != link_ok) return end == link_cut ? end : link_no_hub;
  }
  plat_take(&r->lock);
  mbedtls_ssl_session_free(&r->session);
  mbedtls_ssl_session_init(&r->session);
  r->session_road = mbedtls_ssl_get_session(&l->tls, &r->session) == 0 ? road : -1;
  r->last = road;
  plat_give(&r->lock);
  return link_ok;
}

static link_end road_to(hub_link *l, int road, const char *gateway) {
  const key_file *key = l->key;
  int home = road < key->address_count;
  if (!home && gateway[0] == 0) return link_no_hub;
  link_end end = reach(l, home ? key->addresses[road] : gateway, home ? key->port : key->relay_port);
  if (end == link_ok) end = hello(l, road);
  if (end == link_ok) {
    l->up = 1;
    l->made++;
    return end;
  }
  link_shut(l);
  return end == link_not_hub && !home ? link_no_hub : end;
}

static link_end open_up(hub_link *l) {
  char gateway[16] = "";
  int count = l->key->address_count;
  if (!plat_gateway(gateway)) gateway[0] = 0;
  for (int i = 0; i < count; i++)
    if (strcmp(gateway, l->key->addresses[i]) == 0 && l->key->port == l->key->relay_port) gateway[0] = 0;
  plat_take(&l->roads->lock);
  int last = l->from_home ? -1 : (int)l->roads->last;
  plat_give(&l->roads->lock);
  link_end worst = link_no_hub;
  for (int i = -1; i <= count; i++) {
    int road = i < 0 ? last : i;
    if (road < 0 || (i >= 0 && i == last)) continue;
    link_end end = road_to(l, road, gateway);
    if (end == link_ok || end == link_cut) return end;
    if (end > worst) worst = end;
  }
  return worst;
}

static link_end say(hub_link *l, const char *data, int size, int64_t until) {
  while (size > 0) {
    int sent = mbedtls_ssl_write(&l->tls, (const unsigned char *)data, (size_t)size);
    if (sent > 0) {
      data += sent;
      size -= sent;
    } else if (!again(sent)) return link_dropped;
    else {
      link_end end = patience(l, until);
      if (end != link_ok) return end;
    }
  }
  return link_ok;
}

static link_end hear(hub_link *l, char *into, int most, int64_t until, int *came) {
  for (;;) {
    int size = mbedtls_ssl_read(&l->tls, (unsigned char *)into, (size_t)most);
    if (size > 0) {
      *came = size;
      return link_ok;
    }
    if (!again(size)) return link_dropped;
    link_end end = patience(l, until);
    if (end != link_ok) return end;
  }
}

static link_end some(stream *s, char *into, int size) {
  while (size > 0) {
    if (s->at == s->have) {
      int came;
      if (size >= (int)sizeof s->kept) {
        link_end end = hear(s->link, into, size, s->until, &came);
        if (end != link_ok) return end;
        into += came;
        size -= came;
        continue;
      }
      link_end end = hear(s->link, s->kept, sizeof s->kept, s->until, &came);
      if (end != link_ok) return end;
      s->have = came;
      s->at = 0;
    }
    int part = s->have - s->at < size ? s->have - s->at : size;
    memcpy(into, s->kept + s->at, (size_t)part);
    s->at += part;
    into += part;
    size -= part;
  }
  return link_ok;
}

static link_end line(stream *s, char *into, int most) {
  int size = 0;
  for (;;) {
    char letter;
    link_end end = some(s, &letter, 1);
    if (end != link_ok) return end;
    if (letter == '\n') break;
    if (size + 1 >= most) return link_dropped;
    into[size++] = letter;
  }
  if (size > 0 && into[size - 1] == '\r') size--;
  into[size] = 0;
  return link_ok;
}

static const char *after_name(const char *text, const char *name) {
  size_t size = strlen(name);
  if (strncasecmp(text, name, size) != 0) return NULL;
  text += size;
  while (*text == ' ' || *text == '\t') text++;
  return text;
}

static int counted(const char *text, int most) {
  char *end;
  long found = strtol(text, &end, 10);
  return end == text || found < 0 || found > most ? -1 : (int)found;
}

static link_end pieces(stream *s, reply *got, char *into, int most) {
  char text[64];
  for (;;) {
    link_end end = line(s, text, sizeof text);
    if (end != link_ok) return end;
    char *stopped;
    long size = strtol(text, &stopped, 16);
    if (stopped == text || size < 0 || size > most - got->size) return link_dropped;
    if (size == 0) break;
    if ((end = some(s, into + got->size, (int)size)) != link_ok) return end;
    got->size += (int)size;
    if ((end = line(s, text, sizeof text)) != link_ok) return end;
    if (text[0] != 0) return link_dropped;
  }
  do {
    link_end end = line(s, text, sizeof text);
    if (end != link_ok) return end;
  } while (text[0] != 0);
  return link_ok;
}

static link_end listen_for(hub_link *l, reply *got, char *into, int most, int64_t until, int *begun) {
  stream s = { .link = l, .until = until };
  char text[512];
  int size = -1, chunked = 0, closing = 0;
  link_end end = line(&s, text, sizeof text);
  if (end != link_ok) return end;
  *begun = 1;
  if (strncmp(text, "HTTP/1.1 ", 9) != 0 && strncmp(text, "HTTP/1.0 ", 9) != 0) return link_dropped;
  got->status = counted(text + 9, 599);
  if (got->status < 200) return link_dropped;
  for (int lines = 0; lines < 60; lines++) {
    if ((end = line(&s, text, sizeof text)) != link_ok) return end;
    if (text[0] == 0) break;
    const char *found;
    if ((found = after_name(text, "content-length:")) != NULL) {
      size = counted(found, most);
      if (size < 0) return link_dropped;
    } else if ((found = after_name(text, "transfer-encoding:")) != NULL) chunked = strncasecmp(found, "chunked", 7) == 0;
    else if ((found = after_name(text, "connection:")) != NULL) closing = strncasecmp(found, "close", 5) == 0;
    else if ((found = after_name(text, "x-frame:")) != NULL) got->frame = counted(found, 2147483646);
    else if ((found = after_name(text, "x-age-ms:")) != NULL) got->age_ms = counted(found, 2147483646);
  }
  if (text[0] != 0) return link_dropped;
  got->at = plat_ms();
  if (got->status != 204 && got->status != 304) {
    if (chunked) end = pieces(&s, got, into, most);
    else if (size < 0) end = link_dropped;
    else if ((end = some(&s, into, size)) == link_ok) got->size = size;
  }
  if (end == link_ok && (closing || s.at != s.have)) link_shut(l);
  return end;
}

link_end link_ask(hub_link *l, const char *method, const char *path, const char *body, reply *got, char *into, int most, int wait_ms) {
  for (int turn = 0; turn < 2; turn++) {
    *got = (reply){ .frame = -1, .age_ms = -1 };
    int fresh = !l->up;
    if (fresh) {
      link_end end = open_up(l);
      if (end != link_ok) return end;
    }
    int size = snprintf(l->head, sizeof l->head, "%s %s HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\nAccept-Encoding: identity\r\n", method, path, l->key->hub, l->key->token);
    if (body != NULL) size += snprintf(l->head + size, sizeof l->head - (size_t)size, "Content-Type: application/json\r\nContent-Length: %d\r\n\r\n%s", (int)strlen(body), body);
    else size += snprintf(l->head + size, sizeof l->head - (size_t)size, "\r\n");
    if (size >= (int)sizeof l->head) return link_dropped;
    int64_t until = plat_ms() + wait_ms;
    int begun = 0;
    link_end end = say(l, l->head, size, until);
    if (end == link_ok) end = listen_for(l, got, into, most, until, &begun);
    if (end == link_ok) return end;
    link_shut(l);
    if (end != link_dropped || fresh || begun || l->once) return end;
  }
  return link_dropped;
}
