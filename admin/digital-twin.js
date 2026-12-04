import {escapeHtml as e} from './site-access.js?v=20260914-fit-rates-1';
import {attributeFields,mountSiteAttributes} from './site-attributes.js?v=20261204-1';

const labels=Object.fromEntries([...attributeFields.map(([key,label])=>[key,label]),
 ['model_mode','Panel layout'],['timezone','Timezone'],['utility','Utility'],
 ['connection_type','Connection type'],['tariff_periods','Dated report tariffs']]);
const text=value=>String(value??'Not recorded').replaceAll('_',' ');
const date=value=>value?new Date(value).toLocaleString():'Not recorded';
export const number=value=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('en-CA',{maximumFractionDigits:3}):'Unavailable';
export function comparison(production={}) {
 const {actualKwh,expectedKwh}=production;
 return typeof actualKwh==='number'&&Number.isFinite(actualKwh)&&typeof expectedKwh==='number'&&Number.isFinite(expectedKwh)&&expectedKwh>0
  ? `${(actualKwh/expectedKwh*100).toLocaleString('en-CA',{maximumFractionDigits:1})}%` : 'Unavailable';
}
function valueText(value){return value==null?'Not set':typeof value==='object'?JSON.stringify(value):String(value);}
export function attributesTable(model={}) {
 const effective=model.effectiveValues||{},defaults=model.defaults||{},overrides=model.overrides||{};
 const fields=[...new Set([...Object.keys(labels),...Object.keys(effective)])];
 return `<div class="access-table-scroll"><table class="access-table twin-inputs"><caption>Effective model attributes</caption><thead><tr><th>Attribute</th><th>Effective value</th><th>Source</th><th>Default</th></tr></thead><tbody>${fields.map(key=>`<tr><th scope="row">${e(labels[key]||text(key))}</th><td data-label="Effective value">${e(valueText(effective[key]))}</td><td data-label="Source">${e(Object.hasOwn(overrides,key)?'Shared override':text(model.defaultSources?.[key]?.source||'Default'))}</td><td data-label="Default">${e(valueText(defaults[key]))}</td></tr>`).join('')}</tbody></table></div>`;
}
export function twinRow(row,index) {
 const p=row.production||{},h=row.health||{},m=row.model||{},v=m.effectiveValues||{};
 const status=['green','yellow','red'].includes(h.status)?h.status:'unknown';
 const healthLabel={green:'Healthy',yellow:'Needs review',red:'Confirmed fault',unknown:'Unavailable'}[status];
 return `<tr><td data-label="Site"><strong>${e(row.display_name||row.system_id)}</strong><small>${e(row.system_id)}</small><small>${e(text(row.provider))} · ${row.connected?'Connected':'No connected accounts'}</small><small>${e(row.address||'Address not set')}</small></td>
 <td data-label="Site health"><span class="twin-health ${status}">${healthLabel}</span><small>${e(text(h.reason))}</small><small>Observed: ${e(date(h.assessmentObservedAt||h.observedAt))}</small><small>${row.monitoring==='stopped'?'Monitoring stopped':row.monitoring==='active'?'Monitoring active':'Monitoring not started'}</small>${h.assessmentCarriedForward?'<small>Last daylight assessment</small>':''}</td>
 <td data-label="Actual / expected"><div class="twin-energy"><span><b>${e(number(p.actualKwh))}</b><small>Actual kWh</small></span><span><b>${e(number(p.expectedKwh))}</b><small>Expected kWh</small></span></div><small>${e(p.date||'No completed-day evidence')}${p.timezone?` · ${e(p.timezone)}`:''}</small><small>Actual / expected: ${e(comparison(p))}</small>${p.stale?'<small class="twin-caution">Older recorded day</small>':''}${p.configurationMatches===false?'<small class="twin-caution">Expected uses a previous configuration</small>':''}${p.configurationMatches==null&&p.date?'<small>Model configuration not verified</small>':''}</td>
 <td data-label="Model inputs"><strong>${e(number(v.max_dc_power_kw))} kW DC</strong><small>${e(number(v.max_ac_power_kw))} kW AC</small><small>Tilt ${e(number(v.tilt_degrees))}° · direction ${e(number(v.azimuth_degrees))}°</small><small>${e(text(v.model_mode))}</small></td>
 <td data-label="Attributes"><button type="button" data-twin-edit="${index}" ${row.configurationAvailable?'':'disabled'} aria-label="Edit digital twin for ${e(row.display_name||row.system_id)}">Edit attributes</button><button type="button" data-twin-details="${index}" aria-expanded="false" aria-controls="twin-details-${index}">View all attributes</button>${row.configurationAvailable?'':'<small>Provider configuration missing</small>'}</td></tr><tr class="twin-detail-row" id="twin-details-${index}" hidden><td colspan="5"><div class="twin-details"><h3>${e(row.display_name||row.system_id)} · model attributes</h3>${attributesTable(m)}<dl class="twin-evidence"><dt>Model profile</dt><dd>${e(row.profileVersion||'Not recorded')}</dd><dt>Model revision</dt><dd>${e(m.revisionId||'Default configuration')}</dd><dt>Last model edit</dt><dd>${e(date(m.updatedAt))}</dd><dt>Production retrieved</dt><dd>${e(date(p.sourceRetrievedAt))}</dd><dt>Expected calculated</dt><dd>${e(date(p.calculatedAt))}</dd><dt>Production availability</dt><dd>${e(text(p.availability))} · ${e(text(p.reason))}</dd><dt>Expected / weather source</dt><dd>${e(text(p.expectedSource))} / ${e(text(p.weatherSource))}</dd></dl></div></td></tr>`;
}

export function mountDigitalTwin(root,call) {
 let alive=true,generation=0,offset=0,rows=[],hasMore=false,loadedAt=0,loading=false;
 root.innerHTML=`<div class="section-intro"><p>Shared digital twins for every physical site. Production compares the latest recorded completed day; dates may differ between sites.</p><p class="twin-help">Refresh reads saved evidence. Missing readings stay unavailable.</p></div>
 <form class="rates-toolbar" data-twin-search><div><label for="twin-search">Search digital twins</label><input id="twin-search" type="search" maxlength="200" placeholder="Site name, ID, address or utility"></div><div><label for="twin-provider">Provider</label><select id="twin-provider"><option value="">All providers</option><option value="fronius">Fronius</option><option value="enphase">Enphase</option><option value="derapi">Derapi</option></select></div><button>Search / refresh</button></form>
 <p role="status" class="access-message" data-twin-message></p><div data-twin-results></div><div class="rates-pager"><button type="button" data-twin-prev disabled>Previous</button><span data-twin-page></span><button type="button" data-twin-next disabled>Next</button></div><div data-twin-editor></div>`;
 const $=s=>root.querySelector(s),message=s=>{if(alive)$('[data-twin-message]').textContent=s;};
 const editor=mountSiteAttributes($('[data-twin-editor]'),call,{editorOnly:true,onSaved:async()=>{
  const refreshed=await load();if(alive)message(refreshed?'Digital twin attributes saved. Expected production updates when monitoring next recalculates it.':'Digital twin attributes saved, but the list could not reload. Use Search / refresh to try again.');
 }});
 async function load(){
  const ticket=++generation;loading=true;message('Loading digital twins…');
  $('[data-twin-results]').setAttribute('aria-busy','true');$('[data-twin-prev]').disabled=true;$('[data-twin-next]').disabled=true;
  try{
   const {data}=await call('staff-site-access',{action:'digital_twins',input:{search:$('#twin-search').value,provider:$('#twin-provider').value,offset}});
   if(!alive||ticket!==generation)return;
   if(data?.version!==1)throw Error('Digital twin overview is not available in this environment yet.');
   rows=data.rows;hasMore=data.hasMore;loadedAt=Date.now();
   $('[data-twin-results]').innerHTML=rows.length?`<div class="access-table-scroll twin-table-scroll" role="region" aria-label="Digital twins" tabindex="0"><table class="access-table twin-table"><thead><tr><th>Site</th><th>Site health</th><th>Actual / expected production</th><th>Model inputs</th><th>Attributes</th></tr></thead><tbody>${rows.map(twinRow).join('')}</tbody></table></div>`:'<div class="access-empty">No sites match these filters.</div>';
   $('[data-twin-page]').textContent=`${rows.length?offset+1:0}–${offset+rows.length} of ${data.total} sites`;
   message(`Saved evidence · read ${date(data.readAt)}`);return true;
  }catch(err){if(alive&&ticket===generation){rows=[];hasMore=false;loadedAt=0;$('[data-twin-results]').replaceChildren();$('[data-twin-page]').textContent='';message(err.message);}}
  finally{if(alive&&ticket===generation){loading=false;$('[data-twin-results]').removeAttribute('aria-busy');$('[data-twin-prev]').disabled=offset===0;$('[data-twin-next]').disabled=!hasMore;}}
 }
 const submit=event=>{if(!event.target.matches('[data-twin-search]'))return;event.preventDefault();if(editor.canLeave()){offset=0;void load();}};
 const click=event=>{const b=event.target.closest('button');if(!b||!editor.canLeave())return;
  if(b.hasAttribute('data-twin-edit')){const row=rows[Number(b.dataset.twinEdit)];if(row)void editor.edit(row,b);}
  else if(b.hasAttribute('data-twin-details')){const panel=$(`#twin-details-${Number(b.dataset.twinDetails)}`);if(panel){panel.hidden=!panel.hidden;b.setAttribute('aria-expanded',String(!panel.hidden));b.textContent=panel.hidden?'View all attributes':'Hide attributes';}}
  else if(b.hasAttribute('data-twin-prev')&&!loading){offset=Math.max(0,offset-50);void load();}
  else if(b.hasAttribute('data-twin-next')&&!loading&&hasMore){offset+=50;void load();}
 };
 root.addEventListener('submit',submit);root.addEventListener('click',click);
 return {show(){if(!loading&&Date.now()-loadedAt>60000)void load();},canLeave:()=>editor.canLeave(),destroy(){alive=false;++generation;editor.destroy();root.removeEventListener('submit',submit);root.removeEventListener('click',click);root.replaceChildren();}};
}
