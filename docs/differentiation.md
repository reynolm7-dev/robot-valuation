# How we're different from Harmonic Range

*Based on their public site, read 1 Dec 2026. Facts about them are only what their pages show. Anything else is marked as an assumption.*

## What Harmonic Range is

- **US marketplace** for used industrial robots: "Sell a Robot", "Buy a Robot", and a want-to-buy board.
- **AI instant quote in under 60 seconds**, with photo upload to detect the model and condition.
- **Comparables on every listing:** sold and asking prices from eBay, auctions and dealers, with asking prices discounted 30%.
- **Service matching** with providers "across the US".
- **Free tools:** ROI, downtime and integration-cost calculators.
- **Not seen on their site:** financing, anything for lenders or lessors, Europe or euro pricing, EU compliance
  documentation, verified run-tests.

**Their model in one line:** help a US factory sell or buy a robot quickly.

## Our model in one line

**Europe's used-robot exchange where every robot comes valued, verified and financeable, with supply from lenders and integrators.**

We like the marketplace, but we don't copy it. We build the parts a European marketplace needs that a US eBay-data
marketplace doesn't have.

| | Harmonic Range | Us |
|---|---|---|
| Market | US, USD | **Ireland, UK, EU, in EUR/GBP**, cross-border within Europe |
| Valuation | Instant AI quote for sellers | **Lender-grade report**: value today and over the loan term, comparables sourced, named valuer |
| Price data | Mostly eBay sold/asking | Our **own completed sales**, with year, hours and condition for every deal |
| Trust in condition | Photos + AI | **Verified run-test**: video of the robot running a standard program, plus the controller's log/alarm export, reviewed before listing |
| Compliance | Not mentioned | **EU compliance pack** with each robot (see below) |
| How buyers pay | Up front (assumed) | **Finance at checkout**: monthly payments through partner lenders (the broker idea, STA-5) |
| Where supply comes from | Factories selling surplus | **Lenders and lessors** (repossessed and end-of-lease robots) and **integrators** (trade-ins), which are channels we already serve |
| Customers | Factories, integrators | Factories and integrators **plus lenders**, who pay a recurring fee |

## The four real differences

### 1. Lender-sourced supply (the hardest one to copy)

Every marketplace's hard problem is supply. Our lender offer already includes "we run the resale if a robot comes back".
Every founding lender is therefore a **supply contract**: their repossessed and end-of-lease robots come to us first. Integrators
add trade-ins, because we give them a trade-in value that helps them close the upgrade sale.

Harmonic Range would have to build lender relationships from scratch to copy this.

### 2. Finance at checkout

A €15,000 used cobot is easier to buy at about €450/month than as a lump sum. (That figure is illustrative only: the lender sets the real terms.)

We already value the robot, so the lender trusts the collateral. The buyer gets a monthly price, the lender gets a pre-valued deal,
and we earn an introducer fee on top of the sale fee. This combines the valuation, broker and marketplace ideas into one
transaction.

Regulatory check first: credit broking rules (STA-12). We plan to introduce limited companies only.

### 3. Verified run-test ("Robot Health Check")

Before listing, the seller sends:
1. A video of the robot running a standard test motion across all axes. We provide a short program or instructions per brand.
2. The controller's log or alarm-history export, for example Universal Robots log history or FANUC alarm history.
3. Photos of the data plate and the teach pendant's hours screen.

We review these and publish a one-page **Health Check** with the listing. One person can do this remotely, with no travel.

Buyers get evidence instead of photos. We get **year, hours and condition for every sale**, which makes our
valuations better than models trained on eBay data.

### 4. EU compliance pack

The EU Machinery Regulation (2023/1230) replaces the Machinery Directive from **20 January 2027**. Machines already on the
market can keep circulating, but **substantial modification after that date brings in the new Regulation**, and
re-integrating a used robot into a new cell is exactly what integrators do.

Each listing therefore comes with whatever the seller can provide:
- the original EU declaration of conformity or incorporation,
- the manuals,
- the safety-configuration backup,
- the controller software version and licences,
- the serial numbers.

Missing items are clearly marked.

This is a practical reason for an EU buyer to choose a European marketplace over a US one. **It needs checking with a
compliance adviser.** We provide documents and checklists, not legal sign-off.

## Fifth difference: start from the task, not the model

Harmonic Range starts from a model number: you have to know you want a "UR10e". Most first-time buyers only know the job:
"load a CNC lathe with 6 kg parts next to operators". Our marketplace starts there:
1. Describe the task.
2. Get a shortlist of models that fit the payload, reach and safety needs.
3. See the tooling and AI/vision software the job needs, with production-ready options marked separately from experimental ones.
4. Buy from stock, or request a robot we source.

This turns browsers into buyers who know what they need, and every request tells us what to source. (`marketplace/`)

## How to start without getting stuck building a marketplace (first-startup rule)

A two-sided marketplace is hard (it scored 2/5 on ease). So we **don't build one yet**. We run a **concierge exchange**:

1. **Supply by hand.** Ask every founding lender and integrator: "What used robots do you have, or will have in the next 6 months?"
2. **A simple listings page.** A static page with one card per robot: price, Health Check, compliance pack and "finance from €X/month". No accounts, no payments.
3. **Demand by hand.** A want-to-buy spreadsheet, filled from integrator calls and a "Tell us what you need" form.
4. **Close by email.** Introduce buyer and seller, coordinate the deal, and invoice a success fee of 8–12% of the sale price (to test).
5. **Build software only when it's needed**, once there are more than about 20 listings, or when doing it by hand is the bottleneck.

## How it all fits together (the flywheel)

```
Lenders pay for valuations ──► the robot is financed
        ▲                               │
        │                     comes back / end of lease
better values                           ▼
        │                    our exchange resells it (success fee)
        │                               │
        └── sold price + year + hours + condition ◄── buyer finances through a partner lender (introducer fee)
```

Every sale improves the data. Better data makes better values. Better values bring more lenders. More lenders bring more supply.

## What not to do

- Don't compete on "instant AI quote". They already have it, and it's free.
- Don't take ownership of robots (inventory risk) or guarantee resale prices. That's the later "Erebos" stage.
- Don't go to the US. Europe is the gap.

## Sources

- [Harmonic Range home](https://www.harmonicrange.com/), [sell](https://www.harmonicrange.com/sell), [service](https://www.harmonicrange.com/service) and [price guide](https://www.harmonicrange.com/prices) pages, read 1 Dec 2026.
- EU Machinery Regulation 2023/1230: [EU-OSHA](https://osha.europa.eu/es/legislation/directive/regulation-20231230eu-machinery), [Baker McKenzie](https://www.bakermckenzie.com/en/insight/publications/resources/product-risk-radar-articles/machinery-regulation), [ABB](https://new.abb.com/low-voltage/products/safety-products/mr), [TÜV NORD](https://www.tuev-nord.de/en/services/audit-and-expertise/product-certification/machinery-regulation/).
