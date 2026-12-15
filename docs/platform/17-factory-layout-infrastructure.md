# Factory layout and infrastructure planning

The first layout workspace is a traceable, rectangular space-planning aid. It is not CAD, BIM, a construction drawing or a certified engineering design.

## Inputs

- Internal factory footprint width and depth in metres.
- Rectangular zones/workstations with name, X/Y position, width and depth.
- Optional link from each zone to an ordered process step.
- Infrastructure requirements recorded as user-supplied values with units and an evidence/source note.

The coordinate origin is the top-left corner. Rotation, wall thickness, columns, doors, aisle geometry, egress, fire compartments, safety clearances and building services routes are not modelled.

## Calculations

- Gross footprint = width × depth.
- Assigned area = sum of rectangular zone areas.
- Remaining area = gross footprint − assigned area.
- Assigned-area percentage = assigned area ÷ gross footprint × 100.
- Sequential process-flow distance = straight-line distance between the centres of consecutive placed process-step zones.

The engine rejects zones outside the footprint and overlapping rectangles. It does not claim that all remaining area is usable production area. Flow distances are not route lengths, travel times or material-handling simulations.

## Infrastructure register

Categories include electrical, compressed air, water/drainage, ventilation/extraction, network/data, fire/life safety and other. Values remain blank until supplied. Halberd does not infer loads from machine categories or rated throughput. Source references are stored alongside values, but are not independently verified.

## Persistence and boundaries

Layout and infrastructure records are stored under `site.layout` in the existing versioned Factory Workspace profile and use the existing authenticated save RPC/RLS boundary. They are separate from live site monitoring data.

This first pass does not produce electrical load schedules, HVAC calculations, compressed-air sizing, water balances, fire strategy, structural checks, accessibility assessments, certified egress plans, installation costs or regulatory approvals. These require site-specific evidence and appropriately qualified professionals.
