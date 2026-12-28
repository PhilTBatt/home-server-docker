from st7789 import AMBER, BLACK, WHITE, lines

NOBODY = -2
WRONG = -3


def loud(words):
    return [(30, line, 3, AMBER, BLACK) for line in lines(words, 13)]


def soft(*said):
    return [(8, "", 2, WHITE, BLACK)] + [(20, line, 2, WHITE, BLACK) for words in said for line in lines(words, 19)]


def named(name):
    name = '"%s"' % name
    tall, most, size = (30, 13, 3) if len(name) <= 13 else (20, 19, 2)
    return [(tall, name[n:n + most], size, WHITE, BLACK) for n in range(0, len(name), most)]


def wifi(link, new):
    names = [one[0] for one in link.nets()]
    why = link.why[:len(names)]
    if link.wlan.isconnected():
        return loud("On the Wi-Fi") + soft("Looking for the hub.")
    if not all(why):
        return loud("No Wi-Fi") + named(names[link.net]) + soft("Trying to join it.")
    bad = [n for n in range(len(why)) if why[n] != NOBODY]
    if bad:
        name = named(names[bad[0]])
        if why[bad[0]] == WRONG:
            return loud("Wrong password for") + name + soft("On the Gadgets page, tap Set it up again and type it afresh.")
        return loud("Can't join") + name + soft("It won't let me in. Check its password, come closer, or restart the router.")
    both = named(names[0]) + (named(names[1]) if len(names) > 1 else [])
    if len(names) > 1:
        return loud("No Wi-Fi called") + both + soft("Names right? If not, tap Set it up again." if new else "Is either one on, and near enough?")
    if new:
        return loud("No Wi-Fi called") + both + soft("Wrong name? On the Gadgets page, tap Set it up again.", "Right name? It's off, far or 5 GHz.")
    return loud("Can't find your Wi-Fi") + both + soft("Is it on, and near enough? I'll join by myself when it's back.")


def trouble(link, new):
    at = link.standing()
    if at in ("starting", "no-wifi"):
        return wifi(link, new)
    said = loud(link.said())
    if at == "no-hub":
        return said + soft("The Wi-Fi's fine.", "Is the server on?", "I keep looking.", "Wrong address? Tap Set it up again." if new else "")
    if at == "no-time":
        return said + soft("The internet and the hub are both quiet.", "Is the router online? I keep trying.")
    return said
