from machine import I2C, Pin

import bh1750
import gadget_link
import sht40

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
air = sht40.SHT40(i2c)
light = bh1750.BH1750(i2c)
pir = Pin(15, Pin.IN)


def moving():
    return pir.value() == 1


def read():
    temp, humidity = air.read()
    return {"temp": temp, "humidity": humidity, "motion": moving(), "light": light.lux()}


gadget_link.run("room", read, moving)
