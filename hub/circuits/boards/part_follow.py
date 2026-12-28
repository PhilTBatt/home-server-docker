import time

import part_oled as screen

ASK = 200
CALM = 2000
WATCH = 500
MOVING = 5000
USED = 10
LIT = 20000
SAID = 3000
TROUBLE = 5000
AWAY_FIRST = 2000
AWAY_MOST = 15000
FAINT = 60000
AFRESH = 5000
MEND = 1000

link = None
mine = None
told = ("Starting", "")
said = ""
said_at = 0
trouble = None
drawn = None
drawn_at = 0
faint = False
dark = False
lost = False
moved = 0
asked = 0
wait = 0
heard = None
last = 0
answer = 0


def since(then):
    gone = time.ticks_diff(time.ticks_ms(), then)
    return gone if gone >= 0 else 1 << 29


def wifi():
    global last
    name = link.nets()[link.net][0]
    status = link.wlan.status()
    if status < 0:
        last = status
    if last == -3:
        return ("No Wi-Fi", "Wrong password for " + name)
    return ("No Wi-Fi", ("Can't find " if last == -2 else "Trying ") + name)


def standing():
    if link.state == "no-wifi":
        return wifi()
    return ("No hub", "It answered with an error, %d" % answer if link.state == "ok" else link.said())


def wanted():
    if trouble is not None:
        return trouble
    if said and since(said_at) < SAID:
        return (told[0], said)
    return (told[0], mine.get("note") or told[1])


def touch():
    global moved
    moved = time.ticks_ms()


def draw():
    global drawn, drawn_at, faint, dark, lost
    want = wanted()
    if want != drawn:
        touch()
    wrong = trouble is not None or mine.get("wrong") is True
    low = wrong and since(moved) >= FAINT
    off = not wrong and since(moved) >= LIT
    same = want == drawn and low == faint and off == dark
    if lost:
        if since(drawn_at) < MEND:
            return
    elif same and (dark or since(drawn_at) < AFRESH):
        return
    drawn_at = time.ticks_ms()
    try:
        if off:
            screen.dark()
        else:
            if want != drawn or lost:
                screen.page(want[0], want[1])
            screen.glass(low)
        if want != drawn or off != dark:
            print("small screen:", "dark" if off else want[0] + " | " + want[1])
        if lost:
            print("the small screen is back")
        drawn, faint, dark, lost = want, low, off, False
    except OSError as problem:
        if not lost:
            print("the small screen isn't answering:", problem)
        drawn, lost = want, True


def take(view):
    global told, trouble, heard, last
    if not isinstance(view, dict) or not isinstance(view.get("title"), str) or not isinstance(view.get("under"), str):
        return False
    trouble = None
    last = 0
    heard = time.ticks_ms()
    told = (view["title"], view["under"])
    used = view.get("used")
    if isinstance(used, int) and used < USED and since(moved) > used * 1000:
        set_moved(used)
    return True


def set_moved(used):
    global moved
    moved = time.ticks_add(time.ticks_ms(), -1000 * used)


def failed():
    global trouble
    if heard is None or since(heard) >= TROUBLE or link.state in ("refused", "not-hub"):
        trouble = standing()


def hear(action, reply):
    global said, said_at, asked, wait
    touch()
    if reply is None:
        failed()
    else:
        take(reply.get("follow"))
        asked = time.ticks_ms()
        if action != "up" or reply.get("said"):
            said = "" if reply.get("ok") else reply.get("said") or ""
            said_at = asked
        wait = ASK
    draw()


def ask():
    global asked, wait, answer
    path = "/gadgets/mine?follow=1"
    if "reads" in mine:
        path += "&reads=yes" if mine["reads"] else "&reads=no"
    answer, reply = link.ask("GET", path)
    if answer == 200 and isinstance(reply, dict):
        if isinstance(reply.get("options"), dict):
            mine["options"] = reply["options"]
            screen.fit(mine)
        if not take(reply.get("follow")):
            take({"title": mine.get("name", "Ready"), "under": ""})
        wait = ASK if since(moved) < MOVING else WATCH if mine.get("options", {}).get("jarvis") else CALM
    else:
        failed()
        wait = min(wait * 2, AWAY_MOST) if wait >= AWAY_FIRST else AWAY_FIRST
    asked = time.ticks_ms()


def waiting():
    global trouble
    words = wifi()
    if link.state == "no-wifi":
        trouble = words
    draw()


def early(the_link, the_mine):
    global link, mine
    link = the_link
    mine = the_mine
    screen.fit(mine)
    touch()
    draw()
    link.tell(waiting)


def start(the_link, the_mine):
    global link, mine, asked
    link = the_link
    mine = the_mine
    link.tell(None)
    screen.fit(mine)
    mine.setdefault("heard", []).append(hear)
    touch()
    ask()
    draw()


def rest():
    global drawn
    drawn = None
    try:
        screen.page("Updating")
        screen.glass()
    except OSError:
        pass


def step(now):
    global wait
    if mine.get("touched"):
        mine["touched"] = False
        touch()
        wait = min(wait, ASK) if trouble is None else wait
    if since(asked) >= wait:
        ask()
    draw()
