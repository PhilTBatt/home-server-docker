import json
import math
import re

import numpy as np

MOST_TRIANGLES = 600_000
MOST_PARTS = 400
PLAIN = "8c97a3"
COLOUR = re.compile(r"[0-9a-f]{6}")
STL = np.dtype([("normal", "<f4", 3), ("corners", "<f4", (3, 3)), ("spare", "<u2")])


class Refused(Exception):
    pass


def linear(colour):
    channels = [int(colour[at : at + 2], 16) / 255 for at in (0, 2, 4)]
    return [one / 12.92 if one <= 0.04045 else ((one + 0.055) / 1.055) ** 2.4 for one in channels] + [1.0]


def whole(value, most):
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= most


def from_stl(data):
    count = int.from_bytes(data[80:84], "little") if len(data) >= 84 else 0
    if count < 1 or len(data) != 84 + count * 50:
        raise Refused("bad model")
    if count > MOST_TRIANGLES:
        raise Refused("too detailed")
    corners = np.frombuffer(data, dtype=STL, count=count, offset=84)["corners"].reshape(-1, 3)
    points, joined = np.unique(corners, axis=0, return_inverse=True)
    return points, joined.reshape(-1).astype(np.int32), [(None, 0, count)]


def from_mesh(data):
    length = int.from_bytes(data[4:8], "little")
    if length > 1_000_000 or 8 + length > len(data):
        raise Refused("bad model")
    try:
        head = json.loads(data[8 : 8 + length])
    except (ValueError, RecursionError):
        raise Refused("bad model") from None
    if not isinstance(head, dict):
        raise Refused("bad model")
    corners, triangles, listed = head.get("vertices"), head.get("triangles"), head.get("parts")
    if not whole(corners, 10**8) or not whole(triangles, 10**8) or triangles < 1 or not isinstance(listed, list):
        raise Refused("bad model")
    if triangles > MOST_TRIANGLES:
        raise Refused("too detailed")
    at = 8 + length
    if len(data) != at + corners * 12 + triangles * 12:
        raise Refused("bad model")
    points = np.frombuffer(data, dtype="<f4", count=corners * 3, offset=at).reshape(-1, 3)
    joined = np.frombuffer(data, dtype="<u4", count=triangles * 3, offset=at + corners * 12)
    if joined.max() >= corners:
        raise Refused("bad model")
    parts = []
    for part in listed[:MOST_PARTS]:
        if not isinstance(part, dict):
            raise Refused("bad model")
        first, count, colour = part.get("first"), part.get("count"), part.get("colour")
        if not whole(first, triangles * 3) or not whole(count, triangles * 3 - first) or first % 3 or count % 3:
            raise Refused("bad model")
        colour = colour.lower().removeprefix("#") if isinstance(colour, str) else ""
        parts.append((colour if COLOUR.fullmatch(colour) else None, first // 3, count // 3))
    return points, joined.astype(np.int32), parts


def read(data):
    points, joined, parts = from_mesh(data) if data[:4] == b"HHM1" else from_stl(data)
    if not np.isfinite(points).all():
        raise Refused("bad model")
    used = points[joined]
    low, high = used.min(axis=0).astype(np.float64), used.max(axis=0).astype(np.float64)
    across = float(np.linalg.norm(high - low))
    if not math.isfinite(across) or across < 1e-6:
        raise Refused("bad model")
    middle = np.array([(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]])
    return ((points - middle) * (2 / across)).astype(np.float32), joined, parts


def paint(parts, triangles, colour):
    own = sorted({one for one, _, _ in parts if one is not None})
    if len(own) < 2:
        return [colour or (own[0] if own else PLAIN)], np.zeros(triangles, dtype=np.int32)
    colours = [PLAIN, *own]
    which = np.zeros(triangles, dtype=np.int32)
    for one, first, count in parts:
        which[first : first + count] = 0 if one is None else colours.index(one)
    return colours, which


def swept(points):
    reach = float(np.sqrt((points[:, 0] ** 2 + points[:, 1] ** 2).max()))
    round_it = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    rim = np.stack([np.cos(round_it) * reach, np.sin(round_it) * reach, np.zeros(48)], axis=1)
    return np.concatenate([rim, rim + [0, 0, float(points[:, 2].max())]])


def framed(points, yaw, pitch, half_width, half_height, room=0.8):
    back = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = np.array([-math.sin(yaw), math.cos(yaw), 0.0])
    up = np.cross(back, right)
    across, high, near = points @ right, points @ up, points @ back
    far = 8.0
    for _ in range(24):
        depth = far - near
        x, y = across / depth, high / depth
        size = max((x.max() - x.min()) / (2 * half_width), (y.max() - y.min()) / (2 * half_height))
        far = max(float(near.max()) + 0.5, far * (size / room) ** 0.8)
    depth = far - near
    x, y = across / depth, high / depth
    return back * far, float(x.max() + x.min()) / 2, float(y.max() + y.min()) / 2
