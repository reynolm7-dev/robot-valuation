# Robot Exchange: listings page (v0, run by hand)

A static page: open `index.html` in a browser, or put the `exchange/` folder on any static host.
There's no database, no accounts and no payments. Deals are closed by email.

## Set up
1. In `listings.js`, set `contactEmail` to your address. The Enquire, Want-to-buy and Sell buttons open an email to it.
   Until it's set, they show a "contact email not set" message.
2. Adjust the illustrative finance assumptions (`aprPercent`, `termMonths`, `depositPercent`) once a partner lender
   gives you real terms.

## Add a robot
Copy an entry in `window.EXCHANGE_LISTINGS`, then edit:
- `example: false` for a real listing. While any example remains, the page shows an "Example listings" banner.
- `price` and `valuation` (`low`, `mid`, `high`, `confidence`) come from the valuation tool (`../index.html`).
- `healthCheck.status`: `passed`, `flagged` or `pending`, plus the item results (`pass`/`flag`/`fail`) and notes.
- `compliance`: each document `provided`, `requested` or `missing`.

**Delete the four example entries before you share the page publicly.**
