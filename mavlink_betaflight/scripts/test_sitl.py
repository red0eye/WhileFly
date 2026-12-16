"""Exercise the ESP32 decoder with a local Betaflight SITL telemetry UART."""
import argparse
import json
import math
import os
import socket
import struct
import subprocess
import tempfile
import time
from pathlib import Path

import serial

ROOT = Path(__file__).resolve().parents[1]
SIM = ROOT / ".tools" / "betaflight"


def connect(process):
    for _ in range(100):
        if process.poll() is not None:
            raise RuntimeError(f"SITL stopped ({process.returncode:#x}). See .tools/sitl.log")
        try:
            return socket.create_connection(("127.0.0.1", 5762), timeout=0.2)
        except OSError:
            time.sleep(0.1)
    raise TimeoutError("No telemetry listener on simulated UART2")


def samples(port):
    while port.in_waiting:
        line = port.readline().strip()
        if line.startswith(b"{"):
            try:
                yield json.loads(line)
            except ValueError:
                continue


class PreviewSensors:
    """Replace missing sensor streams only in the explicitly selected phone demo."""
    def __init__(self, port):
        from pymavlink.dialects.v20 import common
        self.decoder = common.MAVLink(None)
        self.encoder = common.MAVLink(port, srcSystem=1, srcComponent=1)
        self.port = port
        self.next_update = 0

    def forward(self, data):
        # Keep complete Betaflight packets, including its actual heartbeat and armed state.
        for packet in self.decoder.parse_buffer(data) or []:
            if packet.get_type() not in {"SYS_STATUS", "BATTERY_STATUS", "GPS_RAW_INT", "GLOBAL_POSITION_INT"}:
                self.port.write(packet.get_msgbuf())

    def update(self, t):
        if t < self.next_update:
            return
        self.next_update = t + 0.1
        amps = 9 + 3 * math.sin(t) + math.sin(3*t)
        volts = 23.4 - amps * 0.055
        height = int(32000 + 5000 * math.sin(t/4))
        speed = int(600 + 180 * math.cos(t/4))
        lat, lon = 500000000, 240000000
        ms = int(t*1000)
        self.encoder.sys_status_send(0, 0, 0, 0, round(volts*1000), round(amps*100), 74, 0, 0, 0, 0, 0, 0)
        self.encoder.battery_status_send(0, 0, 0, 32767, [65535]*10, round(amps*100), int(1420+t*2.5), -1, 74)
        self.encoder.gps_raw_int_send(ms*1000, 3, lat, lon, 300000+height, 100, 100, speed, 0, 14)
        self.encoder.global_position_int_send(ms, lat, lon, 300000+height, height, speed, 0, 0, 0)


def test(port, stream, duration, live=False, preview=False):
    sensors = PreviewSensors(port) if preview else None
    stream.setblocking(False)
    port.reset_input_buffer()
    port.write(b"!SITL\n")
    start = time.monotonic()
    active = False
    count = 0
    stop = SIM.parent / "stop-sitl"
    if live:
        stop.unlink(missing_ok=True)
    next_report = 3
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as state:
        while (elapsed := time.monotonic() - start) < duration or live:
            if live and stop.exists():
                return
            # Stationary virtual sensor input, no control or arming commands.
            frame = struct.pack("<18d", elapsed, 0, 0, 0, 0, 0, -9.80665,
                                1, 0, 0, 0, 0, 0, 0, 24, 50, 300, 101325)
            state.sendto(frame, ("127.0.0.1", 9003))
            try:
                data = stream.recv(512)
                if not data:
                    raise RuntimeError("SITL telemetry socket closed")
                count += len(data)
                if sensors:
                    sensors.forward(data)
                else:
                    port.write(data)
            except BlockingIOError:
                pass
            if sensors:
                sensors.update(elapsed)
            for sample in samples(port):
                if sample.get("sitl") and sample["online"]:
                    if not active:
                        print("First decoded heartbeat:", sample, flush=True)
                    active = True
                    last = sample
                if live and elapsed >= next_report:
                    print("USB", count, sample, flush=True)
                    next_report = elapsed + 30
            time.sleep(0.005)
    print("Forwarded bytes:", count)
    if not active:
        raise RuntimeError("ESP32 received no valid Betaflight heartbeat")
    print("Last sample:", last)
    if last["volt"] == 0 or (last["volt"] is None and last["bat"] is not None):
        raise RuntimeError("Missing battery sensor displayed as a valid battery")
    time.sleep(4)
    expired = list(samples(port))
    if not expired or not expired[-1].get("sitl") or expired[-1]["online"]:
        raise RuntimeError("Missing connection timeout")
    if any(expired[-1][key] is not None for key in ("armed", "volt", "alt", "used")):
        raise RuntimeError("Expired fields are still visible")
    print("PASS: Betaflight heartbeat acquired and timed out")


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--port", default="COM4")
    args.add_argument("--preview-sensors", action="store_true", help="Add synthetic power and GPS readings to live SITL")
    args.add_argument("--seconds", type=int, default=12)
    args.add_argument("--live", action="store_true", help="Stream until .tools/stop-sitl exists")
    options = args.parse_args()
    if options.preview_sensors and not options.live:
        args.error("--preview-sensors requires --live")
    executable = next((SIM / "obj").glob("*SITL*.exe"))
    with tempfile.TemporaryDirectory(dir=SIM.parent) as bench, (SIM.parent / "sitl.log").open("wb") as log:
        env = os.environ.copy()
        env["PATH"] = str(SIM.parent / "host/bin") + os.pathsep + env["PATH"]
        process = subprocess.Popen([executable], cwd=bench, stdout=log, stderr=log, env=env)
        try:
            with connect(process) as stream, serial.Serial(port=None, baudrate=115200, timeout=.1) as port:
                port.port = options.port
                port.rts = False
                port.dtr = True
                port.open()
                test(port, stream, options.seconds, options.live, options.preview_sensors)
        finally:
            process.terminate()
            process.wait(timeout=5)


if __name__ == "__main__":
    main()
