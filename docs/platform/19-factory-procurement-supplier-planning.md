# Factory procurement and supplier planning

The procurement workspace turns the planned factory requirements into a structured purchasing register. It does not source vendors automatically, verify supplier identities, issue RFQs, place orders or transfer money.

## Procurement lines

Each line records the item/package, category, quantity, unit/price basis, required-on-site date, procurement status, linked process/asset/requirement and technical/scope notes. Use separate lines when scope, delivery dates or price bases differ.

Statuses: planned, RFQ, quoted, selected, ordered, received, installed and cancelled. A status is a user-maintained project record, not proof of a contract or delivery.

## Supplier offers

Each line can contain multiple supplier offers. An offer captures supplier, quotation/proposal reference, unit price, currency, lead time in days, offer expiry, evidence type, source/contact reference and notes for exclusions, payment and delivery terms. One offer per line can be marked preferred.

Evidence types:
- `internal_estimate`: internal planning estimate, not a supplier quote.
- `budgetary_quote`: indicative supplier budgetary pricing.
- `formal_quote`: a supplier quotation recorded by the user.
- `contract`: contract pricing recorded by the user.

These labels are user assertions; Halberd does not inspect the original quote or verify authenticity, validity or supplier standing.

## CapEx calculation

For each line, extended cost = quantity × preferred supplier unit price. The preferred-offer total is displayed only when every procurement line has a priced preferred offer and all preferred offers use one currency. Otherwise, totals are shown separately by currency and no misleading combined total is presented.

This preliminary total excludes VAT/sales tax, freight, duties, installation, tooling, commissioning, financing, FX changes and contingency unless explicitly included in the recorded supplier price. It is not a full project budget or approved funding requirement.

## Controls before ordering

The UI checklist prompts users to confirm technical specifications and acceptance criteria; compare like-for-like scope; review warranty, service and commissioning; validate supplier capability; check lead times and site readiness; separate taxes/freight/installation; obtain budget and delegated approvals; and record purchase order, receipt and commissioning acceptance.

## Persistence and boundaries

Procurement lines and offers are stored under `site.procurement` in the existing versioned Factory Workspace profile and use the authenticated workspace save RPC/RLS boundary.

No supplier recommendations, market prices, lead times or quotations are invented. The tool does not send RFQs, create purchase orders, negotiate, sign contracts, approve invoices or execute payments. Supplier due diligence and commercial/legal review remain customer responsibilities.
