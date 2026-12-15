# Factory equipment and workstation planning

## Purpose

Translate the first-pass production routing into a transparent shortlist of equipment quantities and indicative equipment capital expenditure. This is a planning aid, not a machine-selection recommendation or an engineering specification.

## Inputs

For each process step, a workspace member can add one or more equipment candidates:

- Process step the equipment would serve.
- Equipment / machine name and category.
- Rated throughput in finished or processed units per hour.
- Optional per-machine capital cost and three-letter currency.
- Supplier name or quotation reference.
- One preferred candidate per process step.

Candidates are user-entered. Halberd does not invent machine specifications, prices, supplier availability or vendor suitability.

## Calculation

For each candidate:

    machines required = ceiling(required process-step units / (rated units per hour × available hours per machine))

Required process-step units come from the upstream capacity calculation, including its stated yield treatment. Available hours come from the operating calendar and availability assumption already used in that calculation.

Indicative candidate CapEx:

    machines required × supplied per-machine capital cost

A total equipment CapEx is shown only when every process step has one preferred candidate, every preferred candidate has a price, and all prices use the same currency. Otherwise the combined total remains unknown. The system does not convert currencies.

## Boundaries and exclusions

The calculation assumes rated throughput is achievable for the relevant product. It does not independently model product mix, operator loading, tooling, setup/changeover, maintenance, quality losses, site utilities, floor space, safety guarding, integration, installation, freight, tax, contingency or financing.

The output is not a certified equipment specification, vendor recommendation, validated quotation, factory layout, material-flow simulation, complete project CapEx budget, or permission to procure or control equipment.

A supplied supplier / source field is provenance entered by the workspace user, not independently verified evidence.

## Data and persistence

Equipment candidates are stored under the product's `equipmentOptions` within the versioned factory profile. The existing factory workspace save RPC and membership/RLS boundary remain the persistence path. No new public database table or browser-side direct write is introduced.

## Next engineering step

Add equipment capability taxonomies, site/utility constraints, integration and installation cost lines, and evidence attachments. Only then should Halberd produce a broader project CapEx range.