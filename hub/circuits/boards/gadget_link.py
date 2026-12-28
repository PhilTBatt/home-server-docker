import binascii
import gc
import hashlib
import json
import os
import socket
import ssl
import time

import machine
import network

import secrets

EVERY = 60
QUIET = 5
REFUSED = 300
BACKOFF_FIRST = 10
BACKOFF_MOST = 300
STEP_MS = 100
PORT = 443
PLAIN = 80
WAIT = 4
MOST = 8192
PIECE = 512
REJOIN = 20000
TURNS = 10000
SETTLE = 1000
HOMEWARD = 300000
BUSY = 30000
FAINT = -80
RELAY = 8443
DOOR = 3
AGAIN = 60000
LOOKING = 20
DATED = 1024
PROMPT = 500
KNOWN = 3600000
PRESSES = "/gadgets/presses"
PLACE = "place"
MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec"
WORDS = {
    "starting": "Starting",
    "no-wifi": "No Wi-Fi",
    "no-time": "Can't get the time",
    "no-hub": "Can't find the hub",
    "not-hub": "That isn't my hub: set me up again",
    "not-relay": "The relay here isn't passing on my hub",
    "refused": "The hub refused my token: set me up again",
    "cable": "On the cable, but the hub isn't answering",
    "ok": "Connected",
}

led = machine.Pin("LED", machine.Pin.OUT)
wlan = network.WLAN(network.STA_IF)
dog = None
started = time.time()
state = "starting"
line = None
fresh = False
context = None
timed = False
doubted = None
joining = None
wide_at = None
net = 0
looked = None
busy = None
stranger = None
through = None
waiting = None
why = [0, 0]
felt = 0
beats = 0
boot = None
count = 0
cable = None
seal = b""
heard = None
clocked = None


def feed():
    if dog:
        dog.feed()
    if cable:
        cable.step()


def wired():
    return cable is not None and cable.up


def keyed(secret, data):
    block = secret + bytes(64 - len(secret))
    inner = hashlib.sha256(bytes(byte ^ 0x36 for byte in block) + data).digest()
    return hashlib.sha256(bytes(byte ^ 0x5C for byte in block) + inner).digest()


def sign(*words):
    return binascii.hexlify(keyed(seal, "\n".join(str(word) for word in words).encode())).decode()


def wire(mine):
    global cable, seal
    if not mine or mine.get("kind") != "controller":
        return
    try:
        import gadget_cable
    except ImportError:
        return
    if cable is None:
        seal = hashlib.sha256(secrets.TOKEN.encode()).digest()
        cable = gadget_cable.Cable(feed, sign)
    cable.name = mine.get("id")


def lately(then, ms):
    return then is not None and 0 <= time.ticks_diff(time.ticks_ms(), then) < ms


def heed(over=False):
    global felt
    felt = min(felt, wlan.status())
    if felt < 0 or over:
        why[net] = felt or -1


def nap(ms):
    end = time.ticks_add(time.ticks_ms(), ms)
    while time.ticks_diff(end, time.ticks_ms()) > 0:
        feed()
        heed()
        time.sleep_ms(50)


def beat(_):
    global beats
    if beats > 0:
        beats -= 1
        feed()


def patiently(work, *more):
    global beats
    beats = LOOKING
    feed()
    timer = machine.Timer(-1)
    timer.init(period=1000, callback=beat)
    try:
        return work(*more)
    finally:
        timer.deinit()


def flash(ms):
    led.on()
    nap(ms)
    led.off()


def standing():
    return cable.state if wired() else state


def said():
    return WORDS[standing()]


def tell(hook):
    global waiting
    waiting = hook


def idle(ms):
    end = time.ticks_add(time.ticks_ms(), ms)
    while time.ticks_diff(end, time.ticks_ms()) > 0 and not wired():
        if waiting:
            waiting()
        nap(100)


def nets():
    home = (secrets.WIFI_NAME, secrets.WIFI_PASSWORD)
    other = getattr(secrets, "OTHER_WIFI_NAME", "")
    return (home, (other, getattr(secrets, "OTHER_WIFI_PASSWORD", ""))) if other else (home,)


def away():
    return net > 0 or at == DOOR


def choose(which):
    global net, at, wide_at, looked, felt
    felt = 0
    if which != net:
        at = DOOR if which == through else kept_place()
        wide_at = None
    net = which
    looked = time.ticks_ms()
    wlan.connect(*nets()[which])


def gone():
    return len(nets()) > 1 and wlan.status() < 0


def join(tries=None):
    global state
    wlan.active(True)
    wait = 1
    while not wlan.isconnected() and not wired():
        close()
        for which in range(len(nets())):
            print("joining the other Wi-Fi" if which else "joining Wi-Fi")
            choose(which)
            for _ in range(20):
                if wlan.isconnected() or wired():
                    break
                flash(250)
                idle(250)
                if gone():
                    break
            if wlan.isconnected() or wired():
                break
            state = "no-wifi"
            heed(True)
            wlan.disconnect()
        else:
            if tries is not None:
                tries -= 1
                if tries < 1:
                    return False
            print("no Wi-Fi, trying again in", wait, "s")
            idle(wait * 1000)
            wait = min(wait * 2, 60)
    print("joined Wi-Fi" if wlan.isconnected() else "on the cable")
    if waiting:
        waiting()
    return True


def homeward():
    global looked, joining
    if lately(looked, HOMEWARD) or lately(busy, BUSY):
        return
    looked = time.ticks_ms()
    try:
        found = patiently(wlan.scan)
    except OSError as problem:
        print("couldn't look for home's Wi-Fi:", problem)
        return
    home = secrets.WIFI_NAME.encode()
    if any(one[0] == home and one[3] > FAINT for one in found):
        print("home's Wi-Fi is back")
        close()
        joining = time.ticks_ms()
        try:
            wlan.disconnect()
            choose(0)
        except OSError as problem:
            print("couldn't join the Wi-Fi:", problem)


def joined():
    global state, joining
    if wlan.isconnected():
        joining = None
        why[net] = 0
        if net:
            homeward()
        return wlan.isconnected()
    state = "no-wifi"
    close()
    heed()
    two = len(nets()) > 1
    if not lately(joining, TURNS if two and net == 0 else REJOIN) or (net == 0 and gone() and not lately(joining, SETTLE)):
        which = 0 if joining is None else (net + 1) % len(nets())
        heed(joining is not None)
        joining = time.ticks_ms()
        print("the Wi-Fi went, joining the other one" if which else "the Wi-Fi went, joining again")
        try:
            wlan.active(True)
            if two:
                wlan.disconnect()
            choose(which)
        except OSError as problem:
            print("couldn't join the Wi-Fi:", problem)
    return False


def kept_place():
    try:
        with open(PLACE) as file:
            return int(file.read()) % 3
    except (OSError, ValueError):
        return 0


at = kept_place()


def keep_place():
    if at == DOOR or at == kept_place():
        return
    try:
        with open(PLACE + ".new", "w") as file:
            file.write(str(at))
        os.rename(PLACE + ".new", PLACE)
    except OSError:
        pass


def spots():
    server = getattr(secrets, "SERVER", "")
    found = (server, server + ".local" if server else "", getattr(secrets, "ADDRESS", ""))
    order = [(at + n) % 3 for n in range(3)]
    return [(n, found[n]) for n in order if found[n]]


def ways():
    usual = [(n, place, PORT) for n, place in spots()]
    gate = wlan.ifconfig()[2]
    if not gate or gate == "0.0.0.0":
        return usual
    door = [(DOOR, gate, RELAY)]
    return door + usual if at == DOOR else usual + door


def reach(place, port):
    where = patiently(socket.getaddrinfo, place, port)[0][-1]
    feed()
    sock = socket.socket()
    try:
        sock.settimeout(WAIT)
        sock.connect(where)
    except OSError:
        sock.close()
        raise
    return sock


def dated(sock):
    got = b""
    until = time.ticks_add(time.ticks_ms(), WAIT * 1000)
    while len(got) < DATED and b"\r\n\r\n" not in got and time.ticks_diff(until, time.ticks_ms()) > 0:
        feed()
        more = sock.recv(256)
        if not more:
            break
        got += more
    for one in got.split(b"\r\n")[:-1]:
        if one[:5].lower() == b"date:":
            bits = one[5:].decode().split()
            clock = bits[4].split(":")
            month = MONTHS.index(bits[2]) // 3 + 1
            return int(bits[3]), month, int(bits[1]), 0, int(clock[0]), int(clock[1]), int(clock[2]), 0
    return None


def hub_time():
    global at
    for n, place in spots():
        feed()
        try:
            sock = reach(place, PLAIN)
        except OSError:
            continue
        try:
            sock.write(("HEAD / HTTP/1.1\r\nHost: %s\r\nConnection: close\r\n\r\n" % secrets.HUB).encode())
            now = dated(sock)
            if now:
                machine.RTC().datetime(now)
                at = n
                return True
        except Exception as problem:
            print("no time from the hub:", problem)
        finally:
            sock.close()
    return False


def clock():
    global started, timed, state
    if not timed:
        before = time.time()
        began = time.ticks_ms()
        try:
            import ntptime
            ntptime.timeout = 2
            patiently(ntptime.settime)
            timed = True
        except Exception:
            timed = hub_time()
        started += time.time() - before - time.ticks_diff(time.ticks_ms(), began) // 1000
        gc.collect()
    if time.time() < getattr(secrets, "SINCE", 0):
        timed = False
        state = "no-time"
        return False
    return True


def slept():
    global timed, doubted, clocked
    timed = False
    doubted = clocked = None


def close():
    global line
    if line is not None:
        try:
            line.close()
        except OSError:
            pass
        line = None
        gc.collect()


def find():
    global line, at, wide_at, stranger, through
    wrong = None
    every = ways()
    if lately(wide_at, AGAIN):
        every = every[-1:] if net and at != DOOR else every[:1]
    for n, place, port in every:
        if n == DOOR and wrong is not None and not net:
            break
        feed()
        try:
            sock = reach(place, port)
        except OSError:
            continue
        feed()
        try:
            line = patiently(lambda: context.wrap_socket(sock, server_hostname=secrets.HUB))
        except ValueError as problem:
            if wrong is None or n != DOOR:
                wrong = n
            sock.close()
            print("not my hub:", str(problem).strip())
            continue
        except OSError:
            sock.close()
            continue
        at = n
        wide_at = None
        through = net if n == DOOR else None if through == net else through
        keep_place()
        return True
    stranger = wrong
    if wrong is not None and wrong != DOOR:
        at = wrong
        wide_at = None
        return None
    if not lately(wide_at, AGAIN):
        wide_at = time.ticks_ms()
    return None if wrong == DOOR and net else False


def connect():
    global fresh, context, state, timed, doubted
    close()
    if not joined() or not clock():
        return False
    try:
        if context is None:
            made = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            made.verify_mode = ssl.CERT_REQUIRED
            made.load_verify_locations(cadata=binascii.a2b_base64(secrets.ROOT))
            context = made
    except ValueError:
        state = "not-hub"
        return False
    met = find()
    if met is None and timed and not lately(doubted, AGAIN):
        print("setting the clock again, in case it was wrong")
        doubted = time.ticks_ms()
        timed = False
        if not clock():
            return False
        met = find()
    if met:
        fresh = True
        state = "ok"
        return True
    state = "no-hub" if met is False else "no-time" if not timed else "not-relay" if stranger == DOOR else "not-hub"
    gc.collect()
    return False


def send(method, path, body):
    data = b"" if body is None else json.dumps(body() if callable(body) else body).encode()
    head = "%s /api%s HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\n" % (method, path, secrets.HUB, secrets.TOKEN)
    if path == PRESSES and clocked is not None and lately(clocked[1], KNOWN):
        head += "Sent-Ms: %d\r\n" % (clocked[0] + time.ticks_diff(time.ticks_ms(), clocked[1]))
    if body is not None:
        head += "Content-Type: application/json\r\n"
    line.write((head + "Content-Length: %d\r\n\r\n" % len(data)).encode() + data)


def head():
    global heard
    heard = None
    feed()
    first = line.readline()
    if not first:
        raise OSError(104)
    status = int(first.split(b" ")[1])
    length = 0
    stay = True
    while True:
        feed()
        one = line.readline()
        if not one:
            raise OSError(104)
        if one == b"\r\n":
            return status, length, stay
        one = one.lower()
        if one.startswith(b"content-length:"):
            length = int(one[15:])
        elif one.startswith(b"hub-ms:"):
            heard = int(one[7:])
        elif one.startswith(b"transfer-encoding:") or (one.startswith(b"connection:") and b"close" in one):
            stay = False


def take(length, into):
    if into is None:
        if length > MOST:
            raise OSError(27)
        data = line.read(length) if length else b""
        if len(data or b"") != length:
            raise OSError(104)
        return data
    sums = hashlib.sha256()
    left = length
    while left > 0:
        feed()
        piece = line.read(min(PIECE, left))
        if not piece:
            raise OSError(104)
        sums.update(piece)
        into.write(piece)
        left -= len(piece)
    return binascii.hexlify(sums.digest()).decode()


def exchange(method, path, body, into):
    global fresh, state, clocked
    for _ in range(2):
        if line is not None and not wlan.isconnected():
            close()
        if line is None and not connect():
            return 0, None
        first = fresh
        fresh = False
        try:
            feed()
            began = time.ticks_ms()
            send(method, path, body)
            status, length, stay = head()
            if heard is not None and lately(began, PROMPT):
                clocked = (heard, time.ticks_ms())
            if into is not None and status != 200:
                take(length, None)
                data = None
            else:
                data = take(length, into)
        except (OSError, ValueError) as problem:
            close()
            if first or into is not None:
                print("no answer from the hub:", problem)
                state = "no-hub"
                return 0, None
            continue
        if not stay:
            close()
        state = "refused" if status == 401 else "ok"
        return status, data
    state = "no-hub"
    return 0, None


def ask(method, path, body=None):
    global busy
    if cable and cable.takes(path):
        status, reply = cable.ask(path, body() if callable(body) else body)
        if wired() or body is not None:
            return status, reply
    status, data = exchange(method, path, body, None)
    if not data:
        return status, None
    try:
        reply = json.loads(data)
    except ValueError:
        return status, None
    if path[:6] == "/drive" and isinstance(reply, dict) and reply.get("on") is True:
        busy = time.ticks_ms()
    return status, reply


def fetch(path, into):
    return exchange("GET", path, None, into)


def press(button, action, ago=0, steps=None):
    global boot, count, busy
    busy = time.ticks_ms()
    if boot is None:
        boot = binascii.hexlify(os.urandom(8)).decode()
    count += 1
    began = time.ticks_ms()
    body = {"boot": boot, "n": count, "button": button, "action": action}
    if steps is not None:
        body["steps"] = steps
    status, reply = ask("POST", PRESSES, lambda: dict(body, ago=ago + max(0, time.ticks_diff(time.ticks_ms(), began))))
    return reply if status == 200 else None


def readings(board, readings):
    body = {"v": 1, "board": board, "uptime": int(time.time() - started), "readings": readings}
    return ask("POST", "/gadgets/readings" if getattr(secrets, "GADGET", False) else "/sensors/readings", body)[0]


def guard():
    global dog
    dog = machine.WDT(timeout=8000)


def start(mine=None):
    guard()
    wire(mine)
    join()
    if wlan.isconnected():
        clock()


def run(board, read, watch=None):
    start()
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
            look = watch()
            if look != seen and look == maybe:
                seen = look
                changed = True
            maybe = look
        if refused:
            led.value(time.ticks_diff(now, hold) // 1000 % 2)
        ready = time.ticks_diff(now, hold) >= 0
        if ready and (changed or time.ticks_diff(now, due) >= 0):
            if not wlan.isconnected():
                join()
            try:
                values = read()
            except OSError as problem:
                print("sensor not answering:", problem)
                values = None
            status = readings(board, values) if values is not None else -1
            if status == 0 and state != "no-hub":
                print(said())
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
