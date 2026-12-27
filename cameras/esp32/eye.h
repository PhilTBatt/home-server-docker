#pragma once

#include <math.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

namespace eye {

const long pictureMost = 200L * 1024L;
const unsigned long readyMs = 30000;
const unsigned long sendMs = 4000;
const unsigned long restMs = 30000;
const unsigned long refusedMs = 30000;
const unsigned long offMs = 5000;
const unsigned long askGapMs = 250;
const unsigned long watchedMs = 3000;
const unsigned long againMs[] = {0, 1000, 2000, 5000, 10000};
const size_t headMost = 2048;
const size_t bodyMost = 512;

struct Told {
  long n;
  bool want;
  int wide;
  float quality;
  long everyMs;
};

struct Head {
  int status;
  long length;
  bool stay;
};

struct Picture {
  const uint8_t *data;
  size_t length;
};

enum class Lamp { lost, ready, live, taken };

inline bool readNumber(const char *&at, double least, double most, double &value) {
  if (*at != '-' && (*at < '0' || *at > '9')) return false;
  char *end = nullptr;
  value = strtod(at, &end);
  if (end == at || !isfinite(value) || value < least || value > most) return false;
  at = end;
  return true;
}

inline bool readTold(const char *text, Told &told) {
  static const char *const names[] = {"v", "n", "want", "wide", "quality", "everyMs"};
  const char *at = text;
  unsigned seen = 0;
  double value = 0;
  Told read = {0, false, 0, 0, 0};
  const auto gap = [&at] {
    while (*at == ' ' || *at == '\t' || *at == '\r' || *at == '\n') at += 1;
  };
  const auto next = [&at, &gap](char wanted) {
    gap();
    if (*at != wanted) return false;
    at += 1;
    gap();
    return true;
  };
  if (!next('{')) return false;
  do {
    if (!next('"')) return false;
    int name = -1;
    for (int one = 0; one < 6; one += 1) {
      const size_t length = strlen(names[one]);
      if (strncmp(at, names[one], length) == 0 && at[length] == '"') {
        name = one;
        at += length + 1;
        break;
      }
    }
    if (name < 0 || (seen & (1u << name)) != 0 || !next(':')) return false;
    seen |= 1u << name;
    if (name == 2) {
      if (strncmp(at, "true", 4) == 0) {
        read.want = true;
        at += 4;
      } else if (strncmp(at, "false", 5) == 0) at += 5;
      else return false;
      continue;
    }
    static const double least[] = {1, 0, 0, 64, 0.05, 20};
    static const double most[] = {1, 2147483647.0, 0, 1920, 1, 10000};
    if (!readNumber(at, least[name], most[name], value)) return false;
    if (name != 4 && value != floor(value)) return false;
    if (name == 1) read.n = static_cast<long>(value);
    if (name == 3) read.wide = static_cast<int>(value);
    if (name == 4) read.quality = static_cast<float>(value);
    if (name == 5) read.everyMs = static_cast<long>(value);
  } while (next(','));
  if (!next('}') || *at != '\0' || seen != 63) return false;
  told = read;
  return true;
}

inline char low(char one) {
  return one >= 'A' && one <= 'Z' ? static_cast<char>(one + 32) : one;
}

inline bool starts(const char *line, const char *word) {
  while (*word != '\0') {
    if (low(*line) != *word) return false;
    line += 1;
    word += 1;
  }
  return true;
}

inline bool readHead(const char *text, Head &head) {
  if (!starts(text, "http/1.1 ")) return false;
  const int status = atoi(text + 9);
  if (status < 100 || status > 599) return false;
  Head read = {status, -1, true};
  for (const char *line = strstr(text, "\r\n"); line != nullptr && line[2] != '\0' && line[2] != '\r'; line = strstr(line + 2, "\r\n")) {
    const char *at = line + 2;
    if (starts(at, "content-length:")) read.length = atol(at + 15);
    if (starts(at, "transfer-encoding:")) return false;
    if (starts(at, "connection: close")) read.stay = false;
  }
  if (read.length < 0 && status != 204) return false;
  if (read.length < 0) read.length = 0;
  head = read;
  return true;
}

inline int sizeFor(int wide) {
  return wide >= 640 ? 640 : wide >= 320 ? 320 : 160;
}

inline int coarseness(float quality) {
  const long value = lround(10 + (0.6 - quality) * 40);
  return value < 10 ? 10 : value > 40 ? 40 : static_cast<int>(value);
}

inline void nameOf(const char *id, char *name, size_t room) {
  const char *dash = strrchr(id, '-');
  const int number = dash == nullptr ? 0 : atoi(dash + 1);
  if (number > 1) snprintf(name, room, "Camera board %d", number);
  else snprintf(name, room, "Camera board");
}

template <class Kit>
class Eye {
 public:
  Eye(Kit &given, const char *myId, const char *myBoot, const char *myHub, const char *myToken) : kit(given), id(myId), boot(myBoot), hub(myHub), token(myToken) {
    nameOf(id, name, sizeof name);
  }

  bool step() {
    if (over) {
      kit.rest(1000);
      return false;
    }
    if (!kit.connected()) {
      told.want = false;
      if (!kit.connect()) {
        missed();
        return true;
      }
    }
    if (told.want) send();
    else ready();
    return !over;
  }

  const Told &now() const {
    return told;
  }

 private:
  Kit &kit;
  const char *id;
  const char *boot;
  const char *hub;
  const char *token;
  char name[25];
  char text[headMost + 1];
  Told told = {-1, false, 640, 0.55f, 80};
  bool over = false;
  bool open = false;
  bool resting = false;
  unsigned long restingAt = 0;
  unsigned misses = 0;

  void idle() {
    if (!resting) restingAt = kit.now();
    resting = true;
    if (!open || kit.now() - restingAt < restMs) return;
    kit.dark();
    open = false;
  }

  void missed() {
    idle();
    kit.close();
    kit.lamp(Lamp::lost);
    told.want = false;
    const unsigned most = sizeof againMs / sizeof againMs[0] - 1;
    kit.rest(againMs[misses < most ? misses : most]);
    misses += 1;
  }

  void refused(const char *words, unsigned long ms) {
    kit.lamp(Lamp::lost);
    kit.say(words);
    told.want = false;
    misses = 0;
    kit.rest(ms);
  }

  int ask(const char *path, const char *type, const uint8_t *body, size_t length, unsigned long ms, Told &next) {
    const int size = snprintf(text, sizeof text, "POST /api/drive/cameras/%s/%s HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\nContent-Type: %s\r\nContent-Length: %lu\r\n\r\n", id, path, hub, token, type, static_cast<unsigned long>(length));
    if (size < 0 || size >= static_cast<int>(sizeof text)) return 0;
    if (length <= bodyMost && size + length < sizeof text) {
      memcpy(text + size, body, length);
      if (!kit.write(reinterpret_cast<const uint8_t *>(text), size + length)) return 0;
    } else if (!kit.write(reinterpret_cast<const uint8_t *>(text), size) || !kit.write(body, length)) return 0;
    return hear(ms, next);
  }

  int hear(unsigned long ms, Told &next) {
    const unsigned long began = kit.now();
    size_t have = 0;
    size_t start = 0;
    Head head = {0, 0, false};
    while (true) {
      const unsigned long gone = kit.now() - began;
      if (gone >= ms || have >= headMost) return 0;
      const int got = kit.read(reinterpret_cast<uint8_t *>(text) + have, headMost - have, ms - gone);
      if (got < 0) return 0;
      have += static_cast<size_t>(got);
      text[have] = '\0';
      if (strlen(text) != have) return 0;
      if (start == 0) {
        const char *end = strstr(text, "\r\n\r\n");
        if (end == nullptr) continue;
        start = static_cast<size_t>(end - text) + 4;
        if (!readHead(text, head) || head.length > static_cast<long>(bodyMost)) return 0;
      }
      if (have > start + head.length) return 0;
      if (have == start + head.length) break;
    }
    if (!head.stay) kit.close();
    if (head.status == 200 && !readTold(text + start, next)) return 0;
    return head.status;
  }

  void follow(int status, const Told &next, bool sent) {
    if (status == 200) {
      told = next;
      misses = 0;
    } else if (status == 410) {
      over = true;
      told.want = false;
      if (open) kit.dark();
      open = false;
      kit.lamp(Lamp::taken);
      kit.say("Another camera has this name now, so this one has stopped. Unplug it and plug it back in to use it again.");
    } else if (status == 409 && sent) {
      told.want = false;
      kit.rest(againMs[1]);
    } else if (status == 401 || status == 403) refused("The hub refused this camera's key. On the phone, tap Set it up again and put the new file on.", refusedMs);
    else if (status == 404) refused("Drive mode is switched off on the server.", offMs);
    else if (status == 409) refused("Guests are here, so no pictures are sent.", offMs);
    else if (status == 423) refused("The hub's locked down, so no pictures are sent.", offMs);
    else missed();
  }

  void pace(unsigned long began, unsigned long ms) {
    const unsigned long gone = kit.now() - began;
    if (!over && gone < ms) kit.rest(ms - gone);
  }

  void ready() {
    const unsigned long began = kit.now();
    kit.lamp(Lamp::ready);
    kit.say("Ready. Nothing's being sent.");
    idle();
    char body[160];
    const int size = snprintf(body, sizeof body, "{\"v\":1,\"boot\":\"%s\",\"name\":\"%s\",\"kind\":\"board\",\"after\":%ld}", boot, name, told.n);
    Told next = told;
    follow(ask("ready", "application/json", reinterpret_cast<const uint8_t *>(body), static_cast<size_t>(size), readyMs, next), next, false);
    if (!told.want) pace(began, askGapMs);
  }

  void send() {
    const unsigned long began = kit.now();
    resting = false;
    Picture picture = {nullptr, 0};
    open = true;
    if (!kit.take(told, picture)) {
      open = false;
      kit.dark();
      refused("The camera isn't answering. Unplug the board, check the camera's flat cable is clipped in, and plug it back in.", offMs);
      return;
    }
    const bool fits = picture.length > 4 && picture.length <= static_cast<size_t>(pictureMost) && picture.data[0] == 0xff && picture.data[1] == 0xd8;
    if (!fits || kit.now() - began > watchedMs) {
      kit.give(picture);
      told.want = false;
      kit.rest(fits ? 0 : againMs[1]);
      return;
    }
    char path[40];
    snprintf(path, sizeof path, "frame?boot=%s", boot);
    Told next = told;
    kit.lamp(Lamp::live);
    kit.say("Live. Its pictures are going to the hub.");
    const int status = ask(path, "image/jpeg", picture.data, picture.length, sendMs, next);
    kit.give(picture);
    follow(status, next, true);
    if (told.want) pace(began, static_cast<unsigned long>(told.everyMs));
  }
};

}
