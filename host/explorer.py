#!/usr/bin/python3

import json
import re
import socket
import struct
import sys
import time
import unicodedata

MDNS_GROUP = "224.0.0.251"
MDNS_PORT = 5353
SSDP_GROUP = "239.255.255.250"
SSDP_PORT = 1900

TYPE_PTR = 12
TYPE_TXT = 16
TYPE_A = 1
TYPE_AAAA = 28
TYPE_SRV = 33
CLASS_IN = 1
UNICAST_RESPONSE = 0x8000
CACHE_FLUSH = 0x8000

BROWSE = ("_services", "_dns-sd", "_udp", "local")

MOST_PACKET_BYTES = 9000
MOST_PACKETS = 400
MOST_RECORDS = 200
MOST_JUMPS = 32
MOST_NAME_BYTES = 255
MOST_TYPES = 40
TYPES_PER_QUESTION = 8
MOST_DEVICES = 64
MOST_SERVICES = 24
MOST_SSDP_TYPES = 16
MOST_TEXT = 64
MOST_MDNS_BYTES = 96 * 1024
MOST_SSDP_BYTES = 48 * 1024
BROWSE_WAIT = 2.0
TYPES_WAIT = 3.0
SSDP_WAIT = 3.0
SSDP_MX = 2
SSDP_GAP = 0.5
SSDP_NAME = "home-hub"
PACE = 0.05
KEPT_TXT = ("md", "fn", "ty", "am", "model", "product")

service_label = re.compile(r"^_[A-Za-z0-9-]{1,30}$")
ssdp_type = re.compile(r"^[A-Za-z0-9:._-]{1,100}$")
hidden_kinds = ("Cc", "Cf", "Zl", "Zp")


class Bad(Exception):
    pass


def read_name(data, offset):
    labels = []
    jumps = 0
    total = 0
    after = None
    seen = set()
    while True:
        if offset >= len(data):
            raise Bad("name runs past the end")
        length = data[offset]
        kind = length & 0xC0
        if kind == 0xC0:
            if offset + 1 >= len(data):
                raise Bad("pointer runs past the end")
            target = ((length & 0x3F) << 8) | data[offset + 1]
            if after is None:
                after = offset + 2
            jumps += 1
            if jumps > MOST_JUMPS or target in seen or target >= len(data):
                raise Bad("pointer loop")
            seen.add(target)
            offset = target
            continue
        if kind != 0:
            raise Bad("label type not allowed")
        if length == 0:
            offset += 1
            break
        start = offset + 1
        end = start + length
        if end > len(data):
            raise Bad("label runs past the end")
        total += length + 1
        if total > MOST_NAME_BYTES:
            raise Bad("name too long")
        labels.append(data[start:end].decode("utf-8", "replace"))
        offset = end
    return tuple(labels), (after if after is not None else offset)


def encode_name(labels):
    out = bytearray()
    for label in labels:
        raw = label.encode("utf-8")
        if not 0 < len(raw) <= 63:
            raise Bad("label length")
        out.append(len(raw))
        out += raw
    out.append(0)
    if len(out) > MOST_NAME_BYTES:
        raise Bad("name too long")
    return bytes(out)


def query(names, qtype=TYPE_PTR):
    header = struct.pack("!HHHHHH", 0, 0, len(names), 0, 0, 0)
    body = b"".join(encode_name(name) + struct.pack("!HH", qtype, CLASS_IN | UNICAST_RESPONSE) for name in names)
    return header + body


def read_txt(rdata):
    fields = {}
    at = 0
    while at < len(rdata):
        length = rdata[at]
        at += 1
        if at + length > len(rdata):
            raise Bad("txt string runs past the end")
        item = rdata[at:at + length].decode("utf-8", "replace")
        at += length
        if "=" not in item:
            continue
        key, value = item.split("=", 1)
        key = key.lower()
        if key not in fields:
            fields[key] = value
    return fields


def read_record(data, offset):
    name, offset = read_name(data, offset)
    if offset + 10 > len(data):
        raise Bad("record header runs past the end")
    rtype, rclass, ttl, length = struct.unpack("!HHIH", data[offset:offset + 10])
    offset += 10
    end = offset + length
    if end > len(data):
        raise Bad("record data runs past the end")
    rdata = data[offset:end]
    record = {"name": name, "type": rtype, "class": rclass & ~CACHE_FLUSH, "ttl": ttl}
    if rtype == TYPE_PTR:
        target, used = read_name(data, offset)
        if used > end:
            raise Bad("ptr runs past its record")
        record["target"] = target
    elif rtype == TYPE_SRV:
        if length < 7:
            raise Bad("srv too short")
        priority, weight, port = struct.unpack("!HHH", rdata[:6])
        target, used = read_name(data, offset + 6)
        if used > end:
            raise Bad("srv runs past its record")
        record.update(priority=priority, weight=weight, port=port, target=target)
    elif rtype == TYPE_TXT:
        record["txt"] = read_txt(rdata)
    elif rtype == TYPE_A:
        if length != 4:
            raise Bad("a record length")
        record["address"] = socket.inet_ntop(socket.AF_INET, rdata)
    elif rtype == TYPE_AAAA:
        if length != 16:
            raise Bad("aaaa record length")
        record["address"] = socket.inet_ntop(socket.AF_INET6, rdata)
    return record, end


def read_message(data):
    if len(data) < 12:
        raise Bad("too short for a header")
    ident, flags, questions, answers, authorities, additionals = struct.unpack("!HHHHHH", data[:12])
    if answers + authorities + additionals > MOST_RECORDS or questions > MOST_RECORDS:
        raise Bad("too many records")
    offset = 12
    asked = []
    for _ in range(questions):
        name, offset = read_name(data, offset)
        if offset + 4 > len(data):
            raise Bad("question runs past the end")
        qtype, qclass = struct.unpack("!HH", data[offset:offset + 4])
        offset += 4
        asked.append({"name": name, "type": qtype, "class": qclass & ~UNICAST_RESPONSE})
    records = []
    for _ in range(answers + authorities + additionals):
        record, offset = read_record(data, offset)
        records.append(record)
    return {"id": ident, "response": bool(flags & 0x8000), "opcode": (flags >> 11) & 0xF, "rcode": flags & 0xF, "questions": asked, "records": records}


def lower(labels):
    return tuple(label.lower() for label in labels)


def is_service_type(labels):
    return len(labels) == 3 and service_label.match(labels[0]) is not None and labels[1].lower() in ("_tcp", "_udp") and labels[2].lower() == "local"


def tidy(text):
    text = "".join(one for one in text if unicodedata.category(one) not in hidden_kinds).strip()
    return text[:MOST_TEXT]


def private_ipv4(text):
    try:
        parts = [int(part) for part in text.split(".")]
    except ValueError:
        return False
    if len(parts) != 4 or any(part < 0 or part > 255 for part in parts):
        return False
    a, b = parts[0], parts[1]
    return a == 10 or (a == 172 and 16 <= b <= 31) or (a == 192 and b == 168)


def same_home(home, address):
    return private_ipv4(address) and address.rsplit(".", 1)[0] == home.rsplit(".", 1)[0] and address != home and 1 <= int(address.rsplit(".", 1)[1]) <= 254


class Heard:
    def __init__(self):
        self.types = []
        self.devices = {}
        self.packets = 0
        self.dropped = 0
        self.ignored = 0

    def add_type(self, labels):
        key = lower(labels)
        if key not in [lower(one) for one in self.types] and len(self.types) < MOST_TYPES:
            self.types.append(labels)

    def take(self, message, source):
        if not message["response"] or message["opcode"] != 0:
            self.ignored += 1
            return
        services = {}
        for record in message["records"]:
            if record["class"] != CLASS_IN or record["ttl"] == 0:
                continue
            if record["type"] == TYPE_PTR and lower(record["name"]) == lower(BROWSE) and is_service_type(record["target"]):
                self.add_type(record["target"])
        for record in message["records"]:
            if record["class"] != CLASS_IN or record["ttl"] == 0 or record["type"] != TYPE_PTR:
                continue
            if not is_service_type(record["name"]):
                continue
            target = record["target"]
            if len(target) != 4 or lower(target[1:]) != lower(record["name"]):
                continue
            self.add_type(record["name"])
            services[lower(target)] = {"type": "%s.%s" % (record["name"][0].lower(), record["name"][1].lower()), "name": tidy(target[0]), "port": None, "txt": {}}
        for record in message["records"]:
            if record["class"] != CLASS_IN or record["ttl"] == 0:
                continue
            found = services.get(lower(record["name"]))
            if found is None:
                continue
            if record["type"] == TYPE_SRV:
                found["port"] = record["port"]
            elif record["type"] == TYPE_TXT:
                found["txt"] = dict((key, tidy(record["txt"][key])) for key in KEPT_TXT if key in record["txt"] and tidy(record["txt"][key]) != "")
        if not services:
            return
        device = self.devices.get(source)
        if device is None:
            if len(self.devices) >= MOST_DEVICES:
                return
            device = self.devices[source] = {}
        for key, service in services.items():
            if key in device:
                if service["port"] is not None:
                    device[key]["port"] = service["port"]
                if service["txt"]:
                    device[key]["txt"] = service["txt"]
            elif len(device) < MOST_SERVICES:
                device[key] = service


def multicast_socket(home, ttl):
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    try:
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, ttl)
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_LOOP, 0)
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(home))
        sock.bind((home, 0))
    except OSError:
        sock.close()
        raise
    return sock


def listen(sock, until, budget, handle):
    while budget[0] > 0:
        left = until - time.monotonic()
        if left <= 0:
            return
        sock.settimeout(left)
        try:
            data, source = sock.recvfrom(MOST_PACKET_BYTES)
        except socket.timeout:
            return
        except OSError:
            return
        budget[0] -= 1
        handle(data, source[0])


def fits(body, most):
    while len(json.dumps(body, separators=(",", ":"), ensure_ascii=True)) > most and body["heard"]:
        body["heard"].pop()
        body["cut"] = True
    return body


def mdns(home, make_socket=None, browse_wait=BROWSE_WAIT, types_wait=TYPES_WAIT):
    heard = Heard()
    budget = [MOST_PACKETS]
    asked = 0

    def handle(data, source):
        if not same_home(home, source):
            heard.ignored += 1
            return
        try:
            message = read_message(data)
        except Bad:
            heard.dropped += 1
            return
        heard.packets += 1
        heard.take(message, source)

    sock = (make_socket or multicast_socket)(home, 255)
    try:
        sock.sendto(query([BROWSE]), (MDNS_GROUP, MDNS_PORT))
        asked += 1
        listen(sock, time.monotonic() + browse_wait, budget, handle)
        types = list(heard.types)
        for start in range(0, len(types), TYPES_PER_QUESTION):
            chunk = types[start:start + TYPES_PER_QUESTION]
            sock.sendto(query(chunk), (MDNS_GROUP, MDNS_PORT))
            asked += len(chunk)
            listen(sock, time.monotonic() + PACE, budget, handle)
        if types:
            listen(sock, time.monotonic() + types_wait, budget, handle)
    finally:
        sock.close()
    out = []
    for address in sorted(heard.devices, key=lambda one: [int(part) for part in one.split(".")]):
        services = sorted(heard.devices[address].values(), key=lambda one: (one["type"], one["name"]))
        out.append({"ip": address, "services": services})
    return fits({"asked": asked, "types": len(heard.types), "packets": heard.packets, "dropped": heard.dropped, "ignored": heard.ignored, "cut": False, "heard": out}, MOST_MDNS_BYTES)


def search_message():
    return ("M-SEARCH * HTTP/1.1\r\nHOST: %s:%d\r\nMAN: \"ssdp:discover\"\r\nMX: %d\r\nST: ssdp:all\r\nCPFN.UPNP.ORG: %s\r\n\r\n" % (SSDP_GROUP, SSDP_PORT, SSDP_MX, SSDP_NAME)).encode("ascii")


def read_ssdp(data):
    try:
        text = data.decode("utf-8", "replace")
    except Exception:
        raise Bad("not text")
    lines = text.split("\r\n") if "\r\n" in text else text.split("\n")
    if not re.match(r"^HTTP/1\.[01] 200\b", lines[0], re.IGNORECASE):
        raise Bad("not a search answer")
    headers = {}
    for line in lines[1:64]:
        if line == "":
            break
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        key = key.strip().lower()
        if key not in headers:
            headers[key] = value.strip()
    return headers


def ssdp(home, make_socket=None, wait=SSDP_WAIT):
    devices = {}
    counts = {"packets": 0, "dropped": 0, "ignored": 0}
    budget = [MOST_PACKETS]

    def handle(data, source):
        if not same_home(home, source):
            counts["ignored"] += 1
            return
        try:
            headers = read_ssdp(data)
        except Bad:
            counts["dropped"] += 1
            return
        counts["packets"] += 1
        found = headers.get("st", "")
        if ssdp_type.match(found) is None or found.lower().startswith("uuid:") or found.lower() == "upnp:rootdevice":
            found = ""
        device = devices.get(source)
        if device is None:
            if len(devices) >= MOST_DEVICES:
                return
            device = devices[source] = {"server": "", "types": []}
        server = tidy(headers.get("server", ""))
        if server != "" and device["server"] == "":
            device["server"] = server
        if found != "" and found not in device["types"] and len(device["types"]) < MOST_SSDP_TYPES:
            device["types"].append(found)

    sock = (make_socket or multicast_socket)(home, 2)
    try:
        sock.sendto(search_message(), (SSDP_GROUP, SSDP_PORT))
        listen(sock, time.monotonic() + min(SSDP_GAP, wait), budget, handle)
        sock.sendto(search_message(), (SSDP_GROUP, SSDP_PORT))
        listen(sock, time.monotonic() + wait, budget, handle)
    finally:
        sock.close()
    out = []
    for address in sorted(devices, key=lambda one: [int(part) for part in one.split(".")]):
        out.append({"ip": address, "server": devices[address]["server"], "types": sorted(devices[address]["types"])})
    return fits({"asked": 2, "packets": counts["packets"], "dropped": counts["dropped"], "ignored": counts["ignored"], "cut": False, "heard": out}, MOST_SSDP_BYTES)


def fragment(body):
    return json.dumps(body, separators=(",", ":"), ensure_ascii=True)[1:-1]


def main(args):
    if sys.version_info < (3, 6):
        print("python-too-old")
        return 1
    if len(args) != 2 or args[0] not in ("mdns", "ssdp") or not private_ipv4(args[1]):
        print("bad-arguments")
        return 1
    try:
        body = mdns(args[1]) if args[0] == "mdns" else ssdp(args[1])
    except OSError:
        print("no-multicast")
        return 1
    print(fragment(body))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
