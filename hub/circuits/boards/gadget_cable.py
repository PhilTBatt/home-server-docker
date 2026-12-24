import json
import select
import sys
import time

MARK = b"@hub "
PATHS = ("/gadgets/mine", "/gadgets/presses")
HELLO = 2000
BEAT = 1000
GOT = 500
WAIT = 3500
HELD = 7500
MOST = 8192
MARKED = "0123456789abcdef"


class Cable:
    def __init__(self, feed, sign):
        self.feed = feed
        self.sign = sign
        self.state = "ok"
        self.name = None
        self.up = False
        self.mark = ""
        self.busy = False
        self.count = 0
        self.beat = None
        self.wrote = time.ticks_add(time.ticks_ms(), -HELLO)
        self.line = bytearray()
        self.over = False
        self.one = bytearray(1)
        self.inn = select.poll()
        self.inn.register(sys.stdin, select.POLLIN)
        self.out = select.poll()
        self.out.register(sys.stdout, select.POLLOUT)

    def listen(self):
        one = self.one
        ready = self.inn.ipoll
        read = sys.stdin.buffer.readinto
        while True:
            for _ in ready(0):
                break
            else:
                return None
            if not read(one):
                return None
            if one[0] != 10:
                if len(self.line) < MOST:
                    self.line.append(one[0])
                else:
                    self.over = True
                continue
            line = bytes(self.line)
            over = self.over
            self.line = bytearray()
            self.over = False
            if over or line[:len(MARK)] != MARK:
                continue
            try:
                found = json.loads(line[len(MARK):])
            except ValueError:
                continue
            if isinstance(found, dict):
                return found

    def tell(self, what):
        for _ in self.out.ipoll(0):
            sys.stdout.buffer.write(MARK + json.dumps(what).encode() + b"\n")
            self.wrote = time.ticks_ms()
            return True
        self.up = False
        return False

    def number(self):
        self.count += 1
        return self.count

    def hear(self, found):
        mark = found.get("s")
        if found.get("hello") == self.name and isinstance(mark, str) and len(mark) == 16 and all(one in MARKED for one in mark):
            self.mark = mark
            self.state = "ok"
            self.up = True
            self.beat = None
        elif found.get("bye"):
            self.up = False
        elif found.get("id") == self.beat:
            self.beat = None

    def step(self):
        if self.busy or self.name is None:
            return
        while True:
            found = self.listen()
            if found is None:
                break
            self.hear(found)
        gone = time.ticks_diff(time.ticks_ms(), self.wrote)
        if self.up and self.beat is not None and gone >= GOT:
            self.up = False
        if self.up and gone >= BEAT:
            self.beat = self.number()
            self.tell({"s": self.mark, "id": self.beat, "p": self.sign("mine", self.mark, self.name, "")})
        elif not self.up and gone >= HELLO:
            self.beat = None
            self.tell({"hello": self.name})

    def takes(self, path):
        return self.up and not self.busy and path.split("?")[0] in PATHS

    def ask(self, path, body):
        self.busy = True
        try:
            return self.asked(path, body)
        finally:
            self.busy = False

    def asked(self, path, body):
        number = self.number()
        what = {"s": self.mark, "id": number}
        if body is None:
            what["mine"] = path.split("?have=")[1] if "?have=" in path else ""
            what["p"] = self.sign("mine", self.mark, self.name, what["mine"])
        else:
            what["press"] = body
            what["p"] = self.sign("press", self.mark, self.name, body["boot"], body["n"], body["ago"], body["button"], body["action"], body.get("steps", ""))
        self.beat = None
        got = False
        most = HELD if body is not None and body.get("action") == "held" else WAIT
        if self.tell(what):
            start = time.ticks_ms()
            while time.ticks_diff(time.ticks_ms(), start) < (most if got else GOT):
                self.feed()
                found = self.listen()
                if found is None:
                    time.sleep_ms(1)
                elif found.get("bye") or "hello" in found:
                    break
                elif found.get("id") == number:
                    if "status" in found:
                        status, reply = found["status"], found.get("reply")
                        status = status if isinstance(status, int) else 0
                        self.state = "ok" if 0 < status < 500 else "cable"
                        return status, reply if isinstance(reply, dict) else None
                    got = True
        self.up = False
        return 0, None
