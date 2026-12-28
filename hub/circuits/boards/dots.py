import uctypes

import rp2
from machine import Pin, mem32

ROWS = (9, 14, 8, 12, 1, 7, 2, 5)
COLUMNS = (13, 3, 4, 10, 6, 11, 15, 16)
LEGS = 16
SLOTS = 16
SLOT = 250
LEAST = 3
PAIR = 2
MANY = 0x0FFFFFFF
WORDS = SLOTS * 2
RING = 7


@rp2.asm_pio(out_init=(rp2.PIO.OUT_LOW,) * LEGS, out_shiftdir=rp2.PIO.SHIFT_RIGHT, autopull=True, pull_thresh=32)
def scan():
    out(pins, 16)
    out(x, 16)
    label("wait")
    jmp(x_dec, "wait")


def drawer(number):
    return number, rp2.StateMachine(number, scan, freq=1000000, out_base=Pin(0))


def spare():
    for number in range(7):
        try:
            return drawer(number)
        except ValueError:
            pass
    return drawer(7)


def word(pins, us):
    return pins | (max(LEAST, us) - LEAST) << 16


class Dots:
    def __init__(self):
        self.flipped = False
        self.kept = bytearray(WORDS * 8)
        at = uctypes.addressof(self.kept)
        self.at = at + (-at % (WORDS * 4))
        self.show((0,) * 8, 0)
        number, self.machine = spare()
        self.dma = rp2.DMA()
        ctrl = self.dma.pack_ctrl(inc_write=False, ring_size=RING, ring_sel=False, treq_sel=number // 4 * 8 + number % 4)
        self.dma.config(read=self.at, write=self.machine, count=MANY, ctrl=ctrl, trigger=True)
        self.machine.active(1)

    def keep(self):
        if not self.dma.active():
            self.dma.config(count=MANY, trigger=True)

    def slots(self, rows):
        found = []
        idle = sum(1 << leg - 1 for leg in COLUMNS)
        for column in range(8):
            lit = [ROWS[row] for row in range(8) if rows[row] & 128 >> column]
            for first in range(0, len(lit), PAIR):
                pins = idle & ~(1 << COLUMNS[column] - 1)
                for leg in lit[first:first + PAIR]:
                    pins |= 1 << leg - 1
                found.append(pins ^ 0xFFFF if self.flipped else pins)
        return found

    def show(self, rows, bright):
        lit = self.slots(rows) if bright > 0 else []
        on = SLOT * bright // 100
        for slot in range(SLOTS):
            told = word(lit[slot], on) if slot < len(lit) else word(0, on)
            mem32[self.at + slot * 8] = told
            mem32[self.at + slot * 8 + 4] = word(0, SLOT - on)
