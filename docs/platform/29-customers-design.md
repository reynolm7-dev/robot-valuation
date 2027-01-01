# Customers

Requirements: UI-03 section 3, UX-CU-1 to 4, in plan 07. Status and tests are in [the ledger](27-implementation-ledger.md).

## What a customer is

An order and a quote hold the customer's name as someone typed it. That stays. A customer is a record (`supabase/records.sql`, kind `customer`) with its own ID and a list of names, and an
order is theirs when its name is exactly one of them. No order or quote had to change.

| Record | Holds | Rules the database keeps |
|---|---|---|
| `customer` | name, every spelling, terms, which others are joined to it | a spelling belongs to one customer; joined ones can be taken apart |
| `contact` | name, role, work email, work phone | belongs to a customer; the log says who changed it and when, never what it held |
| `sent` | an order as it was sent: quantity, date due, date sent | written only by marking the order sent, in the same step; nobody can write one by hand |

`sent` exists because the list of orders keeps 30 and drops the oldest, and "sent on time" looks back 12 months.

## Decisions

- **Two names that look alike are a question.** The page asks, and no answer is filled in. Nothing is joined by a guess.
- **Joining changes one record.** The other stays as it was, so its history stays too and the two can be taken apart. Its old address opens the one it was joined to.
- **Late is the order book's word**, as on every page.
- **Sent on time** is the share of orders sent in the last 12 months that left on their date or before, by the factory's clock. An order with no date is left out, and the page says how many. Under five, there is no percentage.
- **Prices** are only on the Quotes tab, which reads `monitor_list_quotes`. The database refuses that to a technician or a viewer. A list that can't be read says so and is never shown as none.
- **Removing a person** deletes their details.

## Way back

Nothing else reads these records. Take the page out of `site/app/modules.js`, and drop the triggers and functions that `supabase/customers.sql` makes.
