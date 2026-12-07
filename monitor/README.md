# Robot monitoring prototype

Reads a Universal Robots arm's live data, finds its cycles, compares them against a baseline and writes a one-page
health report. Plain Node 20, no dependencies. Plan: Linear STA-57 and "Plan: monitoring first".

**Read-only.** `record.mjs`, `probe.mjs` and `report.mjs` only read the robot's standard Real-Time Data Exchange
interface (RTDE, port 30004) and Dashboard Server (port 29999). Nothing is installed on the robot and its program
isn't touched. `demo.mjs` is the one exception: it sends motion programs, so it only ever talks to the simulator on
localhost.

## Try it on the simulator

Universal Robots' simulator (URSim) is free and runs in Docker:

```bash
docker run -d --name ursim -p 29999:29999 -p 30001-30004:30001-30004 -p 6080:6080 universalrobots/ursim_e-series
```

Then (wait about a minute for it to start):

```bash
node monitor/probe.mjs              # identity and one second of data
node monitor/demo.mjs --quick       # about 2 minutes; without --quick, about 7
```

The demo runs a pick-and-place loop with a 1 kg payload as the baseline, stops the program for a while, then runs it
again with 3 kg. The report in `monitor/runs/` flags the higher joint currents and the lost production time. A
finished example is in `sample/simulated-ur5-report.html`. You can watch the simulated robot at
http://localhost:6080/vnc.html.

## On a real robot

```bash
node monitor/record.mjs --host 192.168.0.10 --minutes 60 --out monitor/runs/cell-3.jsonl
node monitor/report.mjs monitor/runs/cell-3.jsonl --baseline-minutes 20
```

The laptop must be on the robot's network, and on e-Series robots the remote interfaces must be allowed (Settings,
Security, Services). Recordings stay in `monitor/runs/`, which git ignores: they're the customer's data.

## Files

| File | What it does |
|---|---|
| `rtde.mjs` | RTDE client (protocol version 2): subscribes to output fields at a set rate |
| `dashboard.mjs` | Dashboard Server queries: model, serial number, software version |
| `rules.mjs` | Cycle detection, summaries and findings. Pure functions; tests in `rules.test.mjs` (`npm test`) |
| `record.mjs` | Records samples to JSON Lines, one per line |
| `report.mjs` | Builds the HTML report from a recording |
| `demo.mjs` | Simulator-only demo with faults introduced on purpose |
| `probe.mjs` | Quick connection check |

## Limits to know

- Thresholds (`LIMITS` in `rules.mjs`) are starting values, not manufacturer limits. Calibrate them on real robots.
- The simulator reports fixed joint temperatures, and its cycle times don't drift, so those checks are only tested
  with made-up data in the tests.
- Cycles are found from the pose where the robot first rests. A program with no repeated rest pose won't show cycles.
- Universal Robots only, for now. FANUC, ABB and KUKA need their own readers.
