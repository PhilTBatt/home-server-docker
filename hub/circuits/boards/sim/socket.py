import machine

ASK = 0x40058010
AF_INET = 2
SOCK_STREAM = 1
SOL_SOCKET = 0xFFF
SO_REUSEADDR = 4
SILENT = 4
ASKS = {
    1: b"GET /doorway HTTP/1.1\r\nHost: 192.0.2.20\r\n\r\n",
    2: b"GET / HTTP/1.1\r\nHost: 192.0.2.20\r\n\r\n",
    3: b"POST /doorway HTTP/1.1\r\nHost: 192.0.2.20\r\nContent-Length: 0\r\n\r\n",
    5: b"GET /doorway/ HTTP/1.1\r\nHost: 192.0.2.20\r\n\r\n",
}


class Caller:
    def __init__(self, ask):
        self.ask = ask

    def settimeout(self, seconds):
        pass

    def recv(self, most):
        if self.ask == SILENT:
            raise OSError(110)
        return ASKS.get(self.ask, b"")[:most]

    def sendall(self, data):
        text = data.decode()
        print("board said:", text.split(" ")[1], text.split("\r\n\r\n", 1)[1])

    def send(self, data):
        self.sendall(data)
        return len(data)

    def close(self):
        pass


class socket:
    def __init__(self, family=AF_INET, kind=SOCK_STREAM):
        self.port = None

    def setsockopt(self, level, name, value):
        pass

    def bind(self, where):
        self.port = where[1]

    def listen(self, most):
        pass

    def setblocking(self, flag):
        pass

    def settimeout(self, seconds):
        pass

    def accept(self):
        ask = machine.mem32[ASK]
        if ask == 0 or self.port is None:
            raise OSError(11)
        machine.mem32[ASK] = 0
        return Caller(ask), ("192.0.2.10", 50000)

    def close(self):
        pass
