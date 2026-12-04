# Price data

The used-robot price data has moved to the private repo **reynolm7-dev/robot-valuation-data**, because it is
extracted from other people's databases (Harmonic Range, RobotPricer, resale.info) and the EU database right
protects substantial extracts.

To work with it, clone it next to this repo (`../robot-valuation-data`) or set `ASSAY_DATA` to its path. The tools
here read it from there: `tools/merge_comps.py`, `tools/comps_site.py`, `tools/fit_rates.py`. Refresh steps are in
that repo's README.

The site's own copy, `site/assets/comps.js`, holds the 776 prices the valuation desk uses and is published with the site.
