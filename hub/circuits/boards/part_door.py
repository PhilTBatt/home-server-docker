import door
import part_sensors


def start(link, mine):
    print("door:", "open" if door.is_open() else "shut")
    part_sensors.begin(link, mine, door.read, door.is_open)


def step(now):
    part_sensors.step(now)
