import {
  CANONICAL_ENTITY_TYPES, synchronizeCanonicalEntities, validateCanonicalRegistry,
  mapExternalIdentifier
} from './engine/factory-identity.js';

const node=(tag,attrs={},value='')=>{const el=document.createElement(tag);Object.entries(attrs).forEach(([key,val])=>el.setAttribute(key,val));if(value!=='')el.textContent=value;return el;};
const field=(name,label,value='',placeholder='')=>{const wrap=node('label',{},label),input=node('input',{name,type:'text',maxlength:'160',value,placeholder});wrap.append(input);return wrap;};
const val=(root,name)=>root.querySelector('[name="'+name+'"]')?.value?.trim()||'';

export function mountFactoryIdentity(root,profile={}) {
  const form=root.querySelector('#fwProfile');
  let registry=synchronizeCanonicalEntities(profile.site?.masterData||{},profile);
  const host=node('div',{id:'fwFactoryIdentity'}),section=node('section',{class:'fw-section'});
  const intro=node('div',{class:'fw-section-head'});
  intro.append(node('span',{},'16'));
  const heading=node('div');
  heading.append(node('h2',{},'Canonical factory identity'),node('p',{class:'muted'},'Stable Halberd IDs connect the same planned product, material, process, work centre and equipment record across design, commissioning and operations. Source-system IDs remain aliases; they never replace the canonical identity.'));
  intro.append(heading);section.append(intro);
  section.append(node('p',{class:'fw-readiness-warning'},'Canonical IDs identify Halberd records. They do not prove that an external ERP/MES record is correct, nor do they establish a live connection.'));
  const summary=node('p',{class:'muted','aria-live':'polite'});
  const entities=node('div',{class:'fw-identity-entities'});
  const source=field('sourceSystem','Source system','ERP','e.g. SAP, Dynamics, MES vendor');
  const external=field('externalId','External record ID','','e.g. MAT-00042');
  const type=node('select',{name:'entityType'});
  const target=node('select',{name:'canonicalId'});
  const message=node('p',{class:'muted','aria-live':'polite'});
  const add=node('button',{type:'button',class:'secondary'},'Add source ID mapping');
  const mappings=node('div',{class:'fw-identity-mappings'});
  const render=()=>{
    entities.replaceChildren();
    registry.entities.forEach(entity=>{
      const row=node('div',{class:'fw-repeat-row'});
      row.append(node('b',{},entity.name),node('span',{class:'muted'},entity.entityType.replaceAll('_',' ')+' · '+entity.canonicalId));
      if(entity.code)row.append(node('span',{class:'muted'},'Code: '+entity.code));
      if(entity.unit)row.append(node('span',{class:'muted'},'Unit: '+entity.unit));
      entities.append(row);
    });
    summary.textContent=registry.entities.length+' canonical entities · '+registry.externalMappings.length+' external ID mappings · IDs persist in the versioned factory profile.';
    const currentType=type.value;
    type.replaceChildren();
    const available=[...new Set(registry.entities.map(x=>x.entityType))].sort();
    (available.length?available:CANONICAL_ENTITY_TYPES).forEach(value=>type.append(node('option',{value},value.replaceAll('_',' '))));
    if(available.includes(currentType))type.value=currentType;
    const selectedType=type.value;
    target.replaceChildren();
    registry.entities.filter(x=>x.entityType===selectedType).forEach(entity=>target.append(node('option',{value:entity.canonicalId},entity.name+' · '+entity.canonicalId)));
    mappings.replaceChildren();
    registry.externalMappings.forEach(mapping=>{
      const entity=registry.entities.find(x=>x.canonicalId===mapping.canonicalId);
      const row=node('div',{class:'fw-repeat-row'});
      row.append(node('b',{},mapping.sourceSystem+' / '+mapping.externalId),node('span',{class:'muted'},mapping.entityType.replaceAll('_',' ')+' → '+(entity?.name||'Missing entity')+' · '+mapping.status));
      mappings.append(row);
    });
  };
  type.addEventListener('change',render);
  add.addEventListener('click',()=>{
    const result=mapExternalIdentifier(registry,{sourceSystem:val(section,'sourceSystem'),externalId:val(section,'externalId'),entityType:type.value,canonicalId:target.value});
    if(!result.valid){message.textContent=result.error;message.className='fw-message bad';return;}
    registry=result.registry;
    external.querySelector('input').value='';
    message.textContent=result.unchanged?'This external ID was already mapped to the same canonical entity.':'Source ID mapping added. Save the factory profile to persist it.';
    message.className='muted';
    render();
  });
  const mappingHead=node('h3',{},'Map ERP / MES identifiers');
  const mappingHelp=node('p',{class:'muted'},'Add a confirmed mapping from a source system and its external ID to one Halberd entity. Conflicting mappings are rejected; unknown IDs remain unmapped until reviewed.');
  const mappingForm=node('div',{class:'fw-fields'});
  mappingForm.append(source,external);
  const typeLabel=node('label',{},'Entity type');typeLabel.append(type);
  const targetLabel=node('label',{},'Canonical entity');targetLabel.append(target);
  mappingForm.append(typeLabel,targetLabel,add);
  section.append(node('h3',{},'Factory entities'),summary,entities,mappingHead,mappingHelp,mappingForm,message,node('h3',{},'External identifier mappings'),mappings);
  host.append(section);
  form.insertBefore(host,form.querySelector('.fw-savebar'));
  render();
  return {
    sync:(nextProfile)=>{registry=synchronizeCanonicalEntities(registry,nextProfile);render();},
    read:()=>({schemaVersion:1,entities:registry.entities.map(x=>({...x})),externalMappings:registry.externalMappings.map(x=>({...x}))}),
    validate:()=>validateCanonicalRegistry(registry)
  };
}
