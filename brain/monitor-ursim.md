# Testing monitor/ against URSim

- The cloud container has Docker but no daemon running: start it with `dockerd &`, then
  `docker pull universalrobots/ursim_e-series` works through the proxy.
- URSim's Dashboard Server (29999) answers within seconds, but `robotmode` stays empty for about 15 s while
  PolyScope boots. Poll until it says `Robotmode:`, then `power on`, wait, then `brake release`.
- URSim 5.26 accepts every field in `DEFAULT_FIELDS`, including `payload`. Joint temperatures are fixed
  (25.5 down to 23 °C) and cycle times don't drift, so temperature and cycle-time rules are only exercised by the
  synthetic robot in `monitor/rules.test.mjs`.
- `set_payload` in the program changes the simulated joint currents, which makes it the easiest fault to inject.
- At 10 Hz a 5.6 s cycle reads as 5.6 or 5.7 s from sample timing alone; don't treat that jitter as drift.
- `demo.mjs` sends motion programs on port 30002. Keep it pointed at localhost only.
