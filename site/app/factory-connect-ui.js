import { rest, rpc, invokeFunction, SUPABASE_URL, SUPABASE_KEY } from './api.js';
import { validateODataConnection } from '../../integrations/odata-v4.mjs';

const node = (tag, attrs = {}, value = '') => {
  const element = document.createElement(tag);
  Object.entries(attrs).forEach(([key, item]) => element.setAttribute(key, item));
  if (value !== '') element.textContent = value;
  return element;
};
const MAP_FIELDS = {
  production_order: ['name','productExternalId','quantity','unit','status'],
  execution: ['orderExternalId','workCentreExternalId','date','shift','goodQuantity','scrapQuantity','runHours','downtimeMinutes','operationExternalId'],
  material: ['sku','name','unit','onHand','allocated','reorderPoint','asOf'],
  wip: ['orderExternalId','operationExternalId','workCentreExternalId','quantity','unit','asOf']
};
const LABELS = {
  name:'Order name',productExternalId:'Product external ID',quantity:'Order quantity',unit:'Unit',status:'Order status',
  orderExternalId:'Order external ID',workCentreExternalId:'Work-centre external ID',operationExternalId:'Operation external ID',
  date:'Execution date',shift:'Shift',goodQuantity:'Good quantity',scrapQuantity:'Scrap quantity',runHours:'Run hours',
  downtimeMinutes:'Downtime minutes',sku:'SKU',onHand:'On hand',allocated:'Allocated',reorderPoint:'Reorder point',
  asOf:'Snapshot date'
};
const field = (label, name, placeholder = '', type = 'text') => {
  const wrapper = node('label',{},label);
  const input = node('input',{type,'data-field':name,placeholder});
  wrapper.append(input);
  return wrapper;
};
const stamp = value => value ? new Date(value).toLocaleString('en-IE') : '—';
const short = value => value ? String(value).slice(0,18) : '—';

export function mountFactoryConnect(root, profile = {}, workspaceId) {
  root.querySelector('#fwConnect')?.remove();
  const host = node('div',{id:'fwConnect'});
  host.innerHTML = `
    <section class="fw-section">
      <div class="fw-section-head"><span>08</span><div><h2>Connect the factory</h2><p class="muted">Read-only ERP/MES data and equipment events enter the same canonical factory model. Imported source records remain distinct from verified production actuals.</p></div></div>
      <div class="fw-connect-block">
        <h3>ERP / MES source connections</h3>
        <p class="muted">Register a public HTTPS OData v4 endpoint. Halberd reads only; it never writes to the source system.</p>
        <div class="fw-fields">
          <label>Connection name<input data-connection="name" maxlength="120" placeholder="e.g. SAP production orders"></label>
          <label>Source system<input data-connection="sourceSystem" maxlength="80" placeholder="e.g. SAP S/4HANA"></label>
          <label>Service URL<input data-connection="baseUrl" placeholder="https://erp.example.com/odata/v4"></label>
          <label>Resource path<input data-connection="resourcePath" placeholder="ProductionOrders"></label>
          <label>Record type<select data-connection="entityType"><option value="production_order">Production orders</option><option value="execution">Production execution</option><option value="material">Material snapshots</option><option value="wip">Work in progress</option></select></label>
          <label>External ID field<input data-connection="externalIdField" placeholder="e.g. OrderNumber"></label>
          <label>Updated-at field (optional)<input data-connection="updatedAtField" placeholder="e.g. LastChangedAt"></label>
          <label>Page size<input data-connection="pageSize" type="number" min="1" max="1000" value="100"></label>
        </div>
        <h4>Source field mapping</h4>
        <p class="muted">Enter the exact field paths returned by your ERP/MES API. Nested fields can use dot notation.</p>
        <div class="fw-fields" data-field-map></div>
        <div class="fw-fields">
          <label>Read-only bearer token<input data-connection="accessToken" type="password" autocomplete="new-password" placeholder="Paste a source credential with read-only permissions"></label>
        </div>
        <button type="button" data-create-connection>Create read-only connection</button>
        <div class="fw-message" data-connection-message aria-live="polite"></div>
        <div data-connections></div>
      </div>
      <div class="fw-connect-block">
        <h3>Equipment event devices</h3>
        <p class="muted">Register a gateway against an existing canonical asset. The device token is shown once; store it in the gateway's secret store.</p>
        <div class="fw-fields">
          <label>Device / gateway name<input data-device="name" placeholder="e.g. CNC cell gateway"></label>
          <label>Source system<input data-device="sourceSystem" value="universal_robots_rtde" placeholder="e.g. universal_robots_rtde"></label>
          <label>Canonical asset<select data-device="assetCanonicalId"><option value="">Choose a registered asset</option></select></label>
        </div>
        <button type="button" data-create-device>Create device credential</button>
        <div class="fw-message" data-device-message aria-live="polite"></div>
        <div data-device-token hidden></div>
        <div data-devices></div>
      </div>
      <div class="fw-connect-block">
        <h3>Equipment events and live telemetry</h3>
        <p class="muted">Recent read-only observations from registered gateways and robots. Machine-state and telemetry events are informational; they are not production quantities.</p>
        <button type="button" class="secondary" data-refresh-events>Refresh events</button>
        <div data-events></div>
      </div>
      <div class="fw-connect-block">
        <h3>Verified production actuals</h3>
        <p class="muted">Only accepted cycle-completion events that pass device, sequence, clock, canonical mapping and unit checks appear here. This is not an independent physical measurement or quality certification.</p>
        <div data-actuals></div>
      </div>
    </section>`;
  const form = root.querySelector('#fwProfile');
  form.insertBefore(host,form.querySelector('.fw-savebar'));
  const mapHost=host.querySelector('[data-field-map]');
  const entityType=host.querySelector('[data-connection="entityType"]');
  const connectionMessage=host.querySelector('[data-connection-message]');
  const deviceMessage=host.querySelector('[data-device-message]');
  const tokenHost=host.querySelector('[data-device-token]');
  const connectionHost=host.querySelector('[data-connections]');
  const deviceHost=host.querySelector('[data-devices]');
  const actualHost=host.querySelector('[data-actuals]');
  const eventHost=host.querySelector('[data-events]');

  const renderMapFields=()=>{
    mapHost.replaceChildren();
    MAP_FIELDS[entityType.value].forEach(key=>{
      const wrapper=field(LABELS[key]||key,key,'e.g. '+key.replace(/[A-Z]/g,m=>'.'+m.toLowerCase()));
      wrapper.querySelector('input').dataset.mapKey=key;
      mapHost.append(wrapper);
    });
  };
  entityType.addEventListener('change',renderMapFields);
  renderMapFields();

  const assets=profile.site?.masterData?.entities?.filter(item=>item.entityType==='asset'&&item.status!=='inactive')||[];
  const assetSelect=host.querySelector('[data-device="assetCanonicalId"]');
  assets.forEach(asset=>assetSelect.append(node('option',{value:asset.canonicalId},asset.name+' · '+short(asset.canonicalId))));
  if(!assets.length) host.querySelector('[data-create-device]').disabled=true;

  const readConnections=async()=>rest(`factory_source_connections?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id,name,source_system,entity_type,status,last_sync_at,last_sync_status,created_at&order=created_at.desc`);
  const readDevices=async()=>rest(`factory_event_devices?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id,name,source_system,asset_canonical_id,status,token_prefix,last_sequence,last_seen_at,created_at&order=created_at.desc`);
  const readActuals=async()=>rest(`factory_production_actuals?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id,source_event_id,source_sequence,source_system,asset_canonical_id,order_canonical_id,work_centre_canonical_id,operation_canonical_id,good_quantity,scrap_quantity,unit,occurred_at,verified_at&order=occurred_at.desc&limit=20`);
  const readEvents=async()=>rest(`factory_equipment_events?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id,source_event_id,source_sequence,source_system,asset_canonical_id,occurred_at,event_type,processing_status,verification_status,error_reason,payload&order=occurred_at.desc&limit=30`);

  const renderConnections=rows=>{
    connectionHost.replaceChildren();
    if(!rows.length){connectionHost.append(node('p',{class:'muted'},'No ERP/MES connections registered yet.'));return;}
    rows.forEach(connection=>{
      const card=node('article',{class:'fw-repeat-row fw-connect-row'});
      const info=node('div');
      info.append(node('strong',{},connection.name),node('p',{class:'muted'},connection.source_system+' · '+connection.entity_type.replaceAll('_',' ')+' · '+connection.status));
      info.append(node('p',{class:'muted'},'Last sync: '+stamp(connection.last_sync_at)+' · '+(connection.last_sync_status||'not yet synced')));
      const actions=node('div',{class:'fw-connect-actions'});
      const sync=node('button',{type:'button',class:'secondary'},'Sync now');
      sync.addEventListener('click',async()=>{
        sync.disabled=true;connectionMessage.textContent='Reading source records…';
        try{
          const result=await invokeFunction('factory-source-sync',{connection_id:connection.id});
          connectionMessage.textContent='Sync '+result.status+': '+(result.records_seen||0)+' seen, '+(result.records_inserted||0)+' new, '+(result.records_updated||0)+' updated, '+(result.records_unmatched||0)+' unmatched, '+(result.records_conflict||0)+' conflicts.';
          await refresh();
        }catch(error){connectionMessage.textContent=error.message;}
        finally{sync.disabled=false;}
      });
      const tokenInput=node('input',{type:'password','data-rotate-token':connection.id,placeholder:'New read-only bearer token'});
      const rotate=node('button',{type:'button',class:'secondary'},'Rotate credential');
      rotate.addEventListener('click',async()=>{
        const value=tokenInput.value.trim();if(!value){connectionMessage.textContent='Enter the new read-only token first.';return;}
        rotate.disabled=true;
        try{await rpc('factory_source_connection_rotate_secret',{p_connection:connection.id,p_access_token:value});tokenInput.value='';connectionMessage.textContent='Credential rotated. The previous token is no longer active.';await refresh();}
        catch(error){connectionMessage.textContent=error.message;}
        finally{rotate.disabled=false;}
      });
      const remove=node('button',{type:'button',class:'secondary'},'Delete connection');
      remove.addEventListener('click',async()=>{
        remove.disabled=true;
        try{await rpc('factory_source_connection_delete',{p_connection:connection.id});connectionMessage.textContent='Connection deleted and its Vault credential cleaned up.';await refresh();}
        catch(error){connectionMessage.textContent=error.message;}
        finally{remove.disabled=false;}
      });
      actions.append(sync,tokenInput,rotate,remove);card.append(info,actions);connectionHost.append(card);
    });
  };
  const renderDevices=rows=>{
    deviceHost.replaceChildren();
    if(!rows.length){deviceHost.append(node('p',{class:'muted'},assets.length?'No equipment event devices registered yet.':'Register a canonical asset in the factory model before provisioning an event device.'));return;}
    rows.forEach(device=>{
      const card=node('article',{class:'fw-repeat-row fw-connect-row'}),info=node('div'),actions=node('div',{class:'fw-connect-actions'});
      info.append(node('strong',{},device.name),node('p',{class:'muted'},device.source_system+' · '+short(device.asset_canonical_id)+' · '+device.status));
      info.append(node('p',{class:'muted'},'Token prefix '+(device.token_prefix||'—')+' · Last sequence '+(device.last_sequence??'—')+' · Last seen '+stamp(device.last_seen_at)));
      const rotate=node('button',{type:'button',class:'secondary'},'Rotate token');
      rotate.addEventListener('click',async()=>{
        rotate.disabled=true;
        try{const result=await rpc('factory_event_device_rotate_token',{p_device:device.id});showToken(result.token,'New token for '+device.name,device.id,device.asset_canonical_id,device.source_system);deviceMessage.textContent='Token rotated; the old token is invalid.';await refresh();}
        catch(error){deviceMessage.textContent=error.message;}
        finally{rotate.disabled=false;}
      });
      const revoke=node('button',{type:'button',class:'secondary'},'Revoke device');
      revoke.disabled=device.status==='revoked';
      revoke.addEventListener('click',async()=>{
        revoke.disabled=true;
        try{await rpc('factory_event_device_revoke',{p_device:device.id});deviceMessage.textContent='Device credential revoked.';await refresh();}
        catch(error){deviceMessage.textContent=error.message;revoke.disabled=false;}
      });
      actions.append(rotate,revoke);card.append(info,actions);deviceHost.append(card);
    });
  };
  const renderActuals=rows=>{
    actualHost.replaceChildren();
    if(!rows.length){actualHost.append(node('p',{class:'muted'},'No verified equipment production actuals have arrived yet.'));return;}
    const table=node('table',{class:'fw-connect-table'});
    const head=node('tr');['Occurred','Order','Operation','Good','Scrap','Unit','Source sequence'].forEach(label=>head.append(node('th',{},label)));
    const thead=node('thead');thead.append(head);table.append(thead);
    const body=node('tbody');
    rows.forEach(actual=>{
      const tr=node('tr');
      [stamp(actual.occurred_at),short(actual.order_canonical_id),short(actual.operation_canonical_id),
        actual.good_quantity,actual.scrap_quantity,actual.unit,actual.source_sequence].forEach(value=>tr.append(node('td',{},String(value??'—'))));
      body.append(tr);
    });
    table.append(body);actualHost.append(table);
  };
  const renderEvents=rows=>{
    eventHost.replaceChildren();
    if(!rows.length){eventHost.append(node('p',{class:'muted'},'No equipment events received yet. Start a registered gateway and refresh this view.'));return;}
    const table=node('table',{class:'fw-connect-table'}),head=node('tr');
    ['Occurred','Source','Asset','Event','State','Sequence','Verification'].forEach(label=>head.append(node('th',{},label)));
    const thead=node('thead');thead.append(head);table.append(thead);
    const body=node('tbody');
    rows.forEach(event=>{
      const tr=node('tr'),payload=event.payload||{},telemetry=payload.telemetry||{};
      [stamp(event.occurred_at),event.source_system,short(event.asset_canonical_id),
        String(event.event_type||'').replaceAll('_',' '),payload.state||'—',event.source_sequence,
        event.verification_status||event.processing_status||'—'].forEach(value=>tr.append(node('td',{},String(value??'—'))));
      const detailRow=node('tr'),detailCell=node('td',{colspan:'7'});
      const details=node('details'),summary=node('summary',{},'Inspect source telemetry · '+short(event.source_event_id));
      const pre=node('pre',{class:'fw-connect-event-payload'});
      pre.textContent=JSON.stringify({telemetry,processingStatus:event.processing_status,verificationStatus:event.verification_status,error:event.error_reason},null,2);
      details.append(summary,pre);detailCell.append(details);detailRow.append(detailCell);
      body.append(tr,detailRow);
    });
    table.append(body);eventHost.append(table);
  };
  let refreshing=false;
  const refresh=async()=>{
    if(refreshing)return;
    refreshing=true;
    try{
      const [connections,devices,actuals,events]=await Promise.all([readConnections(),readDevices(),readActuals(),readEvents()]);
      renderConnections(connections||[]);renderDevices(devices||[]);renderActuals(actuals||[]);renderEvents(events||[]);
    }catch(error){
      connectionMessage.textContent='Connectivity schema is not available yet: '+error.message;
    }finally{refreshing=false;}
  };
  host.querySelector('[data-refresh-events]').addEventListener('click',refresh);
  const poll=setInterval(()=>{
    if(!host.isConnected){clearInterval(poll);return;}
    if(document.visibilityState==='visible') refresh();
  },15000);
  const showToken=(token,label,deviceId,assetCanonicalId,sourceSystem)=>{
    tokenHost.hidden=false;tokenHost.replaceChildren();
    tokenHost.append(node('p',{class:'fw-message'},label+' — copy this environment configuration now. The device token will not be displayed again.'));
    const value=node('textarea',{rows:'9',readonly:'readonly','aria-label':'One-time gateway environment configuration'});
    value.value=[
      'HALBERD_RTDE_HOST=replace-with-robot-ip-or-hostname',
      'HALBERD_FACTORY_CONNECT_URL='+SUPABASE_URL+'/functions/v1/factory-equipment-ingest',
      'HALBERD_SUPABASE_PUBLISHABLE_KEY='+SUPABASE_KEY,
      'HALBERD_DEVICE_ID='+deviceId,
      'HALBERD_WORKSPACE_ID='+workspaceId,
      'HALBERD_ASSET_CANONICAL_ID='+assetCanonicalId,
      'HALBERD_DEVICE_TOKEN='+token,
      'HALBERD_SOURCE_SYSTEM='+sourceSystem,
      'HALBERD_RTDE_SPOOL_DIR=/var/lib/halberd/factory-connect/'+deviceId
    ].join('\n');
    tokenHost.append(value);value.focus();value.select();
  };

  host.querySelector('[data-create-connection]').addEventListener('click',async()=>{
    const read=key=>host.querySelector('[data-connection="'+key+'"]')?.value?.trim()||'';
    const fieldMap={};mapHost.querySelectorAll('[data-map-key]').forEach(input=>{if(input.value.trim())fieldMap[input.dataset.mapKey]=input.value.trim();});
    const config={baseUrl:read('baseUrl'),resourcePath:read('resourcePath'),entityType:entityType.value,sourceSystem:read('sourceSystem'),
      externalIdField:read('externalIdField'),updatedAtField:read('updatedAtField'),fieldMap,pageSize:Number(read('pageSize')||100),readOnly:true};
    const validation=validateODataConnection(config);
    if(!validation.valid){connectionMessage.textContent=validation.errors.join(' ');return;}
    if(read('name').length<2||!read('accessToken')){connectionMessage.textContent='Connection name and read-only bearer token are required.';return;}
    const button=host.querySelector('[data-create-connection]');button.disabled=true;
    try{
      await rpc('factory_source_connection_create',{
        p_workspace:workspaceId,p_name:read('name'),p_source_system:read('sourceSystem'),p_base_url:read('baseUrl'),
        p_resource_path:read('resourcePath'),p_entity_type:entityType.value,p_external_id_field:read('externalIdField'),
        p_updated_at_field:read('updatedAtField')||null,p_field_map:fieldMap,p_page_size:config.pageSize,p_access_token:read('accessToken')
      });
      host.querySelector('[data-connection="accessToken"]').value='';
      connectionMessage.textContent='Read-only connection created. Run a manual sync to stage source records.';
      await refresh();
    }catch(error){connectionMessage.textContent=error.message;}
    finally{button.disabled=false;}
  });

  host.querySelector('[data-create-device]').addEventListener('click',async()=>{
    const name=host.querySelector('[data-device="name"]').value.trim();
    const sourceSystem=host.querySelector('[data-device="sourceSystem"]').value.trim();
    const assetCanonicalId=assetSelect.value;
    if(name.length<2||sourceSystem.length<2||!assetCanonicalId){deviceMessage.textContent='Device name, source system and canonical asset are required.';return;}
    const button=host.querySelector('[data-create-device]');button.disabled=true;
    try{
      const result=await rpc('factory_event_device_create',{p_workspace:workspaceId,p_name:name,p_source_system:sourceSystem,p_asset_canonical_id:assetCanonicalId});
      showToken(result.token,'One-time token for '+name,result.device_id,assetCanonicalId,sourceSystem);deviceMessage.textContent='Device credential created. Store the token in the edge gateway secret store.';
      host.querySelector('[data-device="name"]').value='';host.querySelector('[data-device="sourceSystem"]').value='universal_robots_rtde';
      await refresh();
    }catch(error){deviceMessage.textContent=error.message;}
    finally{button.disabled=false;}
  });
  refresh();
  return { refresh };
}
