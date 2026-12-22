export const boardShared: Readonly<Record<string, string>> = {
  "hub_link.py": "import time\n\nimport machine\nimport network\nimport requests\n\nimport secrets\n\nEVERY = 60\nQUIET = 5\nREFUSED = 300\nBACKOFF_FIRST = 10\nBACKOFF_MOST = 300\nSTEP_MS = 100\n\nled = machine.Pin(\"LED\", machine.Pin.OUT)\nwlan = network.WLAN(network.STA_IF)\ndog = None\nstarted = time.time()\n\n\ndef feed():\n    if dog:\n        dog.feed()\n\n\ndef nap(ms):\n    end = time.ticks_add(time.ticks_ms(), ms)\n    while time.ticks_diff(end, time.ticks_ms()) > 0:\n        feed()\n        time.sleep_ms(50)\n\n\ndef flash(ms):\n    led.on()\n    nap(ms)\n    led.off()\n\n\ndef join():\n    wlan.active(True)\n    wait = 1\n    while not wlan.isconnected():\n        print(\"joining Wi-Fi\")\n        wlan.connect(secrets.WIFI_NAME, secrets.WIFI_PASSWORD)\n        for _ in range(20):\n            if wlan.isconnected():\n                break\n            flash(250)\n            nap(250)\n        if not wlan.isconnected():\n            wlan.disconnect()\n            print(\"no Wi-Fi, trying again in\", wait, \"s\")\n            nap(wait * 1000)\n            wait = min(wait * 2, 60)\n    print(\"joined Wi-Fi\")\n\n\ndef post(board, readings):\n    body = {\"v\": 1, \"board\": board, \"uptime\": time.time() - started, \"readings\": readings}\n    headers = {\"Authorization\": \"Bearer \" + secrets.TOKEN}\n    try:\n        reply = requests.post(secrets.HUB + \"/api/sensors/readings\", json=body, headers=headers, timeout=5)\n        status = reply.status_code\n        reply.close()\n    except OSError as problem:\n        print(\"no answer from the hub:\", problem)\n        status = 0\n    return status\n\n\ndef run(board, read, watch=None):\n    global dog\n    dog = machine.WDT(timeout=8000)\n    join()\n    seen = watch() if watch else None\n    maybe = seen\n    changed = False\n    refused = False\n    backoff = BACKOFF_FIRST\n    now = time.ticks_ms()\n    due = now\n    hold = now\n    while True:\n        feed()\n        now = time.ticks_ms()\n        if watch:\n            state = watch()\n            if state != seen and state == maybe:\n                seen = state\n                changed = True\n            maybe = state\n        if refused:\n            led.value(time.ticks_diff(now, hold) // 1000 % 2)\n        ready = time.ticks_diff(now, hold) >= 0\n        if ready and (changed or time.ticks_diff(now, due) >= 0):\n            if not wlan.isconnected():\n                join()\n            try:\n                readings = read()\n            except OSError as problem:\n                print(\"sensor not answering:\", problem)\n                readings = None\n            status = post(board, readings) if readings is not None else -1\n            now = time.ticks_ms()\n            refused = status == 401\n            if status == 204:\n                changed = False\n                backoff = BACKOFF_FIRST\n                flash(30)\n                hold = time.ticks_add(now, QUIET * 1000)\n                due = time.ticks_add(now, EVERY * 1000)\n            elif refused:\n                print(\"the hub refused this board's token, trying again in\", REFUSED, \"s\")\n                hold = time.ticks_add(now, REFUSED * 1000)\n                due = hold\n            else:\n                print(\"trying again in\", backoff, \"s\")\n                hold = time.ticks_add(now, backoff * 1000)\n                due = hold\n                backoff = min(backoff * 2, BACKOFF_MOST)\n        time.sleep_ms(STEP_MS)\n",
  "sht40.py": "import time\n\n\ndef crc(data):\n    value = 0xFF\n    for byte in data:\n        value ^= byte\n        for _ in range(8):\n            value = (value << 1) ^ 0x31 if value & 0x80 else value << 1\n            value &= 0xFF\n    return value\n\n\nclass SHT40:\n    def __init__(self, i2c, address=0x44):\n        self.i2c = i2c\n        self.address = address\n\n    def read(self):\n        self.i2c.writeto(self.address, b\"\\xfd\")\n        time.sleep_ms(10)\n        data = self.i2c.readfrom(self.address, 6)\n        if crc(data[0:2]) != data[2] or crc(data[3:5]) != data[5]:\n            raise OSError(\"damaged reading\")\n        temp = -45 + 175 * (data[0] << 8 | data[1]) / 65535\n        humidity = -6 + 125 * (data[3] << 8 | data[4]) / 65535\n        return round(temp, 1), round(min(100, max(0, humidity)), 1)\n",
  "bh1750.py": "import time\n\n\nclass BH1750:\n    def __init__(self, i2c, address=0x23):\n        self.i2c = i2c\n        self.address = address\n\n    def lux(self):\n        self.i2c.writeto(self.address, b\"\\x20\")\n        time.sleep_ms(180)\n        data = self.i2c.readfrom(self.address, 2)\n        return round((data[0] << 8 | data[1]) / 1.2)\n",
};

export const boardSim: Readonly<Record<string, string>> = {
  "network.py": "import time\n\nSTA_IF = 0\nJOIN_MS = 1500\n\n\nclass WLAN:\n    def __init__(self, kind=STA_IF):\n        self.on = False\n        self.name = None\n        self.since = 0\n\n    def active(self, on=None):\n        if on is None:\n            return self.on\n        self.on = on\n\n    def connect(self, name, password):\n        self.name = name\n        self.since = time.ticks_ms()\n\n    def disconnect(self):\n        self.name = None\n\n    def isconnected(self):\n        return self.on and self.name is not None and time.ticks_diff(time.ticks_ms(), self.since) >= JOIN_MS\n\n    def status(self):\n        return 3 if self.isconnected() else 1\n\n    def ifconfig(self):\n        return (\"192.0.2.20\", \"255.255.255.0\", \"192.0.2.1\", \"192.0.2.1\")\n",
  "requests.py": "import json as text\n\nimport machine\n\nimport secrets\n\nSCRIPT = 0x4005800C\nUNREACHABLE = 1\n\n\nclass Reply:\n    def __init__(self, status):\n        self.status_code = status\n        self.text = \"\"\n\n    def close(self):\n        pass\n\n\ndef post(url, json=None, headers=None, timeout=None):\n    print(\"would post:\", text.dumps(json))\n    script = machine.mem32[SCRIPT]\n    if script == UNREACHABLE:\n        raise OSError(113)\n    status = script or 204\n    if url != secrets.HUB + \"/api/sensors/readings\":\n        status = 404\n    elif (headers or {}).get(\"Authorization\") != \"Bearer \" + secrets.TOKEN:\n        status = 401\n    print(\"hub said:\", status)\n    return Reply(status)\n",
  "secrets.py": "WIFI_NAME = \"example-wifi\"\nWIFI_PASSWORD = \"example-wifi-password\"\nHUB = \"http://192.0.2.10\"\nTOKEN = \"example-board-token\"\n",
};

export const boardPrograms: Readonly<Record<string, string>> = {
  "room": "from machine import I2C, Pin\n\nimport bh1750\nimport hub_link\nimport sht40\n\ni2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)\nair = sht40.SHT40(i2c)\nlight = bh1750.BH1750(i2c)\npir = Pin(15, Pin.IN)\n\n\ndef moving():\n    return pir.value() == 1\n\n\ndef read():\n    temp, humidity = air.read()\n    return {\"temp\": temp, \"humidity\": humidity, \"motion\": moving(), \"light\": light.lux()}\n\n\nhub_link.run(\"room\", read, moving)\n",
  "filament-box": "from machine import I2C, Pin\n\nimport hub_link\nimport sht40\n\ni2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)\nair = sht40.SHT40(i2c)\n\n\ndef read():\n    temp, humidity = air.read()\n    return {\"temp\": temp, \"humidity\": humidity}\n\n\nhub_link.run(\"filament-box\", read)\n",
  "room-door": "from machine import Pin\n\nimport hub_link\n\nreed = Pin(14, Pin.IN, Pin.PULL_UP)\n\n\ndef is_open():\n    return reed.value() == 1\n\n\ndef read():\n    return {\"open\": is_open()}\n\n\nhub_link.run(\"room-door\", read, is_open)\n",
  "room-window": "from machine import Pin\n\nimport hub_link\n\nreed = Pin(14, Pin.IN, Pin.PULL_UP)\n\n\ndef is_open():\n    return reed.value() == 1\n\n\ndef read():\n    return {\"open\": is_open()}\n\n\nhub_link.run(\"room-window\", read, is_open)\n",
};

export const boardProgramFiles: Readonly<Record<string, string>> = { room: "room.py", "filament-box": "filament_box.py", "room-door": "door.py", "room-window": "window.py" };

const needsFiles = /^[ \t]*(?:import|from)[ \t]+(?:hub_link|sht40|bh1750|network|requests|secrets)\b/m;

export function boardFilesFor(code: string): Record<string, string> | null {
  if (!needsFiles.test(code)) return null;
  return { "secrets.py": boardSim["secrets.py"] ?? "", "network.py": boardSim["network.py"] ?? "", "requests.py": boardSim["requests.py"] ?? "", "sht40.py": boardShared["sht40.py"] ?? "", "bh1750.py": boardShared["bh1750.py"] ?? "", "hub_link.py": boardShared["hub_link.py"] ?? "" };
}

export type HubPost = { body: unknown; status: number | null };

export function hubPosts(text: string): HubPost[] {
  const posts: HubPost[] = [];
  for (const line of text.split("\n")) {
    const clean = line.trim();
    if (clean.startsWith("would post: ")) {
      let body: unknown = null;
      try {
        body = JSON.parse(clean.slice(12));
      } catch {
        body = null;
      }
      posts.push({ body, status: null });
    } else if (clean.startsWith("hub said: ") && posts.length > 0) {
      const status = Number(clean.slice(10));
      const last = posts[posts.length - 1] as HubPost;
      if (last.status === null && Number.isInteger(status)) last.status = status;
    }
  }
  return posts;
}
