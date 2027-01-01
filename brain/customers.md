# Customers

- Orders and quotes hold a typed name. A customer owns a list of exact spellings (`monitor/customers.mjs`): never match by a cleaned-up name, only ask about it.
- The list of orders keeps 30. Anything that looks back further reads the `sent` records, joined with the list by `allSent()`.
- A contact's details must never reach `monitor_record_log`: a trigger in `customers.sql` blanks them. Any other personal record needs the same.
- Rules have two homes, `monitor/customers.mjs` and `supabase/customers.sql`; `supabase/tests/customers-same.mjs` presses both.
- Demo orders name a customer (`Example Pumps`) and keep the order number in `ref`.

See [[orders]], [[roles]] and [[demo-examples]].
