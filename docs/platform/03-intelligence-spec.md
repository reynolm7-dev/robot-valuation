# 3. Intelligence specification

Intelligence turns the operation's history into findings people can check. It uses no AI service: each finding comes
from a stated rule or statistical method applied to the site's own data. So the same data always gives the same
answer, and every step can be traced back to the records behind it.

Each statement Halberd makes has one of five kinds, shown as a tag:

| Kind | Meaning | Example |
|---|---|---|
| Fact (measured) | Read from the robot or the factory's records | "AMR-008 failed 66 deliveries" |
| Calculated | Arithmetic on measured data, with a stated definition | "OEE 80%" |
| Estimate | Uses typical or assumed figures | "Cost per task €0.19" |
| Prediction | About the future, with a probability and a time frame | "About 31% chance of a failure in 3 months" |
| Recommendation | A suggested action, with the evidence and a way to check it worked | "Check AMR-008's docking station" |

## 3.1 Anomaly detection (`monitor/anomaly.mjs`)

**Method.**

1. For each asset and each metric, work out one value per working day: a day with planned or powered time. Days with
   no planned time are left out, not counted as zero. A figure that moves with the length of the day (utilisation, output
   for each planned hour, energy for each unit) is only compared with days planned for about the same time, within 20%: a
   morning half way through, or a Sunday with two hours of an unattended night shift, isn't a drop, and a warm-up hour
   isn't a robot drawing more power.
2. The baseline is the previous 14 working days. At least 5 are needed, otherwise the metric is "Not enough history"
   and nothing is flagged.
3. The expected value is the baseline's median. The spread is 1.4826 × the median absolute deviation (MAD), which is
   robust to one odd day. It never goes below a floor per metric, so a very steady robot isn't flagged for a tiny
   wobble.
4. The robust score is z = (observed − expected) / spread. Only the bad direction is flagged:
   - utilisation down;
   - cycle or task time up;
   - failure rate up;
   - energy per unit up;
   - output down.
5. Severity: |z| ≥ 3.5 is **Act now**; |z| ≥ 2.5 is **Watch**. The last 7 days are checked. When a metric breaks
   several days running, the run is reported once, from its first day, with the worst value.

**Metrics.**

| Metric | From | Floor on the spread |
|---|---|---|
| Utilisation of planned time | running ÷ planned (or powered) minutes | 3 points |
| Cycle or task time | running seconds ÷ cycles or tasks | 3% of expected |
| Failure rate | failed ÷ (done + failed) | 0.5 points |
| Energy per unit | Wh ÷ cycles or tasks | 4% of expected |
| Output per planned hour | cycles or tasks ÷ planned hours | 5% of expected |

**Each anomaly shows:**
- the asset (linked);
- the day;
- the metric;
- the severity;
- the observed and expected values;
- the difference, as a figure and a percentage;
- the score;
- the baseline period;
- a sparkline of the baseline with the day marked;
- a sentence of evidence;
- what it could mean for operations.

**Not done.** No machine-learned models, and no thresholds tuned to make a demo look good. Once a few months of real
outcomes exist, the cut-offs are checked against them, and the result is published in the app's method note.

## 3.2 Operational explanations (`monitor/explain.mjs`)

**"What changed?"** compares two periods of equal length: this week against last week by default, or this shift
against the previous one.

- **Output change, split by asset:** each asset's change in units, largest first, adding up to the total change.
- **Output change, split by cause:** time lost to faults, waiting, charging, upkeep and running slower than before
  (cycle time). Each cause is worked out as minutes lost × the asset's units per running minute. What isn't explained
  is shown as "Other", never hidden.
- **The drivers:** the two or three largest contributors, said in a sentence with links. For example: "Output fell
  271 units (−5%). AMR-008 accounts for 180 units of the fall, most of it from more time lost to faults." When the largest
  cause is under half of it, the sentence says "the largest part" and not "most".
- **Rule:** explanations show what moved together and how much. They say "accounts for" and "came with", never
  "caused", unless a stop's recorded reason says so.

## 3.3 Predictive intelligence

**Built** (`risk.mjs`, wear and service): the chance of a failure in 3 months, from wear, current, stops, heat and
age, labelled "Estimated". Service due by running hours. Battery fade. Spare parts forecast.

**Each prediction shows:**
- the time frame;
- a probability band (low, medium or high, with a number);
- the data used;
- the pattern it matched;
- what to inspect.

**Never claimed:** accuracy, or a "confirmed" failure. Once real outcomes exist, a calibration table (predicted
against what happened) appears on the method page.

## 3.4 Performance optimisation

**Opportunity cards** (existing `insights`, extended). Each card has:
1. the problem;
2. the evidence;
3. the suggested action;
4. the expected impact on operations;
5. the estimated money impact;
6. the assumptions;
7. how to tell whether it worked: the metric to watch, and its value today.

**Kinds of opportunity:**
- spare time on a robot;
- a line short of target and what held it up;
- repeated stops of one kind;
- cycle time drifting up;
- a robot waiting for a feeder;
- work that could move from the busiest station.

## 3.5 Executive intelligence

A short section at the top of Financials and in Ask Halberd for managers:
- which line or asset is giving the weakest return, and why;
- the largest opportunity for capacity;
- what changed in money over the period;
- where maintenance money would do the most.

It is built from the asset economics in [4. Financials](04-financials-spec.md).

## 3.6 Ask Halberd (`monitor/intel.mjs`: `QUESTIONS`, `matchQuestion`, `answer`)

**Today:** six set questions, matched by keywords; the answer is a paragraph.

**Spec:**
- **Questions.** Written in the operation's own words, about the site, line, asset, task, incident, maintenance,
  production, money and trends:
  - Which robot costs us the most?
  - Why has output fallen this week?
  - Which line has the worst utilisation?
  - What maintenance comes first?
  - Which assets aren't paying back?
  - How much output was lost to downtime?
  - What changed against last week?
  - Which assets have had the most faults?
  - What is our cost per unit?
  - What if utilisation went up 10%?
  - Where should we add a robot?
- **Answer shape:** `{ title, period, blocks: [{ kind: fact|calculated|estimate|prediction|recommendation, text,
  href? }], chart?: { type: 'bars', rows: [{ label, value, href }] , unit }, next: [actions], enough: boolean }`.
- **Not enough data:** when the data can't answer the question, the answer says so and names what is missing (for
  example "no orders in Halberd, so lost output can't be priced against demand").
- **Matching:** keywords and the names of assets, lines and sites. When nothing matches, Halberd lists the questions it
  can answer. It never makes up an answer.
- **Actions:** Ask can produce a report and open records. Any change to how a robot runs needs a person's approval, and
  no command is sent to a robot or controller from Ask.
- **A language model, later:** a model may be added to understand free text and turn it into one of the questions
  above. The answer still comes from these functions, so the figures stay checkable. This is a paid option for once
  Halberd is funded.
