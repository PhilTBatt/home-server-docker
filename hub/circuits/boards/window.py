from machine import Pin

import gadget_link

reed = Pin(14, Pin.IN, Pin.PULL_UP)


def is_open():
    return reed.value() == 1


def read():
    return {"open": is_open()}


if __name__ == "__main__":
    gadget_link.run("room-window", read, is_open)
