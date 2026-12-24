import binascii
import hashlib
import os
import time

from machine import SPI, Pin

import mfrc522

SCK = 18
MOSI = 19
MISO = 16
CS = 17
RST = 20
LOOK = 150
GONE = 3
KEPT = "tags.key"

link = None
reader = None
key = None
looked = 0
missed = 0
held = None
armed = False


def own_key():
    try:
        with open(KEPT, "rb") as file:
            kept = file.read()
        if len(kept) == 32:
            return kept
    except OSError:
        pass
    made = os.urandom(32)
    with open(KEPT + ".new", "wb") as file:
        file.write(made)
    os.rename(KEPT + ".new", KEPT)
    return made


def keyed(secret, data):
    block = secret + bytes(64 - len(secret))
    inner = hashlib.sha256(bytes(byte ^ 0x36 for byte in block) + data).digest()
    return hashlib.sha256(bytes(byte ^ 0x5C for byte in block) + inner).digest()


def name_of(number):
    return "tag-" + binascii.hexlify(keyed(key, number)[:5]).decode()


def start(the_link, mine):
    global link, reader, key, looked
    link = the_link
    key = own_key()
    spi = SPI(0, baudrate=1000000, polarity=0, phase=0, sck=Pin(SCK), mosi=Pin(MOSI), miso=Pin(MISO))
    reader = mfrc522.MFRC522(spi, Pin(CS, Pin.OUT, value=1), Pin(RST, Pin.OUT, value=1))
    looked = time.ticks_ms()


def step(now):
    global looked, missed, held, armed
    if time.ticks_diff(now, looked) < LOOK:
        return
    looked = now
    number = reader.uid()
    if number is None:
        missed = min(missed + 1, GONE)
        if missed >= GONE:
            held = None
            armed = True
        return
    missed = 0
    if not armed:
        return
    if number == held:
        return
    held = number
    button = name_of(number)
    began = time.ticks_ms()
    reply = link.press(button, "down", max(0, time.ticks_diff(began, now)))
    link.press(button, "up", max(0, time.ticks_diff(time.ticks_ms(), began)))
    if reply is None:
        print("a tag was tapped, and the hub didn't answer")
    elif reply.get("ok"):
        link.flash(30)
        print("a tag was tapped:", reply.get("said") or "done")
    else:
        print("a tag was tapped:", reply.get("said") or "nothing is set for it")
