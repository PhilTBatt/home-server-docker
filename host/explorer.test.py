import importlib.util
import json
import os
import socket
import struct
import sys
import unittest

sys.dont_write_bytecode = True

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("explorer", os.path.join(here, "explorer.py"))
explorer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(explorer)

HOME = "192.168.50.20"
TV = "192.168.50.40"
SPEAKER = "192.168.50.41"


def name(*labels):
    out = b""
    for label in labels:
        raw = label.encode("utf-8")
        out += bytes([len(raw)]) + raw
    return out + b"\x00"


def pointer(offset):
    return struct.pack("!H", 0xC000 | offset)


def header(answers, questions=0, flags=0x8400, ident=0):
    return struct.pack("!HHHHHH", ident, flags, questions, answers, 0, 0)


def record(owner, rtype, rdata, ttl=120, rclass=1):
    return owner + struct.pack("!HHIH", rtype, rclass, ttl, len(rdata)) + rdata


def ptr(owner, target, ttl=4500):
    return record(owner, explorer.TYPE_PTR, target, ttl)


def srv(owner, port, target, ttl=120):
    return record(owner, explorer.TYPE_SRV, struct.pack("!HHH", 0, 0, port) + target, ttl, 0x8001)


def txt(owner, *items, ttl=4500):
    data = b"".join(bytes([len(item)]) + item for item in items)
    return record(owner, explorer.TYPE_TXT, data, ttl, 0x8001)


def a(owner, address, ttl=120):
    return record(owner, explorer.TYPE_A, socket.inet_aton(address), ttl, 0x8001)


def message(*records, flags=0x8400):
    return header(len(records), flags=flags) + b"".join(records)


def browse_answer(*types):
    return message(*[ptr(name(*explorer.BROWSE), name(kind, "_tcp", "local")) for kind in types])


def cast_answer():
    owner = name("_googlecast", "_tcp", "local")
    instance = name("Front Room TV", "_googlecast", "_tcp", "local")
    return message(
        ptr(owner, instance),
        srv(instance, 8009, name("tv-1234", "local")),
        txt(instance, b"md=Example TV", b"fn=Front Room TV", b"id=0123456789abcdef", b"ve=05", b"noequals", b""),
        a(name("tv-1234", "local"), TV),
    )


class FakeSocket:
    def __init__(self, reply):
        self.reply = reply
        self.sent = []
        self.waiting = []
        self.closed = False

    def sendto(self, data, address):
        self.sent.append((data, address))
        self.waiting.extend(self.reply(data, address, len(self.sent)))

    def settimeout(self, seconds):
        assert seconds > 0

    def recvfrom(self, size):
        assert size == explorer.MOST_PACKET_BYTES
        if not self.waiting:
            raise socket.timeout()
        data, source = self.waiting.pop(0)
        return data[:size], (source, 5353)

    def close(self):
        self.closed = True


def maker(reply):
    made = []

    def make(home, ttl):
        assert home == HOME
        made.append(ttl)
        sock = FakeSocket(reply)
        maker.last = sock
        return sock

    return make, made


class Names(unittest.TestCase):
    def test_a_plain_name(self):
        self.assertEqual(explorer.read_name(name("_services", "_dns-sd", "_udp", "local"), 0), (("_services", "_dns-sd", "_udp", "local"), 30))

    def test_a_compressed_name_reads_the_earlier_labels_and_ends_after_the_pointer(self):
        data = name("_tcp", "local") + b"\x05_ipps" + pointer(0)
        self.assertEqual(explorer.read_name(data, 12), (("_ipps", "_tcp", "local"), 20))

    def test_a_pointer_to_a_pointer(self):
        data = name("local") + b"\x04_tcp" + pointer(0) + pointer(7)
        self.assertEqual(explorer.read_name(data, 14), (("_tcp", "local"), 16))

    def test_a_pointer_loop_is_refused(self):
        with self.assertRaises(explorer.Bad):
            explorer.read_name(pointer(0), 0)
        with self.assertRaises(explorer.Bad):
            explorer.read_name(b"\x01a" + pointer(4) + pointer(0), 0)

    def test_a_pointer_past_the_end_is_refused(self):
        with self.assertRaises(explorer.Bad):
            explorer.read_name(pointer(500), 0)
        with self.assertRaises(explorer.Bad):
            explorer.read_name(b"\xc0", 0)

    def test_a_label_past_the_end_or_with_no_end_is_refused(self):
        for data in (b"\x05abc", b"\x03abc", b""):
            with self.assertRaises(explorer.Bad):
                explorer.read_name(data, 0)

    def test_the_two_reserved_label_types_are_refused(self):
        for first in (b"\x40", b"\x80"):
            with self.assertRaises(explorer.Bad):
                explorer.read_name(first + b"\x00", 0)

    def test_a_name_over_255_bytes_is_refused_even_through_pointers(self):
        with self.assertRaises(explorer.Bad):
            explorer.read_name(name(*(["a" * 63] * 5)), 0)
        chain = b"\x3f" + b"a" * 63 + b"\x00" + b"\x3f" + b"b" * 63 + pointer(0) + b"\x3f" + b"c" * 63 + pointer(65)
        self.assertEqual(len(explorer.read_name(chain, 131)[0]), 3, "three long labels fit")
        chain += b"\x3f" + b"d" * 63 + pointer(131)
        with self.assertRaises(explorer.Bad):
            explorer.read_name(chain, 197)

    def test_too_many_jumps_are_refused(self):
        data = b"\x00"
        for i in range(40):
            data += pointer(len(data) - (1 if i == 0 else 2))
        with self.assertRaises(explorer.Bad):
            explorer.read_name(data, len(data) - 2)

    def test_names_are_read_as_utf8_and_odd_bytes_never_stop_it(self):
        self.assertEqual(explorer.read_name(b"\x06caf\xc3\xa9!\x00", 0)[0], ("caf\u00e9!",))
        self.assertEqual(explorer.read_name(b"\x02\xff\xfe\x00", 0)[0], ("\ufffd\ufffd",))


class Questions(unittest.TestCase):
    def test_the_browse_question_is_a_standard_one_shot_query_asking_for_a_unicast_answer(self):
        sent = explorer.query([explorer.BROWSE])
        self.assertEqual(sent[:12], struct.pack("!HHHHHH", 0, 0, 1, 0, 0, 0), "id 0, a plain query, one question, nothing else")
        self.assertEqual(sent[12:], name("_services", "_dns-sd", "_udp", "local") + struct.pack("!HH", 12, 0x8001), "PTR, class IN with the unicast-response bit")

    def test_several_types_go_in_one_query(self):
        sent = explorer.query([("_ipp", "_tcp", "local"), ("_raop", "_tcp", "local")])
        parsed = explorer.read_message(sent)
        self.assertFalse(parsed["response"])
        self.assertEqual([(q["name"], q["type"], q["class"]) for q in parsed["questions"]], [(("_ipp", "_tcp", "local"), 12, 1), (("_raop", "_tcp", "local"), 12, 1)])

    def test_a_label_too_long_or_empty_is_never_sent(self):
        for labels in ((("a" * 64,)), ("",)):
            with self.assertRaises(explorer.Bad):
                explorer.encode_name(labels)

    def test_the_search_is_the_standard_ssdp_m_search_for_everything_with_uda_2_s_required_control_point_name(self):
        self.assertEqual(explorer.search_message(), b'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ssdp:all\r\nCPFN.UPNP.ORG: home-hub\r\n\r\n')


class Records(unittest.TestCase):
    def test_ptr_srv_txt_a_and_aaaa_are_read(self):
        owner = name("_googlecast", "_tcp", "local")
        data = message(
            ptr(owner, b"\x0dFront Room TV" + pointer(12)),
            srv(b"\x0dFront Room TV" + pointer(12), 8009, name("tv", "local")),
            txt(b"\x0dFront Room TV" + pointer(12), b"MD=Example TV", b"md=second", b"flag", b"fn=a=b"),
            a(name("tv", "local"), TV),
            record(name("tv", "local"), explorer.TYPE_AAAA, socket.inet_pton(socket.AF_INET6, "fe80::1"), 120, 0x8001),
            record(name("tv", "local"), 47, b"\x00\x01\x02"),
        )
        parsed = explorer.read_message(data)
        self.assertTrue(parsed["response"])
        kinds = [r["type"] for r in parsed["records"]]
        self.assertEqual(kinds, [12, 33, 16, 1, 28, 47])
        first, second, third, fourth, fifth, _ = parsed["records"]
        self.assertEqual(first["target"], ("Front Room TV", "_googlecast", "_tcp", "local"))
        self.assertEqual((second["port"], second["target"], second["class"]), (8009, ("tv", "local"), 1), "the cache-flush bit is taken off the class")
        self.assertEqual(third["txt"], {"md": "Example TV", "fn": "a=b"}, "keys lowercase, the first of two wins, a key with no value is left out")
        self.assertEqual(fourth["address"], TV)
        self.assertEqual(fifth["address"], "fe80::1")

    def test_a_record_running_past_the_end_is_refused(self):
        whole = message(a(name("tv", "local"), TV))
        for cut in (len(whole) - 1, len(whole) - 5, 14):
            with self.assertRaises(explorer.Bad):
                explorer.read_message(whole[:cut])

    def test_wrong_lengths_are_refused(self):
        for bad in (record(name("x"), explorer.TYPE_A, b"\x01\x02\x03"), record(name("x"), explorer.TYPE_AAAA, b"\x00" * 4), record(name("x"), explorer.TYPE_SRV, b"\x00" * 6), record(name("x"), explorer.TYPE_TXT, b"\x09abc")):
            with self.assertRaises(explorer.Bad):
                explorer.read_message(message(bad))

    def test_a_ptr_whose_name_runs_out_of_its_record_is_refused(self):
        data = message(record(name("x"), explorer.TYPE_PTR, b"\x05ab"), a(name("tv"), TV))
        with self.assertRaises(explorer.Bad):
            explorer.read_message(data)

    def test_too_short_or_too_many_records_is_refused(self):
        with self.assertRaises(explorer.Bad):
            explorer.read_message(b"\x00" * 11)
        with self.assertRaises(explorer.Bad):
            explorer.read_message(header(explorer.MOST_RECORDS + 1))

    def test_questions_in_an_answer_are_read_past(self):
        data = header(1, questions=1) + name("_ipp", "_tcp", "local") + struct.pack("!HH", 12, 0x8001) + ptr(pointer(12), b"\x07Printer" + pointer(12))
        parsed = explorer.read_message(data)
        self.assertEqual(parsed["questions"][0]["class"], 1)
        self.assertEqual(parsed["records"][0]["target"], ("Printer", "_ipp", "_tcp", "local"))


class Hearing(unittest.TestCase):
    def test_the_browse_answers_give_the_types(self):
        heard = explorer.Heard()
        heard.take(explorer.read_message(browse_answer("_googlecast", "_spotify-connect", "_GoogleCast")), TV)
        self.assertEqual(heard.types, [("_googlecast", "_tcp", "local"), ("_spotify-connect", "_tcp", "local")], "a type is kept once, whatever its case")
        self.assertEqual(heard.devices, {}, "a type alone isn't a service")

    def test_a_type_longer_than_rfc_6763_s_15_characters_is_kept_since_real_devices_send_them(self):
        heard = explorer.Heard()
        heard.take(explorer.read_message(browse_answer("_androidtvremote2")), TV)
        self.assertEqual(heard.types, [("_androidtvremote2", "_tcp", "local")])

    def test_odd_types_are_never_kept(self):
        heard = explorer.Heard()
        odd = message(
            ptr(name(*explorer.BROWSE), name("_" + "x" * 31, "_tcp", "local")),
            ptr(name(*explorer.BROWSE), name("nounderscore", "_tcp", "local")),
            ptr(name(*explorer.BROWSE), name("_x", "_sctp", "local")),
            ptr(name(*explorer.BROWSE), name("_x", "_tcp", "example", "org")),
            ptr(name(*explorer.BROWSE), name("_bad.dot", "_tcp", "local")),
        )
        heard.take(explorer.read_message(odd), TV)
        self.assertEqual(heard.types, [])

    def test_a_service_answer_gives_the_type_name_port_and_only_the_kept_txt_keys(self):
        heard = explorer.Heard()
        heard.take(explorer.read_message(cast_answer()), TV)
        self.assertEqual(heard.devices, {TV: {("front room tv", "_googlecast", "_tcp", "local"): {"type": "_googlecast._tcp", "name": "Front Room TV", "port": 8009, "txt": {"md": "Example TV", "fn": "Front Room TV"}}}})

    def test_goodbyes_queries_and_other_classes_are_left_out(self):
        heard = explorer.Heard()
        owner = name("_ipp", "_tcp", "local")
        heard.take(explorer.read_message(message(ptr(owner, name("Gone", "_ipp", "_tcp", "local"), ttl=0))), TV)
        heard.take(explorer.read_message(message(ptr(owner, name("Asked", "_ipp", "_tcp", "local")), flags=0)), TV)
        heard.take(explorer.read_message(message(record(owner, explorer.TYPE_PTR, name("Chaos", "_ipp", "_tcp", "local"), 120, 3))), TV)
        heard.take(explorer.read_message(message(ptr(owner, name("Other", "_raop", "_tcp", "local")))), TV)
        self.assertEqual(heard.devices, {})
        self.assertEqual(heard.ignored, 1)

    def test_every_control_and_format_character_is_taken_out(self):
        for hidden in ("\x07", "\x85", "\u00ad", "\u061c", "\u200b", "\u200e", "\u202e", "\u2066", "\u2069", "\ufeff", "\ufff9", "\U000e0041", "\U0001d173"):
            self.assertEqual(explorer.tidy("A" + hidden + "B"), "AB", repr(hidden))
        self.assertEqual(explorer.tidy("Caf\u00e9 \u2014 TV \U0001f4fa"), "Caf\u00e9 \u2014 TV \U0001f4fa", "letters, dashes and emoji stay")

    def test_names_are_tidied_and_cut(self):
        heard = explorer.Heard()
        long = "A\u202eB\x07C" + "x" * 80
        owner = name("_ipp", "_tcp", "local")
        heard.take(explorer.read_message(message(ptr(owner, name(long[:60], "_ipp", "_tcp", "local")))), TV)
        service = list(heard.devices[TV].values())[0]
        self.assertTrue(service["name"].startswith("ABC"))
        self.assertLessEqual(len(service["name"]), explorer.MOST_TEXT)
        self.assertIsNone(service["port"])

    def test_services_per_device_devices_and_types_are_capped(self):
        heard = explorer.Heard()
        owner = name("_ipp", "_tcp", "local")
        many = message(*[ptr(owner, name("P%d" % i, "_ipp", "_tcp", "local")) for i in range(explorer.MOST_SERVICES + 5)])
        heard.take(explorer.read_message(many), TV)
        self.assertEqual(len(heard.devices[TV]), explorer.MOST_SERVICES)
        for i in range(explorer.MOST_DEVICES + 5):
            heard.take(explorer.read_message(message(ptr(owner, name("P", "_ipp", "_tcp", "local")))), "192.168.50.%d" % (100 + i))
        self.assertEqual(len(heard.devices), explorer.MOST_DEVICES)
        for i in range(explorer.MOST_TYPES + 5):
            heard.add_type(("_t%d" % i, "_tcp", "local"))
        self.assertEqual(len(heard.types), explorer.MOST_TYPES)


class Addresses(unittest.TestCase):
    def test_only_the_home_24_counts_and_never_the_server_itself(self):
        self.assertTrue(explorer.same_home(HOME, TV))
        for other in (HOME, "192.168.51.40", "8.8.8.8", "192.168.50.0", "192.168.50.255", "fe80::1", "192.168.50", "x.y.z.w"):
            self.assertFalse(explorer.same_home(HOME, other), other)

    def test_private_addresses(self):
        for good in ("10.0.0.1", "172.16.0.1", "172.31.255.1", "192.168.1.1"):
            self.assertTrue(explorer.private_ipv4(good), good)
        for bad in ("172.32.0.1", "8.8.8.8", "192.169.1.1", "256.1.1.1", "1.2.3", "", "a.b.c.d", "127.0.0.1"):
            self.assertFalse(explorer.private_ipv4(bad), bad)


def responder(by_source):
    def reply(data, address, count):
        assert address == (explorer.MDNS_GROUP, explorer.MDNS_PORT)
        asked = explorer.read_message(data)
        out = []
        for question in asked["questions"]:
            for source, answers in by_source.items():
                for answer in answers.get(question["name"], []):
                    out.append((answer, source))
        return out

    return reply


class Mdns(unittest.TestCase):
    def run_mdns(self, by_source, extra=None, wait=0.01):
        reply = responder(by_source)

        def both(data, address, count):
            return reply(data, address, count) + (extra(count) if extra else [])

        make, made = maker(both)
        body = explorer.mdns(HOME, make_socket=make, browse_wait=wait, types_wait=wait)
        return body, maker.last, made

    def test_it_asks_the_browse_question_then_each_type_and_reads_what_each_device_offers(self):
        body, sock, made = self.run_mdns({
            TV: {explorer.BROWSE: [browse_answer("_googlecast")], ("_googlecast", "_tcp", "local"): [cast_answer()]},
            SPEAKER: {explorer.BROWSE: [browse_answer("_spotify-connect")], ("_spotify-connect", "_tcp", "local"): [message(ptr(name("_spotify-connect", "_tcp", "local"), name("Kitchen", "_spotify-connect", "_tcp", "local")))]},
        })
        self.assertEqual(made, [255])
        self.assertTrue(sock.closed)
        self.assertEqual(len(sock.sent), 2)
        self.assertEqual(sock.sent[0][0], explorer.query([explorer.BROWSE]))
        second = explorer.read_message(sock.sent[1][0])
        self.assertEqual([q["name"] for q in second["questions"]], [("_googlecast", "_tcp", "local"), ("_spotify-connect", "_tcp", "local")])
        self.assertEqual(body["asked"], 3)
        self.assertEqual(body["types"], 2)
        self.assertEqual(body["heard"], [
            {"ip": TV, "services": [{"type": "_googlecast._tcp", "name": "Front Room TV", "port": 8009, "txt": {"md": "Example TV", "fn": "Front Room TV"}}]},
            {"ip": SPEAKER, "services": [{"type": "_spotify-connect._tcp", "name": "Kitchen", "port": None, "txt": {}}]},
        ])
        self.assertFalse(body["cut"])
        self.assertEqual(json.loads("{" + explorer.fragment(body) + "}"), body)

    def test_it_only_ever_sends_ptr_questions_for_the_browse_name_and_the_types_it_heard(self):
        types = ["_t%d" % i for i in range(20)]
        body, sock, _ = self.run_mdns({TV: {explorer.BROWSE: [browse_answer(*types)]}})
        self.assertEqual(len(sock.sent), 1 + 3, "the browse question, then 20 types 8 at a time")
        allowed = [explorer.BROWSE] + [(t, "_tcp", "local") for t in types]
        for data, address in sock.sent:
            self.assertEqual(address, (explorer.MDNS_GROUP, explorer.MDNS_PORT))
            parsed = explorer.read_message(data)
            self.assertFalse(parsed["response"])
            self.assertEqual(parsed["records"], [])
            self.assertEqual(parsed["id"], 0)
            for q in parsed["questions"]:
                self.assertEqual(q["type"], explorer.TYPE_PTR)
                self.assertEqual(q["class"], explorer.CLASS_IN)
                self.assertIn(q["name"], allowed)
            self.assertTrue(all(struct.unpack("!H", data[i:i + 2])[0] & 0x8000 for i in [len(data) - 2]), "the last question asks for a unicast answer")
        self.assertEqual(body["asked"], 21)
        self.assertEqual(body["heard"], [])

    def test_with_no_types_heard_it_asks_once_and_stops(self):
        body, sock, _ = self.run_mdns({})
        self.assertEqual(len(sock.sent), 1)
        self.assertEqual((body["asked"], body["types"], body["packets"], body["heard"]), (1, 0, 0, []))

    def test_answers_from_outside_the_home_24_or_from_the_server_are_ignored_and_bad_packets_counted(self):
        body, _, _ = self.run_mdns(
            {"192.168.51.9": {explorer.BROWSE: [browse_answer("_ipp")]}, HOME: {explorer.BROWSE: [browse_answer("_ipp")]}},
            extra=lambda count: [(b"\x00\x01", TV), (header(3), TV)] if count == 1 else [],
        )
        self.assertEqual((body["types"], body["ignored"], body["dropped"], body["packets"]), (0, 2, 2, 0))

    def test_it_stops_reading_after_the_most_packets(self):
        flood = [(browse_answer("_ipp"), TV)] * (explorer.MOST_PACKETS + 50)
        body, sock, _ = self.run_mdns({}, extra=lambda count: flood if count == 1 else [])
        self.assertEqual(body["packets"], explorer.MOST_PACKETS)
        self.assertEqual(len(sock.waiting), 50)

    def test_the_part_stays_under_its_size_and_says_it_was_cut(self):
        owner = name("_ipp", "_tcp", "local")
        by_source = {}
        for i in range(explorer.MOST_DEVICES):
            instances = [name(("N%02d" % j) + "x" * 55, "_ipp", "_tcp", "local") for j in range(explorer.MOST_SERVICES)]
            records = [ptr(owner, one) for one in instances] + [txt(one, b"md=" + b"m" * 40, b"fn=" + b"f" * 40) for one in instances]
            by_source["192.168.50.%d" % (100 + i)] = {explorer.BROWSE: [browse_answer("_ipp")], ("_ipp", "_tcp", "local"): [message(*records)]}
        body, _, _ = self.run_mdns(by_source, wait=5)
        self.assertTrue(body["cut"])
        self.assertLessEqual(len(explorer.fragment(body)), explorer.MOST_MDNS_BYTES)
        self.assertGreater(len(body["heard"]), 0)


class Ssdp(unittest.TestCase):
    def run_ssdp(self, answers):
        def reply(data, address, count):
            assert address == (explorer.SSDP_GROUP, explorer.SSDP_PORT)
            return answers

        make, made = maker(reply)
        body = explorer.ssdp(HOME, make_socket=make, wait=0.01)
        return body, maker.last, made

    def answer(self, st, server="Linux/5.4 UPnP/1.0 Example/1.0", status="HTTP/1.1 200 OK"):
        return ("%s\r\nCACHE-CONTROL: max-age=1800\r\nST: %s\r\nUSN: uuid:0000::%s\r\nSERVER: %s\r\nLOCATION: http://%s:8008/ssdp/device-desc.xml\r\n\r\n" % (status, st, st, server, TV)).encode("utf-8")

    def test_it_sends_one_search_and_keeps_each_device_s_types_and_server_but_never_its_uuid_or_location(self):
        body, sock, made = self.run_ssdp([
            (self.answer("urn:dial-multiscreen-org:service:dial:1"), TV),
            (self.answer("urn:schemas-upnp-org:device:MediaRenderer:1"), TV),
            (self.answer("urn:dial-multiscreen-org:service:dial:1"), TV),
            (self.answer("uuid:1234"), TV),
            (self.answer("upnp:rootdevice"), TV),
            (self.answer("roku:ecp", server="Roku/9.0 UPnP/1.0"), SPEAKER),
        ])
        self.assertEqual(made, [2])
        self.assertEqual(sock.sent, [(explorer.search_message(), (explorer.SSDP_GROUP, explorer.SSDP_PORT))] * 2, "the same search twice, as UDA asks since UDP can lose one")
        self.assertEqual(body["asked"], 2)
        self.assertEqual(body["heard"], [
            {"ip": TV, "server": "Linux/5.4 UPnP/1.0 Example/1.0", "types": ["urn:dial-multiscreen-org:service:dial:1", "urn:schemas-upnp-org:device:MediaRenderer:1"]},
            {"ip": SPEAKER, "server": "Roku/9.0 UPnP/1.0", "types": ["roku:ecp"]},
        ])
        self.assertNotIn("uuid", json.dumps(body))
        self.assertNotIn("8008", json.dumps(body))
        self.assertEqual(body["packets"], 12, "each device answers both searches; types are kept once")

    def test_other_messages_outsiders_and_odd_types_are_left_out(self):
        body, _, _ = self.run_ssdp([
            (self.answer("urn:x", status="NOTIFY * HTTP/1.1"), TV),
            (b"\xff\xfe garbage", TV),
            (self.answer("urn:x"), "10.1.1.1"),
            (self.answer("urn:x"), HOME),
            (self.answer("bad type with spaces\x07"), SPEAKER),
            ("HTTP/1.1 200 OK\nST: urn:bare-newlines\n\n".encode("ascii"), TV),
        ])
        self.assertEqual((body["dropped"], body["ignored"]), (4, 4), "counted for each of the two searches")
        self.assertEqual(body["heard"], [{"ip": TV, "server": "", "types": ["urn:bare-newlines"]}, {"ip": SPEAKER, "server": "Linux/5.4 UPnP/1.0 Example/1.0", "types": []}])

    def test_types_per_device_and_devices_are_capped(self):
        many = [(self.answer("urn:t:%d" % i), TV) for i in range(explorer.MOST_SSDP_TYPES + 5)]
        many += [(self.answer("urn:x"), "192.168.50.%d" % (100 + i)) for i in range(explorer.MOST_DEVICES + 5)]
        body, _, _ = self.run_ssdp(many)
        self.assertEqual(len(body["heard"]), explorer.MOST_DEVICES)
        self.assertEqual(len([one for one in body["heard"] if one["ip"] == TV][0]["types"]), explorer.MOST_SSDP_TYPES)


class Main(unittest.TestCase):
    def test_odd_arguments_and_a_public_address_are_refused_with_a_fixed_word(self):
        import io
        from contextlib import redirect_stdout
        for args in ([], ["mdns"], ["dns", HOME], ["mdns", "8.8.8.8"], ["ssdp", "192.168.50.20; touch x"], ["mdns", HOME, "extra"]):
            out = io.StringIO()
            with redirect_stdout(out):
                self.assertEqual(explorer.main(args), 1, args)
            self.assertEqual(out.getvalue(), "bad-arguments\n")

    def test_a_socket_that_cant_be_opened_is_a_fixed_word(self):
        import io
        from contextlib import redirect_stdout
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(explorer.main(["mdns", "10.255.255.254"]), 1)
        self.assertEqual(out.getvalue(), "no-multicast\n")


if __name__ == "__main__":
    result = unittest.main(argv=[sys.argv[0], "-v"] if "-v" in sys.argv else [sys.argv[0]], exit=False).result
    print("%d passed, %d failed" % (result.testsRun - len(result.failures) - len(result.errors), len(result.failures) + len(result.errors)))
    sys.exit(0 if result.wasSuccessful() else 1)
