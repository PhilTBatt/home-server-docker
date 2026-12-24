import time

EIGHTH = 0x1000
TIME_MS = 100
STEP = 0.5376
MOST = 100000


def corrected(lux):
    if lux <= 100:
        return lux
    return (((6.0135e-13 * lux - 9.3924e-9) * lux + 8.1488e-5) * lux + 1.0023) * lux


class VEML7700:
    fast = True

    def __init__(self, i2c, address=0x10):
        self.i2c = i2c
        self.address = address
        self.i2c.writeto_mem(address, 3, b"\x00\x00")
        self.wake()

    def wake(self):
        self.i2c.writeto_mem(self.address, 0, bytes((EIGHTH & 0xFF, EIGHTH >> 8)))
        self.ready = time.ticks_add(time.ticks_ms(), TIME_MS * 2 + 5)

    def lux(self):
        wait = time.ticks_diff(self.ready, time.ticks_ms())
        if 0 < wait <= TIME_MS * 2 + 5:
            time.sleep_ms(wait)
        data = self.i2c.readfrom_mem(self.address, 4, 2)
        if data == b"\x00\x00":
            self.wake()
        return min(MOST, round(corrected((data[0] | (data[1] << 8)) * STEP)))
