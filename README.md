# Relay | Code Titans

IIT Madras Road Safety Hackathon · Golden Hour emergency care

**Simulation only.** No emergency services are contacted. The software demo works without hardware or cloud credentials. The reference firmware compiles but has not been tested on a physical board.

## 1. Theme and problem

A solo driver on a rural road may be unable to call for help. A bump can also look like a collision to a single motion sensor. After a suspected crash, each unanswered dispatch or unconfirmed hospital transfer can leave the next responder waiting. Relay makes each acknowledgement visible.

## 2. Solution overview

Drivers can request help manually or respond to a timed safety check. Operators review the evidence and choose an available ambulance. Crews accept or decline, report arrival and request hospital readiness. Hospital staff respond separately before ER handoff. All responders and resource estimates are fictional.

## 3. How it works

```text
MPU-6050 + NEO-6M → ESP32 → USB serial ┐
Saved replays ──────────────────────────┴→ Driver rules → 10 s safety check
Manual SOS ────────────────────────────────────────────→ Case / retry queue
                                                              ↓
Results ← ER handoff ← Hospital reply ← Crew acceptance ← Control room
```

- [Firmware](hardware/src/main.cpp) targets ~100 Hz IMU polling, ±16 g and ±2000 °/s. A 3 g magnitude starts a window. The first second captures peaks. GPS speed at or below 3 km/h counts toward a stop. A gap over 1.8 s resets stop evidence. The window closes after 8 s stopped or 15 s elapsed, then ignores new triggers for 5 s.
- [Browser rules](src/lib/detection.ts) require 3 g, a speed drop of at least 25 km/h and 8 s stopped. Rotation is supporting evidence. Help or timeout submits a case. Safe cancels. SOS bypasses the check. These are illustrative thresholds.
- React and TypeScript use Leaflet maps and [resource ranking](src/lib/recommendations.ts). Local storage and BroadcastChannel sync tabs on one browser. Optional Supabase supports separate clients. Browser retries reuse event IDs. An unsent alert is not a dispatch acknowledgement.
- [Circuit, pinout, serial protocol and bring-up](hardware/WIRING.md) · [PlatformIO configuration](hardware/platformio.ini)

## 4. Setup and run

Use Node.js 22 with npm. From the repository root:

```sh
npm ci
npm test
npm run build
npm run dev
```

Open [Live Demo](http://localhost:5173/#/demo) or use the address Vite prints. Internet access is needed for dependency downloads and external map tiles. No .env file is needed for local mode.

For optional multi-device testing, use a disposable Supabase project, apply [schema.sql](supabase/schema.sql), copy [.env.example](.env.example) to .env, set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY and restart Vite. Use synthetic data only. Never put service credentials in the frontend.

**Optional hardware:** Follow the [wiring guide](hardware/WIRING.md) before powering the board. Install PlatformIO Core, then run:

```sh
pio run -d hardware
pio run -d hardware -t upload
```

Close any serial monitor, open [Driver](http://localhost:5173/#/driver) in a Web Serial browser and select **Connect vehicle**. Keep Driver open. A USB data connection to the browser is required. Real event coordinates may be saved or synced. Use an isolated bench workspace.

## 5. Data and components

[Sample data](src/data/seed.ts) includes four fictional event windows, a driver, corridors, ambulances and hospitals. [Shared input types](src/types/relay.ts) define units and missing values. Detection uses rules. There is no trained model or external training dataset.

| Reference part | Qty | Planning allowance (INR) |
| --- | ---: | ---: |
| ESP32-WROOM-32 DevKit | 1 | 400 |
| MPU-6050 breakout compatible with 3.3 V | 1 | 150 |
| NEO-6M breakout with antenna, 3.3 V supply and logic | 1 | 650 |
| Breadboard and jumper wires | 1 set | 150 |
| USB data cable | 1 | 100 |
| **Target bench budget** | | **1,450** |

Illustrative allocations only. No supplier quote, purchase, shipping, enclosure or host computer included. Exact boards remain undecided. Build photos are pending physical assembly.

## 6. Results and limits

Run [npm test](tests/replay.cjs) to reproduce 11 passing checks through the serial parser and browser evaluator. Each scenario below is one synthetic input.

| Replay | Peak g | Speed km/h | Stop s | Observed outcome |
| --- | ---: | --- | ---: | --- |
| Pothole | 4.1 | 65 → 62 | 0 | Keep monitoring |
| Hard braking | 1.4 | 65 → 0 | 12 | No prompt |
| Possible crash | 6.8 | 65 → 0 | 18 | Safety check |
| Weak impact | 1.9 | 65 → 0 | 20 | Possible miss |

Five additional checks cover thresholds and missing speed. Two reject malformed packets. The production web build passed. PlatformIO compiled the esp32dev target using 22,132 bytes static RAM and 292,505 bytes flash. These tests do not measure real collision accuracy, GPS reception, end-to-end latency or patient outcomes.

[Results](http://localhost:5173/#/results) shows mean receipt-to-acknowledgement and assignment-to-acceptance for completed timestamp pairs, opened cases per pothole/braking replay, and completed ER handoffs per received case. Use separate tabs to observe changes.

Weak impacts below 3 g do not start hardware capture. Short spikes may fall between samples. Missing GPS speed blocks automatic checks. USB disconnects, leaving Driver during a check, or losing board power can lose events before browser queuing. There is no onboard cellular uplink or persistent queue. Do not use for real emergencies or attempt collision tests.

## 7. Demo and pitch

1. Open [Driver](http://localhost:5173/#/driver) and [Control Room](http://localhost:5173/#/control) in separate tabs. Run Pothole, Hard braking and Weak impact.
2. Run Possible crash, cancel once, then repeat and wait 10 seconds. Acknowledge the case and assign an eligible unit.
3. In [Crew & Hospital](http://localhost:5173/#/crew), accept, mark on scene, send a notice, confirm receipt and complete handoff. Review Results.
4. Try Manual SOS separately to demonstrate immediate escalation.

Hosted demo and video are pending. The pitch deck is held locally by the team. No public deck link is available.

## 8. Team

**Code Titans** · Team project covering the driver UI, detection rules, dispatch and hospital workflows, ESP32 reference firmware and testing. Individual names and contribution assignments await team confirmation.
