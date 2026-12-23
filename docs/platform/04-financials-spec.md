# 4. Financials specification

Financials links what every automated asset does to what it costs and returns. Every figure is tagged as measured,
calculated, estimated or projected. Every assumption is shown, and the factory can change it in Settings.

## 4.1 Inputs

| Input | Default | Where it is set | Basis |
|---|---|---|---|
| Purchase price per kind | Arm €38,000; mobile robot €42,000; humanoid €120,000 (typical list prices, 2025–26) | Settings, costs | Estimate until entered |
| Installation | Arm 15%; mobile robot 10%; humanoid 10% of the price | Settings, costs | Estimate |
| Life | 8, 6 and 5 years | Settings, costs | Estimate |
| Value left at the end of its life (residual) | 20%, 15% and 10% of the price | Settings, costs | Estimate |
| Upkeep and software a year | per kind (see `TYPICAL`) | Settings, costs | Estimate |
| Share of a person's work it does | 0.5 for every kind: one operator often loads two machines, and nights were rarely staffed, so a running hour is not a paid hour saved | Money (one robot), then Settings (its kind) | Estimate until entered |
| Labour cost | €32 an hour with employer's costs | Settings | Estimate |
| Finance rate | 0% (bought outright) | Settings | The factory's own |
| Energy price | €0.28/kWh | Settings | The factory's own |
| Margin per finished part | none | Settings (€ per part) | The factory's own |
| € per stopped hour | none | Settings | The factory's own; wins when given |
| Running hours, energy, cycles and tasks, stops | from the robots | – | Measured |

**One set of figures.** What a factory enters for one robot on Money (what the cell cost, the share of a person's work it does, its other running costs) wins over the figures for its kind, on every page and in George's answers: `figuresOf` in `monitor/costs.mjs`, `moneyFigs` in `site/app/command.js`. There is one labour rate, `settings.labourEurPerHour`.

## 4.2 The economics of one asset (`monitor/economics.mjs`)

The period's measured figures are scaled to a year with `365 / days`, which is a projection.

```
capital          = price × (1 + installation)
residual         = price × residual share
depreciation/yr  = (capital − residual) / life
finance/yr       = capital × rate / 2                     (straight-line repayment: the average balance is half)
energy/yr        = kWh/yr × price per kWh
running cost/yr  = upkeep + software + energy
cost/yr          = depreciation + finance + running cost
labour value/yr  = running hours/yr × people × labour cost   (the gross benefit, an estimate)
cash benefit/yr  = labour value − running cost − finance
annual return    = labour value − cost/yr
ROI              = annual return / capital                 (a year, on the capital)
payback          = capital / cash benefit                  (only when the cash benefit is above zero)
cost per hour    = cost/yr / running hours a year
cost per unit    = cost/yr / units a year (cycles × parts per cycle, or tasks)
total cost of ownership = capital − residual + (running cost + finance) × life
```

## 4.3 Lost output, priced honestly

Lost output does not automatically mean lost revenue.
- **Lost units:** for each asset, the minutes of faults and waiting × its units per running minute. This is calculated.
- **When they are priced:** only when demand went unmet, meaning the asset's line made less than its target in the
  period. Then the value is min(lost units, the line's shortfall) × the margin per part.
- **When the line still met its target:** the lost units are counted, priced at €0, and marked "recovered: the line met
  its target".
- **When there is no margin or no target:** the lost units are shown and marked "not priced: add a margin per part in
  Settings". The factory's own € per stopped hour, when given, replaces this whole calculation.
- **Bottleneck:** the asset that sets a line's pace is its last robot, or whichever has the least spare time. A stop
  there costs output. A stop elsewhere often doesn't, while buffers last. The page says which asset is the bottleneck.

## 4.4 Ranking assets

**The weakest five:** the lowest annual return, with the two biggest reasons for each. A reason is a driver that is
worse than the median for that kind of asset:
- utilisation of planned time;
- cost per hour;
- failure rate;
- hours lost to faults and waiting;
- upkeep.

For example: "AMR-008: annual return €2,100, against a median of €11,400 for mobile robots. It is used 58% of planned
time against a median of 79%, and it lost 14 h to failed docking."

## 4.5 Fleet dashboards

All of these come from the same per-asset figures:
- capital invested;
- annual cost;
- labour value;
- annual return;
- ROI;
- payback;
- cost per unit;
- ROI by line and by kind;
- cost broken down (owning, finance, upkeep, software, energy);
- labour saved against cost;
- the waterfall;
- the payback curve.

## 4.6 Trying a decision (scenarios)

| Scenario | What changes |
|---|---|
| Raise utilisation by x% | Running hours × (1 + x); energy scales with running hours |
| Cut downtime by x% | x% of the fault and waiting minutes become running minutes |
| Add a robot of a given kind | Its capital and costs; it does the median work of that kind on this site |
| Replace an asset | The old asset's residual comes back; a new one of the same kind runs at that kind's median |
| Extend operating hours | Planned hours + h a week; running hours follow the asset's current share of planned time |

**Results** are shown before and after, and the difference:
- extra investment;
- annual cost;
- output a year;
- annual return;
- payback;
- ROI.

**Sensitivity:** ROI and payback when the labour cost, utilisation, price and upkeep each move ±20%, ranked by swing
in a horizontal bar chart. Every scenario result is tagged "Projected, hypothetical".
