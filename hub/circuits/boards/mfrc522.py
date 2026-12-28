import time

COMMAND = 0x01
IRQ = 0x04
ERROR = 0x06
FIFO = 0x09
LEVEL = 0x0A
CONTROL = 0x0C
FRAMING = 0x0D
MODE = 0x11
TX_MODE = 0x12
RX_MODE = 0x13
TX_CONTROL = 0x14
TX_ASK = 0x15
T_MODE = 0x2A
T_PRESCALER = 0x2B
T_RELOAD_HIGH = 0x2C
T_RELOAD_LOW = 0x2D
VERSION = 0x37
IDLE = 0x00
TRANSCEIVE = 0x0C
RESET = 0x0F
WAKE = 0x52
HALT = 0x50
LEVELS = (0x93, 0x95, 0x97)
CASCADE = 0x88
QUICK = 200
USUAL = 1000


def crc_a(data):
    crc = 0x6363
    for byte in data:
        byte ^= crc & 0xFF
        byte ^= (byte << 4) & 0xFF
        crc = (crc >> 8) ^ (byte << 8) ^ (byte << 3) ^ (byte >> 4)
    return bytes((crc & 0xFF, crc >> 8))


class MFRC522:
    def __init__(self, spi, cs, rst=None):
        self.spi = spi
        self.cs = cs
        self.cs.value(1)
        time.sleep_ms(5)
        self.version = self.read(VERSION)
        self.there()
        if rst is not None:
            rst.value(0)
            time.sleep_ms(2)
            rst.value(1)
            time.sleep_ms(50)
        self.write(COMMAND, RESET)
        time.sleep_ms(50)
        self.there()
        self.ready()

    def there(self):
        for _ in range(4):
            if self.version in (0x00, 0xFF) or self.read(VERSION) != self.version:
                raise OSError("no tag reader answers")

    def ready(self):
        self.write(TX_MODE, 0x00)
        self.write(RX_MODE, 0x00)
        self.write(T_MODE, 0x80)
        self.write(T_PRESCALER, 0xA9)
        self.wait(USUAL)
        self.write(TX_ASK, 0x40)
        self.write(MODE, 0x3D)
        self.write(TX_CONTROL, self.read(TX_CONTROL) | 0x03)

    def write(self, register, value):
        self.cs.value(0)
        self.spi.write(bytes(((register << 1) & 0x7E, value)))
        self.cs.value(1)

    def read(self, register):
        self.cs.value(0)
        self.spi.write(bytes((((register << 1) & 0x7E) | 0x80,)))
        value = self.spi.read(1)[0]
        self.cs.value(1)
        return value

    def wait(self, ticks):
        self.write(T_RELOAD_HIGH, ticks >> 8)
        self.write(T_RELOAD_LOW, ticks & 0xFF)

    def exchange(self, data, bits=0):
        self.write(COMMAND, IDLE)
        self.write(IRQ, 0x7F)
        self.write(LEVEL, 0x80)
        for byte in data:
            self.write(FIFO, byte)
        self.write(FRAMING, bits)
        self.write(COMMAND, TRANSCEIVE)
        self.write(FRAMING, bits | 0x80)
        done = False
        for _ in range(200):
            irq = self.read(IRQ)
            if irq & 0x30:
                done = True
                break
            if irq & 0x01:
                break
        self.write(FRAMING, bits)
        if not done or self.read(ERROR) & 0x1B:
            return None
        count = self.read(LEVEL)
        if count > 16 or self.read(CONTROL) & 0x07:
            return None
        return bytes(self.read(FIFO) for _ in range(count))

    def uid(self):
        self.there()
        if self.read(TX_CONTROL) & 0x03 != 0x03:
            self.ready()
        self.wait(QUICK)
        answer = self.exchange((WAKE,), 7)
        self.wait(USUAL)
        if answer is None or len(answer) != 2:
            return None
        found = b""
        for level in LEVELS:
            part = self.exchange((level, 0x20))
            if part is None or len(part) != 5 or part[0] ^ part[1] ^ part[2] ^ part[3] != part[4]:
                return None
            pick = bytes((level, 0x70)) + part
            sak = self.exchange(pick + crc_a(pick))
            if sak is None or len(sak) != 3 or crc_a(sak[0:1]) != sak[1:3]:
                return None
            if sak[0] & 0x04:
                if part[0] != CASCADE:
                    return None
                found += part[1:4]
                continue
            found += part[0:4]
            self.wait(QUICK)
            self.exchange(bytes((HALT, 0x00)) + crc_a(bytes((HALT, 0x00))))
            return found
        return None
