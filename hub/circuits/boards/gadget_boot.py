import json
import os
import sys
import time

import machine

MARK = "slot"
TRIES = 2
LIMIT = 90000
timer = None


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


def whole(slot):
    try:
        os.stat(slot + "/gadget_main.py")
        return True
    except (OSError, TypeError):
        return False


def choose():
    mark = read()
    if mark is None:
        return {"use": "a" if whole("a") or not whole("b") else "b", "state": "good"}
    if mark.get("state") != "trying":
        if not whole(mark["use"]) and whole(mark.get("was")):
            return {"use": mark["was"], "state": "good"}
        return mark
    back = {"use": mark.get("was"), "state": "back", "version": mark.get("had"), "bad": mark.get("version")}
    if not mark.get("met"):
        back["again"] = True
    if not whole(back["use"]):
        return mark
    tries = mark.get("tries", 0)
    if not isinstance(tries, int) or tries >= TRIES or not whole(mark["use"]):
        try:
            write(back)
        except OSError:
            pass
        print("the new program didn't start, so this is the old one again")
        return back
    mark["tries"] = tries + 1
    try:
        write(mark)
    except OSError:
        return back
    return mark


def late(_):
    mark = read()
    if mark is not None and mark.get("state") == "trying":
        machine.reset()


def start():
    global timer
    mark = choose()
    if mark.get("state") == "trying":
        machine.WDT(timeout=8000)
        timer = machine.Timer(-1)
        timer.init(mode=machine.Timer.ONE_SHOT, period=LIMIT, callback=late)
    sys.path.insert(0, mark["use"])
    try:
        import gadget_main
    except Exception as problem:
        sys.print_exception(problem)
    time.sleep(2)
    machine.reset()


if __name__ == "__main__":
    start()
