#include "../eye.h"

#include <deque>
#include <functional>
#include <string>
#include <vector>

static int passed = 0;
static int failed = 0;

static void check(const std::string &what, bool is) {
  if (is) passed += 1;
  else {
    failed += 1;
    printf("FAIL: %s\n", what.c_str());
  }
}

static std::string answer(int status, const std::string &body, const std::string &more = "") {
  return "HTTP/1.1 " + std::to_string(status) + " So\r\nContent-Type: application/json\r\nContent-Length: " + std::to_string(body.size()) + "\r\n" + more + "\r\n" + body;
}

static std::string told(int n, bool want, int everyMs = 80) {
  return "{\"v\":1,\"n\":" + std::to_string(n) + ",\"want\":" + (want ? "true" : "false") + ",\"wide\":640,\"quality\":0.55,\"everyMs\":" + std::to_string(everyMs) + "}";
}

struct Asked {
  std::string head;
  std::string body;
  eye::Lamp lamp;
  unsigned long at;
};

struct Pretend {
  unsigned long clock = 1000;
  bool linked = false;
  bool reachable = true;
  bool cameraWorks = true;
  size_t pictureSize = 9000;
  size_t bite = 4096;
  unsigned long answerMs = 5;
  unsigned long takeMs = 0;
  int links = 0;
  int darks = 0;
  int given = 0;
  int taken = 0;
  std::string heard;
  std::string coming;
  std::deque<std::string> answers;
  std::vector<Asked> asked;
  std::vector<unsigned long> rests;
  std::vector<uint8_t> frame;
  eye::Lamp lampNow = eye::Lamp::lost;
  std::string said;

  unsigned long now() { return clock; }
  void rest(unsigned long ms) {
    rests.push_back(ms);
    clock += ms;
  }
  bool connected() { return linked; }
  bool connect() {
    links += 1;
    linked = reachable;
    return linked;
  }
  void close() {
    linked = false;
    heard.clear();
    coming.clear();
  }
  bool write(const uint8_t *data, size_t length) {
    if (!linked) return false;
    heard.append(reinterpret_cast<const char *>(data), length);
    const size_t end = heard.find("\r\n\r\n");
    if (end == std::string::npos) return true;
    const size_t at = heard.find("Content-Length: ");
    const size_t size = static_cast<size_t>(atol(heard.c_str() + at + 16));
    if (heard.size() < end + 4 + size) return true;
    asked.push_back({heard.substr(0, end + 4), heard.substr(end + 4), lampNow, clock});
    heard.clear();
    if (answers.empty()) return true;
    coming = answers.front();
    answers.pop_front();
    return true;
  }
  int read(uint8_t *into, size_t room, unsigned long ms) {
    if (coming == "gone") return -1;
    if (coming.empty()) {
      clock += ms;
      return 0;
    }
    clock += answerMs;
    const size_t size = std::min(std::min(room, bite), coming.size());
    memcpy(into, coming.data(), size);
    coming.erase(0, size);
    return static_cast<int>(size);
  }
  bool take(const eye::Told &, eye::Picture &picture) {
    if (!cameraWorks) return false;
    taken += 1;
    clock += takeMs;
    frame.assign(pictureSize, 7);
    frame[0] = 0xff;
    frame[1] = 0xd8;
    picture = {frame.data(), frame.size()};
    return true;
  }
  void give(eye::Picture &) { given += 1; }
  void dark() { darks += 1; }
  void lamp(eye::Lamp next) { lampNow = next; }
  void say(const char *words) { said = words; }
};

using Seen = eye::Eye<Pretend>;

static Seen make(Pretend &kit, const char *id = "camera-1") {
  return Seen(kit, id, "9f3a1c2e", "hub.home", "made-up-token");
}

static void reading() {
  eye::Told got = {0, false, 0, 0, 0};
  check("a good answer is read", eye::readTold(told(7, true).c_str(), got) && got.n == 7 && got.want && got.wide == 640 && fabs(got.quality - 0.55) < 0.001 && got.everyMs == 80);
  check("its keys may come in any order, with gaps", eye::readTold(" { \"want\" : false, \"everyMs\":100,\"quality\":1,\"wide\":320,\"n\":0, \"v\":1 } ", got) && !got.want && got.wide == 320);
  const std::string good = told(7, true);
  const std::vector<std::string> bad = {
    "", "{}", "null", "[]", good + "x", good.substr(0, good.size() - 1), "{\"v\":2" + good.substr(6),
    "{\"v\":1,\"n\":7,\"want\":true,\"wide\":640,\"quality\":0.55}",
    "{\"v\":1,\"v\":1,\"n\":7,\"want\":true,\"wide\":640,\"quality\":0.55,\"everyMs\":80}",
    "{\"v\":1,\"n\":7.5,\"want\":true,\"wide\":640,\"quality\":0.55,\"everyMs\":80}",
    "{\"v\":1,\"n\":7,\"want\":1,\"wide\":640,\"quality\":0.55,\"everyMs\":80}",
    "{\"v\":1,\"n\":7,\"want\":true,\"wide\":99999,\"quality\":0.55,\"everyMs\":80}",
    "{\"v\":1,\"n\":7,\"want\":true,\"wide\":640,\"quality\":nan,\"everyMs\":80}",
    "{\"v\":1,\"n\":7,\"want\":true,\"wide\":640,\"quality\":0.55,\"everyMs\":0}",
    "{\"v\":1,\"n\":7,\"want\":true,\"wide\":640,\"quality\":0.55,\"everyMs\":80,\"more\":1}",
  };
  for (const std::string &one : bad) check("a bad answer is refused: " + one, !eye::readTold(one.c_str(), got));

  eye::Head head = {0, 0, false};
  check("a head is read, whatever its letters' case", eye::readHead("HTTP/1.1 200 OK\r\ncontent-LENGTH: 12\r\n\r\n", head) && head.status == 200 && head.length == 12 && head.stay);
  check("and says when the line's to be shut", eye::readHead("HTTP/1.1 200 OK\r\nContent-Length: 1\r\nConnection: close\r\n\r\n", head) && !head.stay);
  check("one with no length is refused", !eye::readHead("HTTP/1.1 200 OK\r\n\r\n", head));
  check("one sent in pieces is refused", !eye::readHead("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nTransfer-Encoding: chunked\r\n\r\n", head));
  check("something that isn't http is refused", !eye::readHead("SSH-2.0\r\n\r\n", head));

  char name[25];
  eye::nameOf("camera-1", name, sizeof name);
  check("the first board is Camera board", std::string(name) == "Camera board");
  eye::nameOf("camera-12", name, sizeof name);
  check("the others have their number", std::string(name) == "Camera board 12");
  check("the picture is never bigger than was asked", eye::sizeFor(1920) == 640 && eye::sizeFor(640) == 640 && eye::sizeFor(639) == 320 && eye::sizeFor(100) == 160);
  check("quality goes the camera's way round, and stays where it's safe", eye::coarseness(1) == 10 && eye::coarseness(0.55f) == 12 && eye::coarseness(0.3f) == 22 && eye::coarseness(0.05f) == 32);
}

static void sending() {
  Pretend kit;
  Seen one = make(kit);
  kit.answers = {answer(200, told(4, false)), answer(200, told(5, true)), answer(200, told(5, true)), answer(200, told(6, false)), answer(200, told(6, false))};
  one.step();
  check("it says it's ready first, as itself", kit.asked.size() == 1 && kit.asked[0].head.rfind("POST /api/drive/cameras/camera-1/ready HTTP/1.1\r\n", 0) == 0);
  check("with its key, the hub's name and the size of what follows", kit.asked[0].head.find("\r\nHost: hub.home\r\nAuthorization: Bearer made-up-token\r\nContent-Type: application/json\r\n") != std::string::npos);
  check("in the contract's words", kit.asked[0].body == "{\"v\":1,\"boot\":\"9f3a1c2e\",\"name\":\"Camera board\",\"kind\":\"board\",\"after\":-1}");
  check("the light only winks while nothing's sent", kit.asked[0].lamp == eye::Lamp::ready && kit.taken == 0);
  one.step();
  check("it asks again with the number it was last given", kit.asked[1].body.find("\"after\":4}") != std::string::npos && kit.taken == 0);
  one.step();
  check("wanted, it sends one picture", kit.taken == 1 && kit.asked[2].head.rfind("POST /api/drive/cameras/camera-1/frame?boot=9f3a1c2e HTTP/1.1\r\n", 0) == 0 && kit.asked[2].head.find("Content-Type: image/jpeg\r\nContent-Length: 9000\r\n") != std::string::npos && kit.asked[2].body.size() == 9000);
  check("with its light on before a byte has gone", kit.asked[2].lamp == eye::Lamp::live);
  one.step();
  check("no sooner than it was told to", kit.asked[3].at - kit.asked[2].at >= 80 && kit.taken == 2);
  one.step();
  check("a hub that answers not wanted at once isn't asked again without a pause", kit.asked[1].at - kit.asked[0].at >= 250);
  check("told to stop, it stops at once", kit.taken == 2 && kit.asked[4].head.find("/ready ") != std::string::npos && kit.asked[4].lamp == eye::Lamp::ready);
  check("every picture is handed back to the camera", kit.given == kit.taken);
  check("all of it over one connection", kit.links == 1);
}

static void leaving() {
  Pretend kit;
  Seen one = make(kit);
  kit.answers = {answer(200, told(1, true)), answer(200, told(2, false))};
  one.step();
  one.step();
  for (int n = 0; n < 4; n += 1) kit.answers.push_back(answer(200, told(2, false)));
  kit.answerMs = 20000;
  one.step();
  check("the camera's kept for a moment, in case it's wanted again", kit.darks == 0);
  one.step();
  one.step();
  one.step();
  check("then it's let go, once", kit.darks == 1);

  Pretend cut;
  Seen away = make(cut);
  cut.answers = {answer(200, told(1, true)), answer(200, told(1, true))};
  away.step();
  away.step();
  cut.linked = false;
  cut.reachable = false;
  for (int n = 0; n < 9; n += 1) away.step();
  check("with the hub gone it's let go too", cut.darks == 1);

  Pretend old;
  Seen gap = make(old);
  old.answers = {answer(200, told(1, true)), answer(200, told(1, true)), answer(200, told(1, false))};
  gap.step();
  gap.step();
  old.linked = false;
  old.clock += 30000;
  gap.step();
  check("a line that dropped between two pictures says it's ready first, never sends on an old want", old.asked.size() == 3 && old.asked[2].head.find("/ready ") != std::string::npos && old.taken == 1);

  Pretend late;
  Seen stale = make(late);
  late.takeMs = 5000;
  late.answers = {answer(200, told(1, true)), answer(200, told(1, false))};
  stale.step();
  stale.step();
  stale.step();
  check("and so does a camera that took too long to start", late.asked.size() == 2 && late.asked[1].head.find("/ready ") != std::string::npos && late.given == 1);

  Pretend other;
  Seen two = make(other);
  other.answers = {answer(200, told(1, true)), answer(410, "{\"error\":\"x\"}")};
  two.step();
  const bool last = two.step();
  const size_t asked = other.asked.size();
  for (int n = 0; n < 50; n += 1) two.step();
  check("told another has its name, it stops, lets the camera go and says so", !last && other.darks == 1 && other.lampNow == eye::Lamp::taken && other.said.find("Another camera has this name now") == 0);
  check("and never fights to take it back", other.asked.size() == asked);
}

static void trouble() {
  for (const auto &one : std::vector<std::pair<int, unsigned long>>{{401, 30000}, {403, 30000}, {404, 5000}, {409, 5000}, {423, 5000}}) {
    Pretend kit;
    Seen it = make(kit);
    kit.answers = {answer(one.first, "{\"error\":\"x\"}"), answer(200, told(1, false))};
    it.step();
    it.step();
    check(std::to_string(one.first) + " is waited out, and it carries on by itself", kit.rests.size() >= 1 && kit.rests[0] == one.second && kit.asked.size() == 2 && kit.lampNow == eye::Lamp::ready && kit.links == 1);
  }

  Pretend kit;
  Seen again = make(kit);
  kit.answers = {answer(200, told(3, true)), answer(409, "{\"error\":\"x\"}"), answer(200, told(1, false))};
  again.step();
  again.step();
  again.step();
  check("a hub that's started again is told it's ready again", kit.asked.size() == 3 && kit.asked[2].body.find("\"after\":3}") != std::string::npos);

  Pretend cut;
  Seen lost = make(cut);
  cut.answers = {answer(200, told(1, true)), "gone", answer(200, told(1, false))};
  lost.step();
  lost.step();
  check("a dropped line turns the light off", cut.lampNow == eye::Lamp::lost);
  lost.step();
  check("and it's back on a new one at once", cut.links == 2 && cut.rests.size() == 2 && cut.rests[0] == 0 && cut.asked.size() == 3);

  Pretend away;
  Seen alone = make(away);
  away.reachable = false;
  for (int n = 0; n < 7; n += 1) alone.step();
  check("a hub that's away is tried less and less often, never faster", away.rests == std::vector<unsigned long>{0, 1000, 2000, 5000, 10000, 10000, 10000});
  away.reachable = true;
  away.answers = {answer(200, told(1, false))};
  alone.step();
  check("until it's back", away.lampNow == eye::Lamp::ready && away.asked.size() == 1);

  Pretend silent;
  Seen waiting = make(silent);
  silent.answers = {answer(200, told(1, true))};
  waiting.step();
  const unsigned long from = silent.clock;
  waiting.step();
  check("a picture that's never answered is given up on in 4 seconds", silent.clock - from >= 4000 && silent.clock - from < 4200 && !silent.linked);

  for (const std::string &odd : std::vector<std::string>{answer(200, "{\"v\":1}"), answer(200, told(1, false) + std::string(600, ' ')), "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n", std::string("HTTP/1.1 200 OK\r\n\0Content-Length: 1\r\n\r\n1", 40), std::string(5000, 'x'), answer(200, told(1, true)) + "more", answer(200, told(1, true) + std::string("\0x", 2)), answer(423, "{}") + "more", answer(500, "x")}) {
    Pretend strange;
    Seen it = make(strange);
    strange.answers = {odd};
    it.step();
    check("an odd answer is never obeyed: " + odd.substr(0, 60), !it.now().want && !strange.linked);
  }

  Pretend slow;
  Seen bits = make(slow);
  slow.bite = 1;
  slow.answers = {answer(200, told(9, false))};
  bits.step();
  check("an answer that comes a byte at a time is still whole", bits.now().n == 9 && slow.linked);

  Pretend big;
  Seen heavy = make(big);
  big.pictureSize = static_cast<size_t>(eye::pictureMost) + 1;
  big.answers = {answer(200, told(1, true)), answer(200, told(1, true))};
  heavy.step();
  heavy.step();
  heavy.step();
  check("a picture that's too big is never sent, and it asks if it's still wanted", big.asked.size() == 2 && big.asked[1].head.find("/ready ") != std::string::npos && big.given == 1);

  Pretend broken;
  Seen blind = make(broken);
  broken.cameraWorks = false;
  broken.answers = {answer(200, told(1, true)), answer(200, told(1, true))};
  blind.step();
  blind.step();
  check("a camera that doesn't answer is said, with what to check", broken.said.find("The camera isn't answering.") == 0 && broken.darks == 1 && broken.lampNow == eye::Lamp::lost);
  broken.cameraWorks = true;
  broken.answers.push_back(answer(200, told(1, true)));
  blind.step();
  blind.step();
  check("and tried again by itself", broken.taken == 1);
}

int main() {
  reading();
  sending();
  leaving();
  trouble();
  printf("%d passed, %d failed\n", passed, failed);
  return failed == 0 ? 0 : 1;
}
