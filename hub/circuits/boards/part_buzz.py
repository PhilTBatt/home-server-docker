import time

from machine import Pin, Timer

PIN = 22
SHORT_MS = 70
GAP_MS = 110
REFUSED_EVERY = 1500
ASK_EVERY = 60000
SILENT = ("repeat", "late")

link = None
mine = None
motor = None
ending = None
plan = []
refused = 0
asked = 0


def buzz(times):
    at = time.ticks_ms()
    del plan[:]
    for _ in range(times):
        plan.append((at, 1))
        plan.append((time.ticks_add(at, SHORT_MS), 0))
        at = time.ticks_add(at, SHORT_MS + GAP_MS)


def still(_):
    motor.value(0)


def hear(action, reply):
    global refused
    if not mine.get("options", {}).get("buzz", True):
        return
    if reply is not None and reply.get("ok"):
        if reply.get("did") and action in ("down", "up", "held"):
            buzz(1)
        return
    if reply is None and action == "up":
        return
    if reply is not None and reply.get("why") in SILENT:
        return
    now = time.ticks_ms()
    if action in ("turn", "again", "alive") and 0 < time.ticks_diff(refused, now) <= REFUSED_EVERY:
        return
    refused = time.ticks_add(now, REFUSED_EVERY)
    buzz(2)


def start(the_link, the_mine):
    global link, mine, motor, ending, asked
    link = the_link
    mine = the_mine
    motor = Pin(PIN, Pin.OUT, value=0)
    ending = Timer(-1)
    asked = time.ticks_add(time.ticks_ms(), ASK_EVERY)
    mine.setdefault("heard", []).append(hear)
    print("buzz on GP22")


def rest():
    del plan[:]
    motor.value(0)


def step(now):
    global asked
    if plan and time.ticks_diff(now, plan[0][0]) >= 0:
        on = plan.pop(0)[1]
        motor.value(on)
        if on:
            ending.init(mode=Timer.ONE_SHOT, period=SHORT_MS, callback=still)
    elif not plan and time.ticks_diff(now, asked) >= 0:
        asked = time.ticks_add(now, ASK_EVERY)
        status, fresh = link.ask("GET", "/gadgets/mine")
        if status == 200 and isinstance(fresh, dict):
            mine["options"] = fresh.get("options", {})
