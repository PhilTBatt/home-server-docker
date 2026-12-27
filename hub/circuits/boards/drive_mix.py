import math

AT = (-60, 60, 180)


def clamp(value, low, high):
    return min(high, max(low, value))


def mix(wheels, drive, slide, spin):
    if wheels == "two":
        turn = clamp(spin + slide, -1, 1)
        out = [drive + turn, drive - turn]
    else:
        out = [slide * math.cos(math.radians(at)) - drive * math.sin(math.radians(at)) + spin for at in AT]
    most = max([1] + [abs(one) for one in out])
    return [one / most for one in out]


def bend(value, dead, full, curve=0.5):
    size = abs(value)
    if size <= dead:
        return 0.0
    x = clamp((size - dead) / (full - dead), 0, 1)
    out = (1 - curve) * x + curve * x * x * x
    return out if value > 0 else -out


def ramp(was, to, ms, up=250, down=100):
    slower = abs(to) < abs(was) or was * to < 0
    step = ms / (down if slower else up)
    return min(to, was + step) if to > was else max(to, was - step)
