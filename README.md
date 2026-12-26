# Relay · From crash signal to hospital handoff

**Code Titans** · IIT Madras Road Safety Hackathon · Golden Hour emergency care

A driver taps SOS. The dispatcher sees a new case. The driver sees when a person acknowledges it. Relay follows the same case through ambulance assignment, crew acceptance and hospital handoff, so a delay can be traced to a specific step.

**[Launch dispatch desk](https://relay-phi-lyart.vercel.app/)** &nbsp; / &nbsp; [Pair a phone](https://relay-phi-lyart.vercel.app/#/control) &nbsp; / &nbsp; [Explore the circuit](https://relay-phi-lyart.vercel.app/#/hardware) &nbsp; / &nbsp; [Review results](https://relay-phi-lyart.vercel.app/#/results)

> **Simulation only.** Relay does not contact emergency services. Responders, routes, travel times and hospital availability are illustrative. Never rely on this prototype in an emergency.

![Relay dispatch desk with the incident map, driver simulator and response queue](output/playwright/desk.png)

## Start here

| What you have | First action | What to watch |
| --- | --- | --- |
| One browser | Press **Manual SOS** on the desk | A new case appears with an event time and a map pin. |
| Laptop and phone | Click **Pair phone** on the live site | Scan the QR code and compare the same case number on both screens. |
| No hardware | Open **Driver** and replay **Possible crash** | Cancel the first check, then repeat and let the timer expire. Compare the two outcomes. |
| A development board | Follow the [bench guide](hardware/WIRING.md) | Verify the heartbeat, acceleration at rest and GPS fix before inspecting an event. |

[Problem](#1-theme-and-problem) · [Architecture](#3-how-it-works) · [Installation](#4-setup-and-run) · [Parts](#5-data-and-components) · [Evidence](#6-results-and-limits) · [Troubleshooting](#troubleshooting) · [Team](#8-team)

### Phone-to-laptop SOS demo

1. Open [Control room](https://relay-phi-lyart.vercel.app/#/control) on the laptop and select **Pair phone**.
2. Scan the QR with the phone camera or open the copied link on your phone. Keep both screens open. Wait for **Control room connected**.
3. Tap **SOS**. Compare the case number on the phone with the laptop queue. Click **Acknowledge** on the laptop and check the phone again.
4. Use **Disconnect** to stop listening. Pair again for a fresh link. Use one phone per room and keep the link private.

The QR opens a dedicated remote. The ordinary Driver tab runs local replays. The paired flow uses a short-lived Vercel Function mailbox, with polling roughly every 1.2 seconds. The phone retries the same event until the desk confirms receipt. Only the latest event ID, case number, status and heartbeat are exchanged. The laptop stores the simulated case with fictional coordinates. Pairing requires the deployed site and internet access. The temporary cache can expire or be evicted. This is not a durable emergency notification service.

## 1. Theme and problem

A solo driver on a rural road may be unable to call for help. A bump can also look like a collision to a single motion sensor. After a suspected crash, each unanswered dispatch or unconfirmed hospital transfer can leave the next responder waiting. Relay makes each acknowledgement visible.

## 2. Solution overview

Drivers can request help manually or respond to a timed safety check. Operators review the evidence and choose an available ambulance. Crews accept or decline, report arrival and request hospital readiness. Hospital staff respond separately before ER handoff. All responders and resource estimates are fictional.

### Reading the dispatch record

![Acknowledged incident with timestamps, responder eligibility and receiving hospitals](output/playwright/control.png)

| Milestone | Evidence recorded | If progress stops |
| --- | --- | --- |
| Alert | Case ID and receipt time | Compare the phone receipt with the queue. An unsent event still needs delivery. |
| Desk | Operator acknowledgement | Check the oldest unanswered alerts first. |
| Assigned | Unit and assignment time | Review travel time, availability and equipment. |
| Accepted | Crew response | A declined or overdue assignment needs operator attention. |
| On scene | Crew arrival report | Review the receiving facility and its last status update. |
| Hospital | Hospital reply | A sent notice alone does not establish acceptance. |
| Handoff | Completion timestamp | Compare the elapsed time with earlier stages in Results. |

## 3. How it works

![Relay system architecture](public/architecture.svg)

### Vehicle wiring

![ESP32-WROOM DevKitC V4 connected to MPU-6050 and NEO-6M](public/wiring.svg)

[Enlarge the board diagram](public/wiring.svg) · [Pin table and electrical checks](hardware/WIRING.md) · [Interactive hardware view](https://relay-phi-lyart.vercel.app/#/hardware)

The illustration shows a 38-pin DevKitC V4 with USB at the bottom. Match printed labels on your breakout. The red and charcoal junctions distribute 3.3 V and ground. The green and blue buses carry IMU data and clock. The amber wire carries GPS TX into ESP32 RX2. There is no return wire to GPS RX.

### From a sensor reading to an incident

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

Open [Dispatch desk](http://localhost:5173/#/demo) or use the address Vite prints. Internet access is needed for dependency downloads and external map tiles. No .env file is needed for local mode.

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

### What has been demonstrated

| Test | Observed result | Scope |
| --- | --- | --- |
| Paired SOS on the deployed domain | One simulated case arrived in 953 ms. Acknowledgement survived a phone-page refresh. | One historical run in isolated Chrome sessions, including a 390 px mobile viewport. This is a single observation, not a latency guarantee. |
| Detection rules and packet parser | 11 checks passed | Synthetic windows, numerical boundaries, missing data and malformed messages |
| ESP32 build | Firmware compiled for esp32dev | Build evidence only. Sensor calibration, mounting and vehicle trials are outstanding. |

### Interpreting the numbers

The paired phone event is timestamped when the laptop processes it. Its desk delay excludes phone-to-laptop transport. A hardware window is timestamped at browser receipt, so its displayed duration excludes sensor collection. A short displayed duration alone cannot establish a real-world response improvement.

### Repeatable detector checks

Run [npm test](tests/replay.cjs) to reproduce 11 passing checks through the serial parser and browser evaluator. Each scenario below is one synthetic input.

| Replay | Peak g | Speed km/h | Stop s | Observed outcome |
| --- | ---: | --- | ---: | --- |
| Pothole | 4.1 | 65 → 62 | 0 | Keep monitoring |
| Hard braking | 1.4 | 65 → 0 | 12 | No prompt |
| Possible crash | 6.8 | 65 → 0 | 18 | Safety check |
| Weak impact | 1.9 | 65 → 0 | 20 | Possible miss |

Five additional checks cover thresholds and missing speed. Two reject malformed packets. The production web build passed. PlatformIO compiled the esp32dev target using 22,132 bytes static RAM and 292,505 bytes flash. These tests do not measure real collision accuracy, GPS reception, end-to-end latency or patient outcomes.

[Results](https://relay-phi-lyart.vercel.app/#/results) shows mean receipt-to-acknowledgement and assignment-to-acceptance for completed timestamp pairs, opened cases per pothole/braking replay, and completed ER handoffs per received case. Use separate tabs to observe changes.

Weak impacts below 3 g do not start hardware capture. Short spikes may fall between samples. Missing GPS speed blocks automatic checks. USB disconnects, leaving Driver during a check, or losing board power can lose events before browser queuing. There is no onboard cellular uplink or persistent queue. Do not use for real emergencies or attempt collision tests.

### Failure drills for reviewers

- **No response:** Let the crash countdown expire. Confirm that one case opens and that receipt and acknowledgement have distinct times.
- **Lost connection:** With a paired phone, take the phone offline before pressing SOS. Check for an unconfirmed state. Restore connectivity with both pages open and compare case IDs before retrying.
- **Unavailable facility:** Inspect a stale or unavailable hospital. Check its exclusion reason before changing any demo availability.
- **Weak impact:** Replay a low peak followed by a stop. The demo deliberately illustrates a missed automatic prompt. Manual SOS remains available.

## 7. Demo and pitch

1. Open [Driver](https://relay-phi-lyart.vercel.app/#/driver) and [Control Room](https://relay-phi-lyart.vercel.app/#/control) in separate tabs. Run Pothole, Hard braking and Weak impact.
2. Run Possible crash, cancel once, then repeat and wait 10 seconds. Acknowledge the case and assign an eligible unit.
3. In [Crew & Hospital](https://relay-phi-lyart.vercel.app/#/crew), accept, mark on scene, send a notice, confirm receipt and complete handoff. Review Results.
4. Try Manual SOS separately to demonstrate immediate escalation.

The demo video is pending. The pitch deck is held locally by the team. No public deck link is available.

### Reviewer walkthrough

| Screen | What to do | What to verify |
| --- | --- | --- |
| [Desk](https://relay-phi-lyart.vercel.app/#/demo) | Press Manual SOS once | One new case appears in the queue. The map and counts share the same incident data. |
| [Driver](https://relay-phi-lyart.vercel.app/#/driver) | Replay Possible crash and choose Safe | The replay is recorded without opening a case. |
| [Control room](https://relay-phi-lyart.vercel.app/#/control) | Select the alert, acknowledge it and compare units | Read each exclusion reason. The nearest marker may be busy or lack required equipment. |
| [Crew & hospital](https://relay-phi-lyart.vercel.app/#/crew) | Accept, mark on scene and issue advance notice | Sending the notice and receiving a hospital response are separate events. |
| [Results](https://relay-phi-lyart.vercel.app/#/results) | Compare timings before and after handoff | A dash means there is no complete observation. Zero is a measured value. |
| [Hardware](https://relay-phi-lyart.vercel.app/#/hardware) | Select a signal in the pin reference | Match its colour to the full-size drawing before connecting USB. |

### Troubleshooting

| Symptom | First checks |
| --- | --- |
| Browser cannot select a board | Use a Web Serial capable desktop browser on localhost or HTTPS. Close PlatformIO Monitor and check the cable carries data. |
| No heartbeat after connecting | Confirm the firmware target, serial device and 115200 baud. Reconnect after flashing. |
| IMU missing | Check ground, AD0, 3.3 V, SDA and SCL. The firmware expects WHO_AM_I of 0x68. |
| GPS waiting for fix | Check the antenna and TX to GPIO16. A stationary fix should report a number near zero. Never substitute zero for missing speed. |
| No prompt after a jolt | Inspect the speed readings and stop duration. A stationary bench cannot demonstrate a 25 km/h drop. Use the saved crash replay. |
| Another device sees no cases | Local mode only shares data between tabs on the same browser profile and origin. Configure the same Supabase project for both devices. |
| Map tiles are blank | Check connectivity to OpenStreetMap. The incident list remains usable without street tiles. |

### Repository guide

| Location | Responsibility |
| --- | --- |
| [App](src/App.tsx) | Hash routes, navigation, queue counts and reset |
| [Driver](src/components/DriverView.tsx) and [serial bridge](src/components/VehicleLink.tsx) | Parse newline-delimited JSON, distinguish heartbeat from event, start safety checks |
| [Context](src/context/RelayContext.tsx) | Snapshot subscriptions, retry queue, overdue checks and selection |
| [Repositories](src/lib/repository) | Local persistence and optional Supabase access |
| [Map](src/components/IncidentMap.tsx) | Leaflet layers for fictional resources and selected incidents |
| [Results](src/components/Results.tsx) | Timing pairs, replay outcomes, first-hour progress |
| [Firmware project](hardware/platformio.ini) | ESP32 build target and pinned TinyGPSPlus dependency |

### Which data leaves the browser?

| Mode | Transport | Boundary |
| --- | --- | --- |
| Local replay | Browser storage and BroadcastChannel | Tabs on the same browser profile and origin |
| Paired SOS | [Vercel Function](api/pair.mjs) and [pairing client](src/components/Pairing.tsx) | Short-lived event and status messages. Anyone with the pairing link can participate. |
| USB device | Web Serial to the driver browser | Event locations may be real and enter the configured incident store. |
| Optional Supabase | Shared database and subscriptions | Depends on the configured demo project and its access controls. |

The camera scans the QR locally. Pairing does not request phone GPS. The map requests tiles from OpenStreetMap, which requires network access. Keep live location and identifying records out of shared demos.

### Deployment and privacy

The [original GitHub repository](https://github.com/Superanuj47/RELAY) is linked to the owner's [Vercel project](https://vercel.com/superanuj47s-projects/relay). Build from the repository root with the [Vite configuration](vercel.json). The install step uses the lockfile and includes platform-specific optional binaries. The production bundle is written to dist. Vite development middleware does not run on the static site. Use hash routes on the deployed origin.

Reviewers can use the local adapter without credentials. Only configure public client values for a dedicated demo database. Never commit service-role credentials. Browser storage can persist after closing a tab. Avoid identifying data, live location and medical records on shared devices. The simulator is unsuitable for real-world triage or dispatch.

## 8. Team

**Code Titans** · Team project covering the driver UI, detection rules, dispatch and hospital workflows, ESP32 reference firmware and testing. Individual names and contribution assignments await team confirmation.
