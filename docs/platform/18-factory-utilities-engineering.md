# Factory utilities and engineering requirements

The utilities workspace turns supplier and site evidence into a preliminary schedule. It is not an electrical design, MEP design, fire strategy, structural design or construction specification.

## Utility schedule

Each record captures a system, equipment/requirement, served asset or zone, value, unit/basis, optional demand factor, evidence status and source reference. Systems include electrical, compressed air, water, drainage, ventilation, extraction, cooling, network/data, fire/life safety, structural/floor loading and other.

Evidence statuses:
- `to_verify`: assumption or open question.
- `supplier_confirmed`: transcribed from supplier evidence, not independently validated.
- `site_confirmed`: confirmed against site information.
- `engineer_reviewed`: reviewed by a qualified engineer; the app does not verify this claim.

Unknown values remain blank and are counted separately.

## Calculations

Values are aggregated only when both system and unit match. The demand-adjusted total is the sum of each entered value multiplied by its user-entered demand factor. A blank factor defaults to 1.0 (100%), not an inferred diversity factor.

For an electrical record expressed in kW, an indicative three-phase current can be calculated when the user supplies line voltage and power factor:

`I = P × 1000 / (√3 × V × PF)`

This is a screening calculation only. It excludes harmonics, starting/inrush currents, phase imbalance, cable derating, protective-device coordination, fault levels, earthing, voltage drop, installation method and jurisdiction-specific requirements. It must not be used to select cables, breakers or switchgear.

No unlike units or service conditions are combined. Compressed-air flow at different pressures, for example, must not be treated as directly interchangeable merely because both rows use a flow unit.

## Engineering review checklist

The UI prompts users to obtain evidence for:
- incoming electrical capacity, phases, protection and earthing;
- machine nameplates and starting currents;
- compressed-air pressure, quality, flow and peak demand;
- water, drainage, cooling and discharge conditions;
- ventilation, extraction, heat rejection and make-up air;
- network topology, routes, segmentation and coverage;
- fire strategy, egress, access and statutory requirements;
- structural loading, floor flatness, anchoring and vibration.

## Persistence and boundaries

Records are stored under `site.utilities` in the existing versioned Factory Workspace profile and use the authenticated workspace save RPC/RLS boundary.

The tool does not infer demand from equipment names, throughput or machine categories. It does not generate MEP drawings, electrical load schedules suitable for construction, cable/protection sizing, HVAC calculations, pressure-system design, water balances, fire approvals, structural calculations, installation pricing or regulatory compliance. Obtain site-specific input and qualified engineering review before procurement or installation.
