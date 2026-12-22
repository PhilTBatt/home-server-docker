import time


def crc(data):
    value = 0xFF
    for byte in data:
        value ^= byte
        for _ in range(8):
            value = (value << 1) ^ 0x31 if value & 0x80 else value << 1
            value &= 0xFF
    return value


class SHT40:
    def __init__(self, i2c, address=0x44):
        self.i2c = i2c
        self.address = address

    def read(self):
        self.i2c.writeto(self.address, b"\xfd")
        time.sleep_ms(10)
        data = self.i2c.readfrom(self.address, 6)
        if crc(data[0:2]) != data[2] or crc(data[3:5]) != data[5]:
            raise OSError("damaged reading")
        temp = -45 + 175 * (data[0] << 8 | data[1]) / 65535
        humidity = -6 + 125 * (data[3] << 8 | data[4]) / 65535
        return round(temp, 1), round(min(100, max(0, humidity)), 1)
