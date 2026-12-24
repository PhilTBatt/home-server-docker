import struct
import time


class BME280:
    def __init__(self, i2c, address=0x77):
        self.i2c = i2c
        self.address = address
        chip = i2c.readfrom_mem(address, 0xD0, 1)[0]
        if chip != 0x60 and chip != 0x58:
            raise OSError("not a BME280")
        self.wet = chip == 0x60
        low = i2c.readfrom_mem(address, 0x88, 24)
        self.t = struct.unpack("<Hhh", low[0:6])
        self.p = struct.unpack("<Hhhhhhhhh", low[6:24])
        if self.wet:
            high = i2c.readfrom_mem(address, 0xE1, 7)
            h4 = (high[3] << 4) | (high[4] & 0x0F)
            h5 = (high[5] << 4) | (high[4] >> 4)
            self.h = (
                i2c.readfrom_mem(address, 0xA1, 1)[0],
                struct.unpack("<h", high[0:2])[0],
                high[2],
                h4 - 4096 if h4 > 2047 else h4,
                h5 - 4096 if h5 > 2047 else h5,
                high[6] - 256 if high[6] > 127 else high[6],
            )

    def raw(self):
        if self.wet:
            self.i2c.writeto_mem(self.address, 0xF2, b"\x01")
        self.i2c.writeto_mem(self.address, 0xF4, b"\x25")
        for _ in range(20):
            time.sleep_ms(5)
            if self.i2c.readfrom_mem(self.address, 0xF3, 1)[0] & 0x08 == 0:
                break
        else:
            raise OSError("reading never finished")
        data = self.i2c.readfrom_mem(self.address, 0xF7, 8)
        pressure = (data[0] << 12) | (data[1] << 4) | (data[2] >> 4)
        temp = (data[3] << 12) | (data[4] << 4) | (data[5] >> 4)
        return temp, pressure, (data[6] << 8) | data[7]

    def read(self):
        raw_t, raw_p, raw_h = self.raw()
        if raw_t == 0x80000 or raw_p == 0x80000:
            raise OSError("no reading")
        t1, t2, t3 = self.t
        fine = (raw_t / 16384 - t1 / 1024) * t2 + (raw_t / 131072 - t1 / 8192) ** 2 * t3
        p1, p2, p3, p4, p5, p6, p7, p8, p9 = self.p
        one = fine / 2 - 64000
        two = one * one * p6 / 32768 + one * p5 * 2
        two = two / 4 + p4 * 65536
        one = (p3 * one * one / 524288 + p2 * one) / 524288
        one = (1 + one / 32768) * p1
        if one == 0:
            raise OSError("no reading")
        pascals = (1048576 - raw_p - two / 4096) * 6250 / one
        pascals += (p9 * pascals * pascals / 2147483648 + pascals * p8 / 32768 + p7) / 16
        humidity = None
        if self.wet:
            h1, h2, h3, h4, h5, h6 = self.h
            wet = fine - 76800
            wet = (raw_h - (h4 * 64 + h5 / 16384 * wet)) * (h2 / 65536 * (1 + h6 / 67108864 * wet * (1 + h3 / 67108864 * wet)))
            wet *= 1 - h1 * wet / 524288
            humidity = round(min(100, max(0, wet)), 1)
        return round(fine / 5120, 1), humidity, round(pascals / 100, 1)
