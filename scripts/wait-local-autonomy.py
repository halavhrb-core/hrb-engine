#!/usr/bin/env python3
"""One startup barrier. A persistent catch-up timer must wait for queue recovery."""
import socket
import time


def await_loopback():
    deadline = time.monotonic() + 45
    while True:
        try:
            with socket.create_connection(('127.0.0.1', 18122), timeout=1):
                return
        except OSError:
            if time.monotonic() >= deadline:
                raise SystemExit('LOCAL_QUEUE_UNAVAILABLE')
            time.sleep(0.5)


if __name__ == '__main__':
    await_loopback()
