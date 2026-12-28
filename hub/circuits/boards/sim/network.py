import time

import machine

SCRIPT = 0x4005800C
NO_WIFI = 3
WRONG_PASSWORD = 5
SHUT_OUT = 6
REFUSALS = {NO_WIFI: -2, WRONG_PASSWORD: -3, SHUT_OUT: 1}
STA_IF = 0
JOIN_MS = 1500
SEEK_MS = 1000


class WLAN:
    def __init__(self, kind=STA_IF):
        self.on = False
        self.name = None
        self.since = 0
        self.trying = False

    def active(self, on=None):
        if on is None:
            return self.on
        self.on = on

    def connect(self, name, password):
        self.name = name
        self.since = time.ticks_ms()
        self.trying = True

    def disconnect(self):
        self.name = None
        self.trying = False

    def isconnected(self):
        if machine.mem32[SCRIPT] in REFUSALS:
            self.name = None
        return self.on and self.name is not None and time.ticks_diff(time.ticks_ms(), self.since) >= JOIN_MS

    def status(self):
        if self.isconnected():
            self.trying = False
            return 3
        if self.trying and time.ticks_diff(time.ticks_ms(), self.since) >= SEEK_MS:
            return REFUSALS.get(machine.mem32[SCRIPT], 1)
        return 1 if self.trying else 0

    def ifconfig(self):
        return ("192.0.2.20", "255.255.255.0", "192.0.2.1", "192.0.2.1")
