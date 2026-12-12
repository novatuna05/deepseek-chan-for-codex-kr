#!/usr/bin/python3 -I
"""Chrome native messaging. Accept exactly one allowlisted state per frame."""
import json
import os
from pathlib import Path
import struct
import sys
import tempfile
import time

ORIGIN = 'chrome-extension://onmoafecldphffcabaolhdkmfdnmiifi/'
ALLOWED = {'idle', 'thinking', 'working', 'done', 'error', 'hello'}


def publish(state):
    directory = Path.home() / 'Library/Application Support/DeepSeekChan Codex'
    directory.mkdir(parents=True, mode=0o700, exist_ok=True)
    if directory.is_symlink() or directory.stat().st_uid != os.getuid():
        raise OSError('unsafe directory')
    fd, draft = tempfile.mkstemp(prefix='.web-state-', dir=directory)
    try:
        with os.fdopen(fd, 'w', encoding='ascii') as stream:
            json.dump({'state': state, 'at': time.time_ns() // 1_000_000}, stream, separators=(',', ':'))
        os.replace(draft, directory / 'web-state.json')
    finally:
        try:
            os.unlink(draft)
        except FileNotFoundError:
            pass


def main():
    if len(sys.argv) < 2 or sys.argv[1] != ORIGIN:
        return 1
    os.umask(0o077)
    source = sys.stdin.buffer
    sink = sys.stdout.buffer
    while True:
        header = source.read(4)
        if not header:
            return 0
        if len(header) != 4:
            return 1
        size = struct.unpack('<I', header)[0]
        if size < 2 or size > 128:
            return 1
        raw = source.read(size)
        if len(raw) != size:
            return 1
        ok = False
        try:
            message = json.loads(raw.decode('utf-8'))
            if (type(message) is dict and set(message) == {'state'} and
                    type(message['state']) is str and message['state'] in ALLOWED):
                publish(message['state'])
                ok = True
        except (OSError, ValueError):
            pass
        reply = b'{"ok":true}' if ok else b'{"ok":false}'
        sink.write(struct.pack('<I', len(reply)) + reply)
        sink.flush()


if __name__ == '__main__':
    sys.exit(main())
