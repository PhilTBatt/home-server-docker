import json as text

import machine

import secrets

SCRIPT = 0x4005800C
UNREACHABLE = 1


class Reply:
    def __init__(self, status):
        self.status_code = status
        self.text = ""

    def close(self):
        pass


def post(url, json=None, headers=None, timeout=None):
    print("would post:", text.dumps(json))
    script = machine.mem32[SCRIPT]
    if script == UNREACHABLE:
        raise OSError(113)
    status = script or 204
    if url != secrets.HUB + "/api/sensors/readings":
        status = 404
    elif (headers or {}).get("Authorization") != "Bearer " + secrets.TOKEN:
        status = 401
    print("hub said:", status)
    return Reply(status)
