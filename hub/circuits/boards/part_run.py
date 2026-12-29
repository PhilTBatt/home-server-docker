import io
import json
import os
import sys
import time

import machine

import gadget_link as link
import gadget_update

MARK = "run.json"
CODE = "run.py"
POLL = 1500
BUSY = 500
AWAY = 5000
LOST = 30000
BATCH = 1024
HELD = 4096
GRACE = 2000
GIVE_UP = 5
say = print
held = []
size = 0
dropped = 0
seq = 0
sent = None
running = None
stopping = None
due = 0
answered = 0
dirty = False
missed = 0
telling = False
last = {}
resting = []


class Stop(BaseException):
    pass


def read():
    try:
        with open(MARK) as file:
            mark = json.load(file)
        if isinstance(mark, dict):
            return mark
    except (OSError, ValueError):
        pass
    return {}


def write(mark):
    with open(MARK + ".new", "w") as file:
        json.dump(mark, file)
    os.rename(MARK + ".new", MARK)


def restart():
    try:
        link.close()
    except Exception:
        pass
    machine.reset()


def catch(*args, **more):
    global size, dropped
    text = more.get("sep", " ").join(str(one) for one in args) + more.get("end", "\n")
    for at in range(0, len(text), BATCH):
        held.append(text[at:at + BATCH])
    size += len(text)
    while size > HELD and len(held) > 1:
        size -= len(held.pop(0))
        dropped += 1
    say(*args, **more)
    if not telling:
        breathe()


def batch():
    global sent, size
    if sent is None and held:
        text = ""
        while held and len(text) + len(held[0]) <= BATCH:
            text += held.pop(0)
        size = sum(len(one) for one in held)
        sent = text
    return sent or ""


def tell(state, error=None):
    global seq, sent, dropped, telling
    body = {"run": running or last.get("id"), "state": state, "seq": seq + 1, "text": batch(), "dropped": dropped}
    if error:
        body["error"] = error
    telling = True
    try:
        status, reply = link.ask("POST", "/gadgets/run", body)
    finally:
        telling = False
    if status in (400, 413) and sent:
        sent = None
        dropped += 1
    if status != 200 or not isinstance(reply, dict):
        return None
    seq += 1
    sent = None
    dropped = 0
    return reply


def breathe():
    global due, answered, stopping
    link.feed()
    now = time.ticks_ms()
    if stopping is not None:
        if time.ticks_diff(now, stopping) > GRACE:
            finish("stopped", None)
            restart()
        raise Stop()
    if time.ticks_diff(now, due) < 0:
        return
    reply = tell("running")
    now = time.ticks_ms()
    due = time.ticks_add(now, BUSY if reply is not None else AWAY)
    if reply is not None:
        answered = now
    if reply is None and time.ticks_diff(now, answered) > LOST or reply is not None and reply.get("stop"):
        stopping = now
        raise Stop()


def nap(ms):
    end = time.ticks_add(time.ticks_ms(), int(ms))
    while True:
        breathe()
        left = time.ticks_diff(end, time.ticks_ms())
        if left <= 0:
            return
        time.sleep_ms(min(left, 50))


class Time:
    def __getattr__(self, name):
        return getattr(time, name)

    def sleep(self, seconds):
        nap(seconds * 1000)

    def sleep_ms(self, ms):
        nap(ms)

    def sleep_us(self, us):
        if us < 20000:
            time.sleep_us(us)
        else:
            nap(us // 1000)


def finish(state, error):
    global last
    last = {"id": running, "state": state, "error": error, "told": False}
    try:
        write(last)
    except OSError:
        pass


def run(offer):
    global running, stopping, due, answered, dirty, seq, sent, dropped, size
    name = offer.get("id")
    if not isinstance(name, str) or name == last.get("id"):
        return
    if dirty:
        restart()
    with open(CODE, "wb") as into:
        status, sums = link.fetch("/gadgets/update/code-" + name, into)
    if status != 200 or sums != offer.get("sha256") or gadget_update.measure(CODE) != (offer.get("size"), offer.get("sha256")):
        say("the code didn't arrive whole, so it wasn't run")
        return
    with open(CODE) as file:
        text = file.read()
    running = name
    stopping = None
    del held[:]
    size = 0
    dropped = 0
    sent = None
    seq = 0
    write({"id": name, "state": "running", "told": False})
    dirty = True
    reply = tell("running")
    if reply is None or reply.get("stop"):
        finish("stopped", None)
        running = None
        return
    answered = time.ticks_ms()
    due = time.ticks_add(answered, BUSY)
    state = "ended"
    error = None
    for rest in resting:
        rest()
    before = sys.modules.get("utime")
    sys.modules["time"] = sys.modules["utime"] = Time()
    try:
        exec(text, {"__name__": "__main__", "print": catch})
    except (Stop, KeyboardInterrupt):
        state = "stopped"
    except SystemExit:
        pass
    except Exception as problem:
        state = "crashed"
        words = io.StringIO()
        sys.print_exception(problem, words)
        error = words.getvalue()[-600:]
    sys.modules["time"] = time
    if before is None:
        sys.modules.pop("utime", None)
    else:
        sys.modules["utime"] = before
    finish(state, error)
    try:
        for _ in range(8):
            link.feed()
            batch()
            more = bool(held)
            if tell("running" if more else state, None if more else error) is None:
                break
            if not more:
                last["told"] = True
                write(last)
                break
    except Exception as problem:
        say("couldn't tell the hub how it ended:", problem)
    running = None
    if state != "ended" or not last.get("told"):
        restart()


def start(_, mine):
    global last, resting
    resting = mine.setdefault("resting", [])
    last = read()
    if last.get("state") == "running":
        last["state"] = "cut"
        last["told"] = False


def step(now):
    global due, missed
    if time.ticks_diff(now, due) < 0:
        return
    due = time.ticks_add(now, POLL)
    try:
        waiting = last.get("id") and not last.get("told")
        body = {"run": last.get("id") if waiting else None, "state": last.get("state") if waiting else "idle", "seq": 0, "text": "", "dropped": 0}
        if waiting and last.get("error"):
            body["error"] = last["error"]
        status, reply = link.ask("POST", "/gadgets/run", body)
        if status != 200 or not isinstance(reply, dict):
            raise OSError(status)
        missed = 0
        if waiting:
            last["told"] = True
            write(last)
        if isinstance(reply.get("run"), dict):
            run(reply["run"])
        elif reply.get("stop") and dirty:
            restart()
    except Exception as problem:
        missed += 1
        due = time.ticks_add(time.ticks_ms(), min(POLL * (1 << missed), 30000))
        if dirty and missed >= GIVE_UP:
            say("the link isn't answering after a program ran, so the board restarts:", problem)
            restart()
