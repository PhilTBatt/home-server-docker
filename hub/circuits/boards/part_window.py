import window
import part_sensors


def start(link, mine):
    print("window:", "open" if window.is_open() else "shut")
    part_sensors.begin(link, mine, window.read, window.is_open)


def step(now):
    part_sensors.step(now)
