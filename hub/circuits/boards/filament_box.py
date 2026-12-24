from machine import I2C, Pin

import gadget_link
import sht40

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
air = sht40.SHT40(i2c)


def read():
    temp, humidity = air.read()
    return {"temp": temp, "humidity": humidity}


gadget_link.run("filament-box", read)
