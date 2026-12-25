# Relay bench wiring

Use a classic **ESP32-WROOM-32** DevKit with GPIO16 exposed. WROVER, C3 and S3 boards can have different assignments. Use breakouts explicitly rated for **3.3 V supply and 3.3 V logic**, including any onboard regulator and I²C pull-ups. A bare module and a breakout may have different supply requirements. Check the exact vendor schematic before applying power. Leave the board disconnected while wiring.

```text
                         USB data + power
                                │
MPU-6050                 ESP32-WROOM DevKit                 NEO-6M + antenna
                         ┌─────────────────┐
VCC ─────────────────────┤ 3V3         3V3 ├─────────────── VCC
GND ─────┬───────────────┤ GND         GND ├─────────────── GND
AD0 ─────┘               │                 │
SDA ◄───────────────────►│ GPIO21   GPIO16 │◄────────────── TX
SCL ◄────────────────────┤ GPIO22   GPIO17 │                RX unconnected
                         └─────────────────┘
```

Both 3V3 labels represent the same rail. Fan out one 3V3 pin through a breadboard rail. Do the same for ground. Leave MPU INT, XDA and XCL disconnected. AD0 low selects address 0x68. GPS must output NMEA RMC at 9600 baud, 8N1, about once per second. GPS RX is unused. Never connect 5 V logic to ESP32 pins. Use USB only for board power.

## Flash and check

1. From the repository root with PlatformIO Core on PATH, run `pio run -d hardware`. Connect a USB data cable. Run `pio device list`, then `pio run -d hardware -t upload` (append `--upload-port COM5` with your actual port if needed).
2. Open `pio device monitor -b 115200`. Look for one JSON health line per second. At rest, expect about 1 g including gravity. If imu is false, recheck power, AD0, SDA and SCL. An incompatible chip ID or failed I²C read also produces false.
3. Place the antenna with a clear view of the sky while stationary. A null speed means no fresh valid fix. A numeric zero is a valid stationary reading. Close the monitor before connecting from Driver.
4. Use localhost in a Web Serial browser, click **Driver → Connect vehicle**, then select the ESP32. A missing heartbeat clears readings after 3.5 s. Keep Driver open. Use a second tab for dispatch. USB supplies both data and power. A vehicle charger alone cannot deliver events.
5. Use the software replays for crash scenarios. Do not road-test, drop or strike the board. For submission, capture a full bench photo, pin close-up and connected Driver view with personal location hidden. No physical build has been verified.

## Event protocol

One JSON object per line at 115200 baud. Health is diagnostic. An event goes to the same evaluator as the saved scenarios. Example synthetic event:

```json
{"event_id":"bench-001","acceleration_g":4.2,"rotation_dps":85,"speed_before_kmh":64,"speed_after_kmh":0,"stop_duration_s":8,"lat":12.97,"lng":77.59,"gps_last_fix_at":null}
```

Use a new ID per event and preserve it across retries. GPS coordinates are the latest fix at window completion. The UI timestamps USB receipt. Accuracy and heading are unknown. Only an event includes coordinates. No local event storage on the ESP32.

## Design references

[Espressif DevKitC pinout](https://docs.espressif.com/projects/esp-idf/en/release-v4.4/esp32/hw-reference/get-started-devkitc.html) · [u-blox NEO-6](https://www.u-blox.com/en/product/neo-6-series) · [MPU-6050 register map](https://invensense.tdk.com/wp-content/uploads/2015/02/MPU-6000-Register-Map1.pdf)
