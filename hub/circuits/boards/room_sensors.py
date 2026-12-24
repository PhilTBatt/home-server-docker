class Sensors:
    def __init__(self, i2c, pir=None, want=("air", "light"), find=("air", "light")):
        self.i2c = i2c
        self.pir = pir
        self.want = want
        self.find = find
        self.air = None
        self.light = None
        self.look()

    def look(self):
        try:
            there = self.i2c.scan()
        except OSError:
            there = []
        if "light" not in self.find:
            there = [address for address in there if address != 0x10 and address != 0x23]
        if "air" not in self.find:
            there = [address for address in there if address not in (0x44, 0x76, 0x77)]
        if self.air is None:
            for address in (0x77, 0x76):
                if address in there:
                    try:
                        import bme280
                        self.air = bme280.BME280(self.i2c, address)
                        break
                    except OSError:
                        pass
        if self.air is None and 0x44 in there:
            import sht40
            self.air = sht40.SHT40(self.i2c)
        if self.light is None and 0x10 in there:
            try:
                import veml7700
                self.light = veml7700.VEML7700(self.i2c)
            except OSError:
                pass
        if self.light is None and 0x23 in there:
            import bh1750
            self.light = bh1750.BH1750(self.i2c)

    def has(self):
        found = []
        if self.air is not None:
            found.append("air")
        if self.light is not None:
            found.append("light")
        if self.pir is not None:
            found.append("motion")
        return found

    def moving(self):
        return self.pir is not None and self.pir.value() == 1

    def glance(self):
        if self.light is None or not getattr(self.light, "fast", False):
            return None
        try:
            return self.light.lux()
        except OSError:
            return None

    def lost(self, name, problem):
        if name in self.want:
            raise problem
        print(name, "sensor not answering:", problem)
        setattr(self, name, None)

    def read(self):
        if (self.air is None and "air" in self.find) or (self.light is None and "light" in self.find):
            self.look()
        for name in self.want:
            if getattr(self, name) is None:
                raise OSError("no " + name + " sensor answers")
        values = {}
        if self.air is not None:
            try:
                got = self.air.read()
                values["temp"] = got[0]
                if got[1] is not None:
                    values["humidity"] = got[1]
                if len(got) > 2:
                    values["pressure"] = got[2]
            except OSError as problem:
                self.lost("air", problem)
        if self.pir is not None:
            values["motion"] = self.moving()
        if self.light is not None:
            try:
                values["light"] = self.light.lux()
            except OSError as problem:
                self.lost("light", problem)
        return values
