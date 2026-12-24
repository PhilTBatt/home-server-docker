import time

import machine

import secrets
import socket

SCRIPT = 0x4005800C
NOT_THE_HUB = 2
LASTS = 4 * 3600
PROTOCOL_TLS_CLIENT = 0
CERT_NONE = 0
CERT_REQUIRED = 2


class SSLContext:
    def __init__(self, protocol):
        self.verify_mode = CERT_NONE
        self.root = None

    def load_verify_locations(self, cadata=None):
        self.root = cadata

    def wrap_socket(self, sock, server_side=False, server_hostname=None):
        if self.verify_mode == CERT_REQUIRED:
            if server_hostname is None:
                raise ValueError("CERT_REQUIRED requires server_hostname")
            if not self.root or server_hostname != secrets.HUB or machine.mem32[SCRIPT] == NOT_THE_HUB:
                raise ValueError("The certificate is not correctly signed by the trusted CA")
            late = time.time() - socket.right_now()
            if late < -LASTS:
                raise ValueError("The certificate validity starts in the future")
            if late > LASTS:
                raise ValueError("The certificate validity has expired")
            sock.checked = True
        return sock
