# The demo factory in 3D

`site/app/factory.html` is the demo factory's line as a live 3D simulation, shown on the app's Robots page
(Live 3D) for the demo only. It is built from `demo-factory.spec.js` with the Factory skill
(github.com/AirsupHQ/factory-skill, MIT, Air Supply Technologies Inc.), which inlines three.js and its runtime.

Rebuild after changing the spec, with the skill's scripts (FACTORY = where the skill is installed):

    node $FACTORY/scripts/check.mjs tools/factory/demo-factory.spec.js
    node $FACTORY/scripts/build.mjs tools/factory/demo-factory.spec.js site/app/factory.html
    node tools/factory/finish.mjs

`finish.mjs` adds the icon link the site build needs and keeps the page out of search results.
Keep the cycle times in line with `monitor/demo-site.mjs`: the check should put the mill as the bottleneck
at roughly the parts a week the app's own line simulation shows.
