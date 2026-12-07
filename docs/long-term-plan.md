# Assay's long-term plan

Rewritten 7 December 2026. The used-robot marketplace is dropped. Assay is one idea from here on.

**Assay keeps factory robots running. Everything it does grows one asset: knowing how machines fail and how
production really runs.** Each step earns money from that knowledge and adds to it. Each step starts only when the
one before has proved itself (the "gate").

## The steps

| Step | What Assay does | Paid for | What it adds | Gate to the next step |
|---|---|---|---|---|
| **1. Watch** (2027) | Read-only monitoring of robots already in factories, Universal Robots first: alerts and a weekly health report (`monitor/`, `docs/feature-plan.md`) | A monthly fee per robot | How robots fail, on real factory floors | 10 paying factories, and one stop caught early with the euros saved |
| **2. Guarantee** (2028) | Sell running time, not reports: "if a robot we watch stops without warning, we pay". With an insurer at first. Integrators do the repairs; Assay tells them what and when | A higher fee per robot | Prices for the risk of a machine stopping, which nobody else has | Payouts stay below fees across hundreds of robots |
| **3. Operate** (2029 onwards) | Run whole robot cells and lines for factories, paid per good part (robots as a service) | Per part made | How whole lines run, not just single robots | Each line makes a profit |
| **4. Build** (later) | Design and build robots for what the factories Assay runs need, trained on the fleet's data | Robots and what they make | Robots built for real factory work | |

## Why this order

- **Step 1 suits a solo computer science founder at college:** it's software, read-only and cheap to run.
- **Step 2 is what makes Assay different.** Field-service companies sell people; fault-recovery tools sell fixes.
  Assay sells a promise, priced with data only it has.
- **Every brand.** Makers' own services cover only their own robots. Assay covers every robot in the factory.
- **The data compounds.** More robots watched means better warnings, better prices for the guarantee, and better
  robots later.

## Rules that hold at every step

- **Read-only until step 3.** Monitoring never sends a robot a command.
- **The factory owns its data.** Assay uses it to serve that factory and, without names, to improve warnings for
  everyone.
- **One set of limits.** Alerts, reports and guarantees use the same rules (`LIMITS` in `monitor/rules.mjs`).

## Rules and money

- **Step 2** needs an insurer or a reinsurance partner, and advice on whether a guarantee counts as insurance in
  Ireland (Central Bank of Ireland).
- **Step 3:** whoever puts a robot cell into service takes on the manufacturer's duties under the EU Machinery
  Regulation, which applies from [20 January 2027](https://www.pilz.com/en-PL/support/law-standards-norms/manufacturer-machine-operators/machinery-regulation):
  risk assessment, technical file, CE marking. It needs a qualified engineer and product liability insurance first.
- **Funding:** step 1 runs on grants (Enterprise Ireland Pre-Seed Start Fund, New Frontiers, LaunchBox) and a
  pre-seed round once factories pay. Steps 2 and 3 need venture funding. See `docs/funding-options.md` and the
  competitor and raising notes in Linear (STA-35).

## The honest risks

- Factories may not pay for monitoring. The January to March 2027 trials test exactly this.
- Robot makers may offer monitoring free for their own robots. Assay's answer is every brand, and taking the risk.
- The data advantage is small until many robots are connected, so growth after the first trials matters most.
- Step 3 needs Assay full-time.
