/* Robot Marketplace: model catalogue used by the task finder.

   specSource tells buyers how far to trust the payload and reach:
     "datasheet"  – checked against the manufacturer's published figures (Dec 2026)
     "model-name" – payload and reach encoded in the model designation (e.g. ABB IRB 2600-20/1.65 = 20 kg, 1.65 m)
     "to-confirm" – believed correct but not yet checked; confirm on the datasheet before buying

   payloadKg is the figure used for matching. For older Universal Robots units it is the rating they were sold
   with (conservative); see the note for the current rating.

   usedPrice is only filled where we have actual sale data (data/*.csv); otherwise the page says "price on request". */

window.ROBOT_TASKS = {
  pick:   { label: "Pick and place",     minReach: 700,  toolKg: 1.0, tool: "Vacuum or two-finger gripper" },
  bin:    { label: "Bin picking",        minReach: 850,  toolKg: 1.5, tool: "Two-finger or vacuum gripper, plus a 3D camera" },
  tend:   { label: "Machine tending",    minReach: 900,  toolKg: 1.5, tool: "Two-finger gripper (often a double gripper) and a machine-tending kit" },
  pack:   { label: "Packing / case packing", minReach: 900, toolKg: 1.5, tool: "Vacuum gripper" },
  pallet: { label: "Palletizing",        minReach: 1700, toolKg: 4.0, tool: "Multi-zone vacuum palletizing gripper" },
  weld:   { label: "Welding",            minReach: 1200, toolKg: 2.0, tool: "Welding package: power source, wire feeder and torch" },
  screw:  { label: "Screwdriving / assembly", minReach: 500, toolKg: 2.5, tool: "Torque-controlled screwdriving tool" },
  inspect:{ label: "Inspection",         minReach: 500,  toolKg: 0.5, tool: "Wrist-mounted camera or sensor" },
  heavy:  { label: "Heavy handling",     minReach: 2000, toolKg: 15,  tool: "Heavy-duty gripper or custom end effector" }
};

window.ROBOT_CATALOG = [
  // ---- Collaborative robots (cobots) ----
  { id: "ur3e",  make: "Universal Robots", model: "UR3e", cobot: true, payloadKg: 3, reachMm: 500,
    tasks: ["pick", "screw", "inspect"], specSource: "datasheet",
    note: "Gen 7 name: UR3e-540 (540 mm reach under UR's revised measurement).",
    usedPrice: { text: "$12,000 (2 sales, 2023 units)", source: "Harmonic Range, Dec 2025" } },
  { id: "ur5e",  make: "Universal Robots", model: "UR5e (now UR7e)", cobot: true, payloadKg: 5, reachMm: 850,
    tasks: ["pick", "bin", "tend", "pack", "screw", "inspect"], specSource: "datasheet",
    note: "Matched at 5 kg, its original rating. Universal Robots now rates this arm 7.5 kg as the UR7e. Confirm the rating for older units.",
    usedPrice: { text: "$6,500–20,000 (5 sales, 2020–21 units)", source: "Harmonic Range, Nov 2025–Feb 2026" } },
  { id: "ur10e", make: "Universal Robots", model: "UR10e (now UR12e)", cobot: true, payloadKg: 10, reachMm: 1300,
    tasks: ["pick", "bin", "tend", "pack", "weld"], specSource: "datasheet",
    note: "Matched at 10 kg, its original rating. Universal Robots now rates this arm 12.5 kg as the UR12e.",
    usedPrice: { text: "$15,000–30,000 (6 sales)", source: "Harmonic Range, Nov 2025–Feb 2026" } },
  { id: "ur16e", make: "Universal Robots", model: "UR16e", cobot: true, payloadKg: 16, reachMm: 900,
    tasks: ["tend", "pack", "pick", "screw"], specSource: "datasheet" },
  { id: "ur20",  make: "Universal Robots", model: "UR20", cobot: true, payloadKg: 20, reachMm: 1750,
    tasks: ["pallet", "pack", "tend", "weld"], specSource: "datasheet",
    note: "Up to 25 kg in extended-payload mode, under the conditions Universal Robots sets." },
  { id: "ur30",  make: "Universal Robots", model: "UR30", cobot: true, payloadKg: 30, reachMm: 1300,
    tasks: ["tend", "pack", "screw", "pallet"], specSource: "datasheet",
    note: "Up to 35 kg in extended-payload mode, under the conditions Universal Robots sets." },
  { id: "crx5",  make: "FANUC", model: "CRX-5iA", cobot: true, payloadKg: 5, reachMm: 994,
    tasks: ["pick", "inspect", "screw", "pack"], specSource: "datasheet" },
  { id: "crx10", make: "FANUC", model: "CRX-10iA", cobot: true, payloadKg: 10, reachMm: 1249,
    tasks: ["pick", "tend", "pack", "weld", "bin"], specSource: "datasheet" },
  { id: "crx10l",make: "FANUC", model: "CRX-10iA/L", cobot: true, payloadKg: 10, reachMm: 1418,
    tasks: ["weld", "tend", "pick", "pack"], specSource: "datasheet" },
  { id: "crx20l",make: "FANUC", model: "CRX-20iA/L", cobot: true, payloadKg: 20, reachMm: 1418,
    tasks: ["pallet", "tend", "pack"], specSource: "datasheet" },
  { id: "crx25", make: "FANUC", model: "CRX-25iA", cobot: true, payloadKg: 25, reachMm: 1889,
    tasks: ["pallet", "pack", "tend"], specSource: "datasheet",
    note: "30 kg mode available, with reach reduced to 1,756 mm." },

  // ---- Industrial robots (need guarding or a safety system to work near people) ----
  { id: "lrmate200id", make: "FANUC", model: "LR Mate 200iD", cobot: false, payloadKg: 7, reachMm: 717,
    tasks: ["pick", "bin", "tend", "screw", "inspect"], specSource: "datasheet", precise: true,
    usedPrice: { text: "$14,900–17,000 (4 sales, 2014–19 units)", source: "Harmonic Range, 2025–26" } },
  { id: "lrmate200id7l", make: "FANUC", model: "LR Mate 200iD/7L", cobot: false, payloadKg: 7, reachMm: 911,
    tasks: ["pick", "bin", "tend", "inspect"], specSource: "datasheet", precise: true },
  { id: "m20id25", make: "FANUC", model: "M-20iD/25", cobot: false, payloadKg: 25, reachMm: 1831,
    tasks: ["tend", "pack", "pick", "weld"], specSource: "datasheet" },
  { id: "irb1200", make: "ABB", model: "IRB 1200-7/0.7", cobot: false, payloadKg: 7, reachMm: 700,
    tasks: ["pick", "tend", "screw", "inspect", "bin"], specSource: "model-name", precise: true,
    usedPrice: { text: "$17,500 (1 sale, 2017 unit)", source: "Harmonic Range, Dec 2025" } },
  { id: "irb2600", make: "ABB", model: "IRB 2600-20/1.65", cobot: false, payloadKg: 20, reachMm: 1650,
    tasks: ["tend", "weld", "pick", "pack"], specSource: "model-name" },
  { id: "irb4600", make: "ABB", model: "IRB 4600-60/2.05", cobot: false, payloadKg: 60, reachMm: 2050,
    tasks: ["heavy", "tend", "pallet"], specSource: "model-name" },
  { id: "irb460", make: "ABB", model: "IRB 460", cobot: false, payloadKg: 110, reachMm: 2400,
    tasks: ["pallet"], specSource: "datasheet", note: "4-axis palletizing robot." },
  { id: "kr6r900", make: "KUKA", model: "KR 6 R900", cobot: false, payloadKg: 6, reachMm: 900,
    tasks: ["pick", "tend", "screw", "inspect"], specSource: "model-name", precise: true },
  { id: "kr210r2700", make: "KUKA", model: "KR 210 R2700", cobot: false, payloadKg: 210, reachMm: 2700,
    tasks: ["heavy", "pallet"], specSource: "model-name" },
  { id: "gp12", make: "Yaskawa", model: "GP12", cobot: false, payloadKg: 12, reachMm: 1440,
    tasks: ["pick", "tend", "pack"], specSource: "datasheet",
    usedPrice: { text: "$16,500 (2 sales, 2019–20 units)", source: "Harmonic Range, Dec 2025" } },
  { id: "gp25", make: "Yaskawa", model: "GP25", cobot: false, payloadKg: 25, reachMm: 1730,
    tasks: ["tend", "pack", "pallet"], specSource: "datasheet" },
  { id: "arcmate120ic10l", make: "FANUC", model: "ARC Mate 120iC/10L", cobot: false, payloadKg: 10, reachMm: 2009,
    tasks: ["weld", "tend", "pick"], specSource: "to-confirm" },
  { id: "m710ic50", make: "FANUC", model: "M-710iC/50", cobot: false, payloadKg: 50, reachMm: 2050,
    tasks: ["tend", "pallet", "heavy"], specSource: "to-confirm" },
  { id: "r2000ic210f", make: "FANUC", model: "R-2000iC/210F", cobot: false, payloadKg: 210, reachMm: 2655,
    tasks: ["heavy", "pallet"], specSource: "datasheet" },
  { id: "m410ic185", make: "FANUC", model: "M-410iC/185", cobot: false, payloadKg: 185, reachMm: 3143,
    tasks: ["pallet"], specSource: "datasheet", note: "4-axis palletizing robot." }
];

/* AI and vision add-ons. Example vendors are not endorsements: check compatibility with the robot and controller. */
window.AI_ADDONS = {
  bin: { name: "3D vision bin-picking software", maturity: "Production-ready",
         what: "Finds and picks randomly placed parts from a bin.",
         examples: ["Pickit", "Photoneo Bin Picking Studio", "Zivid (3D cameras)"] },
  inspect: { name: "Deep-learning visual inspection", maturity: "Production-ready",
         what: "Spots defects that rule-based vision struggles with.",
         examples: ["Cognex deep-learning vision", "Keyence vision systems"] },
  pallet: { name: "Palletizing pattern software", maturity: "Production-ready",
         what: "Builds pallet patterns without programming each move.",
         examples: ["Robotiq Palletizing Solution (UR)", "FANUC PalletTool"] },
  vla: { name: "Robot foundation model (vision-language-action)", maturity: "Pilot / experimental",
         what: "One AI model that handles many different objects and instructions. Promising for varied tasks, but not yet a plug-in for production cells.",
         examples: ["Physical Intelligence π0", "NVIDIA Isaac GR00T N1"] }
};

/* Manufacturer images of each model, shown on model pages only (capabilities table, task finder shortlist, and checkout
   when we source a model). Never on listings: a listing shows real photos of that robot (see photos/README.md).
   Always labelled "Manufacturer image" and credited. Before launch, confirm each manufacturer's press-image terms
   allow use by a reseller, or replace these with images that do. */
window.MODEL_IMAGES = {
  ur5e:          { src: "img/models/ur5e.jpg",        credit: "Universal Robots" },
  ur10e:         { src: "img/models/ur10e.jpg",       credit: "Universal Robots" },
  lrmate200id:   { src: "img/models/lrmate200id.jpg", credit: "FANUC" },
  lrmate200id7l: { src: "img/models/lrmate200id.jpg", credit: "FANUC", note: "LR Mate 200iD series" },
  irb1200:       { src: "img/models/irb1200.jpg",     credit: "ABB" }
};
