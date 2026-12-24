import filament_box
import part_sensors


def start(link, mine):
    print("filament box sensor:", ", ".join(filament_box.sensors.has()) or "nothing answers")
    part_sensors.begin(link, mine, filament_box.sensors.read)


def step(now):
    part_sensors.step(now)
