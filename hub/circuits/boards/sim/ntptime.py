import time

import machine

import socket

timeout = 1


def settime():
    socket.getaddrinfo("pool.ntp.org", 123)
    now = time.gmtime(socket.right_now())
    machine.RTC().datetime((now[0], now[1], now[2], now[6] + 1, now[3], now[4], now[5], 0))
