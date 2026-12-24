from machine import I2C, Pin

import gadget_link
import room_sensors

i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
sensors = room_sensors.Sensors(i2c, want=("air",), find=("air",))

if __name__ == "__main__":
    gadget_link.run("filament-box", sensors.read)
