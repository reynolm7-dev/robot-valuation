// Builds the "Design items" page in the Figma file "Halberd Agent flow" through the Figma MCP use_figma tool
// (Plugin API, top-level await). Not run yet: on 17 Dec 2026 the Starter plan's MCP call limit refused it.
// It creates: a "Halberd colour" variable collection (modes Charcoal and Porcelain, values from site/brand/assay.css,
// site/app/system.css and site/app/app.css) and these components: six rail icons, Menu item (Default/Active, with
// Label, Icon swap, Show count and Count properties), Button (Primary/Secondary), Status (OK/Watch/Act now with
// square/triangle/octagon shapes), Figure tile and Task row.
// Out of date since 22 Dec 2026: the app has one light look and a dark one. Before running it, take the colours from
// site/brand/assay.css and the marks from site/app/marks.js.
// Next step after this: a 1440x900 "Desktop demo, short menu" frame built from these components (see README item 8).

const page = figma.createPage(); page.name = "Design items";
await figma.setCurrentPageAsync(page);
await Promise.all([["Grenze","SemiBold"],["Grenze","Regular"],["Barlow","Regular"],["Barlow","Medium"],["Barlow","SemiBold"],["Barlow","Bold"]].map(([f,s])=>figma.loadFontAsync({family:f,style:s})));
const hex = h => ({r:parseInt(h.slice(1,3),16)/255,g:parseInt(h.slice(3,5),16)/255,b:parseInt(h.slice(5,7),16)/255});
const col = figma.variables.createVariableCollection("Halberd colour");
col.renameMode(col.modes[0].modeId, "Charcoal");
const light = col.addMode("Porcelain"); const dark = col.modes[0].modeId;
const defs = {
 "ground":["#1b1d20","#e6e7e5",["FRAME_FILL","SHAPE_FILL"]],
 "surface":["#25282c","#ffffff",["FRAME_FILL","SHAPE_FILL"]],
 "surface-raised":["#2e3237","#f4f4f2",["FRAME_FILL","SHAPE_FILL"]],
 "surface-sunken":["#141618","#d9dad7",["FRAME_FILL","SHAPE_FILL"]],
 "ink":["#f2f2ef","#000000",["TEXT_FILL","SHAPE_FILL","STROKE_COLOR"]],
 "ink-muted":["#aab0b6","#4f5256",["TEXT_FILL","SHAPE_FILL","STROKE_COLOR"]],
 "hairline":["#3b3f45","#c9cac6",["STROKE_COLOR","SHAPE_FILL"]],
 "rule-strong":["#6f747b","#8a8d90",["STROKE_COLOR"]],
 "brass":["#f9a800","#8a5d00",["FRAME_FILL","SHAPE_FILL","STROKE_COLOR","TEXT_FILL"]],
 "on-brass":["#000000","#ffffff",["TEXT_FILL","SHAPE_FILL","STROKE_COLOR"]],
 "brass-wash":["#2d2614","#f6ead0",["FRAME_FILL","SHAPE_FILL"]],
 "status/ok":["#5fbf8a","#1a6b40",["SHAPE_FILL","STROKE_COLOR","TEXT_FILL"]],
 "status/watch":["#f2b233","#8a5d00",["SHAPE_FILL","STROKE_COLOR","TEXT_FILL"]],
 "status/act":["#ff6b4a","#b4321a",["SHAPE_FILL","STROKE_COLOR","TEXT_FILL"]],
};
const V = {};
for (const [n,[d,l,sc]] of Object.entries(defs)) { const v = figma.variables.createVariable(n, col, "COLOR"); v.setValueForMode(dark, hex(d)); v.setValueForMode(light, hex(l)); v.scopes = sc; V[n]=v; }
const P = n => figma.variables.setBoundVariableForPaint({type:"SOLID",color:{r:0,g:0,b:0}},"color",V[n]);
const T = (chars, {font=["Barlow","Regular"], size=14, color="ink", lh}={}) => { const t = figma.createText(); t.fontName={family:font[0],style:font[1]}; t.fontSize=size; t.characters=chars; t.fills=[P(color)]; if(lh) t.lineHeight={unit:"PIXELS",value:lh}; return t; };
const strokeTo = (n,c="hairline") => { n.strokes=[P(c)]; n.strokeWeight=1; };

const board = figma.createAutoLayout("VERTICAL",{name:"Halberd design items",itemSpacing:40,paddingLeft:48,paddingRight:48,paddingTop:48,paddingBottom:48});
board.fills=[P("ground")]; board.x=0; board.y=0;
board.appendChild(T("Halberd design items",{font:["Grenze","SemiBold"],size:40}));
const intro = T("Reusable parts for the app. Colours are variables with two modes, Charcoal and Porcelain. Square edges, brass for the main action, Grenze for headings and buttons, Barlow for text and figures.",{size:16,color:"ink-muted",lh:24}); board.appendChild(intro); intro.textAutoResize="HEIGHT"; intro.resize(760,intro.height);
const section = (title) => { const s = figma.createAutoLayout("VERTICAL",{name:title,itemSpacing:16}); board.appendChild(s); s.appendChild(T(title,{font:["Grenze","SemiBold"],size:24})); const row = figma.createAutoLayout("HORIZONTAL",{name:title+" row",itemSpacing:24}); s.appendChild(row); return row; };

// Icons: the rail's own 24x24 stroke SVGs from site/app/index.html
const icons = {
 Agent:'<path d="M12 3v18"/><path d="M12 5c3 0 6 1 7 3-1 2-4 3-7 3"/><path d="M12 5c-2 0-4 1-5 2.5C8 9 10 10 12 10"/>',
 Tasks:'<rect x="5" y="4" width="14" height="17"/><path d="M9 2.5h6v3H9zM8 11l2 2 4-4M8 17h8"/>',
 Factory:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 16.5l9 5 9-5"/>',
 Records:'<path d="M6 3h9l3 3v15H6z"/><path d="M15 3v3h3M9 11h6M9 14h6M9 17h4"/>',
 Settings:'<path d="M3 6h18M3 12h18M3 18h18"/><rect x="6" y="4" width="3" height="4"/><rect x="14" y="10" width="3" height="4"/><rect x="9" y="16" width="3" height="4"/>',
 Search:'<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
};
const iconRow = section("Icons"); const iconComps = {};
for (const [name, body] of Object.entries(icons)) {
  const svg = figma.createNodeFromSvg(`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" stroke="#000" stroke-width="1.6" stroke-linejoin="miter">${body}</svg>`);
  const c = figma.createComponent(); c.name = "Icon/"+name; c.resize(24,24); c.fills=[];
  for (const ch of [...svg.children]) c.appendChild(ch); svg.remove();
  c.findAll(n=>"strokes" in n && n.strokes.length).forEach(n=>{ n.strokes=[P("ink")]; });
  c.findAll(n=>"fills" in n && n.type!=="FRAME").forEach(n=>{ if(n.fills.length) n.fills=[]; });
  c.description = "24px stroke icon from the app rail. Colour follows the ink variable.";
  iconRow.appendChild(c); iconComps[name]=c;
}

// Menu item
const navRow = section("Menu item");
const mkNav = (state) => {
  const c = figma.createComponent(); c.name = "State="+state; c.layoutMode="HORIZONTAL"; c.counterAxisAlignItems="CENTER"; c.itemSpacing=12; c.paddingLeft=16; c.paddingRight=16; c.resize(208,48); c.primaryAxisSizingMode="FIXED"; c.counterAxisSizingMode="FIXED";
  c.fills=[P(state==="Active"?"surface":"surface-sunken")];
  if(state==="Active"){ c.strokes=[P("brass")]; c.strokeLeftWeight=3; c.strokeTopWeight=0; c.strokeRightWeight=0; c.strokeBottomWeight=0; c.strokeAlign="INSIDE"; }
  c.appendChild(iconComps.Agent.createInstance());
  const t = T("Agent",{font:["Barlow", state==="Active"?"SemiBold":"Medium"],size:15,color: state==="Active"?"ink":"ink-muted"}); t.name="Label"; c.appendChild(t);
  const sp = figma.createFrame(); sp.name="Spacer"; sp.fills=[]; sp.resize(1,1); c.appendChild(sp); sp.layoutGrow=1;
  const badge = figma.createAutoLayout("HORIZONTAL",{name:"Count",paddingLeft:6,paddingRight:6,paddingTop:1,paddingBottom:1}); badge.fills=[P("brass")]; badge.appendChild(T("3",{font:["Barlow","Bold"],size:12,color:"on-brass"})); c.appendChild(badge);
  return c;
};
const navA = mkNav("Default"), navB = mkNav("Active"); navRow.appendChild(navA); navRow.appendChild(navB);
const navSet = figma.combineAsVariants([navA,navB], navRow); navSet.name="Menu item"; navSet.layoutMode="HORIZONTAL"; navSet.itemSpacing=16; navSet.paddingLeft=16;navSet.paddingRight=16;navSet.paddingTop=16;navSet.paddingBottom=16; navSet.primaryAxisSizingMode="AUTO"; navSet.counterAxisSizingMode="AUTO"; navSet.fills=[P("ground")];
const lbl = navSet.addComponentProperty("Label","TEXT","Agent");
const icp = navSet.addComponentProperty("Icon","INSTANCE_SWAP",iconComps.Agent.id);
const cnt = navSet.addComponentProperty("Show count","BOOLEAN",false);
const cntTxt = navSet.addComponentProperty("Count","TEXT","3");
for (const v of navSet.children) { v.findOne(n=>n.name==="Label").componentPropertyReferences={characters:lbl}; v.findOne(n=>n.type==="INSTANCE").componentPropertyReferences={mainComponent:icp}; const b=v.findOne(n=>n.name==="Count"); b.componentPropertyReferences={visible:cnt}; b.findOne(n=>n.type==="TEXT").componentPropertyReferences={characters:cntTxt}; }
navSet.description = "One entry in the left menu. Active has the brass bar on the left. Count shows open tasks.";

// Buttons
const btnRow = section("Buttons");
const mkBtn = (kind) => { const c = figma.createComponent(); c.name="Kind="+kind; c.layoutMode="HORIZONTAL"; c.primaryAxisAlignItems="CENTER"; c.counterAxisAlignItems="CENTER"; c.paddingLeft=20;c.paddingRight=20;c.paddingTop=10;c.paddingBottom=10; c.primaryAxisSizingMode="AUTO"; c.counterAxisSizingMode="AUTO"; c.minHeight=44;
  if(kind==="Primary"){ c.fills=[P("brass")]; } else { c.fills=[]; strokeTo(c,"rule-strong"); }
  const t=T("Approve task",{font:["Grenze","SemiBold"],size:17,color: kind==="Primary"?"on-brass":"ink"}); t.name="Label"; c.appendChild(t); return c; };
const b1=mkBtn("Primary"), b2=mkBtn("Secondary"); btnRow.appendChild(b1); btnRow.appendChild(b2);
const btnSet = figma.combineAsVariants([b1,b2],btnRow); btnSet.name="Button"; btnSet.layoutMode="HORIZONTAL"; btnSet.itemSpacing=16; btnSet.paddingLeft=16;btnSet.paddingRight=16;btnSet.paddingTop=16;btnSet.paddingBottom=16; btnSet.primaryAxisSizingMode="AUTO"; btnSet.counterAxisSizingMode="AUTO"; btnSet.fills=[P("ground")];
const bl = btnSet.addComponentProperty("Label","TEXT","Approve task"); for (const v of btnSet.children) v.findOne(n=>n.name==="Label").componentPropertyReferences={characters:bl};
btnSet.description="Sentence-case action, verb first. Primary is brass; one per view.";

// Status
const stRow = section("Status");
const shapes = {"OK":'<rect x="2" y="2" width="8" height="8"/>', "Watch":'<path d="M6 1.5L11 10.5H1z"/>', "Act now":'<path d="M4 1h4l3 3v4l-3 3H4L1 8V4z"/>'};
const varFor = {"OK":"status/ok","Watch":"status/watch","Act now":"status/act"};
const stComps = [];
for (const [s,shape] of Object.entries(shapes)) { const c=figma.createComponent(); c.name="Status="+s; c.layoutMode="HORIZONTAL"; c.counterAxisAlignItems="CENTER"; c.itemSpacing=6; c.paddingLeft=8;c.paddingRight=8;c.paddingTop=3;c.paddingBottom=3; c.primaryAxisSizingMode="AUTO"; c.counterAxisSizingMode="AUTO"; c.fills=[P("surface-raised")];
  const sv=figma.createNodeFromSvg(`<svg width="12" height="12" viewBox="0 0 12 12" xmlns="http://www.w3.org/2000/svg" fill="#000">${shape}</svg>`); sv.name="Shape"; sv.fills=[]; sv.findAll(n=>"fills" in n && n.type!=="FRAME").forEach(n=>n.fills=[P(varFor[s])]); c.appendChild(sv);
  const t=T(s,{font:["Barlow","SemiBold"],size:13}); t.name="Label"; c.appendChild(t); stRow.appendChild(c); stComps.push(c); }
const stSet = figma.combineAsVariants(stComps, stRow); stSet.name="Status"; stSet.layoutMode="HORIZONTAL"; stSet.itemSpacing=16; stSet.paddingLeft=16;stSet.paddingRight=16;stSet.paddingTop=16;stSet.paddingBottom=16; stSet.primaryAxisSizingMode="AUTO"; stSet.counterAxisSizingMode="AUTO"; stSet.fills=[P("ground")];
stSet.description="Shape plus word, never colour alone: square OK, triangle Watch, octagon Act now.";

// Figure tile
const kRow = section("Figure tile");
const kpi = figma.createComponent(); kpi.name="Figure tile"; kpi.layoutMode="VERTICAL"; kpi.itemSpacing=4; kpi.paddingLeft=20;kpi.paddingRight=20;kpi.paddingTop=16;kpi.paddingBottom=16; kpi.resize(240,10); kpi.primaryAxisSizingMode="AUTO"; kpi.counterAxisSizingMode="FIXED"; kpi.fills=[P("surface")]; strokeTo(kpi);
const kL=T("Units on last week",{size:13,color:"ink-muted"}); kL.name="Label"; const kV=T("+151",{font:["Barlow","SemiBold"],size:32}); kV.name="Value"; const kN=T("Simulated demo factory",{size:12,color:"ink-muted"}); kN.name="Note";
[kL,kV,kN].forEach(n=>kpi.appendChild(n)); kRow.appendChild(kpi);
const kp1=kpi.addComponentProperty("Label","TEXT","Units on last week"), kp2=kpi.addComponentProperty("Value","TEXT","+151"), kp3=kpi.addComponentProperty("Note","TEXT","Simulated demo factory");
kL.componentPropertyReferences={characters:kp1}; kV.componentPropertyReferences={characters:kp2}; kN.componentPropertyReferences={characters:kp3};
kpi.description="One figure with what it means. Always say where the number comes from.";

// Task row
const tRow = section("Task row");
const task = figma.createComponent(); task.name="Task row"; task.layoutMode="HORIZONTAL"; task.counterAxisAlignItems="CENTER"; task.itemSpacing=16; task.paddingLeft=20;task.paddingRight=20;task.paddingTop=16;task.paddingBottom=16; task.resize(760,10); task.primaryAxisSizingMode="FIXED"; task.counterAxisSizingMode="AUTO"; task.fills=[P("surface")]; strokeTo(task);
task.appendChild(stSet.children.find(c=>c.name==="Status=Act now").createInstance());
const tx = figma.createAutoLayout("VERTICAL",{name:"Text",itemSpacing:2}); task.appendChild(tx); tx.layoutGrow=1;
const tt=T("Cell 3: safety stops doubled",{font:["Barlow","SemiBold"],size:16}); tt.name="Title";
const td=T("Check the fence sensor before the first shift.",{size:14,color:"ink-muted",lh:20}); td.name="Detail";
tx.appendChild(tt); tx.appendChild(td); td.layoutSizingHorizontal="FILL"; td.textAutoResize="HEIGHT";
task.appendChild(btnSet.children.find(c=>c.name==="Kind=Primary").createInstance());
const tp1=task.addComponentProperty("Title","TEXT",tt.characters), tp2=task.addComponentProperty("Detail","TEXT",td.characters);
tt.componentPropertyReferences={characters:tp1}; td.componentPropertyReferences={characters:tp2};
tRow.appendChild(task);
task.description="A to-do with one action. Status chip and button are swappable instances.";

return {pageId:page.id, boardId:board.id, collectionId:col.id, navSet:navSet.id, btnSet:btnSet.id, stSet:stSet.id, kpi:kpi.id, task:task.id, icons:Object.fromEntries(Object.entries(iconComps).map(([k,v])=>[k,v.id]))};
