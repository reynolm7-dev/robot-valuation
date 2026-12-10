// Halberd's demo factory as a live 3D line: the same three robot cells as the app's demo data
// (monitor/demo-site.mjs), in line order. Built with the Factory skill (github.com/AirsupHQ/factory-skill, MIT).
// Cycle times are the demo robots' median cycles this week. Each cell's short stops are set so it produces
// about the same share of its shift as in the demo data (89%, 93.5%, 91%). The target is an assumption.

// Halberd colours (site/brand/assay.css): black ground, steel structure, one brass accent, flagged orange-red for
// trouble. The skill's own palette is warm cream with many accents, so every colour it paints is mapped onto the brand:
// strong yellows become brass, everything else keeps its hue at 60% strength, pulled toward steel.
// Only looks change; the simulation numbers are untouched.
if (FactorySkill.Kit && typeof document !== 'undefined') (() => {
  const K = FactorySkill.Kit, BRASS = [249, 168, 0], STEEL = [139, 152, 165], KEEP = 0.45
  const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
  function hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn
    if (!d) return [0, 0, l]
    const s = d / (1 - Math.abs(2 * l - 1))
    const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
    return [h * 60, s, l]
  }
  // rgb 0..255 in, rgb 0..255 out
  function brandRGB(r, g, b, lift) {
    const [h, s, l] = hsl(r, g, b)
    if (s > 0.6 && l > 0.3 && l < 0.8 && h >= 28 && h <= 62) return BRASS   // safety yellow, accents: the one brass
    // everything else keeps its own hue at reduced strength (KEEP), pulled slightly toward steel, so the scene reads as
    // colour but quieter than the brass; creams stay off pure white so they don't clip
    const L = Math.min(l, 0.86) * 255, scale = Math.min(1, 0.86 / Math.max(l, 0.01))
    const grey = mix([L, L, L], STEEL.map(v => v * (L / 150)), 0.08)
    // then dim it to the app's dark ground: light parts (machines, walls) keep more of their lightness than the rest
    const dim = lift ? 0.74 : l > 0.8 ? 0.6 : 0.44
    return mix(grey, [r * scale, g * scale, b * scale], KEEP).map(v => v * dim)
  }
  // Each colour is branded once: palette colours already branded pass through the material wrappers unchanged.
  const branded = new Set()
  const brand = (c, lift) => { if (branded.has(c)) return c; const m = /^#?([0-9a-f]{6})$/i.exec(String(c)); if (!m) return c; const n = parseInt(m[1], 16); const o = hex(...brandRGB(n >> 16, (n >> 8) & 255, n & 255, lift)); branded.add(o); return o }
  K.brand = brand
  // Machine bodies (the kit's cream, white and bone) are lifted so they stand out from the dark hall.
  for (const k of Object.keys(K.C)) K.C[k] = brand(K.C[k], ['cream', 'white', 'bone', 'paper'].includes(k))
  K.ACCENTS = ['#f9a800']
  const wrap = f => (c, ...a) => { const m = f(brand(c), ...a); m.userData.branded = true; return m }
  K.paint = wrap(K.paint); K.metal = wrap(K.metal); K.emit = wrap(K.emit)
  const tex = K.noiseTex; K.noiseTex = (c, ...a) => tex(brand(c), ...a)              // grass, concrete
  const scr = K.screenMat; if (scr) K.screenMat = (kind) => scr(kind, '#f9a800')     // screens glow brass

  // Materials the world builds itself (walls, racks, floor, grass, table): recolour once each, then keep watching for
  // machines added in the inspector.
  const done = new WeakSet(), toS = v => Math.pow(Math.max(0, v), 1 / 2.2), toL = v => Math.pow(v, 2.2)
  function recolour(f) {
    const w = f.world, scene = w && w.scene
    if (!scene) return
    const bg = '#000000'
    if (!done.has(scene)) {
      done.add(scene)
      scene.background && scene.background.set(bg); scene.fog && scene.fog.color.set(bg)
      const look = w.look
      if (look && look.grade) { const u = look.grade.uniforms; u.warm && u.warm.value.set(1, 1, 1.02); u.sat && (u.sat.value = 1.0); u.vig && (u.vig.value = 0.55) }
      // night shift light: a cooler, lower sun and less sky, so the hall sits in the dark like the app around it
      if (look && look.sun) { look.sun.color.set('#eef2f8'); look.sun.intensity = 3.4 }
      if (look && look.hemi) { look.hemi.intensity = 0.38; look.hemi.groundColor.set('#141414') }
      if (look && look.scene) look.scene.environmentIntensity = 0.3
    }
    scene.traverse(o => {
      if (!o.isMesh) return
      const geo = o.geometry
      if (geo && geo.attributes.color && !done.has(geo) && !(o.material && o.material === w.tokMat)) {
        done.add(geo)
        const a = geo.attributes.color, s = a.normalized ? 255 : 1
        for (let i = 0; i < a.count; i++) {
          const c = brandRGB(255 * toS(a.getX(i) / s), 255 * toS(a.getY(i) / s), 255 * toS(a.getZ(i) / s))
          a.setXYZ(i, toL(c[0] / 255) * s, toL(c[1] / 255) * s, toL(c[2] / 255) * s)
        }
        a.needsUpdate = true
      }
      for (const m of [].concat(o.material || [])) {
        if (done.has(m) || m.userData.branded) continue
        done.add(m)
        const big = geo && geo.parameters && geo.parameters.width >= 1000
        if (big) { m.color.set('#060606'); continue }               // the table under the diorama
        if (m.map && !m.color) continue
        if (m.map && m.map.isCanvasTexture) continue                   // labels and plates
        if (m.map) continue
        if (m.color && !m.vertexColors && m.toneMapped !== false) {
          const c = m.color.clone().convertLinearToSRGB(), out = brandRGB(c.r * 255, c.g * 255, c.b * 255)
          m.color.setRGB(out[0] / 255, out[1] / 255, out[2] / 255, 'srgb')
        }
      }
    })
  }
  const css = document.createElement('style')
  css.textContent = `
:root{--fs-paper:#000;--fs-ink:#f0f0ee;--fs-mute:#9a9da1;--fs-line:#2a2c2f;--fs-glass:rgba(18,19,20,.94);--fs-busy:#f9a800;--fs-block:#8b98a5;--fs-starve:#2a2c2f;--fs-down:#ff6b3d;--fs-hot:#ff6b3d;
--fs-sans:Barlow,ui-sans-serif,system-ui,sans-serif;--fs-mono:'IBM Plex Mono',ui-monospace,monospace}
.fs-frame{border-color:#2a2c2f}
.fs-card,.fs-prompt,.fs-clock{border-radius:0;border:1px solid #2a2c2f;box-shadow:inset 0 1px 0 rgba(255,255,255,.05);backdrop-filter:none;-webkit-backdrop-filter:none}
.fs-prompt .chev{color:#f9a800}.fs-prompt .send{border-radius:0;background:#f9a800;color:#000}
.fs-target,.fs-st .bar,.fs-formula{background:#08090a;border-radius:0}.fs-target i,.fs-st .bar{border-radius:0}
.fs-st{border-radius:0}.fs-st:hover{background:rgba(240,240,238,.05)}.fs-st.sel{background:rgba(249,168,0,.10)}
.fs-st.hot .n{color:#ff6b3d}
.fs-step button,.fs-btn{border-radius:0;border-color:#2a2c2f;background:#121314;color:#f0f0ee}
.fs-step button:hover,.fs-btn:hover{background:#1c1d1f;border-color:#f9a800}
.fs-speed .fs-btn.on{background:#f9a800;color:#000;border-color:#f9a800}
.fs-tip{background:#f9a800;color:#000;border-radius:0}
input[type='range'].fs-range{background:#2a2c2f}
input[type='range'].fs-range::-webkit-slider-thumb{background:#f9a800;border-color:#000}
input[type='range'].fs-range::-moz-range-thumb{background:#f9a800;border-color:#000}`
  ;(document.head || document.documentElement).appendChild(css)
  let tries = 0
  const tick = () => { const f = window.factory; if (f) recolour(f); if (++tries < 600) setTimeout(tick, tries < 40 ? 250 : 2000) }
  tick()
})()

// A machine tended by a cobot: the machine, the arm on a pedestal beside its door, an infeed and an outfeed.
if (FactorySkill.Kit) FactorySkill.Kit.def('tended', (o) => {
  const K = FactorySkill.Kit, V = K.V, kind = o.variant || 'lathe'
  const w = 4.4, d = 3.0
  const { g, M, body, acc } = K.sideBase(o, w, d)
  // floor tape around the cobot's reach
  K.box(g, w, 0.01, d, K.paint('#e9b52f', 0.8), 0, 0, 0)
  K.box(g, w - 0.12, 0.012, d - 0.12, K.paint('#b9b3a6', 0.9), 0, 0, 0)
  const mx = -1.0
  let spin = null, door = null
  if (kind === 'lathe') {
    K.box(g, 2.3, 0.3, 1.8, M.dark, mx, 0.01, 0.2, { r: 0.04 })
    K.box(g, 2.3, 1.4, 1.7, body, mx, 0.31, 0.25, { r: 0.08 })
    K.box(g, 2.32, 0.18, 1.72, acc, mx, 1.71, 0.25, { r: 0.04 })
    K.box(g, 1.3, 0.7, 0.04, K.glass('#cfe3ea', 0.35), mx, 0.75, -0.62, { r: 0.01 }).castShadow = false
    K.box(g, 0.5, 0.9, 0.9, M.dark, mx - 0.75, 0.31, 0.3, { r: 0.03 })            // headstock
    spin = K.live(K.group(g, mx - 0.25, 1.05, 0.1))
    K.cyl(spin, 0.22, 0.2, M.chrome, 0, 0, 0, { axis: 'x', seg: 18 })
    door = K.live(K.group(g, mx, 0.7, -0.66))
    K.box(door, 0.7, 0.8, 0.04, K.paint('#d5d0c4', 0.5), 0, 0, 0, { r: 0.01 })
    K.panel(g, mx + 1.35, 0, -0.5, -0.6, 'graph')
  } else if (kind === 'mill') {
    K.box(g, 2.2, 0.3, 2.0, M.dark, mx, 0.01, 0.2, { r: 0.04 })
    K.box(g, 2.2, 2.1, 1.9, body, mx, 0.31, 0.25, { r: 0.08 })
    K.box(g, 2.22, 0.22, 1.92, acc, mx, 2.41, 0.25, { r: 0.05 })
    K.box(g, 1.2, 0.9, 0.04, K.glass('#cfe3ea', 0.35), mx, 0.95, -0.72, { r: 0.01 }).castShadow = false
    K.box(g, 1.25, 0.04, 1.2, K.emit('#fff2d0', 0.6), mx, 2.1, 0.2).castShadow = false
    spin = K.live(K.group(g, mx, 1.55, 0.1))
    K.box(spin, 0.3, 0.4, 0.3, M.dark, 0, 0, 0, { r: 0.04 })
    K.cyl(spin, 0.05, 0.25, M.chrome, 0, -0.25, 0, { seg: 10 })
    door = K.live(K.group(g, mx, 1.0, -0.76))
    K.box(door, 0.6, 0.95, 0.04, K.paint('#d5d0c4', 0.5), 0, 0, 0, { r: 0.01 })
    K.panel(g, mx + 1.3, 0, -0.5, -0.6, 'bars')
    K.box(g, 0.5, 0.9, 0.5, M.dark, mx - 1.3, 0.01, 0.6, { r: 0.03 })              // chip bin
  } else {
    // deburr: a bench with a brush spindle, and a tote for finished parts
    K.box(g, 2.0, 0.06, 1.1, K.paint('#d9cfb8', 0.8), mx, 0.86, 0.0, { r: 0.01 })
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(g, 0.06, 0.86, 0.06, M.dark, mx + sx * 0.9, 0, sz * 0.48)
    K.box(g, 0.5, 0.6, 0.5, body, mx - 0.4, 0.92, 0.1, { r: 0.05 })
    K.box(g, 0.52, 0.12, 0.52, acc, mx - 0.4, 1.52, 0.1, { r: 0.03 })
    spin = K.live(K.group(g, mx - 0.4, 0.98, -0.25))
    K.cyl(spin, 0.14, 0.05, K.paint('#5b6168', 0.9), 0, 0, 0, { axis: 'z', seg: 18 })
    K.crates(g, mx + 0.5, 0.92, -0.05)
    K.panel(g, mx + 1.2, 0, -0.6, -0.6, 'list')
  }
  // infeed and outfeed stands beside the arm
  K.box(g, 0.7, 0.8, 0.6, M.dark, 1.55, 0.01, 0.75, { r: 0.03 })
  K.box(g, 0.72, 0.05, 0.62, M.steel, 1.55, 0.81, 0.75)
  K.box(g, 0.7, 0.8, 0.6, M.dark, 1.55, 0.01, -0.75, { r: 0.03 })
  K.box(g, 0.72, 0.05, 0.62, M.steel, 1.55, 0.81, -0.75)
  // the cobot on a pedestal
  K.box(g, 0.5, 0.7, 0.5, K.paint('#4a4f55', 0.6), 0.55, 0.01, 0, { r: 0.04 })
  const arm = K.arm(g, 0.55, 0.71, 0, '#dfe3e6', 1.05)
  K.live(arm.g)
  const ease = x => x * x * (3 - 2 * x)
  const mix = (a, b, x) => a.map((v, i) => v + (b[i] - v) * x)
  // poses: [yaw, shoulder, elbow, wrist roll, wrist, grip]
  const P = { infeed: [0.6, 0.55, 1.5, 0, 1.0, 0.6], machine: [-Math.PI / 2, 0.75, 1.0, 0, 0.8, 0.6], outfeed: [Math.PI - 0.6, 0.55, 1.5, 0, 1.0, 0], rest: [-0.6, 0.2, 1.9, 0, 1.2, 0] }
  const IN = V(1.55, 0.9, 0.75), INSIDE = kind === 'deburr' ? V(mx - 0.4, 1.0, -0.25) : V(mx - 0.1, kind === 'mill' ? 1.05 : 1.0, 0.1), OUT = V(1.55, 0.9, -0.75)
  const lerpV = (a, b, x) => V(a.x + (b.x - a.x) * x, a.y + (b.y - a.y) * x, a.z + (b.z - a.z) * x)
  return K.finish({
    g, kind: 'side', w, d, h: kind === 'mill' ? 2.7 : 2.0,
    entry: V(1.55, 0.9, -d / 2 - 0.1),
    // the unit: on the infeed, carried into the machine, worked, carried out to the outfeed
    work(i, p) { return p < 0.12 ? IN : p < 0.25 ? lerpV(IN, INSIDE, ease((p - 0.12) / 0.13)) : p < 0.85 ? INSIDE : lerpV(INSIDE, OUT, ease((p - 0.85) / 0.15)) },
    anim(s) {
      const busy = s.state === 'busy', p = busy ? s.p : 0
      let q = P.rest
      if (busy) {
        if (p < 0.12) q = mix(P.rest, P.infeed, ease(p / 0.12))
        else if (p < 0.25) q = mix(P.infeed, P.machine, ease((p - 0.12) / 0.13))
        else if (p < 0.32) q = mix(P.machine, P.rest, ease((p - 0.25) / 0.07))
        else if (p < 0.8) q = P.rest
        else if (p < 0.88) q = mix(P.rest, P.machine, ease((p - 0.8) / 0.08))
        else q = mix(P.machine, P.outfeed, ease((p - 0.88) / 0.12))
      }
      arm.pose(...q)
      const cutting = busy && p > 0.3 && p < 0.82
      if (spin && cutting) { if (kind === 'lathe') spin.rotation.x += s.dt * 40; else if (kind === 'mill') { spin.position.x = mx + Math.sin(s.t * 1.3) * 0.3; spin.children[1] && (spin.children[1].rotation.y += s.dt * 60) } else spin.rotation.z += s.dt * 50 }
      if (door) door.position.x = mx + (cutting ? 0 : 0.6)
    },
  }, o, [mx + 0.9, kind === 'mill' ? 2.63 : 1.9, 0.9])
})

FactorySkill.define({
  id: 'demo-factory',
  prompt: 'three cobots tending a lathe, a mill and a deburr and pack bench',
  title: 'Demo factory: three robot cells',
  product: { name: 'part', unit: 'parts', perToken: 1 },
  demand: { perDay: 600 },
  calendar: { shifts: 2, hoursPerShift: 8, startHour: 6 },
  sizing: { targetUtil: 0.85 },
  release: 'capacity',
  seed: 7,
  stations: [
    { id: 'lathe', name: 'Cell 1: lathe tending', machine: 'tended', variant: 'lathe', servers: 1, reserve: 0, ct: 61.9, cv: 0.03, buffer: 12,
      mtbf: 2 * 3600, mttr: 890, input: 'bar', stage: 'turned', accent: '#f9a800',
      note: 'UR10e loading a lathe. 61.9 s median cycle this week; short stops set to match 89% producing' },
    { id: 'mill', name: 'Cell 2: mill tending', machine: 'tended', variant: 'mill', servers: 1, reserve: 1, ct: 88.0, cv: 0.03, buffer: 8,
      mtbf: 2 * 3600, mttr: 500, stage: 'milled', accent: '#f9a800',
      note: 'UR10e loading a vertical mill. 88.0 s median cycle this week; short stops set to match 93.5% producing' },
    { id: 'pack', name: 'Cell 3: deburr and pack', machine: 'tended', variant: 'deburr', servers: 1, reserve: 0, ct: 41.1, cv: 0.04, buffer: 8,
      mtbf: 2 * 3600, mttr: 712, stage: 'packed', accent: '#f9a800',
      note: 'UR5e deburring and packing. 41.1 s median cycle this week, 4 protective stops; short stops set to match 91% producing' },
  ],
  stages: {
    bar: { shape: 'puck', color: '#8d949b' },
    turned: { shape: 'disc', color: '#c9ced2' },
    milled: { shape: 'hub', color: '#b7bcc1', scale: 0.7 },
    packed: { shape: 'hub', color: '#9aa1a8', scale: 0.7 },
  },
})
