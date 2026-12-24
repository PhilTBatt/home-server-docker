from machine import I2C, Pin

import gadget_link
import room_sensors

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
sensors = room_sensors.Sensors(i2c, Pin(15, Pin.IN))

gadget_link.run("room", sensors.read, sensors.moving)
