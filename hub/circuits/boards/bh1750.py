import time


class BH1750:
    def __init__(self, i2c, address=0x23):
        self.i2c = i2c
        self.address = address

    def lux(self):
        self.i2c.writeto(self.address, b"\x20")
        time.sleep_ms(180)
        data = self.i2c.readfrom(self.address, 2)
        return round((data[0] << 8 | data[1]) / 1.2)
