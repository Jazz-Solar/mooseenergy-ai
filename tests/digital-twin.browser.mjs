import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {authStub,fixtureResponse} from './admin-fixtures.mjs';
const root=resolve('.'),out=resolve('../browser');await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://local').pathname,file=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));if(!file.startsWith(root+'/'))throw Error();res.setHeader('content-type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[extname(file)]||'text/plain');res.end(await readFile(file));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{});
const source={max_dc_power_kw:12,max_ac_power_kw:10,tilt_degrees:25,azimuth_degrees:180,model_mode:'tilted',timezone:'America/Toronto',system_losses:.14};
try{for(const width of [320,390,1440]){
 const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage(),errors=[],saves=[],reads=[];let conflict=true,capacity=12;
 page.on('pageerror',e=>errors.push(e.message));await context.route('https://esm.sh/**',r=>r.fulfill({contentType:'text/javascript',body:authStub}));
 const rows=()=>Array.from({length:52},(_,i)=>({system_id:`e:fixture-${i}`,display_name:i===0?'Community centre':i===2?'Solar <script>unsafe</script>':`Solar roof ${i}`,provider:'enphase',address:'12 Example Road',connected:i<25,monitoring:i===1?'stopped':'active',configurationAvailable:true,
  health:{status:i===0?'red':i===1?null:'green',reason:i===0?'approved_fault':i===1?'history_unavailable':'recent_completed_days',observedAt:'2026-12-03T12:00:00Z'},
  production:{date:'2026-12-03',timezone:'America/Toronto',actualKwh:i===0?0:i===1?null:90,expectedKwh:i===1?null:100,configurationMatches:i===0?false:true,stale:i===0,sourceRetrievedAt:'2026-12-04T01:00:00Z',calculatedAt:'2026-12-04T01:00:00Z'},
  model:{effectiveValues:{...source,max_dc_power_kw:capacity},defaults:source,overrides:{max_dc_power_kw:capacity},defaultSources:{tilt_degrees:{source:'provider_declared'}}}}));
 await context.route('**/functions/v1/**',async route=>{
  const b=route.request().postDataJSON(),name=new URL(route.request().url()).pathname.split('/').at(-1);let response;
  if(b.action==='digital_twins'){
   reads.push(b.input);if(b.input.search==='slow')await new Promise(r=>setTimeout(r,350));
   if(b.input.search==='error')return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Fixture temporarily unavailable'}})});
   const all=rows().filter(r=>!b.input.search||r.display_name.toLowerCase().includes(b.input.search.toLowerCase()));response={data:{version:1,readAt:'2026-12-04T12:00:00Z',total:all.length,rows:all.slice(b.input.offset,b.input.offset+50),hasMore:b.input.offset+50<all.length}};
  }else if(b.action==='health_model_overview'){
   response={data:{sites:rows().filter((r,i)=>i!==1).map((r,i)=>({systemId:r.system_id,name:r.display_name,configuredInverters:1,state:i===50?'available':'no_scores',date:i===50?'2026-12-03':null,inverters:i===50?[{deviceId:'a',conformal:{tier:'RED'},xgb:{tier:'GREEN'}}]:[]}))}};
  }else if(b.action==='site_attributes')response={data:{provider:'enphase',model:{revisionId:null,overrides:{max_dc_power_kw:capacity,tariff_periods:[{rate:.3}]},defaults:source,effectiveValues:source},setup:{revisionId:null,address:'12 Example Road',equipment:[{deviceId:'inv-1',dcPowerW:410}]},twin:{horizonProfile:{outputs:{horizon_profile:[{A:0,H_hor:2}]}}}}};
  else if(b.action==='save_attributes'){
   saves.push(b);if(conflict)return route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:{code:'CONFLICT',message:'Changed'}})});
   capacity=b.input.values.max_dc_power_kw;response={data:{saved:true}};
  }else response=fixtureResponse(name,b);
  return route.fulfill({contentType:'application/json',body:JSON.stringify(response)});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/admin/?environment=development`);
 await page.getByLabel('EMAIL',{exact:true}).fill('preview@example.invalid');await page.getByLabel('PASSWORD',{exact:true}).fill('fixture');await page.getByRole('button',{name:'Sign In',exact:true}).click();await page.locator('.overview-totals').waitFor({state:'attached'});
 assert.equal(reads.length,0,'Twin data loads only when the tab opens');
 if(width<900)await page.getByRole('button',{name:'Menu',exact:true}).click();await page.getByRole('button',{name:'Sites',exact:true}).click();await page.getByRole('tab',{name:'Digital Twin',exact:true}).click();
 const twin=page.locator('#digital-twin');await twin.getByText('1–50 of 52 sites',{exact:true}).waitFor();assert.equal(reads.length,1);assert.equal(await twin.locator('[data-twin-edit]').count(),50);assert.equal(await twin.getByText('Confirmed fault',{exact:true}).count(),1);assert.equal(await twin.getByText('Monitoring stopped',{exact:true}).count(),1);
 assert.match(await twin.locator('tbody>tr').first().textContent(),/0.*Actual kWh.*100.*Expected kWh/);
 await twin.locator('[data-twin-details]').first().click();assert.match(await twin.locator('.twin-inputs').first().textContent(),/Shared override/);assert.equal(await twin.locator('script').count(),0);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Expanded details fit viewport');assert((await twin.locator('.twin-inputs caption').first().boundingBox()).height<80,'Attribute caption remains readable');await page.screenshot({path:`${out}/digital-twin-details-${width}.png`,fullPage:false});await twin.locator('[data-twin-details]').first().click();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Page fits viewport');
 await page.screenshot({path:`${out}/digital-twin-${width}.png`,fullPage:false});
 await twin.getByRole('button',{name:'Next',exact:true}).click();await twin.getByText('51–52 of 52 sites',{exact:true}).waitFor();assert.equal(reads.at(-1).offset,50);await twin.getByRole('button',{name:'Previous',exact:true}).click();await twin.getByText('1–50 of 52 sites',{exact:true}).waitFor();
 await twin.getByRole('button',{name:'Edit digital twin for Community centre',exact:true}).click();
 const dialog=twin.locator('[data-twin-editor] dialog');await dialog.getByLabel('Panel capacity · kW DC',{exact:true}).fill('15');await dialog.getByText('Inverter panel ratings',{exact:true}).click();await dialog.getByLabel('Connected panels · W DC',{exact:true}).fill('420');
 await dialog.getByRole('button',{name:'Save attributes',exact:true}).click();await dialog.getByText('This site changed while you were editing.',{exact:false}).waitFor();assert.equal(await dialog.getByLabel('Panel capacity · kW DC',{exact:true}).inputValue(),'15');
 assert.equal(saves[0].input.values.tariff_periods[0].rate,.3);assert.deepEqual(saves[0].input.equipment,[{deviceId:'inv-1',dcPowerW:420}]);
 assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));await page.screenshot({path:`${out}/digital-twin-editor-${width}.png`,fullPage:false});
 conflict=false;await dialog.getByRole('button',{name:'Save attributes',exact:true}).click();await twin.getByText('Digital twin attributes saved.',{exact:false}).waitFor();assert.equal(saves[0].idempotencyKey,saves[1].idempotencyKey);assert.match(await twin.locator('tbody>tr').first().textContent(),/15 kW DC/);
 const search=async value=>{await twin.getByLabel('Search digital twins',{exact:true}).fill(value);await twin.getByRole('button',{name:'Search / refresh',exact:true}).click();};
 const filter=async (value,range)=>{
  await twin.getByLabel('GCP coverage').selectOption(value);await search('');
  await twin.getByText(range,{exact:true}).waitFor();
 };
 await filter('configured','1–50 of 51 sites');
 const pagesRead=reads.length;
 await twin.getByRole('button',{name:'Next',exact:true}).click();
 await twin.getByText('51–51 of 51 sites',{exact:true}).waitFor();
 assert.equal(reads.length,pagesRead);
 await filter('no_scores','1–50 of 50 sites');
 assert.equal(await twin.locator('[data-model-review]').count(),50);
 await filter('scored','1–1 of 1 sites');
 await twin.getByRole('button',{name:'Review site Solar roof 51'}).waitFor();
 assert.equal(await twin.locator('.gcp-summary .flagged').count(),1);
 await twin.getByLabel('GCP coverage').selectOption('');
 await twin.getByLabel('Provider',{exact:true}).selectOption('enphase');await search('Community');await twin.getByText('1–1 of 1 sites',{exact:true}).waitFor();assert.equal(reads.at(-1).provider,'enphase');
 await search('no matching site');await twin.getByText('No sites match these filters.').waitFor();assert.equal(await twin.locator('[data-twin-edit]').count(),0);
 await search('error');await twin.getByText('Fixture temporarily unavailable').waitFor();assert.equal(await twin.locator('[data-twin-edit]').count(),0);
 await search('slow');await search('Community');await twin.getByText('1–1 of 1 sites',{exact:true}).waitFor();await page.waitForTimeout(450);assert.equal(await twin.locator('[data-twin-edit]').count(),1,'Older search cannot replace newer data');
 await search('slow');if(width<900)await page.getByRole('button',{name:'Menu',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForTimeout(450);assert.equal(await twin.textContent(),'');assert.deepEqual(errors,[]);
 await context.close();console.log(`Digital Twin ${width}px: lazy read, pagination, source display, edit/retry, missing data, stale search and sign-out passed`);
}}finally{await browser.close();await new Promise(r=>server.close(r));}
