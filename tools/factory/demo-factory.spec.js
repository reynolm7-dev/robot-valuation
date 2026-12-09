// Halberd's demo factory as a live 3D line: the same three robot cells as the app's demo data
// (monitor/demo-site.mjs), in line order. Built with the Factory skill (github.com/AirsupHQ/factory-skill, MIT).
// Cycle times are the demo robots' median cycles this week. Each cell's short stops are set so it produces
// about the same share of its shift as in the demo data (89%, 93.5%, 91%). The target is an assumption.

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
      mtbf: 2 * 3600, mttr: 890, input: 'bar', stage: 'turned', accent: '#3e6ea6',
      note: 'UR10e loading a lathe. 61.9 s median cycle this week; short stops set to match 89% producing' },
    { id: 'mill', name: 'Cell 2: mill tending', machine: 'tended', variant: 'mill', servers: 1, reserve: 1, ct: 88.0, cv: 0.03, buffer: 8,
      mtbf: 2 * 3600, mttr: 500, stage: 'milled', accent: '#c9a24a',
      note: 'UR10e loading a vertical mill. 88.0 s median cycle this week; short stops set to match 93.5% producing' },
    { id: 'pack', name: 'Cell 3: deburr and pack', machine: 'tended', variant: 'deburr', servers: 1, reserve: 0, ct: 41.1, cv: 0.04, buffer: 8,
      mtbf: 2 * 3600, mttr: 712, stage: 'packed', accent: '#5c9a63',
      note: 'UR5e deburring and packing. 41.1 s median cycle this week, 4 protective stops; short stops set to match 91% producing' },
  ],
  stages: {
    bar: { shape: 'puck', color: '#8d949b' },
    turned: { shape: 'disc', color: '#c9ced2' },
    milled: { shape: 'hub', color: '#b7bcc1', scale: 0.7 },
    packed: { shape: 'hub', color: '#9aa1a8', scale: 0.7 },
  },
})
