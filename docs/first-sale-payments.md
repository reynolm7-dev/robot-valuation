# How money moves on the first sale (STA-49)

Researched 5 December 2026 from free public sources. **This is not legal or tax advice.** It's a starting point, and
the questions at the end are for a solicitor and an accountant once there's money to pay one.

## Recommendation

**For the first sales, the buyer pays the seller directly, by bank transfer, against the seller's invoice. Assay never
receives or holds the buyer's money.** After the buyer has paid, Assay invoices the seller for its commission.

This is the simplest option, it costs nothing, and it keeps Assay clear of payment-services rules (below). It also fits
the offer: the first three founding sellers pay no commission, so the first three sales have **nothing to collect at all**.
That gives months to set up invoicing, VAT and, if needed, a payment provider before the first fee is due.

What makes the direct route safe enough:
- **The seller hands over the robot only when the money has cleared.** That protects the seller.
- **The buyer pays only after seeing the evidence:** the Health Check, the data plate photo, the run-test video and,
  for a bigger purchase, a viewing or an integrator's on-site check (the site already offers this).
- **A short written sale agreement between buyer and seller** sets the price, what's included, when the robot is
  collected, who pays for de-installation and shipping, and what happens if it doesn't match the listing.
  Assay provides the template but isn't a party to the sale.
- **The seller signs the listing agreement before the robot is listed.** It says the commission is due within 14 days
  of the buyer's payment clearing, and the seller tells Assay when that happens.

## The three options compared

| | 1. Buyer pays seller directly | 2. Third-party escrow | 3. Payment provider's marketplace features |
|---|---|---|---|
| How it works | Bank transfer to the seller. Assay invoices its commission afterwards | The buyer pays an escrow company, which releases the money to the seller once the buyer accepts the robot | The buyer pays through the site (for example Stripe Connect). The provider holds the money and pays the seller, minus Assay's fee |
| Cost | Nothing | [Escrow.com](https://www.escrow.com/support/faqs/supported-currencies) accepts euros by wire. One source puts its vehicle fees at [0.89% to 3.25%](https://pages.ebay.com/motors/escrow/) depending on price, plus a [€15 wire fee](https://www.escrow.com/fee-calculator) to pay out. Heavy-equipment pricing wasn't found. Irish provider [Kebblar](https://kebblarescrowservices.irish/) publishes no fees | No platform fee if Assay sets its own pricing ([Stripe Connect pricing](https://stripe.com/ie/connect/pricing)), but card fees on a €10,000+ robot are high. Bank-debit methods are cheaper. Check current Irish rates |
| Who holds the money | The seller | A licensed escrow company | The provider. [Stripe is an e-money institution authorised by the Central Bank of Ireland](https://stripe.com/resources/more/what-is-an-emoney-license-what-they-are-who-needs-one-and-how-to-get-one) |
| Regulation for Assay | Very likely none, because Assay never touches the money | None, if the escrow company is licensed | Fine **only if Assay never holds or controls the funds** ([Stripe's PSD2 guide](https://stripe.com/en-bg/guides/how-psd2-impacts-marketplaces-and-platforms)) |
| Buyer protection | The evidence and the sale agreement. Recovery is a claim against the seller | Strongest: the money waits until the robot is accepted | Depends on the provider's disputes process. Cards give chargebacks, bank transfers don't |
| Commission risk | The seller might not pay. Mitigated by the signed listing agreement | Can be paid out of escrow | Taken automatically |
| Effort to set up | None | Per deal. Both sides open accounts | Building on the site, checking each seller's identity (KYC), terms |
| When | **Now** | Only if a buyer insists, with the buyer paying the fee | Later, once there are regular sales |

## Holding client money: what Irish rules say

- The Central Bank of Ireland authorises payment institutions under the
  [European Union (Payment Services) Regulations 2018](https://www.irishstatutebook.ie/2018/en/si/0006.html), and
  [running one without authorisation is an offence](https://www.irishstatutebook.ie/eli/2018/si/6/made/en/print).
- There's a **commercial agent exclusion**, but only for an agent acting for **the payer only or the payee only**. The
  [EBA says](https://www.eba.europa.eu/single-rule-book-qa/qna/view/publicId/2020_5354) a platform that receives
  money for sellers is **not excluded by default**, and a marketplace that acts for both buyers and sellers
  [usually can't rely on it](https://stripe.com/en-bg/guides/how-psd2-impacts-marketplaces-and-platforms). Assay
  talks to both sides, so it shouldn't count on the exclusion.
- The Central Bank [doesn't advise firms on whether an exclusion applies](https://edit.centralbank.ie/regulation/psd2-overview/faq).
  The onus is on the firm, and its advice is to get legal advice.
- PSD3 and the Payment Services Regulation are expected to tighten this further for marketplaces
  ([Stripe on PSD3](https://stripe.com/en-de/guides/what-platforms-and-marketplaces-can-expect-from-psd3)).

**So:** don't receive a buyer's money into an Assay or personal account, not even "just to pass it on". Option 1 avoids
the question entirely. Option 3 works only if the provider holds the money.

## VAT on Assay's commission

- Assay's commission is a service. Registration is required once services turnover passes **€42,500 in any 12 months**
  ([2026 threshold](https://aroundfinance.ie/vat-threshold-ireland-guide/)). At 10% commission, that's roughly €425,000
  of robot sales, so it's some way off. Voluntary registration earlier is possible and can let Assay reclaim VAT on its
  costs: a question for the accountant.
- Once registered, the commission to an Irish seller carries Irish VAT. For a business seller outside Ireland, the
  general B2B rule puts the supply where the customer is established, and the customer reverse-charges it
  ([Revenue: place of supply](https://www.revenue.ie/en/vat/vat-on-services/when-is-vat-charged-on-services/general-place-of-supply-rules-for-services.aspx)).
  Record the seller's VAT number on every invoice.
- VAT on the robot itself is the seller's business, not Assay's.

## If the robot turns out faulty after a direct payment

- The sale contract is between buyer and seller, so the buyer's claim is against the **seller**, not Assay.
- When a business sells goods in the course of business, the
  [Sale of Goods Act 1893, section 14](https://www.irishstatutebook.ie/eli/1893/act/71/section/14/enacted/en/html)
  implies they're of **merchantable quality**. Between businesses this can be excluded only where the exclusion is
  **fair and reasonable** (section 55), and the promise that the seller owns the robot (section 12) can never be
  excluded ([Irish Legal Guide](https://legalguide.ie/implied-terms-i-2/)). How this applies to used robots wasn't
  confirmed.
- The sale agreement template should say plainly what's being sold (age, hours, the Health Check findings), any
  agreed return window, and that the robot is sold as described in the listing.
- Assay's [terms](../site/terms.html) already say a Health Check is not a warranty. Keep listings accurate and
  never call a robot "guaranteed", so Assay isn't drawn in as if it were the seller.

## Questions for a solicitor and an accountant, once funded

1. With the buyer paying the seller directly and Assay invoicing commission afterwards, is Assay outside the Payment
   Services Regulations 2018? Does anything change if Assay sends the payment details, the invoice or reminders?
2. Can Assay take a refundable deposit to reserve a robot, or must that also go straight to the seller?
3. Review the seller listing agreement (commission, 14-day payment, exclusivity) and the buyer–seller sale agreement
   template. Is a section 55 exclusion of merchantable quality fair and reasonable for used robots sold with a Health
   Check report?
4. Could Assay be treated as the seller, or as liable, if a listing turns out to be wrong? How should the site and
   terms be worded to prevent that?
5. Sole trader or company before the first commission invoice? When to register for VAT, and is voluntary
   registration worth it?
6. For UK buyers: who is the importer, and what customs and VAT paperwork does the seller need to give?
7. Later: which payment provider set-up for a marketplace of this size, and what does PSD3 change?
