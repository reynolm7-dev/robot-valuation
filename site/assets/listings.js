/* Robot Marketplace: listings data.
   photos: real photos of THIS robot only, never stock images or renders (brand rule). Put the files in
   photos/<listing id>/ and list them in order, the first being the card photo:
     photos: [{ src: "photos/AS-0007/arm.jpg", alt: "UR10e arm on a test stand", caption: "Full arm" }, ...]
   Required shots: the full arm, the controller with its teach pendant, and the data plate. See photos/README.md.
   tools/make-listing-photos.py prepares them from the seller's originals and prints these lines. On the first photo
   only, card: "photos/AS-0007/arm-card.jpg" is an optional copy with the background removed: the shop card shows it,
   labelled "Background removed", and the robot's page shows the full photo.
   To add a robot, copy one entry below and edit it. Set `example: false` for real listings.
   A robot can be bought only once it's assayed: price and valuation set, and healthCheck.status "passed" or "flagged".
   Until then it shows as "Coming soon" with a "Tell me when ready" button (see EX-0003 and EX-0005).
   The entries below are EXAMPLES that show the format. They are not robots for sale. */

window.EXCHANGE_CONFIG = {
  contactEmail: "reynolm7@tcd.ie",   // enquiry, buy and request buttons open an email to this address
  aiEndpoint: "",              // AI task reader is OFF (free keyword rules). To switch on (paid API): "/api/parse-task" + ANTHROPIC_API_KEY on the server
  finance: {                   // illustrative finance assumptions; the partner lender sets the real terms
    aprPercent: 9.5,
    termMonths: 36,
    depositPercent: 10
  }
};

window.EXCHANGE_LISTINGS = [
  {
    id: "EX-0001",
    catalogId: "ur5e",            // links to a model in catalog.js
    example: true,
    make: "Universal Robots",
    model: "UR5e",
    category: "Cobot",
    year: 2021,
    hours: 8200,
    country: "Dublin, Ireland",
    currency: "EUR",
    price: 12900,
    valuation: { low: 11600, mid: 12900, high: 14200, confidence: "Medium–High" },
    includes: ["Control box", "Teach pendant", "Cables"],
    photos: [{                    // a labelled model photo, not this robot (example listing only)
      src: "photos/EX-0001/ur5e-model.jpg", card: "photos/EX-0001/ur5e-card.jpg", alt: "A Universal Robots UR5e arm", caption: "UR5e (model photo)",
      kind: "model", credit: "Dzikra muhammad Imtiyaz", license: "CC BY-SA 4.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Robot_Lengan_Industri_UR5e.jpg",
    }],
    source: "End of lease",
    healthCheck: {
      status: "passed",                   // passed | flagged | pending
      date: "2026-11-28",
      items: [
        { name: "Run-test video, all 6 joints", result: "pass" },
        { name: "Controller log export reviewed", result: "pass", note: "No protective stops in last 90 days" },
        { name: "Data plate photographed", result: "pass" },
        { name: "Hours confirmed on pendant", result: "pass" }
      ]
    },
    compliance: [
      { name: "EU declaration of incorporation", status: "provided" },
      { name: "Manufacturer manuals", status: "provided" },
      { name: "Safety-configuration backup", status: "provided" },
      { name: "Software version and licences", status: "provided", note: "PolyScope 5.x" },
      { name: "Serial numbers (arm and controller)", status: "provided" }
    ],
    notes: "Used for light pick-and-place, one shift."
  },
  {
    id: "EX-0002",
    catalogId: "lrmate200id7l",            // links to a model in catalog.js
    example: true,
    make: "FANUC",
    model: "LR Mate 200iD/7L",
    category: "Industrial arm",
    year: 2018,
    hours: 31000,
    country: "Cork, Ireland",
    currency: "EUR",
    price: 13500,
    valuation: { low: 12100, mid: 13800, high: 15400, confidence: "Medium" },
    includes: ["R-30iB Mate controller", "Teach pendant", "Cables"],
    photos: [{                    // a labelled model photo, not this robot (example listing only)
      src: "photos/EX-0002/lr-mate-200id-model.jpg", card: "photos/EX-0002/lr-mate-card.jpg", alt: "A FANUC LR Mate 200iD series arm", caption: "LR Mate 200iD series (model photo)",
      kind: "model", credit: "BorbaZal", license: "CC BY-SA 4.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:LR-Mate200iD.jpg",
    }],
    source: "Integrator trade-in",
    healthCheck: {
      status: "flagged",
      date: "2026-11-25",
      items: [
        { name: "Run-test video, all 6 axes", result: "pass" },
        { name: "Alarm history reviewed", result: "flag", note: "Repeated pulse-coder battery alarm. Battery replacement recommended" },
        { name: "Data plate photographed", result: "pass" },
        { name: "Hours confirmed on pendant", result: "pass" }
      ]
    },
    compliance: [
      { name: "EU declaration of incorporation", status: "provided" },
      { name: "Manufacturer manuals", status: "provided" },
      { name: "Safety-configuration backup", status: "missing", note: "DCS settings not exported" },
      { name: "Software version and licences", status: "provided" },
      { name: "Serial numbers (arm and controller)", status: "provided" }
    ],
    notes: "Removed from a machine-tending cell during a line upgrade."
  },
  {
    id: "EX-0003",
    catalogId: "ur16e",            // links to a model in catalog.js
    example: true,
    make: "Universal Robots",
    model: "UR16e",
    category: "Cobot",
    year: 2020,
    hours: 14500,
    country: "Galway, Ireland",
    currency: "EUR",
    price: 22500,
    valuation: { low: 20500, mid: 22900, high: 25300, confidence: "Low" },
    includes: ["Control box", "Teach pendant", "Cables", "Mounting pedestal"],
    photos: [{                    // a labelled model photo, not this robot (example listing only)
      src: "photos/EX-0003/ur16e.jpg", card: "photos/EX-0003/ur16e-card.jpg",
      alt: "A Universal Robots UR16e arm on a work table, with its control box and teach pendant", caption: "UR16e (model photo)",
      kind: "model", credit: "Auledas", license: "CC BY-SA 4.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:UR16e_robot_arm.png",
      changes: "cropped and colour-corrected, and background removed for the shop card, by Assay",
    }],
    source: "Repossessed",
    healthCheck: { status: "pending", date: null, items: [] },
    compliance: [
      { name: "EU declaration of incorporation", status: "provided" },
      { name: "Manufacturer manuals", status: "requested" },
      { name: "Safety-configuration backup", status: "requested" },
      { name: "Software version and licences", status: "requested" },
      { name: "Serial numbers (arm and controller)", status: "provided" }
    ],
    notes: "Health Check booked. Listing will update when it's complete."
  },
  {
    id: "EX-0004",
    catalogId: "irb1200",            // links to a model in catalog.js
    example: true,
    make: "ABB",
    model: "IRB 1200-7/0.7",
    category: "Industrial arm",
    year: 2017,
    hours: 22000,
    country: "Limerick, Ireland",
    currency: "EUR",
    price: 15900,
    valuation: { low: 13800, mid: 15600, high: 17500, confidence: "Medium" },
    includes: ["IRC5 Compact controller", "FlexPendant", "Cables"],
    photos: [],                   // none yet: the card shows the "photos" panel
    source: "Factory surplus",
    healthCheck: {
      status: "passed",
      date: "2026-11-20",
      items: [
        { name: "Run-test video, all 6 axes", result: "pass" },
        { name: "Event log export reviewed", result: "pass" },
        { name: "Data plate photographed", result: "pass" },
        { name: "Hours confirmed (SIS counter)", result: "pass" }
      ]
    },
    compliance: [
      { name: "EU declaration of incorporation", status: "provided" },
      { name: "Manufacturer manuals", status: "provided" },
      { name: "Safety-configuration backup", status: "provided" },
      { name: "Software version and licences", status: "provided", note: "RobotWare 6" },
      { name: "Serial numbers (arm and controller)", status: "provided" }
    ],
    notes: "Light assembly duty. Original packaging not available."
  },
  {
    id: "EX-0005",
    catalogId: "kr210r2700",            // links to a model in catalog.js
    example: true,
    make: "KUKA",
    model: "KR 210 R2700",
    category: "Industrial arm",
    year: 2017,
    hours: null,                  // not confirmed until the Health Check
    country: "Kildare, Ireland",
    currency: "EUR",
    price: null,                  // COMING SOON: no price or valuation yet, so the card shows "Price after valuation" and no Buy
    valuation: null,
    includes: ["KR C4 controller", "smartPAD", "Cables"],
    photos: [],
    source: "Repossessed",
    healthCheck: { status: "pending", date: null, items: [] },
    compliance: [
      { name: "EU declaration of incorporation", status: "requested" },
      { name: "Manufacturer manuals", status: "requested" },
      { name: "Safety-configuration backup", status: "requested" },
      { name: "Software version and licences", status: "requested" },
      { name: "Serial numbers (arm and controller)", status: "provided" }
    ],
    notes: "Health Check booked. Price and valuation follow."
  }
];
