# Assay's long-term plan: from used robots to making them

Written 6 December 2026, from the founder's goal: sell used robots now, then new robots, then install them, then
manufacture robots and other technology. Dates are indicative. Each stage starts only when the one before has earned
it (the "gate").

## Update 7 December 2026: monitoring comes first

The marketplace felt too small: a small market, far from the goal, and not a venture-scale story. **The starting
product is now robot monitoring**: connect read-only to robots already working in factories (Universal Robots
first), watch their health, warn before they fail, and send a weekly report. The prototype is in `monitor/`.

Why it's a better first stage than the marketplace:

- **It suits a solo CS founder.** It's mostly software, buildable during term on a small budget.
- **It's inside factories every day**, not once at the sale. That's the access later stages need.
- **It collects fleet data** on real tasks, cycle times and failures: the base for building robots later.
- **It covers every brand.** Makers' own services (FANUC ZDT, ABB Connected Services) cover only their own robots.
- **The marketplace stays, as a feature.** A robot with a monitored history sells for more.

The new order of stages: **1 monitoring and Health Checks → 2 paid monitoring and maintenance with integrators →
3 robots-as-a-service (Assay owns and runs robots for factories, paid per hour; needs funding) → 4 Assay's own
robots, trained on the fleet's data.** The stages below were written before this change and still describe where
the marketplace, services, new robots and installing fit in. Read stage 1 as monitoring plus the marketplace.

## The goal: general-purpose humanoids, built and trained by Assay

Added 6 December 2026 from the founder's answers. **The long-term company builds general-purpose humanoid robots and
trains them, in its own main factory, where in time the robots build robots.** It's one company, built for the long
term, and likely headquartered somewhere bigger, probably the US.

The used-robot marketplace is the start, not the destination. Its job is to:

1. **make money** while you're at Trinity (until 2030),
2. **teach you the industry**: who buys robots, what they need, what breaks, how factories work, and
3. **build what a humanoid company needs and can't buy:** access to real factory floors and real tasks, data on how
   robots fail and age, and customers who will try your robots first.

### What Assay can give a humanoid company that others can't

The hardest part of general-purpose humanoids today is **training data**: examples of real work in real places.
Assay's marketplace and services put it inside small factories that big humanoid makers never visit:

- **Which tasks:** every task-finder search and every installation shows what small factories actually want done.
- **Demonstrations:** with the factory's agreement, record people and robots doing those tasks (video, and later
  teleoperation). That's the raw material for training.
- **Where to test:** customers who already trust Assay are the first places to pilot an Assay robot.
- **How robots wear out:** Health Checks and resale prices on every robot. That's reliability data for designing one.

This makes the marketplace a strength in a humanoid pitch, not a distraction: "the go-to-market and data company for
robots in real factories, building towards its own".

### Timeline around Trinity (to 2030)

| When | Assay business | Humanoid track |
|---|---|---|
| **2027, term time** | Marketplace in Ireland, then the UK and EU. First services | Learn the basics: robot learning, simulation, a small robot arm trained with open-source tools (for example Hugging Face's LeRobot) |
| **Summer 2027** (4 months, full-time) | Open to UK and EU robots. Health Checks and moving robots as paid services | A first project: teach a low-cost arm or a small bought humanoid one real factory task from recorded demonstrations |
| **2028** | Services and the first new mobile robots and humanoids, resold or rented | Collect task data in customer factories, with permission. Hire a first robotics engineer (with vested shares) when revenue allows |
| **Summer 2028** | Installing standard setups | Show a trained robot doing a real customer task. Apply to accelerators |
| **2029** | Revenue and a team | Raise a pre-seed or seed round for the humanoid work, using Assay's revenue, data and customers as the proof |
| **2030, after Trinity** | Full-time. The marketplace and services keep earning | Move the head office to the US if that's where the investors and engineers are. Start designing Assay's own humanoid |
| **2030s** | | Own humanoid, own factory, then robots building robots |

### Points to plan for now

- **Company structure.** Form an Irish company first (needed for Enterprise Ireland and Irish grants). A move to the
  US usually happens when raising a US round (a US parent company above the Irish one). Get advice before raising;
  don't set it up early.
- **Your own skills.** You want to build and train the robots yourself, and you study computer science at Trinity.
  Choose robotics, machine learning and computer vision modules where you can, and put the humanoid track into
  course projects and the final-year project. Every summer should include building something.
- **A small budget of your own money: a few hundred euro a year.** Suggested use in 2027, in order:
  1. **The domain**, once the name check (STA-37) is done: about €10 to €15 a year.
  2. **Robot visits in the Dublin area**: up to about €50 each, as already planned.
  3. **A low-cost robot arm** in summer 2027 for the humanoid track: open-source kits cost a few hundred euro or less.
  4. **If anything is left:** the AI task reader with a hard monthly cap (STA-46), once the demand log shows people
     using the task finder.

  Anything bigger (a trademark, insurance, legal advice) waits for revenue or a grant.
- **Keep grant pitches on the near-term business.** January's pitch (STA-35) and the grant applications
  (LaunchBox, Student Entrepreneur Awards) are about robot monitoring in Irish factories (the marketplace before
  7 December). The humanoid goal is for investors, including the YC application.
- **Team.** You've chosen to hire, not to take a co-founder. For a humanoid company, investors look hard at the
  technical team, so the first senior robotics hire matters a lot: a meaningful, vested share and a real say in the
  technology.
- **Keep it one company.** Call the humanoid work Assay's research from the start, not a side project, so the
  marketplace's customers, data and revenue all count towards it.

## The idea that ties it together

**Assay looks after a robot for its whole working life:** find it, check it, sell it, install it, service it, buy it
back and sell it again. Then, knowing better than anyone what breaks and what factories need, it builds its own.

Each stage pays for the next and builds what the next one needs:

| Stage | What Assay sells | What it builds for later |
|---|---|---|
| 1. Used-robot marketplace | Used robots, for commission | Sellers, buyers, real sale prices, Health Check know-how |
| 2. Services around the sale | Moving, recommissioning, checks, finance, buyback | Technicians, an installed base, service income |
| 3. New robots | New robots alongside used ones and trade-ins | A brand partnership, margin on hardware, a steady flow of trade-ins for stage 1 |
| 4. Installing | Ready-made robot cells for small factories, bought or paid monthly | Engineering, CE-marking experience, recurring income |
| 5. Manufacturing | Assay's own tools, cells, then robots and other tech | The company you're aiming for |

This is the same path a16z's chart points to: the used marketplace sits in the AI-proof corner, and every later
stage adds real-world work (installing, servicing) that AI can't do from a web page. New robots on their own are a
commodity; new robots bundled with install, service, finance and a buyback price are not.

## Stage 1: used-robot marketplace (now to 2027)

What's in the plan today. Ireland only, robots listed at the seller's price, the Health Check, 10% commission.

**Gate to stage 2:** regular sales (about 2 a month), buyers asking "can you also move it and set it up?", and the
January Go decision (STA-15).

## Stage 2: services around the sale (2027 to 2028)

The cheapest way to start doing physical work, using what buyers already ask for:

- **De-installation, transport and recommissioning** of robots sold on Assay, first with subcontractors, then a
  technician of your own.
- **The Health Check as a paid service** for factories and lenders (this is where the parked valuation work returns).
- **Finance:** introduce buyers to equipment lenders for a fee (the parked broker idea, STA-5).
- **A buyback price:** "we'll buy it back in three years for at least €X". Real sale prices make this safe to
  offer, and it pulls the robot back into the marketplace later.

**Gate to stage 3:** a technician's worth of work, and buyers asking for new robots as well as used.

## Stage 3: new robots (2028 to 2029)

Become an **authorised reseller or distributor** for a robot brand in Ireland.

- The big brands (ABB, FANUC, KUKA, Universal Robots) already have Irish distributors, several of them on your
  contacts list. Universal Robots runs a [distributor and certified-integrator network](https://universal-robots.com/partner-program)
  and refers buyers to an approved distributor in their region, so a newcomer needs a gap they don't cover.
- More realistic first: a fast-growing cobot brand **without** strong Irish coverage, or a reseller arrangement
  under an existing distributor.
- Selling new robots with trade-ins feeds stage 1: every new sale can bring an old robot onto Assay.

**The catch:** distributors and integrators are Assay's first sellers. If Assay competes with them too early, they
stop listing. Start with buyers they don't serve (small firms buying their first robot), and keep listing their
used robots.

**Gate to stage 4:** enough new-robot customers asking for installation that subcontracting it costs more than
hiring.

## Stage 4: installing (2028 to 2030)

Don't become a custom engineering firm. Sell **standard cells**, the same design each time: machine tending,
palletising, pick and place. Fixed price, quick to install, aimed at small factories.

- **Pay monthly (robots as a service):** [Formic](https://www.manufacturing.net/automation/news/22977055/formic-raises-50-million-to-scale-physical-ai-across-us-manufacturing)
  in the US charges one monthly fee covering robot, software, maintenance and finance, runs in 100+ factories and
  raised $50m in October 2026. This brings the financing idea back: Assay owns the robots, and its sale-price data
  says what they'll be worth when they come back.
- **Rules:** whoever assembles a robot into a cell and puts it into service takes on the manufacturer's duties under
  the EU Machinery Regulation, which applies from [20 January 2027](https://www.pilz.com/en-PL/support/law-standards-norms/manufacturer-machine-operators/machinery-regulation):
  risk assessment, technical file, CE marking. Substantially modifying a machine has the same effect
  ([Nemko](https://digital.nemko.com/regulations/eu-machinery-regulation)). This needs a qualified engineer and
  product liability insurance before the first install.

**Gate to stage 5:** dozens of installed cells, a service team, and repeated designs you keep buying parts for.

## Stage 5: manufacturing (2030 onwards)

Build first what you already buy and know best, then move up:

1. **The parts around the robot:** grippers and other end-of-arm tools, cell frames and guarding, vision kits. A
   precedent: three end-of-arm tool makers merged into [OnRobot](https://www.mmh.com/article/three_end_of_arm_robotic_companies_become_onrobot/news).
2. **Your own cell products**, designed in-house and sold through other integrators too.
3. **Your own robot arm**, possibly starting from a partner's design under your brand. A precedent:
   [Gomtec](https://spectrum.ieee.org/automaton/robotics/industrial-robots/who-is-gomtec-the-collaborative-robotics-company-acquired-by-abb)
   went from consulting engineers to robot maker and was bought by ABB.
4. **Other technology** that the installed base and data point to: humanoids, mobile robots, software.

**What Assay will know that a new robot maker doesn't:** which robots fail and how (every Health Check), what they're
worth at three and five years (every sale), and what small factories actually automate (every task-finder search and
install). Start collecting all of this now.

**Money:** stages 1 and 2 can run on revenue and grants. Stage 3 needs stock (tens of thousands of euro). Stage 4
needs working capital or a lender for the monthly-payment robots. Stage 5 needs venture funding in the millions,
plus Enterprise Ireland and EU (EIC) support.

## What to do now because of this plan

- **Collect the data from the first listing:** Health Check findings, alarms, hours and the agreed sale price, in
  the sheet. That's the future product research.
- **On calls, never promise "we'll never install or sell new".** Say what's true today: Assay lists used robots.
- **Keep the brand broad.** "Assay" (tested and proven) works for every stage, including a manufacturer.
- **Use this as the vision in the pitch (STA-35),** with January's marketplace numbers as the proof. Investors and
  judges look for a large end goal and a small, working start.
- **Learn the basics while studying:** Universal Robots Academy's free online modules are a start.

## The honest risks

- Each stage is a different business. Most companies that try to do everything do none well. The gates are there to
  stop moving on before a stage works.
- Competing with your suppliers (stage 3 and 4) can cost the marketplace its listings.
- Manufacturing robots means competing with Universal Robots, FANUC and low-cost Chinese makers. Start where the
  big makers don't bother: tools, cells and service for small factories.
- Rules and liability grow at every stage: payments (stage 2), product safety and CE marking (stages 4 and 5).

## Decisions so far (6 December 2026)

| Question | Answer | What it means for the plan |
|---|---|---|
| Technical co-founder? | **No: stay sole founder and hire engineers** | The first hire is a technician (stage 2). The automation engineer for stage 4 is a senior hire who will want share options, so set aside a share-option pool when the company is formed. Hardware investors usually look for technical depth in the team, so add an advisory board early (for example a Trinity robotics academic) |
| Funding? | **Bootstrap, then raise** | Stages 1 to 3 run on revenue and grants. Raise venture money for installing and manufacturing. Keep stage 3 light on stock: demo units on loan or consignment from the maker, and orders taken before buying |
| Which new robots first? | **Humanoids and mobile robots** | See "Humanoids and mobile robots" below |
| What to manufacture? | **Humanoids, and monitoring and testing tech** | Testing tech first (cheaper, fits the name, built on Assay's data), humanoids much later. See below |
| Time available | **Part-time during term, 4 months full-time each summer, at Trinity until 2030** | Summers are the sprints. The humanoid work is learning and small projects until 2029 |
| Where, long term? | **Somewhere bigger, probably the US** | Irish company now; a US parent when raising a US round |
| One company or build to sell? | **One company, long term** | The marketplace stays part of Assay and feeds the humanoid work |
| The end goal | **General-purpose humanoids, a main factory, robots building robots. You want to build and train the robots** | See "The goal" at the top |
| Shares for key staff? | **Yes, vested** | Set up a share-option pool when the company is formed |
| Geography for the marketplace | **Open up soon** | UK and EU robots after the January test. See STA-56 |

## Humanoids and mobile robots: the thread through the whole plan

**The window is opening now, and others have noticed.** In June 2026 AgiBot, a leading Chinese humanoid maker,
[named ten partners across the UK and Ireland](https://www.thestar.com.my/business/business-news/2026/07/09/agibot-expands-to-include-10-uk-ireland-partners).
[Rasbot](https://www.techcentral.ie/humanoid-robotics-has-arrived-in-ireland-meet-rasbot/) (EVAD Technology Group)
already rents AgiBot humanoids to Irish businesses, and Centridex in Ireland
[signed to assemble and distribute Axonex robots](https://technode.global/2026/10/08/mint-axonex-centridex-robotics-oem-europe/).
So "first humanoid seller in Ireland" is already taken. The open positions are different:

1. **The independent tester.** Everyone selling humanoids is tied to one maker. Nobody checks them independently.
   The humanoid safety standard, [ISO 25785-1](https://www.iso.org/standard/91469.html), is still a draft (expected
   around 2027), and factories putting humanoids to work will need someone to check them, on top of the EU
   Machinery Regulation. **"Assay" means exactly that: testing.** The Health Check extends naturally from arms to
   mobile robots and humanoids.
2. **The used-humanoid market.** The original question behind the broker idea was "what is a three-year-old humanoid
   worth?" Nobody knows yet. The first humanoids rented out in 2026 will come back in 2028 to 2030. Assay can be
   the place they're checked, valued and resold.
3. **Mobile robots for revenue, humanoids for position.** Mobile robots (AMRs moving goods in warehouses, hospitals and
   factories) are bought in volume today. Humanoids are mostly pilots and demos. Sell and service mobile robots for
   income, and do humanoid testing and resale to be known as the expert.

**Getting to manufacture humanoids is the hardest step in this plan.** European humanoid makers are raising very
large rounds: [Humanoid (London) raised $152m at a $1.35bn valuation](https://thenextweb.com/news/humanoid-152m-series-a-robotics-unicorn-bosch)
and [Neura (Germany) is valued around $7bn](https://www.eweek.com/news/neura-robotics-funding-humanoid-robots-emea-germany/).
Competing head-on needs hundreds of millions. The realistic route is to make **a part of the humanoid that Assay
knows best**: the health monitoring, test rigs and diagnostics every humanoid maker and fleet owner will need. From
there, a specialised humanoid for one job, or partnership with a maker, becomes possible.

**A revised path with these decisions:**

| Stage | With humanoids and testing tech |
|---|---|
| 1. Used marketplace | Arms and cobots now. Add used mobile robots as soon as any appear |
| 2. Services | Health Checks for mobile robots and humanoids, for buyers, lenders and insurers |
| 3. New robots | Resell or rent mobile robots and humanoids from a maker without Irish coverage, using demo units on loan |
| 4. Installing | Mobile-robot and humanoid deployments in factories and warehouses, monthly payment |
| 5. Manufacturing | First: a robot health monitor and test equipment. Later: humanoid parts or a task-specific humanoid |

## Ideas to consider, stage by stage

These are options, not decisions. The best ones each make the next stage easier.

### Stage 1 and 2: more from used robots

- **Assay Certified Pre-Owned.** Buy a few good robots outright, refurbish them and sell them with a 6 to 12 month
  warranty, as car dealers do. Higher margin than commission, and the first step to holding stock.
- **Asset recovery.** When a factory closes a line, or a receiver or liquidator sells a company, Assay handles the
  whole job: de-install, value, sell. Insolvency practitioners and receivers are a steady source of robots.
- **Spare parts.** Teach pendants, controllers, cables and gearboxes for older robots are hard to find. Robots too
  worn to sell can be taken apart for parts.
- **Rent before you buy.** A used robot rented for 1 to 3 months lets a factory try automation cheaply. It's a small
  first step towards pay-monthly robots.
- **Training.** Short courses for factory staff on running a cobot, with a partner. A source of income and of buyers.
- **The Health Check as an app.** It guides the seller through filming and photos, and AI flags anything odd for a
  person to review. It makes checks cheaper and builds the failure data for stage 5.

### Stage 3: which new robots

- **A challenger brand without an Irish distributor.** Lower-cost cobot makers (several Chinese brands are growing
  fast in Europe) often have no Irish presence. Assay's Health Check data can show whether they hold up.
- **New categories first.** Mobile robots and humanoids have no settled distributors in Ireland yet. Being first
  matters more there than with arms, where the big four are already covered.
- **New with a buyback price.** "Buy new from Assay, and we guarantee to buy it back at €X in three years." Only
  Assay has the resale data to price that safely.

### Stage 4: installing

- **A catalogue of standard cells** ("Assay Cells"): CNC machine tending, palletising, case packing. One design each,
  fixed price, installed in about two weeks. Mobile carts that move between machines suit small factories.
- **Pick one or two industries.** In Ireland, food and drink, plastics, and medtech and pharma are the obvious
  ones. Medtech and pharma pay more but need validated processes.
- **Remote monitoring on every robot installed:** uptime, alarms and wear. It enables a service contract and is the
  best possible data for stage 5.
- **Buy a small integrator instead of building one.** Many small Irish integrators are owner-run. Buying one whose
  owner is retiring brings engineers, customers and experience in one step.

### Stage 5: manufacturing

- **Start with what fits the name.** "Assay" means testing. A robot health monitor (a sensor and software that
  predicts failures) is a natural first product: small, sellable worldwide, and built on Assay's own data.
- **Own-brand arm via a partner first.** Have an established maker build an arm to Assay's specification and brand
  before designing one from scratch.
- **Partner with Trinity's engineering school** for research, students and grants (Innovation Vouchers, Enterprise
  Ireland).

### Across all stages

- **Geography:** the used marketplace may need the UK or the EU sooner than the later stages. Robots travel; installers
  don't.
- **Brand:** one name ("Assay") for everything, or Assay for the marketplace and service with a separate product brand
  for what you make.
- **Team:** each stage needs a skill you don't have yet: a technician (2), a sales engineer (3), a qualified
  automation engineer (4), a product and hardware team (5).
