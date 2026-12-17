#!/usr/bin/env python3
"""Builds halberd-vocabulary.html: a self-contained, offline vocabulary board of factory automation terms.

Each tile teaches one term with one drawing and one question a factory manager could ask Halberd today.
Run: python3 docs/vocabulary/build.py  (writes halberd-vocabulary.html next to this file)
"""
import html
import json
import pathlib

W, H = 240, 160  # every drawing shares this viewBox, so the pointer overlay lines up with it

# ---- drawing helpers -------------------------------------------------------------------------------------------


def arm(dx=0, dy=0, s=1.0, cls='arm', fingers=True):
    """A six-axis collaborative arm on a base plate, drawn left to right."""
    j = [(55, 112), (105, 62), (160, 82), (172, 96)]
    p = f'<g class="{cls}" transform="translate({dx} {dy}) scale({s})">'
    p += '<rect class="plate" x="28" y="138" width="54" height="8"/><rect class="body" x="42" y="118" width="26" height="20" rx="3"/>'
    p += f'<line class="link l1" x1="{j[0][0]}" y1="{j[0][1]}" x2="{j[1][0]}" y2="{j[1][1]}"/>'
    p += f'<line class="link l2" x1="{j[1][0]}" y1="{j[1][1]}" x2="{j[2][0]}" y2="{j[2][1]}"/>'
    p += f'<line class="link l3" x1="{j[2][0]}" y1="{j[2][1]}" x2="{j[3][0]}" y2="{j[3][1]}"/>'
    p += '<line class="link l4" x1="172" y1="96" x2="172" y2="110"/>'
    for (x, y), r in zip(j, (9, 9, 7, 6)):
        p += f'<circle class="joint" cx="{x}" cy="{y}" r="{r}"/>'
    if fingers:
        p += '<rect class="tool" x="163" y="110" width="18" height="5"/><line class="finger" x1="166" y1="115" x2="166" y2="126"/><line class="finger" x1="178" y1="115" x2="178" y2="126"/>'
    return p + '</g>'


def chip(x, y, text, tone='ink', w=None):
    w = w or (len(text) * 5.6 + 14)
    return f'<g class="chip {tone}"><rect x="{x}" y="{y}" width="{w}" height="16"/><text x="{x + 7}" y="{y + 11.5}">{html.escape(text)}</text></g>'


def txt(x, y, text, cls='lbl', anchor='start'):
    return f'<text class="{cls}" x="{x}" y="{y}" text-anchor="{anchor}">{html.escape(text)}</text>'


def box(x, y, w=14, h=11, cls='crate'):
    return f'<rect class="{cls}" x="{x}" y="{y}" width="{w}" height="{h}"/><line class="tape" x1="{x}" y1="{y + h / 2}" x2="{x + w}" y2="{y + h / 2}"/>'


def belt(x1, x2, y):
    rollers = ''.join(f'<circle class="roller" cx="{x}" cy="{y + 4}" r="3"/>' for x in range(int(x1) + 4, int(x2), 14))
    return f'<rect class="belt" x="{x1}" y="{y}" width="{x2 - x1}" height="8" rx="4"/>{rollers}<line class="leg" x1="{x1 + 6}" y1="{y + 8}" x2="{x1 + 6}" y2="{y + 30}"/><line class="leg" x1="{x2 - 6}" y1="{y + 8}" x2="{x2 - 6}" y2="{y + 30}"/>'


def axes(x0, y0, x1, y1):
    return f'<line class="axis" x1="{x0}" y1="{y1}" x2="{x1}" y2="{y1}"/><line class="axis" x1="{x0}" y1="{y0}" x2="{x0}" y2="{y1}"/>'


def poly(points, cls='trend'):
    return f'<polyline class="{cls}" points="{" ".join(f"{x},{y}" for x, y in points)}"/>'


def screen(x, y, w, h, inner=''):
    return f'<rect class="panel" x="{x}" y="{y}" width="{w}" height="{h}" rx="3"/>{inner}'


def gauge(cx, cy, r, frac, base_frac=None):
    import math
    def pt(f, rr):
        a = math.pi * (1 - f)
        return cx + rr * math.cos(a), cy - rr * math.sin(a)
    x0, y0 = pt(0, r)
    x1, y1 = pt(1, r)
    g = f'<path class="dial" d="M{x0:.1f},{y0:.1f} A{r},{r} 0 0 1 {x1:.1f},{y1:.1f}"/>'
    for k in range(11):
        a, b = pt(k / 10, r - 4), pt(k / 10, r)
        g += f'<line class="tick" x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}"/>'
    if base_frac is not None:
        a, b = pt(base_frac, r - 9), pt(base_frac, r + 3)
        g += f'<line class="base" x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}"/>'
    nx, ny = pt(frac, r - 8)
    g += f'<line class="needle" x1="{cx}" y1="{cy}" x2="{nx:.1f}" y2="{ny:.1f}"/><circle class="hub" cx="{cx}" cy="{cy}" r="4"/>'
    return g


def ring(cx, cy, r, frac, cls='fillring'):
    import math
    a = 2 * math.pi * frac
    x, y = cx + r * math.sin(a), cy - r * math.cos(a)
    large = 1 if frac > 0.5 else 0
    return (f'<circle class="track" cx="{cx}" cy="{cy}" r="{r}"/>'
            f'<path class="{cls}" d="M{cx},{cy - r} A{r},{r} 0 {large} 1 {x:.1f},{y:.1f}"/>')


def bars(x, y, vals, w=14, gap=6, hmax=70, cls='bar'):
    out = ''
    for i, v in enumerate(vals):
        h = v * hmax
        c = cls[i] if isinstance(cls, list) else cls
        out += f'<rect class="{c}" x="{x + i * (w + gap)}" y="{y - h:.1f}" width="{w}" height="{h:.1f}"/>'
    return out


def person(x, y, cls='who'):
    return f'<g class="{cls}"><circle cx="{x}" cy="{y}" r="5"/><path d="M{x - 8},{y + 22} Q{x - 7},{y + 8} {x},{y + 8} Q{x + 7},{y + 8} {x + 8},{y + 22} Z"/></g>'


# ---- the tiles -------------------------------------------------------------------------------------------------
# Each tile: term, the question to Halberd, marker (x, y) on the feature named, and the drawing.
# Groups are laid out with a wider gap between them; there are no headings on the board.

T = []


def tile(group, term, ask, mx, my, svg, live=False):
    T.append(dict(group=group, term=term, ask=ask, mx=mx, my=my, svg=svg, live=live))


# Robot cell ------------------------------------------------------------------------------------------------------
tile('cell', 'Cobot', 'How is Line A: case packer doing this week?', 96, 74,
     arm() + person(212, 104) + '<line class="floor" x1="10" y1="146" x2="230" y2="146"/>')

tile('cell', 'Joint', 'Which joint on the palletiser is running hottest?', 105, 62,
     arm() + chip(116, 30, '61.6 °C', 'warn') + '<line class="lead" x1="112" y1="56" x2="124" y2="46"/>'
     + '<line class="floor" x1="10" y1="146" x2="230" y2="146"/>')

tile('cell', 'Axis', 'Show me the temperature of all six axes on the palletiser.', 55, 112,
     arm() + ''.join(f'<path class="rot" d="M{x - r},{y} A{r},{r} 0 1 1 {x},{y + r}"/>' for x, y, r in
                     [(55, 112, 16), (105, 62, 16), (160, 82, 13), (172, 96, 12)])
     + '<line class="floor" x1="10" y1="146" x2="230" y2="146"/>')

tile('cell', 'Gripper', 'Are the gripper checks passing on Line B?', 120, 90,
     '<rect class="body" x="96" y="20" width="48" height="26" rx="3"/><rect class="tool" x="86" y="46" width="68" height="12"/>'
     '<rect class="jaw" x="94" y="58" width="12" height="44"/><rect class="jaw" x="134" y="58" width="12" height="44"/>'
     + box(107, 80, 26, 22) + '<path class="arrowline" d="M76,80 h14 M170,80 h-14"/>'
     '<path class="arrowhead" d="M88,76 l6,4 -6,4z M152,76 l-6,4 6,4z"/><line class="floor" x1="10" y1="140" x2="230" y2="140"/>')

tile('cell', 'Vacuum level', 'Why is the vacuum at the pick lower than usual on the case packer?', 120, 62,
     gauge(120, 92, 54, 0.64, 0.80) + txt(120, 120, '0.64 bar', 'big', 'middle') + txt(120, 136, 'usual 0.80', 'lbl dim', 'middle')
     + '<path class="cup" d="M188,104 h24 l-4,12 h-16z"/><line class="hose" x1="200" y1="104" x2="200" y2="70"/>'
     '<path class="hose" d="M200,70 Q200,58 186,58 H168"/>')

tile('cell', 'Protective stop', 'Why does Cell 3 keep hitting protective stops?', 196, 82,
     arm(-14, 0) + '<rect class="post" x="186" y="40" width="6" height="104"/><rect class="post" x="222" y="40" width="6" height="104"/>'
     + ''.join(f'<line class="beam{" cut" if y in (76, 88) else ""}" x1="192" y1="{y}" x2="222" y2="{y}"/>' for y in range(52, 140, 12))
     + '<path class="hand" d="M230,80 h-26 q-6,0 -6,6 q0,6 6,6 h26z"/>' + chip(18, 14, 'Protective stop', 'warn')
     + '<line class="floor" x1="10" y1="146" x2="230" y2="146"/>')

tile('cell', 'Emergency stop', 'Were there any emergency stops on Line A this month?', 120, 64,
     '<rect class="estopbox" x="82" y="76" width="76" height="62" rx="4"/><ellipse class="estopcollar" cx="120" cy="78" rx="40" ry="10"/>'
     '<ellipse class="estopcap" cx="120" cy="66" rx="30" ry="12"/><rect class="estopcap" x="90" y="54" width="60" height="12"/>'
     '<ellipse class="estoptop" cx="120" cy="54" rx="30" ry="12"/>' + txt(120, 120, 'STOP', 'stamp', 'middle'))

tile('cell', 'Restricted zone', 'How many zone entries were there in Cell 3 this week?', 166, 92,
     '<rect class="floorplan" x="14" y="16" width="212" height="128"/>'
     '<rect class="zone" x="40" y="34" width="110" height="90"/><circle class="cellbase" cx="95" cy="79" r="10"/>'
     '<path class="reach" d="M95,79 m-40,0 a40,40 0 1 0 80,0 a40,40 0 1 0 -80,0"/>'
     + person(166, 78, 'who in') + '<path class="steps" d="M200,98 l-10,-2 M192,104 l-10,-2 M184,96 l-8,-1"/>' + chip(158, 24, 'Zone entry', 'warn'))

tile('cell', 'Robot program', 'Which program was the palletiser running when it stopped?', 158, 44,
     screen(40, 18, 160, 118,
            '<rect class="bar2" x="40" y="18" width="160" height="16" rx="3"/>' + txt(48, 30, 'Program', 'lbl')
            + ''.join(txt(52 + (8 if i in (2, 3, 4) else 0), 48 + i * 13, t, 'code' + (' hot' if i == 0 else ''))
                      for i, t in enumerate(['palletiser_B.urp', 'MoveJ Home', 'Pick layer', 'Place layer', 'Wait conveyor', 'Loop']))
            + '<rect class="caret" x="46" y="37" width="148" height="14"/>' + '<rect class="pendant-grip" x="196" y="54" width="10" height="44" rx="3"/>'))

tile('cell', 'Cycle', 'How many cycles did Line B complete yesterday?', 120, 32,
     '<path class="loop" d="M60,96 C60,40 180,40 180,96 C180,132 60,132 60,96"/>'
     '<path class="arrowhead" d="M176,82 l4,12 6,-11z"/>'
     + txt(52, 100, 'Pick', 'lbl', 'end') + txt(188, 100, 'Place', 'lbl') + txt(120, 98, '29,076', 'big', 'middle')
     + txt(120, 114, 'cycles, 7 days', 'lbl dim', 'middle')
     + '<g class="ghost">' + box(113, 47, 14, 11) + '</g><g class="mover cyc">' + box(-7, -6, 14, 11) + '</g>', live=True)

tile('cell', 'Cycle time', 'Is the case packer’s cycle time getting slower?', 162, 80,
     axes(20, 30, 224, 130) + ''.join(
         f'<rect class="{"seg hot" if i == 3 else "seg"}" x="{24 + i * 40}" y="70" width="{36 if i != 3 else 36}" height="20"/>' for i in range(5))
     + '<path class="dim" d="M144,60 h36 M144,55 v10 M180,55 v10"/>' + txt(162, 50, '12.4 s', 'lbl hot', 'middle')
     + txt(24, 112, 'one cycle after another', 'lbl dim'))

tile('cell', 'Machine tending', 'How is Cell 2: mill tending doing this week?', 186, 88,
     arm(-24, 0) + '<rect class="machine" x="160" y="40" width="70" height="100"/><rect class="door open" x="164" y="66" width="30" height="44"/>'
     '<rect class="window" x="198" y="50" width="26" height="22"/><line class="spindle" x1="211" y1="72" x2="211" y2="96"/>'
     '<rect class="vice" x="198" y="100" width="26" height="8"/><line class="floor" x1="10" y1="146" x2="230" y2="146"/>')

tile('cell', 'Palletiser', 'Show me the layer palletiser’s alarms this week.', 100, 56,
     '<rect class="pallet" x="50" y="124" width="100" height="10"/>'
     + ''.join(box(54 + c * 24, 112 - r * 14, 22, 12) for r in range(4) for c in range(4) if not (r == 3 and c > 1))
     + '<rect class="gantry" x="40" y="20" width="6" height="114"/><rect class="gantry" x="190" y="20" width="6" height="114"/><rect class="gantry" x="40" y="20" width="156" height="6"/>'
     '<rect class="tool" x="96" y="26" width="30" height="8"/><line class="hose" x1="111" y1="34" x2="111" y2="44"/>' + box(102, 44, 22, 12)
     + chip(150, 40, 'Alarm', 'bad'))

tile('cell', 'Conveyor', 'Show the infeed conveyor’s stops today.', 150, 88,
     belt(14, 226, 96) + box(34, 84, 18, 12) + box(70, 84, 18, 12) + box(118, 84, 18, 12) + box(138, 84, 18, 12)
     + '<g class="ghost">' + box(186, 84, 18, 12) + '</g>' + chip(150, 50, 'Stopped', 'bad')
     + '<path class="arrowline" d="M20,130 h200"/><path class="arrowhead" d="M218,126 l8,4 -8,4z"/>')

tile('cell', 'CNC machine', 'How many alarms did the CNC raise this week?', 162, 40,
     '<rect class="machine" x="40" y="24" width="140" height="116"/><rect class="window" x="56" y="46" width="78" height="60"/>'
     '<line class="spindle" x1="95" y1="46" x2="95" y2="78"/><rect class="vice" x="72" y="86" width="46" height="10"/>'
     + screen(144, 46, 28, 30, '<rect class="alarmled" x="150" y="52" width="16" height="6"/>' + ''.join(f'<rect class="key" x="{150 + (k % 2) * 9}" y="{62 + (k // 2) * 6}" width="6" height="4"/>' for k in range(4)))
     + '<circle class="lamp bad" cx="162" cy="32" r="6"/><line class="floor" x1="10" y1="146" x2="230" y2="146"/>')

tile('cell', 'Wear trend', 'Which robot is wearing fastest?', 178, 52,
     axes(24, 20, 224, 132) + '<line class="limit" x1="24" y1="44" x2="224" y2="44"/>'
     + poly([(28, 120), (60, 116), (92, 110), (124, 100), (156, 84), (178, 64), (200, 48)])
     + '<path class="proj" d="M200,48 L216,38"/>' + txt(220, 38, 'limit', 'lbl dim', 'end'))

tile('cell', 'Service due', 'Which robots are due a service this month?', 154, 98,
     '<rect class="panel" x="40" y="22" width="160" height="118" rx="3"/><rect class="bar2" x="40" y="22" width="160" height="18" rx="3"/>'
     + txt(120, 35, 'January', 'lbl', 'middle')
     + ''.join(f'<rect class="day{" due" if (r, c) == (3, 5) else ""}" x="{48 + c * 21}" y="{46 + r * 18}" width="18" height="15"/>' for r in range(5) for c in range(7))
     + '<path class="spanner" d="M150,96 l8,-8 m-3,-3 a5,5 0 1 0 6,6"/>')

tile('cell', 'Spare parts', 'Which spare parts should we order before next month?', 112, 52,
     '<rect class="shelf" x="20" y="60" width="200" height="6"/><rect class="shelf" x="20" y="120" width="200" height="6"/>'
     '<rect class="bin" x="34" y="30" width="44" height="30"/><rect class="bin low" x="90" y="44" width="44" height="16"/><rect class="bin" x="146" y="34" width="44" height="26"/>'
     '<circle class="part" cx="56" cy="100" r="12"/><circle class="hole" cx="56" cy="100" r="4"/><rect class="part" x="96" y="92" width="40" height="16" rx="3"/>'
     '<path class="cup" d="M162,96 h24 l-4,14 h-16z"/>' + chip(92, 72, 'Low', 'warn'))

tile('cell', 'Shift handover', 'Make me the handover sheet for tonight’s shift.', 120, 80,
     person(46, 60) + person(194, 60)
     + '<rect class="sheet" x="96" y="44" width="48" height="66" rx="2"/>' + ''.join(f'<line class="rule" x1="104" y1="{58 + i * 9}" x2="{136 - (i % 2) * 8}" y2="{58 + i * 9}"/>' for i in range(6))
     + '<path class="arrowline" d="M66,98 C90,120 150,120 174,98"/><path class="arrowhead" d="M170,96 l8,0 -3,8z"/>'
     + txt(46, 104, 'Day', 'lbl', 'middle') + txt(194, 104, 'Night', 'lbl', 'middle'))

tile('cell', 'Work order', 'Turn the vacuum finding on Line A into a work order.', 186, 52,
     '<rect class="ticket" x="36" y="30" width="168" height="96" rx="3"/><path class="perf" d="M36,52 h168"/>'
     + txt(44, 46, 'Work order', 'lbl hot') + txt(44, 68, 'Check cups, filter, hoses', 'lbl') + txt(44, 84, 'Line A: case packer', 'lbl dim')
     + chip(44, 98, 'Approved', 'good') + '<path class="spanner" d="M176,98 l10,-10 m-3,-3 a6,6 0 1 0 7,7"/>')

# Connectivity ----------------------------------------------------------------------------------------------------
tile('net', 'PLC', 'Which PLCs on my equipment list can Halberd read yet?', 44, 74,
     '<rect class="rail" x="20" y="44" width="200" height="8"/>' + ''.join(
         f'<rect class="module{" cpu" if i == 0 else ""}" x="{30 + i * 32}" y="40" width="28" height="80"/>'
         + ''.join(f'<circle class="led{" on" if (i + k) % 3 else ""}" cx="{38 + i * 32}" cy="{56 + k * 9}" r="2.4"/>' for k in range(5))
         + f'<rect class="term" x="{34 + i * 32}" y="104" width="20" height="10"/>' for i in range(6))
     + '<path class="wire" d="M44,120 v20 M76,120 v14 h40 M108,120 v26"/>')

tile('net', 'OPC UA', 'Which of my machines could Halberd read over OPC UA?', 196, 100,
     screen(20, 18, 200, 126,
            ''.join(txt(30 + d * 14, 38 + i * 16, ('▾ ' if d < 3 else '') + t, 'code' + (' hot' if i == 4 else ''))
                    for i, (d, t) in enumerate([(0, 'Objects'), (1, 'Line2'), (2, 'Infeed'), (3, 'Speed  1.2 m/s'), (3, 'State  Running'), (2, 'Palletiser'), (1, 'Line3')]))
            + '<rect class="caret" x="68" y="93" width="120" height="14"/>'))

tile('net', 'MQTT broker', 'Is Halberd connected to our MQTT broker yet?', 120, 80,
     '<circle class="hubnode" cx="120" cy="80" r="20"/>'
     + ''.join(f'<line class="wire" x1="{x}" y1="{y}" x2="{120 + (x - 120) * 0.45:.0f}" y2="{80 + (y - 80) * 0.45:.0f}"/><rect class="device" x="{x - 16}" y="{y - 10}" width="32" height="20" rx="3"/>'
               for x, y in [(36, 30), (36, 130), (204, 30)])
     + '<line class="wire hot" x1="204" y1="130" x2="138" y2="88"/><rect class="device hot" x="188" y="120" width="32" height="20" rx="3"/>'
     + txt(204, 152, 'Halberd', 'lbl hot', 'middle') + txt(36, 18, 'sensor', 'lbl dim', 'middle') + txt(204, 18, 'PLC', 'lbl dim', 'middle'))

tile('net', 'Edge gateway', 'Is the gateway on the factory PC reporting in?', 120, 82,
     '<rect class="zone soft" x="12" y="20" width="96" height="124"/>' + txt(60, 34, 'factory network', 'lbl dim', 'middle')
     + '<rect class="device" x="24" y="50" width="34" height="22" rx="3"/><rect class="device" x="24" y="100" width="34" height="22" rx="3"/>'
     '<rect class="gw" x="98" y="68" width="44" height="30" rx="3"/><circle class="led on" cx="108" cy="83" r="2.5"/><circle class="led on" cx="116" cy="83" r="2.5"/>'
     '<path class="wire" d="M58,61 H80 V83 H98 M58,111 H80 V83"/>'
     '<path class="cloud" d="M178,100 a16,16 0 0 1 4,-31 a20,20 0 0 1 36,6 a14,14 0 0 1 2,25z"/>'
     '<path class="arrowline" d="M142,83 H170"/><path class="arrowhead" d="M168,79 l8,4 -8,4z"/>')

tile('net', 'Store and forward', 'Did we lose any data while the internet was down last night?', 72, 82,
     '<rect class="gw" x="34" y="64" width="76" height="40" rx="3"/>'
     + ''.join(f'<rect class="file q{i}" x="{40 + i * 12}" y="72" width="10" height="24"/>' for i in range(5))
     + '<path class="cloud" d="M182,98 a16,16 0 0 1 4,-31 a20,20 0 0 1 36,6 a14,14 0 0 1 2,25z"/>'
     '<path class="link-net" d="M110,84 H174"/><path class="cutmark" d="M136,74 l10,20 M146,74 l-10,20"/>'
     '<g class="mover sf"><rect class="file sent" x="-5" y="-12" width="10" height="24"/></g>'
     + txt(72, 122, 'kept on the PC', 'lbl dim', 'middle') + txt(200, 122, 'sent later', 'lbl dim', 'middle'), live=True)

tile('net', 'Permissions', 'What is Halberd allowed to do on our site?', 175, 39,
     screen(30, 20, 180, 122,
            ''.join(f'<rect class="sq {c}" x="44" y="{34 + i * 26}" width="10" height="10"/>' + txt(62, 43 + i * 26, t, 'lbl') + chip(150, 31 + i * 26, s, tone, 50)
                    for i, (t, s, c, tone) in enumerate([('Read data', 'On', 'good', 'good'), ('Record', 'On', 'good', 'good'),
                                                         ('Tell people', 'Set up', 'idle', 'ink'), ('Control', 'Off', 'idle', 'ink')]))))

tile('net', 'Time series', 'Show the palletiser’s joint temperature over the last six weeks.', 150, 52,
     axes(20, 20, 224, 130) + poly([(24 + i * 4.8, 100 - 18 * ((i * 37 % 11) / 11) - (12 if 24 < i < 30 else 0) - i * 0.4) for i in range(42)])
     + ''.join(f'<line class="grid" x1="20" y1="{y}" x2="224" y2="{y}"/>' for y in (50, 80, 110)))

tile('net', 'Stale data', 'Is any machine’s data stale right now?', 180, 70,
     axes(20, 20, 224, 130) + poly([(24, 90), (40, 62), (56, 96), (72, 70), (88, 88), (104, 60), (120, 92), (136, 74), (150, 84)])
     + '<line class="flat" x1="150" y1="84" x2="218" y2="84"/><line class="now" x1="218" y1="26" x2="218" y2="130"/>'
     + txt(214, 36, 'now', 'lbl dim', 'end') + txt(184, 102, '3 h, nothing', 'lbl warn', 'middle'))

tile('net', 'Out-of-range value', 'Are there any impossible values in last week’s data?', 130, 118,
     axes(20, 20, 224, 130) + '<line class="axis zero" x1="20" y1="100" x2="224" y2="100"/>' + txt(14, 103, '0', 'lbl dim', 'end')
     + poly([(24, 70), (52, 64), (80, 72), (108, 66), (130, 118), (152, 68), (180, 62), (208, 70)])
     + '<circle class="flag" cx="130" cy="118" r="4"/>' + txt(150, 124, '−40 units', 'lbl bad'))

tile('net', 'Alert', 'Send an alert to our Teams channel when a protective stop repeats.', 66, 72,
     '<path class="bell" d="M66,46 c-14,0 -20,10 -20,24 v14 l-6,8 h52 l-6,-8 v-14 c0,-14 -6,-24 -20,-24z"/><circle class="bell" cx="66" cy="98" r="5"/>'
     '<path class="arrowline" d="M100,76 H132"/><path class="arrowhead" d="M130,72 l8,4 -8,4z"/>'
     '<rect class="bubble" x="144" y="44" width="80" height="50" rx="6"/><path class="bubble" d="M156,94 l-4,12 14,-12z"/>'
     + txt(152, 62, 'Cell 3: 4 stops', 'lbl') + txt(152, 78, 'in one shift', 'lbl dim'))

tile('net', 'Equipment list', 'Check this equipment list and tell me which machines you can read.', 200, 69,
     screen(16, 22, 170, 116,
            ''.join(f'<line class="grid" x1="16" y1="{40 + i * 19}" x2="186" y2="{40 + i * 19}"/>' for i in range(5))
            + '<line class="grid" x1="86" y1="22" x2="86" y2="138"/><line class="grid" x1="136" y1="22" x2="136" y2="138"/>'
            + txt(22, 34, 'name', 'code dim') + txt(92, 34, 'kind', 'code dim') + txt(142, 34, 'via', 'code dim')
            + ''.join(txt(22, 54 + i * 19, a, 'code') + txt(92, 54 + i * 19, b, 'code') + txt(142, 54 + i * 19, c, 'code') for i, (a, b, c) in
                      enumerate([('Packer', 'robot', 'RTDE'), ('Lathe 1', 'cnc', 'OPC UA'), ('Conveyor', 'belt', 'MQTT'), ('Humanoid', 'other', '–'), ('Labeller', 'other', 'CSV')])))
     + '<circle class="sq good" cx="200" cy="50" r="5"/><circle class="sq warn" cx="200" cy="69" r="5"/><circle class="sq warn" cx="200" cy="88" r="5"/><circle class="sq idle" cx="200" cy="107" r="5"/><circle class="sq idle" cx="200" cy="126" r="5"/>')

# Performance -----------------------------------------------------------------------------------------------------
tile('perf', 'Availability', 'How much output did we lose to downtime this week?', 126, 70,
     '<rect class="track" x="20" y="60" width="200" height="20"/>'
     '<rect class="run" x="20" y="60" width="90" height="20"/><rect class="down" x="110" y="60" width="32" height="20"/><rect class="run" x="142" y="60" width="78" height="20"/>'
     + txt(20, 52, 'planned time', 'lbl dim') + txt(126, 104, 'unplanned stop', 'lbl bad', 'middle') + txt(220, 124, '84% running', 'big', 'end'))

tile('perf', 'Performance', 'Is Line A running slower than its ideal speed?', 160, 86,
     txt(20, 46, 'ideal', 'lbl dim') + txt(20, 96, 'actual', 'lbl dim')
     + ''.join(f'<rect class="seg" x="{70 + i * 30}" y="34" width="28" height="18"/>' for i in range(5))
     + ''.join(f'<rect class="seg hot" x="{70 + i * 36}" y="84" width="34" height="18"/>' for i in range(4))
     + '<path class="dim" d="M214,62 v40"/>' + txt(220, 130, '83% of ideal', 'big', 'end'))

tile('perf', 'Quality', 'How many parts were scrapped on Line B?', 176, 70,
     ''.join(box(24 + (i % 6) * 22, 50 + (i // 6) * 22, 16, 14, 'crate') for i in range(12))
     + box(168, 62, 16, 14, 'crate bad') + '<path class="cutmark" d="M166,60 l20,18 M186,60 l-20,18"/>'
     + txt(20, 124, '12 good, 1 scrap', 'lbl') + txt(220, 124, '92%', 'big', 'end'))

tile('perf', 'OEE', 'What was our OEE last week, and what pulled it down?', 192, 64,
     bars(24, 120, [0.84, 0.83, 0.92, 0.64], 30, 14, 80, ['bar', 'bar', 'bar', 'bar hot'])
     + txt(39, 136, 'A', 'lbl', 'middle') + txt(83, 136, 'P', 'lbl', 'middle') + txt(127, 136, 'Q', 'lbl', 'middle') + txt(171, 136, 'OEE', 'lbl hot', 'middle')
     + txt(61, 30, '×', 'big dim', 'middle') + txt(105, 30, '×', 'big dim', 'middle') + txt(149, 30, '=', 'big dim', 'middle') + txt(171, 62, '64%', 'lbl hot', 'middle'))

tile('perf', 'Planned time', 'Count only our two day shifts as planned time.', 120, 70,
     '<rect class="track" x="20" y="60" width="200" height="20"/>'
     '<rect class="plan" x="70" y="60" width="66" height="20"/><rect class="plan" x="136" y="60" width="66" height="20"/>'
     + ''.join(txt(20 + i * 50, 98, f'{h:02d}:00', 'lbl dim', 'middle') for i, h in enumerate((0, 6, 12, 18, 24)))
     + txt(103, 52, 'early', 'lbl', 'middle') + txt(169, 52, 'late', 'lbl', 'middle'))

tile('perf', 'Short stop', 'Show the short stops on the case packer today.', 104, 70,
     '<rect class="run" x="20" y="60" width="200" height="20"/>' + ''.join(f'<rect class="down" x="{x}" y="60" width="3" height="20"/>' for x in (44, 62, 104, 109, 151, 178, 196))
     + '<path class="lens" d="M104,70 m-16,0 a16,16 0 1 0 32,0 a16,16 0 1 0 -32,0 M116,82 l14,14"/>' + txt(20, 124, 'each under a minute', 'lbl dim'))

tile('perf', 'Takt time', 'Is Line A keeping up with its target?', 57, 60,
     belt(14, 226, 96) + ''.join(box(26 + i * 46, 84, 16, 12) for i in range(5))
     + ''.join(f'<line class="tick" x1="{34 + i * 46}" y1="66" x2="{34 + i * 46}" y2="76"/>' for i in range(5))
     + '<path class="dim" d="M34,60 h46 M34,56 v8 M80,56 v8"/>' + txt(57, 48, '48 s', 'lbl hot', 'middle')
     + txt(220, 48, 'one box every 48 s', 'lbl dim', 'end'))

tile('perf', 'Bottleneck', 'Where is the bottleneck on Line B?', 120, 64,
     '<rect class="station" x="20" y="50" width="44" height="30"/><rect class="station hot" x="98" y="50" width="44" height="30"/><rect class="station" x="176" y="50" width="44" height="30"/>'
     '<path class="arrowline" d="M64,65 h34 M142,65 h34"/>'
     + ''.join(box(70 + (i % 2) * 14, 90 + (i // 2) * 13, 12, 10) for i in range(6))
     + txt(42, 44, '50/h', 'lbl', 'middle') + txt(120, 44, '32/h', 'lbl hot', 'middle') + txt(198, 44, '55/h', 'lbl', 'middle')
     + txt(198, 104, 'waiting', 'lbl dim', 'middle'))

tile('perf', 'Throughput', 'Why is output down this week?', 186, 62,
     txt(120, 76, '1,412', 'huge', 'middle') + txt(120, 96, 'units a day', 'lbl dim', 'middle')
     + poly([(40, 132), (70, 124), (100, 128), (130, 118), (160, 126), (190, 136), (210, 140)], 'trend dim2'))

tile('perf', 'MTBF', 'What is the MTBF for the palletiser?', 128, 60,
     '<line class="axis" x1="20" y1="80" x2="220" y2="80"/>' + ''.join(f'<path class="fail" d="M{x},72 l4,8 -4,8 -4,-8z"/>' for x in (36, 98, 158, 214))
     + '<path class="dim" d="M98,60 H158 M98,55 v10 M158,55 v10"/>' + txt(128, 50, '61 h running', 'lbl hot', 'middle')
     + txt(20, 112, 'time between failures', 'lbl dim'))

tile('perf', 'MTTR', 'How long do repairs on Line A usually take?', 120, 70,
     '<rect class="run" x="20" y="60" width="200" height="20"/>'
     '<rect class="down" x="92" y="60" width="44" height="20"/><path class="spanner" d="M106,72 l10,-10 m-3,-3 a6,6 0 1 0 7,7"/>'
     '<path class="dim" d="M92,92 H136 M92,87 v10 M136,87 v10"/>' + txt(114, 112, '38 min to repair', 'lbl hot', 'middle'))

tile('perf', 'Utilisation', 'Which robot has the most spare time to take more work?', 152, 52,
     ring(120, 80, 48, 0.44) + txt(120, 86, '44%', 'big', 'middle') + txt(120, 146, 'of every hour, day and night', 'lbl dim', 'middle'))

tile('perf', 'Uptime', 'What was the uptime on Line A last week?', 158, 86,
     ring(120, 80, 48, 0.92, 'fillring good') + txt(120, 86, '92%', 'big', 'middle') + txt(120, 146, 'of planned time, not faulted', 'lbl dim', 'middle'))

tile('perf', 'Anomaly', 'Is anything unusual this week?', 176, 40,
     axes(20, 20, 224, 130) + '<rect class="band" x="20" y="68" width="204" height="34"/>'
     + poly([(24, 86), (50, 80), (76, 90), (102, 82), (128, 92), (152, 84), (176, 40), (200, 88)]) + '<circle class="flag" cx="176" cy="40" r="4"/>'
     + txt(24, 120, 'usual range', 'lbl dim'))

tile('perf', 'Failure risk', 'Which robots have a raised chance of failing in the next three months?', 170, 58,
     axes(20, 20, 224, 130) + '<path class="risk" d="M24,124 C90,120 140,100 170,58 S210,30 222,26"/>'
     + '<line class="limit" x1="20" y1="70" x2="224" y2="70"/>' + txt(24, 64, 'raised', 'lbl warn') + txt(220, 146, 'estimate', 'lbl dim', 'end'))

tile('perf', 'Payback', 'Which assets are not paying back?', 140, 81,
     axes(20, 20, 224, 130) + '<line class="limit" x1="20" y1="80" x2="224" y2="80"/>' + txt(24, 74, 'cost of the robot', 'lbl dim')
     + poly([(24, 128), (60, 118), (96, 106), (132, 88), (160, 74), (196, 58), (220, 48)], 'trend good') + txt(220, 120, '14 months', 'lbl hot', 'end'))

tile('perf', 'Cost per unit', 'What is our cost per unit?', 160, 48,
     box(60, 56, 40, 30) + '<circle class="coin" cx="160" cy="70" r="22"/>' + txt(160, 76, '€', 'big', 'middle')
     + txt(130, 76, '=', 'big dim', 'middle') + txt(120, 120, 'running cost ÷ units made', 'lbl dim', 'middle'))

tile('perf', 'Energy', 'Which robot used the most energy this week?', 162, 62,
     '<rect class="meter" x="70" y="30" width="100" height="100" rx="6"/><rect class="window" x="84" y="50" width="72" height="24"/>'
     + txt(120, 67, '214 kWh', 'code hot', 'middle') + '<path class="bolt" d="M124,86 l-12,18 h10 l-4,16 16,-22 h-10 l4,-12z"/>')

# ---- page ------------------------------------------------------------------------------------------------------

CSS = r"""
:root{--bg:#1b1d20;--tile:#22252a;--edge:#34383e;--ink:#e4dfd4;--dim:#8f959c;--line:#5d636a;--brass:#f2a900;--good:#4fb57c;--warn:#f2a900;--bad:#e4573f;--blue:#4a9eff;--panel:#2b2f35}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.4 Barlow,"Segoe UI",system-ui,sans-serif}
main{max-width:1320px;margin:0 auto;padding:16px}
.grp{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.grp+.grp{margin-top:40px}
.t{position:relative;display:block;width:100%;aspect-ratio:3/2;padding:0;margin:0;border:1px solid var(--edge);background:var(--tile);color:inherit;cursor:pointer;font:inherit;text-align:left;overflow:hidden}
.t:focus-visible{outline:2px solid var(--brass);outline-offset:2px}
.t svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.ann{position:absolute;left:0;right:0;padding:10px 12px;background:var(--bg);border:1px solid var(--brass);opacity:0;pointer-events:none;transition:opacity .15s}
.ann.top{top:0;border-width:0 0 1px}.ann.bot{bottom:0;border-width:1px 0 0}
.ann b{display:block;font-family:Grenze,Georgia,serif;font-size:18px;line-height:1.1;color:var(--brass);font-weight:600}
.ann span{display:block;font-size:14px;margin-top:3px}
.t.open .ann{opacity:1}
.ptr{opacity:0;transition:opacity .15s}.t.open .ptr{opacity:1}
.ptr line{stroke:var(--brass);stroke-width:1.5}
.ptr circle{fill:var(--brass)}
/* drawing */
svg text{font-family:Barlow,"Segoe UI",system-ui,sans-serif}
.lbl{font-size:11px;fill:var(--ink)}.lbl.dim,.dim{fill:var(--dim)}.lbl.hot,.hot{fill:var(--brass)}.lbl.warn{fill:var(--warn)}.lbl.bad{fill:var(--bad)}
.big{font-size:20px;font-weight:600;fill:var(--ink)}.big.dim{fill:var(--dim)}.huge{font-size:38px;font-weight:600;fill:var(--ink)}
.code{font:11px ui-monospace,Consolas,monospace;fill:var(--ink)}.code.dim{fill:var(--dim)}.code.hot{fill:var(--brass)}
.stamp{font-size:13px;font-weight:700;letter-spacing:1px;fill:#1b1d20}
.arm .link{stroke:var(--ink);stroke-linecap:round}.arm .l1{stroke-width:13}.arm .l2{stroke-width:11}.arm .l3{stroke-width:9}.arm .l4{stroke-width:7}
.arm .joint{fill:var(--panel);stroke:var(--ink);stroke-width:2}.plate,.body{fill:var(--panel);stroke:var(--line)}
.tool{fill:var(--line)}.finger,.jaw{stroke:var(--ink);stroke-width:3;fill:var(--panel)}.jaw{stroke-width:1.5}
.floor{stroke:var(--line);stroke-width:1}
.chip rect{fill:var(--panel);stroke:var(--line)}.chip text{font-size:10.5px;fill:var(--ink)}
.chip.warn rect{stroke:var(--warn)}.chip.warn text{fill:var(--warn)}.chip.bad rect{stroke:var(--bad)}.chip.bad text{fill:var(--bad)}.chip.good rect{stroke:var(--good)}.chip.good text{fill:var(--good)}
.lead,.wire,.hose,.leg,.rule,.grid,.tick{stroke:var(--line);stroke-width:1.2;fill:none}.grid{stroke-opacity:.5}.tick{stroke-width:1.5}
.wire.hot{stroke:var(--brass)}
.rot{fill:none;stroke:var(--brass);stroke-width:1.4;stroke-dasharray:3 3}
.crate{fill:#a8865a;stroke:#6e5634}.crate.bad{fill:#7a5a48}.tape{stroke:#d9c39a;stroke-width:1}
.arrowline,.loop{stroke:var(--line);stroke-width:1.6;fill:none}.arrowhead{fill:var(--line)}
.dial{fill:none;stroke:var(--line);stroke-width:3}.needle{stroke:var(--brass);stroke-width:3;stroke-linecap:round}.hub{fill:var(--brass)}.base{stroke:var(--good);stroke-width:2.5}
.cup{fill:var(--panel);stroke:var(--ink)}
.post{fill:var(--panel);stroke:var(--line)}.beam{stroke:var(--bad);stroke-width:1;stroke-opacity:.7}.beam.cut{stroke-dasharray:2 10}
.hand{fill:#c9a184;stroke:#8a6a52}
.estopbox{fill:#e8c400;stroke:#8a7400}.estopcollar{fill:#bfa000}.estopcap{fill:#c42a1c;stroke:none}.estoptop{fill:#e4402f}
.floorplan{fill:var(--panel);stroke:var(--line)}.zone{fill:rgba(228,87,63,.12);stroke:var(--bad);stroke-dasharray:5 3}.zone.soft{fill:none;stroke:var(--line)}
.cellbase{fill:var(--line)}.reach{fill:none;stroke:var(--dim);stroke-dasharray:2 3}.steps{stroke:var(--dim);stroke-width:2}
.who circle,.who path{fill:var(--dim)}.who.in circle,.who.in path{fill:var(--warn)}
.panel{fill:var(--panel);stroke:var(--line)}.bar2{fill:var(--edge)}.caret{fill:none;stroke:var(--brass);stroke-width:1.4}.pendant-grip{fill:var(--edge)}
.ghost{opacity:.35}
.seg{fill:var(--line)}.seg.hot{fill:var(--brass)}
.machine{fill:var(--panel);stroke:var(--line)}.door{fill:var(--edge);stroke:var(--line)}.window{fill:#141618;stroke:var(--line)}.spindle{stroke:var(--ink);stroke-width:4}.vice{fill:var(--line)}
.pallet{fill:#8a6a44}.gantry{fill:var(--line)}
.belt{fill:#2a2d31;stroke:var(--line)}.roller{fill:var(--line)}
.alarmled{fill:var(--bad)}.key{fill:var(--line)}.lamp.bad{fill:var(--bad)}
.axis{stroke:var(--line);stroke-width:1.2}.axis.zero{stroke-dasharray:3 3}
.trend{fill:none;stroke:var(--ink);stroke-width:2;stroke-linejoin:round}.trend.good{stroke:var(--good)}.trend.dim2{stroke:var(--line)}
.limit{stroke:var(--bad);stroke-width:1.2;stroke-dasharray:5 4}.proj{stroke:var(--ink);stroke-width:2;stroke-dasharray:3 3}
.day{fill:var(--bg);stroke:var(--edge)}.day.due{fill:none;stroke:var(--brass);stroke-width:2}.spanner{stroke:var(--brass);stroke-width:2.2;fill:none;stroke-linecap:round}
.shelf{fill:var(--line)}.bin{fill:var(--edge);stroke:var(--line)}.bin.low{stroke:var(--warn)}.part{fill:var(--line)}.hole{fill:var(--panel)}
.sheet,.ticket{fill:var(--panel);stroke:var(--line)}.perf{stroke:var(--line);stroke-dasharray:3 3}
.rail{fill:var(--line)}.module{fill:var(--panel);stroke:var(--line)}.module.cpu{stroke:var(--brass)}.led{fill:var(--edge)}.led.on{fill:var(--good)}.term{fill:var(--edge)}
.hubnode{fill:var(--panel);stroke:var(--brass);stroke-width:2}.device{fill:var(--panel);stroke:var(--line)}.device.hot{stroke:var(--brass)}
.gw{fill:var(--panel);stroke:var(--brass);stroke-width:1.5}.cloud{fill:var(--panel);stroke:var(--line)}
.file{fill:var(--line)}.file.sent{fill:var(--brass)}.link-net{stroke:var(--line);stroke-width:2;stroke-dasharray:4 3}.cutmark{stroke:var(--bad);stroke-width:2.4}
.sq.good{fill:var(--good)}.sq.warn{fill:var(--warn)}.sq.idle{fill:none;stroke:var(--dim)}
.flat{stroke:var(--warn);stroke-width:2;stroke-dasharray:4 3}.now{stroke:var(--dim);stroke-dasharray:2 3}
.flag{fill:var(--bad)}
.bell{fill:var(--panel);stroke:var(--brass);stroke-width:1.6}.bubble{fill:var(--panel);stroke:var(--line)}
.track{fill:none;stroke:var(--edge);stroke-width:10}rect.track{fill:var(--edge);stroke:none}
.run{fill:var(--good)}.down{fill:var(--bad)}.plan{fill:var(--blue);stroke:var(--bg)}
.bar{fill:var(--line)}.bar.hot{fill:var(--brass)}
.station{fill:var(--panel);stroke:var(--line)}.station.hot{stroke:var(--bad);stroke-width:2}
.lens{fill:none;stroke:var(--brass);stroke-width:2}
.fail{fill:var(--bad)}
.fillring{fill:none;stroke:var(--brass);stroke-width:10}.fillring.good{stroke:var(--good)}
.band{fill:var(--edge)}.risk{fill:none;stroke:var(--warn);stroke-width:2.2}
.coin{fill:none;stroke:var(--brass);stroke-width:2.4}
.meter{fill:var(--panel);stroke:var(--line)}.bolt{fill:var(--brass)}
.mk circle:first-child{fill:none;stroke:var(--brass);stroke-width:2}.mk circle:last-child{fill:var(--brass)}
.mk{animation:pulse 2.4s ease-in-out infinite}
@keyframes pulse{50%{opacity:.55}}
.mover.cyc{offset-path:path("M60,96 C60,40 180,40 180,96 C180,132 60,132 60,96");animation:ride 4s linear infinite}
@keyframes ride{to{offset-distance:100%}}
.mover.sf{animation:send 4s ease-in-out infinite}
@keyframes send{0%,45%{transform:translate(112px,84px);opacity:0}55%{opacity:1}90%{transform:translate(176px,84px);opacity:1}100%{transform:translate(176px,84px);opacity:0}}
@media (prefers-reduced-motion: reduce){.mk,.mover{animation:none}.mover.cyc{offset-distance:25%}.mover.sf{transform:translate(160px,84px)}.ann,.ptr{transition:none}}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
"""

JS = r"""
(() => {
  const tiles = [...document.querySelectorAll('.t')];
  let open = null;
  const VB = { w: 240, h: 160 };
  const place = t => {
    const ann = t.querySelector('.ann'), ptr = t.querySelector('.ptr line'), mx = +t.dataset.mx, my = +t.dataset.my;
    ann.classList.toggle('top', my >= VB.h / 2); ann.classList.toggle('bot', my < VB.h / 2);
    const r = t.getBoundingClientRect(), a = ann.getBoundingClientRect();
    const edge = my >= VB.h / 2 ? (a.bottom - r.top) : (a.top - r.top);
    const ey = edge / r.height * VB.h, ex = Math.min(Math.max(mx, 24), VB.w - 24);
    ptr.setAttribute('x1', mx); ptr.setAttribute('y1', my); ptr.setAttribute('x2', ex); ptr.setAttribute('y2', ey);
    t.querySelector('.ptr circle').setAttribute('cx', ex); t.querySelector('.ptr circle').setAttribute('cy', ey);
  };
  const show = t => { if (open && open !== t) hide(open); place(t); t.classList.add('open'); t.setAttribute('aria-expanded', 'true'); open = t; };
  const hide = t => { t.classList.remove('open'); t.setAttribute('aria-expanded', 'false'); if (open === t) open = null; };
  for (const t of tiles) {
    t.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show(t); });
    t.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(t); });
    t.addEventListener('focus', () => show(t));
    t.addEventListener('blur', () => hide(t));
    t.addEventListener('click', e => { if (e.pointerType === 'mouse') return; t.classList.contains('open') && open === t && t.dataset.tapped ? (hide(t), delete t.dataset.tapped) : (show(t), t.dataset.tapped = '1'); });
  }
  document.addEventListener('pointerdown', e => { if (open && !open.contains(e.target)) { delete open.dataset.tapped; hide(open); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) { const t = open; hide(t); } });
  addEventListener('resize', () => { if (open) place(open); });
})();
"""


def marker(x, y):
    return f'<g class="mk" transform="translate({x} {y})"><circle r="7"/><circle r="2.5"/></g>'


def render():
    groups = {}
    for i, t in enumerate(T):
        groups.setdefault(t['group'], []).append((i, t))
    out = []
    for g in ('cell', 'net', 'perf'):
        cells = []
        for i, t in groups[g]:
            svg = (f'<svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">{t["svg"]}{marker(t["mx"], t["my"])}'
                   f'<g class="ptr"><line x1="0" y1="0" x2="0" y2="0"/><circle r="3"/></g></svg>')
            cells.append(f'<button type="button" class="t" data-mx="{t["mx"]}" data-my="{t["my"]}" aria-expanded="false" aria-label="{html.escape(t["term"])}" aria-describedby="a{i}">'
                         f'{svg}<span class="ann" id="a{i}"><b>{html.escape(t["term"])}</b><span>Ask Halberd: “{html.escape(t["ask"])}”</span></span></button>')
        out.append(f'<div class="grp">{"".join(cells)}</div>')
    page = ('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>Factory vocabulary</title><meta name="description" content="Words for robot cells, factory connectivity and production performance, each with a question to ask Halberd.">'
            f'<style>{CSS}</style></head><body><main>{"".join(out)}</main><script>{JS}</script></body></html>')
    # preserveAspectRatio="none" keeps the pointer overlay registered; every tile is 3:2 so nothing is stretched.
    return page


if __name__ == '__main__':
    here = pathlib.Path(__file__).parent
    (here / 'halberd-vocabulary.html').write_text(render(), encoding='utf-8')
    print(f'{len(T)} tiles: ' + json.dumps({g: sum(1 for t in T if t["group"] == g) for g in ("cell", "net", "perf")}))
