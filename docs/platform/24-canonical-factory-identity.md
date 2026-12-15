# Canonical factory identity and source mappings

## Purpose

This phase introduces a stable Halberd identity layer across the factory lifecycle. The same canonical entity ID can be referenced by Design, Build, Connect and Operate, while supplier, ERP, MES and equipment-system identifiers remain source-specific aliases.

## Canonical entities

The registry currently recognises factory, site, building, line, cell, asset, work centre, product, material, operation, planned equipment and production order. It seeds records from the current Factory Workspace model and persists the registry under `site.masterData`.

Each entity stores:
- `canonicalId`: Halberd-owned stable ID.
- `entityType`: typed identity.
- `localRef`: reference to the source record inside the current factory profile.
- `name`, optional `code` and `unit`.
- `status`, `createdAt` and `updatedAt`.

Canonical IDs are assigned once and preserved when the source record is edited. Records removed from a planning screen are not silently deleted from the identity registry.

Planned equipment and commissioned physical assets are separate entity types. A planned equipment option is not represented as a connected asset until commissioning and asset registration establish that relationship.

## External identifier mappings

A mapping links one `entityType + sourceSystem + externalId` tuple to one canonical ID. The mapping is explicit and confirmed by a user. The same external ID can exist in different source systems or entity types; it cannot map to two canonical entities within the same source-system/type namespace.

Resolution returns one of:
- `matched`: exactly one valid canonical entity is mapped.
- `unmatched`: no mapping exists; the source record must not be silently attached.
- `ambiguous`: more than one mapping exists and requires review.
- `conflict`: the mapping points to a missing or differently typed entity.

Re-adding the same mapping is idempotent. Attempting to reassign an already mapped external ID is rejected and requires an explicit conflict-resolution workflow.

## Units

The initial conversion registry covers common count, mass, volume, length and time units. Conversion is allowed only when both units are recognised and share a dimension. Unknown or incompatible units remain unresolved; the platform does not guess a conversion. Currency conversion and material-specific engineering conversions are not included.

## Persistence and security

The registry is nested under `site.masterData` inside the existing versioned Factory Workspace profile. It uses the authenticated save RPC, workspace membership permissions, optimistic version check and immutable profile revision history. No new browser-write table or service-role key is introduced.

## Acceptance criteria

- Existing factory entities receive stable canonical IDs on save.
- Re-saving or renaming an entity preserves its canonical ID.
- Local references are unique within each entity type.
- External ID mappings are type-safe and source-system scoped.
- Duplicate or conflicting mappings are rejected.
- Unknown external IDs remain unmatched until explicitly mapped.
- Unit conversion rejects unknown or dimensionally incompatible units.
- The canonical registry survives profile save/reload and is validated before save.

## Explicit exclusions

This phase does not connect to ERP/MES APIs, store connector credentials, perform background synchronization, ingest machine telemetry or write to equipment. The registry is the identity foundation for those later capabilities; it is not evidence that a source system is connected or that its records are correct.
