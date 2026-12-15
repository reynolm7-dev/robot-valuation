# Factory project execution and commissioning

## Purpose
Turn the factory design and supplier plan into a traceable delivery programme: work packages, owners, dates, dependencies, milestones, commissioning checks and operational handover.

## Data model
Persisted under `site.project` in the versioned Factory Workspace profile:
- `packages[]`: stable ID, phase, owner, supplier/contractor, status, planned and actual dates, dependencies, PO/work/evidence references, notes and acceptance record.
- `milestones[]`: due date and planned/achieved/at-risk/missed state.
- `commissioningChecks[]`: check, status, named checker, date and evidence reference.

## Controls
- Package status distinguishes not started, ready, in progress, blocked, completed, accepted and deferred.
- Accepted packages require a named approver and date.
- A passed commissioning check requires evidence, checker and date.
- Dependencies are validated and incomplete dependencies are surfaced.
- Readiness is conservative: all packages must be accepted or explicitly deferred, and no commissioning check may remain open or failed.
- Dates and dependencies are planning records only. No critical-path, resource levelling or earned-value calculations are claimed.

## Boundaries
This is project coordination and evidence capture, not a project-management certification or engineering approval system. It does not issue purchase orders, approve invoices, control contractors, inspect installations, validate safety circuits or authorise production. Competent persons and relevant authorities must perform required inspections and statutory sign-off. A project can be marked review-ready in the software only; that is not permission to energise or operate equipment.
