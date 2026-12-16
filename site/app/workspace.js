const GROUPS = [
  { id: 'observe', label: 'Observe', modules: [['overview','Overview'],['map','Map'],['fleet','Fleet'],['safety','Safety']] },
  { id: 'operate', label: 'Operate', modules: [['tasks','Tasks'],['production','Production'],['maintenance','Maintenance']] },
  { id: 'understand', label: 'Understand', modules: [['intelligence','Intelligence']] },
  { id: 'value', label: 'Value', modules: [['financials','Financials']] },
  { id: 'configure', label: 'Configure', modules: [['settings','Settings']] }
];
const ALIASES = {
  home:'overview', today:'overview', robots:'fleet', robot:'fleet', machine:'fleet',
  jobs:'tasks', job:'tasks', parts:'production', shifts:'production', line:'map',
  plan:'map', notes:'maintenance', money:'financials', reports:'intelligence',
  report:'intelligence', scorecard:'intelligence', explore:'intelligence',
  analytics:'intelligence', periods:'intelligence', why:'safety', apps:'settings', connect:'settings'
};
export function canonicalModule(route) {
  const key=String(route||'').trim().toLowerCase(), canonical=ALIASES[key]||key;
  return GROUPS.some(group=>group.modules.some(([id])=>id===canonical))?canonical:null;
}
export function workspaceGroupFor(route) {
  const active=canonicalModule(route);
  return GROUPS.find(group=>group.modules.some(([id])=>id===active))||null;
}
export function mountWorkspaceBar({root,active,siteName='Your factory',demo=false}={}) {
  if(!root)return;
  root.querySelector('[data-workspace-bar]')?.remove();
  const group=workspaceGroupFor(active);
  if(!group)return;
  const current=canonicalModule(active);
  const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const bar=document.createElement('section');
  bar.className='workspace-bar';bar.dataset.workspaceBar='true';
  bar.setAttribute('aria-label','Factory workspace context');
  bar.innerHTML=`<div class="workspace-context">
    <span class="workspace-layer">${group.label}</span><span class="workspace-separator" aria-hidden="true">/</span>
    <span class="workspace-factory" title="${escape(siteName)}">${escape(siteName)}</span>
    <span class="workspace-data-mode ${demo?'is-demo':'is-connected'}">${demo?'Simulated data':'Connected site'}</span>
  </div><nav class="workspace-module-nav" aria-label="${group.label} modules">
    ${group.modules.map(([id,label])=>`<a href="#/${id}"${id===current?' aria-current="page"':''}>${label}</a>`).join('')}
  </nav>`;
  const crumbs=root.querySelector('.crumbs')?.closest('nav');
  if(crumbs)crumbs.insertAdjacentElement('afterend',bar);else root.prepend(bar);
}
