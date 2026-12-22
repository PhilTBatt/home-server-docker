import time

import machine
import network
import requests

import secrets

EVERY = 60
QUIET = 5
REFUSED = 300
BACKOFF_FIRST = 10
BACKOFF_MOST = 300
STEP_MS = 100

led = machine.Pin("LED", machine.Pin.OUT)
wlan = network.WLAN(network.STA_IF)
dog = None
started = time.time()


def feed():
    if dog:
        dog.feed()


def nap(ms):
    end = time.ticks_add(time.ticks_ms(), ms)
    while time.ticks_diff(end, time.ticks_ms()) > 0:
        feed()
        time.sleep_ms(50)


def flash(ms):
    led.on()
    nap(ms)
    led.off()


def join():
    wlan.active(True)
    wait = 1
    while not wlan.isconnected():
        print("joining Wi-Fi")
        wlan.connect(secrets.WIFI_NAME, secrets.WIFI_PASSWORD)
        for _ in range(20):
            if wlan.isconnected():
                break
            flash(250)
            nap(250)
        if not wlan.isconnected():
            wlan.disconnect()
            print("no Wi-Fi, trying again in", wait, "s")
            nap(wait * 1000)
            wait = min(wait * 2, 60)
    print("joined Wi-Fi")


def post(board, readings):
    body = {"v": 1, "board": board, "uptime": time.time() - started, "readings": readings}
    headers = {"Authorization": "Bearer " + secrets.TOKEN}
    try:
        reply = requests.post(secrets.HUB + "/api/sensors/readings", json=body, headers=headers, timeout=5)
        status = reply.status_code
        reply.close()
    except OSError as problem:
        print("no answer from the hub:", problem)
        status = 0
    return status


def run(board, read, watch=None):
    global dog
    dog = machine.WDT(timeout=8000)
    join()
    seen = watch() if watch else None
    maybe = seen
    changed = False
    refused = False
    backoff = BACKOFF_FIRST
    now = time.ticks_ms()
    due = now
    hold = now
    while True:
        feed()
        now = time.ticks_ms()
        if watch:
            state = watch()
            if state != seen and state == maybe:
                seen = state
                changed = True
            maybe = state
        if refused:
            led.value(time.ticks_diff(now, hold) // 1000 % 2)
        ready = time.ticks_diff(now, hold) >= 0
        if ready and (changed or time.ticks_diff(now, due) >= 0):
            if not wlan.isconnected():
                join()
            try:
                readings = read()
            except OSError as problem:
                print("sensor not answering:", problem)
                readings = None
            status = post(board, readings) if readings is not None else -1
            now = time.ticks_ms()
            refused = status == 401
            if status == 204:
                changed = False
                backoff = BACKOFF_FIRST
                flash(30)
                hold = time.ticks_add(now, QUIET * 1000)
                due = time.ticks_add(now, EVERY * 1000)
            elif refused:
                print("the hub refused this board's token, trying again in", REFUSED, "s")
                hold = time.ticks_add(now, REFUSED * 1000)
                due = hold
            else:
                print("trying again in", backoff, "s")
                hold = time.ticks_add(now, backoff * 1000)
                due = hold
                backoff = min(backoff * 2, BACKOFF_MOST)
        time.sleep_ms(STEP_MS)


def guard():
    global dog
    dog = machine.WDT(timeout=8000)
