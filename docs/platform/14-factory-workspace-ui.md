# Factory Workspace interface

The Factory Workspace is the first lifecycle-side interface in Halberd. It is intentionally separate from the operational
monitoring dashboard and from `monitor_sites`: a founder can create a planned factory before buying or connecting equipment.

## Entry points

- Signed-in users can open **Factory workspaces** from the app header.
- Accounts with no monitored sites see a welcome page that offers factory planning, connecting an existing site, or opening
  the simulated monitoring demo.
- Routes: `#/factories` (workspace list/create) and `#/factories/<uuid>` (profile editor).

## First profile workflow

The editor captures:
1. Factory identity, industry, manufacturing stage, target launch date, project status and proposed location.
2. Product name and description.
3. Production demand, unit and time basis.
4. Ordered process steps, with optional cycle time, yield and source.
5. Assumptions with explicit source type, basis and confidence.

The interface does not generate engineering drawings, certify capacity, produce construction documents, or imply that
equipment is connected. Empty/incomplete fields are allowed because this is an evolving planning brief. Values are not
presented as measured operational facts.

## Persistence and permissions

The UI uses the existing signed-in Supabase session and the workspace RPCs in `supabase/factory-workspaces.sql`.
Members can read workspaces through RLS; owners/editors save complete profile snapshots through the save RPC; viewers cannot
save. The expected version prevents silent concurrent overwrites. Each successful save increments the profile version.
The frontend uses only the existing publishable key; no service-role credential is shipped to the browser.

## Scope still to build

- Workspace invitation and member management UI.
- Linking a planned factory to a real monitored site after explicit verification.
- Product/BOM, routing, capacity scenarios, equipment requirements and procurement.
- Build/commissioning workflows and equipment connectors.
- Validation and engineering review workflows for estimates used in investment or safety-critical decisions.
