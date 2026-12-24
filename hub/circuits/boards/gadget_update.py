import binascii
import hashlib
import json
import os
import sys
import time

import machine

import gadget_link as link

MARK = "slot"
POLL = 30000
SLOWEST = 300000
PIECE = 512
SPARE = 8192
GAP = 20000
due = None
last = None
wait = POLL
reached = False
settled = False


def read():
    try:
        with open(MARK) as file:
            mark = json.load(file)
        if mark["use"] in ("a", "b"):
            return mark
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return None


def write(mark):
    with open(MARK + ".new", "w") as file:
        json.dump(mark, file)
    os.rename(MARK + ".new", MARK)


def plain(letter):
    return letter == "_" or letter.isdigit() or (letter.isalpha() and letter.islower())


def current():
    mark = read()
    if mark is None:
        try:
            use = __file__.split("/")[-2]
        except (NameError, IndexError):
            use = "a"
        mark = {"use": use if use in ("a", "b") else "a", "state": "good"}
    return mark


def quote(text):
    return "".join(one if one.isalpha() or one.isdigit() or one in "-._" else "%%%02X" % ord(one) for one in text if ord(one) < 128)


def about():
    try:
        board = os.uname().machine
    except AttributeError:
        board = sys.implementation._machine
    return "%s; MicroPython %s" % (board, ".".join(str(bit) for bit in sys.implementation.version[:3]))


def measure(path):
    sums = hashlib.sha256()
    size = 0
    try:
        with open(path, "rb") as file:
            while True:
                piece = file.read(PIECE)
                if not piece:
                    break
                sums.update(piece)
                size += len(piece)
    except OSError:
        return None
    return size, binascii.hexlify(sums.digest()).decode()


def clear(slot):
    try:
        os.mkdir(slot)
    except OSError:
        pass
    for name in os.listdir(slot):
        link.feed()
        os.remove(slot + "/" + name)


def copy(old, new):
    with open(old, "rb") as file:
        with open(new, "wb") as into:
            while True:
                piece = file.read(PIECE)
                if not piece:
                    break
                into.write(piece)
                link.feed()


def named(one):
    if not isinstance(one, dict):
        return False
    name = one.get("as")
    if not isinstance(name, str) or not name.endswith(".py") or len(name) < 4 or len(name) > 27 or name == "main.py":
        return False
    return all(plain(letter) for letter in name[:-3]) and isinstance(one.get("name"), str) and isinstance(one.get("size"), int) and isinstance(one.get("sha256"), str)


def room(files):
    try:
        space = os.statvfs(".")
    except (OSError, AttributeError):
        return True
    return space[0] * space[3] > sum(one["size"] for one in files) + SPARE


def update(manifest):
    mark = current()
    files = manifest.get("files")
    version = manifest.get("version")
    if mark.get("state") == "trying" or not isinstance(version, str) or not isinstance(files, list) or not files:
        return False
    if not all(named(one) for one in files) or not any(one["as"] == "gadget_main.py" for one in files):
        print("update refused: the list of files isn't one this program takes")
        return False
    files = [one for one in files if one["as"] != "gadget_main.py"] + [one for one in files if one["as"] == "gadget_main.py"]
    old = mark["use"]
    new = "b" if old == "a" else "a"
    try:
        clear(new)
        if not room(files):
            print("update refused: not enough room")
            return False
        for one in files:
            link.feed()
            wanted = (one["size"], one["sha256"])
            target = new + "/" + one["as"]
            if measure(old + "/" + one["as"]) == wanted:
                copy(old + "/" + one["as"], target + ".part")
            else:
                with open(target + ".part", "wb") as into:
                    status, sums = link.fetch("/gadgets/update/" + one["name"], into)
                if status != 200 or sums != one["sha256"]:
                    print("update stopped:", one["as"], "didn't arrive whole")
                    return False
            if measure(target + ".part") != wanted:
                print("update stopped:", one["as"], "isn't what the hub listed")
                return False
            os.rename(target + ".part", target)
        for one in files:
            link.feed()
            if measure(new + "/" + one["as"]) != (one["size"], one["sha256"]):
                print("update stopped:", one["as"], "changed after it was checked")
                return False
        write({"use": new, "state": "trying", "version": version, "was": old, "had": mark.get("version"), "tries": 0})
    except OSError as problem:
        print("update stopped:", problem)
        return False
    print("update fetched and checked, restarting into version", version)
    return True


def restart():
    link.close()
    machine.reset()


def met(mark):
    if mark.get("state") == "trying" and not mark.get("met"):
        try:
            write(dict(mark, met=True))
        except OSError:
            pass


def once_more(mark):
    try:
        write({"use": "b" if mark["use"] == "a" else "a", "state": "trying", "version": mark["bad"], "was": mark["use"], "had": mark.get("version"), "tries": 1, "met": True})
    except OSError:
        return
    print("the hub answers now, so version", mark["bad"], "gets one more start")
    restart()


def settle():
    global settled
    mark = read()
    if mark is not None and mark.get("state") == "trying":
        try:
            write({"use": mark["use"], "state": "good", "version": mark.get("version"), "was": mark.get("was"), "had": mark.get("had")})
        except OSError:
            return
        print("running version", mark.get("version"))
    settled = True


def trying():
    mark = read()
    return mark is not None and mark.get("state") == "trying"


def poll(rest=None):
    global reached
    mark = read() or {}
    path = "/gadgets/update?have=%s&on=%s" % (quote(str(mark.get("version") or "")), quote(about()))
    back = mark.get("state") == "back" and mark.get("bad")
    if back and not mark.get("again"):
        path += "&was=" + quote(str(mark["bad"]))
    status, reply = link.ask("GET", path)
    if status != 200 or not isinstance(reply, dict):
        return False
    reached = True
    met(mark)
    if back and mark.get("again") and reply.get("version") == mark["bad"]:
        once_more(mark)
    elif back:
        try:
            write({"use": mark["use"], "state": "good", "version": mark.get("version")})
        except OSError:
            pass
    if reply.get("go") is True and reply.get("version") != mark.get("version"):
        if rest:
            rest()
        if update(reply):
            restart()
    return True


def check(_, mine):
    global due, wait
    wait = POLL if poll() else POLL * 2
    due = time.ticks_add(time.ticks_ms(), wait)


def step(now, rest=None, sound=True):
    global due, wait, last
    if reached and not settled:
        if sound or not trying():
            settle()
        else:
            print("a part of the new program didn't start")
            time.sleep(2)
            restart()
    gap = 0 if last is None else time.ticks_diff(now, last)
    last = now
    if due is not None and time.ticks_diff(now, due) < 0 and 0 <= gap < GAP:
        return
    try:
        wait = POLL if poll(rest) else min(wait * 2, SLOWEST)
    except Exception as problem:
        print("update check failed:", problem)
        wait = SLOWEST
    due = time.ticks_add(now, wait)
