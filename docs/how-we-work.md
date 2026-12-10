# How Assay works as a company

Written 8 December 2026. A small set of rules for deciding, building and improving, so a solo founder at college gets
the most done with the least overhead. Change a rule only when it has failed in practice, and write down why.

## The five steps, in this order

Used for every process, feature, document and habit. The order matters: automating something that should have been
deleted is the most common waste.

1. **Question every requirement.** Each requirement has a named owner (a customer, a law, or you), not "best
   practice". If nobody can say who needs it and why, it isn't a requirement yet.
2. **Delete the part or step.** Remove anything that isn't clearly needed. If you never have to add anything back,
   you didn't delete enough.
3. **Simplify what's left.** Only after deleting. Fewer parts, fewer steps, fewer words.
4. **Go faster.** Shorten the loop: from question to answer, from bug to fix, from email to call.
5. **Automate last.** Only once a task has been done by hand at least three times, the same way, and still matters.

## The weekly loop

One fixed review a week (Tuesday, the Linear "Weekly review" issue). Thirty minutes, same questions every time:

1. **Numbers:** factories in trial, robots watched, findings that were right, stops caught early (with euro), factories
   paying. Nothing else.
2. **What did customers say?** Quotes from the Calls tab, in their words.
3. **What did we learn that changes the plan?** Edit the plan file the same day. One source per topic.
4. **Delete pass:** one document, feature, task or habit to remove.
5. **Next week:** the three things that matter most, as Linear issues with dates.

## Rules that keep overhead low

- **One source for each thing.** Product: `docs/product-plan.md`. Trial steps for customers:
  `docs/customer-success.md`. Direction: `docs/long-term-plan.md` (public) and the
  Linear document "The whole plan" (private). Contacts, calls and the findings log: the Google Sheet. Tasks: Linear. Nothing is written in
  two places; the second place links to the first.
- **Every document answers one question** and says at the top when it was written.
- **Log a call within 5 minutes**, in the customer's words, not a summary.
- **Every feature has an owner and a measure** before it's built: who asked for it, and the number it should move.
- **Decide fast, write the decision down.** Each decision goes in the plan or in Linear with the date and the reason, so
  it isn't argued again without new facts.
- **Ship small.** A finished small thing beats a large half-done one. Nothing half-done goes on `main`.
- **Customers over everything except safety and honesty.** Read-only stays read-only. Never claim a result that isn't
  checked.

## What gets automated, and when

| Task | Done by hand until | Then automated as |
|---|---|---|
| Weekly reports | The first 3 sites, to learn what matters | A weekly job that builds and emails every report |
| Site set-up | 3 sites set up the same way | A one-command installer for the agent |
| Alerts | Built in from the start: a missed alert is a missed stop | Database function and email |
| Outreach follow-ups | The January round | Templates in the sheet, sent by you |
| Invoicing | The first paying customers | A payment provider with monthly billing |
| Checking findings were right | Every finding in the first trials, one row each in the sheet's Findings log tab | A record of each finding and what happened, feeding the risk score (F18) |

## Measures that count

- **Robot-hours watched** each week: how much the service is used.
- **Findings confirmed right** by the factory, and findings that turned out wrong: how much the checks can be trusted.
- **Stops caught early, with the euro saved:** the proof for customers, investors and the guarantee.
- **Factories still paying after 6 months:** whether it's a business.
