from machine import Pin

import hub_link

reed = Pin(14, Pin.IN, Pin.PULL_UP)


def is_open():
    return reed.value() == 1


def read():
    return {"open": is_open()}


hub_link.run("room-window", read, is_open)
