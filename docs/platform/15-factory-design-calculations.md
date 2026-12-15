# Factory Design calculation foundation

This is the first deterministic calculation layer for Halberd Factory Design. It is intentionally a pure module:
no database writes, external APIs, inferred defaults or engineering certification.

## Production capacity

Inputs:
- Finished-good demand quantity, unit and period.
- Operating calendar for that same period: days, shifts/day, hours/shift and availability percentage.
- Ordered routing steps with cycle time, yield, and optional setup time and batch size.

For each operation, the calculator works backwards from finished-good demand. Required input quantity is divided by
the compounded yield of that operation and all downstream operations. Workload is run time plus setup time per
required batch. The theoretical workstation count is the ceiling of workload divided by productive seconds available
per workstation during the demand period.

Availability is an explicit user input. The calculator does not silently assume OEE, uptime, labour coverage or shifts.

## Material requirements

The flat BOM roll-up calculates:
- Net component quantity = finished-good quantity × quantity per finished unit.
- Gross material issued = net quantity ÷ (1 − scrap percentage).
- Extended material cost only when unit cost and currency are provided.

A combined cost is returned only when every line is priced and all lines use one currency. No prices are inferred.

## Boundaries and next integration

- Estimates are labelled theoretical and include explicit exclusions and input-basis warnings.
- No equipment price, floor-space, labour, energy, takt or throughput claim is generated without the required inputs.
- The module is not yet wired into the browser UI or saved factory profile. The next integration step is to persist a versioned
  design section (routing, BOM and operating calendar) and render an editable design workspace with calculation provenance.
- Any real factory layout, safety, process engineering or equipment selection still requires qualified review.
