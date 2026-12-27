import json
import time

import gadget_link as link

try:
    import gadget_update as update
except ImportError:
    update = None

KEPT = "mine.json"
parts = []
sound = True


def kept():
    try:
        with open(KEPT) as file:
            return json.load(file)
    except (OSError, ValueError):
        return None


def asked():
    status, mine = link.ask("GET", "/gadgets/mine")
    if status != 200 or not isinstance(mine, dict):
        print(link.said())
        return None
    if mine != kept() and not link.wired():
        try:
            with open(KEPT, "w") as file:
                json.dump(mine, file)
        except OSError as problem:
            print("couldn't keep what the hub said:", problem)
    if update:
        update.check(link, mine)
    return mine


def broke(problem):
    global sound
    if not isinstance(problem, OSError):
        sound = False


def rest():
    for part in parts:
        if hasattr(part, "rest"):
            try:
                part.rest()
            except Exception as problem:
                print("part", part.__name__, "couldn't wait:", problem)


def load(mine):
    for name in mine.get("parts", []):
        link.feed()
        try:
            part = __import__("part_" + name)
            part.start(link, mine)
            parts.append(part)
        except Exception as problem:
            print("part", name, "not started:", problem)
            broke(problem)


def early(mine):
    if mine is not None and "nunchuk" in mine.get("parts", []):
        link.guard()
        try:
            __import__("part_nunchuk").early(link, mine)
        except Exception as problem:
            print("the Nunchuk isn't up yet:", problem)
    if mine is None or "screen" not in mine.get("parts", []):
        return
    link.guard()
    try:
        __import__("part_screen").early(link)
    except Exception as problem:
        print("the screen isn't up yet:", problem)


def main():
    early(kept())
    link.start(kept())
    mine = asked() or kept()
    wait = 1
    while mine is None:
        link.nap(wait * 1000)
        wait = min(wait * 2, 60)
        mine = asked()
    link.wire(mine)
    print("I am", mine.get("id"), "with", len(mine.get("parts", [])), "parts")
    load(mine)
    while True:
        link.feed()
        link.joined()
        now = time.ticks_ms()
        for part in parts:
            try:
                part.step(now)
            except Exception as problem:
                print("part", part.__name__, "stopped:", problem)
                parts.remove(part)
                broke(problem)
        if update:
            update.step(now, rest, sound)
        time.sleep_ms(10)


main()
