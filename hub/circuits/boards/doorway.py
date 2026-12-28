import socket
import time

import machine

import gadget_link

PORT = 80
PROVE_EVERY = 1000
PROVEN_FOR = 2500
LIMIT_MS = 250
CALLER_MS = 300
STEP_MS = 10
LOOKS = 8
LOOK_MS = 3

lamp = machine.Pin(16, machine.Pin.OUT, value=1)
eye = machine.Pin(17, machine.Pin.IN, machine.Pin.PULL_UP)
reed = machine.Pin(14, machine.Pin.IN, machine.Pin.PULL_UP)
proven = None
tried = None
fault = False


def settle(level):
    end = time.ticks_add(time.ticks_ms(), LIMIT_MS)
    while eye.value() != level:
        if time.ticks_diff(end, time.ticks_ms()) <= 0:
            return False
        gadget_link.feed()
        time.sleep_ms(1)
    return True


def stays(level):
    for _ in range(LOOKS):
        if eye.value() != level:
            return False
        time.sleep_ms(LOOK_MS)
    return True


def prove():
    lamp.off()
    dark = settle(0) and stays(0)
    lamp.on()
    if dark:
        settle(1)
    return dark


def check():
    global proven, tried, fault
    now = time.ticks_ms()
    if eye.value() != 1:
        return
    if tried is not None and time.ticks_diff(now, tried) < PROVE_EVERY:
        return
    good = prove()
    tried = time.ticks_ms()
    if good and (fault or proven is None):
        print("beam proven")
    if not good and not fault:
        print("the receiver sees light with the sender dark: not clear")
    fault = not good
    proven = tried if good else None


def clear():
    if proven is None or time.ticks_diff(time.ticks_ms(), proven) >= PROVEN_FOR:
        return False
    return lamp.value() == 1 and eye.value() == 1


def shut():
    return reed.value() == 0


def steady():
    empty = closed = True
    for _ in range(LOOKS):
        empty = empty and clear()
        closed = closed and shut()
        time.sleep_ms(LOOK_MS)
    return empty, closed


def word(yes):
    return "true" if yes else "false"


def answer(caller):
    try:
        caller.settimeout(CALLER_MS / 1000)
        asked = caller.recv(256).split(b"\r\n", 1)[0].split(b" ")
    except OSError:
        asked = []
    if len(asked) >= 2 and asked[0] == b"GET" and asked[1] == b"/doorway":
        status = "200 OK"
        empty, closed = steady()
        body = '{"clear": %s, "shut": %s}' % (word(empty), word(closed))
    else:
        status = "404 Not Found"
        body = "{}"
    head = "HTTP/1.1 %s\r\nContent-Type: application/json\r\nContent-Length: %d\r\nConnection: close\r\n\r\n" % (status, len(body))
    try:
        caller.sendall((head + body).encode())
    except OSError:
        pass
    caller.close()


def listen():
    door = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    door.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    door.bind(("0.0.0.0", PORT))
    door.listen(1)
    door.setblocking(False)
    return door


def run():
    gadget_link.guard()
    gadget_link.join()
    door = listen()
    print("answering on port", PORT)
    while True:
        gadget_link.feed()
        if not gadget_link.wlan.isconnected():
            gadget_link.join()
        check()
        try:
            caller, _ = door.accept()
        except OSError:
            caller = None
        if caller is not None:
            answer(caller)
        time.sleep_ms(STEP_MS)


run()
