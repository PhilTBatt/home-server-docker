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


def ramp(now, aims, ms, up=250, down=100):
    part, whole = 1, 1
    for i in range(len(now)):
        was, to = now[i], aims[i]
        far = abs(to - was)
        step = 1000 * ms // (down if abs(to) < abs(was) or was * to < 0 else up)
        if step * whole < part * far:
            part, whole = step, far
    for i in range(len(now)):
        was, to = now[i], aims[i]
        far = abs(to - was) * part // whole
        far = was + far if to > was else was - far
        now[i] = 0 if was * far < 0 else far
