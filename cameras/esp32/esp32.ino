#include <Arduino.h>
#include <Network.h>
#include <NetworkClientSecure.h>
#include <Ticker.h>
#include <WiFi.h>
#include <esp_camera.h>
#include <esp_random.h>

#include "camera_key.h"
#include "eye.h"

static const int redLight = 33;
static const int whiteLight = 4;
static const int notMyHub = -0x2700;
static const unsigned long joinMs = 15000;
static const unsigned long reachMs = 4000;
static const unsigned long shakeSeconds = 10;

static volatile eye::Lamp lampNow = eye::Lamp::lost;
static Ticker beat;

static void blink() {
  static unsigned count = 0;
  count = (count + 1) % 30;
  bool lit = false;
  if (lampNow == eye::Lamp::live) lit = true;
  if (lampNow == eye::Lamp::ready) lit = count == 0;
  if (lampNow == eye::Lamp::lost) lit = count % 10 < 5;
  digitalWrite(redLight, lit ? LOW : HIGH);
}

class Board {
 public:
  unsigned long now() {
    return millis();
  }

  void rest(unsigned long ms) {
    delay(ms);
  }

  void lamp(eye::Lamp next) {
    lampNow = next;
    if (next == eye::Lamp::live) digitalWrite(redLight, LOW);
  }

  void say(const char *words) {
    if (said != words) Serial.println(words);
    said = words;
  }

  bool connected() {
    return WiFi.status() == WL_CONNECTED && client.connected();
  }

  void close() {
    client.stop();
  }

  bool connect() {
    client.stop();
    if (!join()) return false;
    say("Looking for the hub.");
    bool wrong = false;
    for (int tries = 0; tries < 3; tries += 1) {
      const int one = (place + tries) % 3;
      IPAddress where;
      uint16_t port = 443;
      if (one == 0 && !where.fromString(ADDRESS)) continue;
      if (one == 1 && (SERVER[0] == '\0' || WiFi.hostByName(SERVER, where) != 1)) continue;
      if (one == 2) {
        where = WiFi.gatewayIP();
        port = 8443;
      }
      client.setConnectionTimeout(reachMs);
      client.setHandshakeTimeout(shakeSeconds);
      if (client.connect(where, port, HUB, ROOT, nullptr, nullptr) == 1) {
        client.setNoDelay(true);
        place = one;
        return true;
      }
      char why[8];
      if (one != 2 && client.lastError(why, sizeof why) == notMyHub) wrong = true;
    }
    say(wrong ? "Something answered, but it isn't your hub. On the phone, tap Set it up again and put the new file on." : "Can't find the hub. Check it's on.");
    return false;
  }

  bool write(const uint8_t *data, size_t length) {
    return client.write(data, length) == length;
  }

  int read(uint8_t *into, size_t room, unsigned long ms) {
    const unsigned long began = millis();
    while (client.available() <= 0) {
      if (!client.connected()) return -1;
      if (millis() - began >= ms) return 0;
      delay(2);
    }
    return client.read(into, room);
  }

  bool take(const eye::Told &told, eye::Picture &picture) {
    if (!open && !start()) return false;
    sensor_t *sensor = esp_camera_sensor_get();
    const int wide = eye::sizeFor(told.wide);
    const int coarse = eye::coarseness(told.quality);
    if (sensor == nullptr) return false;
    if (wide != wideNow && sensor->set_framesize(sensor, wide == 640 ? FRAMESIZE_VGA : wide == 320 ? FRAMESIZE_QVGA : FRAMESIZE_QQVGA) == 0) wideNow = wide;
    if (coarse != coarseNow && sensor->set_quality(sensor, coarse) == 0) coarseNow = coarse;
    held = esp_camera_fb_get();
    if (held == nullptr) return false;
    picture = {held->buf, held->len};
    return true;
  }

  void give(eye::Picture &) {
    if (held != nullptr) esp_camera_fb_return(held);
    held = nullptr;
  }

  void dark() {
    if (open) esp_camera_deinit();
    open = false;
    digitalWrite(PWDN, HIGH);
  }

 private:
  static const int PWDN = 32;
  NetworkClientSecure client;
  camera_fb_t *held = nullptr;
  const char *said = nullptr;
  int place = 0;
  int wideNow = 0;
  int coarseNow = 0;
  int failed = 0;
  bool open = false;
  bool worked = false;

  bool join() {
    if (WiFi.status() == WL_CONNECTED) return true;
    say("Joining the Wi-Fi.");
    WiFi.disconnect();
    WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
    WiFi.setSleep(false);
    const unsigned long began = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - began < joinMs) delay(100);
    if (WiFi.status() == WL_CONNECTED) return true;
    say("Can't join the Wi-Fi. Check its name and password, and that it's a 2.4 GHz one.");
    return false;
  }

  bool start() {
    const bool roomy = psramFound();
    camera_config_t set = {};
    set.pin_pwdn = PWDN;
    set.pin_reset = -1;
    set.pin_xclk = 0;
    set.pin_sccb_sda = 26;
    set.pin_sccb_scl = 27;
    set.pin_d7 = 35;
    set.pin_d6 = 34;
    set.pin_d5 = 39;
    set.pin_d4 = 36;
    set.pin_d3 = 21;
    set.pin_d2 = 19;
    set.pin_d1 = 18;
    set.pin_d0 = 5;
    set.pin_vsync = 25;
    set.pin_href = 23;
    set.pin_pclk = 22;
    set.xclk_freq_hz = 20000000;
    set.ledc_timer = LEDC_TIMER_0;
    set.ledc_channel = LEDC_CHANNEL_0;
    set.pixel_format = PIXFORMAT_JPEG;
    set.frame_size = FRAMESIZE_VGA;
    set.jpeg_quality = 12;
    set.fb_count = roomy ? 2 : 1;
    set.fb_location = roomy ? CAMERA_FB_IN_PSRAM : CAMERA_FB_IN_DRAM;
    set.grab_mode = roomy ? CAMERA_GRAB_LATEST : CAMERA_GRAB_WHEN_EMPTY;
    if (esp_camera_init(&set) != ESP_OK) {
      failed += 1;
      if (worked && failed >= 3) ESP.restart();
      return false;
    }
    open = true;
    worked = true;
    failed = 0;
    wideNow = 640;
    coarseNow = 12;
    sensor_t *sensor = esp_camera_sensor_get();
    if (sensor != nullptr && sensor->id.PID == OV3660_PID) sensor->set_vflip(sensor, 1);
    for (int first = 0; first < 3; first += 1) {
      camera_fb_t *early = esp_camera_fb_get();
      if (early != nullptr) esp_camera_fb_return(early);
    }
    return true;
  }
};

static char boot[9];
static Board board;
static eye::Eye<Board> camera(board, CAMERA, boot, HUB, TOKEN);

void setup() {
  pinMode(whiteLight, OUTPUT);
  digitalWrite(whiteLight, LOW);
  pinMode(redLight, OUTPUT);
  digitalWrite(redLight, HIGH);
  pinMode(32, OUTPUT);
  digitalWrite(32, HIGH);
  Serial.begin(115200);
  snprintf(boot, sizeof boot, "%08lx", static_cast<unsigned long>(esp_random()));
  beat.attach_ms(100, blink);
  WiFi.mode(WIFI_STA);
}

void loop() {
  camera.step();
}
