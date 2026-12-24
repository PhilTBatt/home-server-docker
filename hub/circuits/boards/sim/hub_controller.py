import machine

SCRIPT = 0x4005800C
STATES = {10: "muted", 11: "guest", 12: "locked"}
MENU = [["Favourites", ["Trains", "Weather"]], ["Pages", ["Home", "Calendar", "My room", "The workbench", "Music", "Printer", "Deals", "Sky"]]]
FLAT = [title for group in MENU for title in group[1]]
LIST = "5ca1ab1e"
LOCKED = "The hub is locked down, so buttons wait until that's undone"
now = {"page": 2, "up": False, "at": 0, "waiting": False, "talking": False}


def screen(have):
    state = STATES.get(machine.mem32[SCRIPT], "ok")
    if state == "locked":
        return {"state": state, "title": "", "up": False, "at": -1, "list": "0"}
    up = now["up"]
    shown = {"state": state, "title": "The menu" if up else FLAT[now["page"]], "up": up, "at": now["at"] if up else -1, "list": LIST if up else "0"}
    if up and have is not None and have != LIST:
        shown["menu"] = MENU
    return shown


def answer(did, words, again=None, hold=None, holding=False, why=None):
    reply = {"ok": why is None, "did": did, "said": words, "again": again, "hold": hold, "holding": holding, "screen": screen(None)}
    if why:
        reply["why"] = why
    return 200, reply


def menu(at):
    now["up"] = True
    now["at"] = at % len(FLAT)
    return FLAT[now["at"]]


def press(button, action):
    if machine.mem32[SCRIPT] == 12:
        return answer(None, LOCKED, why="locked")
    if button == "y":
        if action == "down":
            now["waiting"] = True
            return answer(None, "", hold=250)
        if action == "held" and now["waiting"]:
            now["waiting"] = False
            now["talking"] = True
            return answer("talk", "Listening", holding=True)
        if action == "up" and now["talking"]:
            now["talking"] = False
            return answer("talk", "Stopped listening")
        if action == "up" and now["waiting"]:
            now["waiting"] = False
            now["up"] = False
            now["page"] = 2
            return answer("home", "Home")
        return answer(None, "", holding=action == "alive" and now["talking"])
    if action not in ("down", "again"):
        return answer(None, "")
    up = now["up"]
    if button in ("left", "right"):
        way = 1 if button == "right" else -1
        if up:
            return answer("menu-" + button, menu(0 if now["at"] >= 2 else 2), 180)
        now["page"] = (now["page"] + way) % len(FLAT)
        return answer("next-page" if way > 0 else "previous-page", ("Next page: " if way > 0 else "Previous page: ") + FLAT[now["page"]], 600)
    if button in ("up", "down"):
        if not up:
            return answer("menu-" + button, "The menu: " + menu(0), 180)
        return answer("menu-" + button, menu(now["at"] + (1 if button == "down" else -1)), 180)
    if action == "again":
        return answer(None, "")
    if button == "press":
        if not up:
            return answer("pick", "Picked what's highlighted")
        now["up"] = False
        now["page"] = now["at"]
        return answer("pick", "Opened " + FLAT[now["page"]])
    if button == "a":
        if not up:
            return answer("menu", "The menu: " + menu(0))
        now["up"] = False
        return answer("menu", "Menu closed")
    if button == "b":
        now["up"] = False
        return answer("menu-close" if up else "close", "Menu closed" if up else "Back")
    if button == "x":
        return answer("tell-me-more", "Tell me more")
    return answer(None, "Nothing is set for that button", why="nothing there")


def hub(method, path, body):
    if method == "GET" and path.startswith("/api/gadgets/mine"):
        mine = {"id": "controller-1", "name": "Controller", "kind": "controller", "parts": ["screen"], "version": None}
        if "?have=" in path:
            mine["screen"] = screen(path.split("?have=")[1])
        return 200, mine
    if method == "POST" and path == "/api/gadgets/presses":
        return press(body.get("button"), body.get("action"))
    return None
