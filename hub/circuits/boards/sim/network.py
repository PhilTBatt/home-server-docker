import time

import machine

SCRIPT = 0x4005800C
NO_WIFI = 3
STA_IF = 0
JOIN_MS = 1500


class WLAN:
    def __init__(self, kind=STA_IF):
        self.on = False
        self.name = None
        self.since = 0

    def active(self, on=None):
        if on is None:
            return self.on
        self.on = on

    def connect(self, name, password):
        self.name = name
        self.since = time.ticks_ms()

    def disconnect(self):
        self.name = None

    def isconnected(self):
        if machine.mem32[SCRIPT] == NO_WIFI:
            self.name = None
        return self.on and self.name is not None and time.ticks_diff(time.ticks_ms(), self.since) >= JOIN_MS

    def status(self):
        return 3 if self.isconnected() else 1

    def ifconfig(self):
        return ("192.0.2.20", "255.255.255.0", "192.0.2.1", "192.0.2.1")
