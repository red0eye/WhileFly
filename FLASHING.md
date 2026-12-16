# WhileFly team setup

Use an ESP32-S3-DevKitC-1 matching the tested board, with 16 MB quad flash and 8 MB octal PSRAM (N16R8). Check the module marking and flash ID before writing. Other variants need a matching PlatformIO profile and partition table. Flashing replaces existing firmware and the partition table. Back up any needed data first.

## Flash the included build on Windows

1. Extract the ZIP. Install Python 3 with the Windows Python launcher. Open PowerShell in the extracted folder.
2. Connect just the target board with a USB data cable using the native USB port. Close serial monitors. Find its COM number in Device Manager under Ports.
3. Replace COM4 with that number in both commands below. Check the chip and flash capacity before running the final command.

```powershell
py -m pip install esptool==5.7.0
py -m esptool --chip esp32s3 --port COM4 flash-id
py -m esptool --chip esp32s3 --port COM4 --after watchdog-reset write-flash 0x0 WhileFly-S3-16MB.bin
```

Wait for hash verification. If connection fails, hold BOOT, tap EN/RESET, release BOOT, check the port again and retry. If the board stays in download mode, release BOOT and power-cycle it.

## Verify

Join ESP32-UAV-01 with temporary password test1234. Stay connected if prompted about missing internet. Open http://192.168.4.1/ if the portal does not appear. Expect SIMULATED and changing readings with no controller. USB serial runs at 115200 baud. A question mark over USB prints the hotspot password and HTTP diagnostics. Keep the USB console private.

## Build from source instead

Install Git, Node.js 24 with npm, Python 3 and PlatformIO Core. Run from the project root with the correct COM number.

```powershell
npm ci
npm run build
pio run -e s3
pio run -e s3 -t upload --upload-port COM4
```

PlatformIO's VS Code terminal also provides pio. Vite generates data/ and scripts/bundle.py embeds those files in the application. Skip uploadfs. The included merged binary goes at 0x0. PlatformIO's standalone firmware.bin is only the application and must never be flashed at 0x0. Use PlatformIO upload for rebuilt code.

For multiple boards, change ssid and testPassword in src/main.cpp before building. An empty testPassword selects the per-device generated password stored in NVS. The prebuilt image uses the shared test password. Rebuild the web assets after frontend changes. npm run dev uses browser demo data.

The optional SITL scripts depend on the original laptop's separately built simulator, Cygwin runtime and Python packages. They are independent of the normal build. The ZIP omits those local tools. The firmware accepts read-only MAVLink at 57600 baud on GPIO16 and switches away from onboard simulation after a valid controller heartbeat. Physical controller integration remains unverified.
