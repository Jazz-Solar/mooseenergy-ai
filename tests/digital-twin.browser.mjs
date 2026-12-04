import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {authStub,fixtureResponse} from './admin-fixtures.mjs';
const root=resolve('.'),out=resolve('../browser');await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://local').pathname,file=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));if(!file.startsWith(root+'/'))throw Error();res.setHeader('content-type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[extname(file)]||'text/plain');res.end(await readFile(file));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch();
const model={revisionId:null,overrides:{max_dc_power_kw:12,tariff_periods:[{rate:.3}]},effectiveValues:{max_dc_power_kw:12,max_ac_power_kw:10,tilt_degrees:55,azimuth_degrees:180,model_mode:'tilted',timezone:'America/Toronto'},defaults:{max_dc_power_kw:10,timezone:'America/Toronto',model_mode:'tilted',tilt_degrees:25}};
const row={system_id:'e:fixture',display_name:'North roof <script>unsafe</script>',provider:'enphase',configurationAvailable:true,connected:false,monitoring:'stopped',model,health:{status:'red',reason:'approved_fault',observedAt:'2026-12-01T19:00:00Z'},production:{date:'2026-11-30',timezone:'America/Toronto',actualKwh:0,expectedKwh:100,stale:true,configurationMatches:false}};
try{for(const width of [390,1440]){
 const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage(),errors=[],saves=[],reads=[];let conflict=true,fail=false,hold=null,release=null;
 page.on('pageerror',e=>errors.push(e.message));await context.route('https://esm.sh/**',r=>r.fulfill({contentType:'text/javascript',body:authStub}));
 await context.route('**/functions/v1/**',async route=>{
  const b=route.request().postDataJSON(),name=new URL(route.request().url()).pathname.split('/').at(-1);let response;
  if(b.action==='digital_twins'){
   reads.push(b.input);if(hold){const pending=hold;hold=null;await pending;}
   if(fail)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Saved evidence unavailable'}})});
   const rows=b.input.search==='missing'?[]:b.input.offset?[{...row,system_id:'f:second',display_name:'Second page',provider:'fronius',health:{status:null},production:{}}]:[row];
   response={data:{version:1,rows,total:b.input.search==='missing'?0:51,hasMore:!b.input.offset&&b.input.search!=='missing',readAt:'2026-12-04T15:00:00Z'}};
  }else if(b.action==='site_attributes')response={data:{provider:'enphase',model,setup:{revisionId:null,address:'12 Example Road',equipment:[{deviceId:'inv-1',dcPowerW:400}]},twin:{horizonProfile:{outputs:{horizon_profile:[{azimuth:180,height:10}]}}}}};
  else if(b.action==='save_attributes'){saves.push(b);if(conflict)return route.fulfill({status:409,contentType:'application/json',body:JSON.stringify({error:{code:'CONFLICT',message:'Changed'}})});response={data:{saved:true}};}
  else response=fixtureResponse(name,b);
  return route.fulfill({contentType:'application/json',body:JSON.stringify(response)});
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/admin/?environment=development`);
 await page.getByLabel('EMAIL',{exact:true}).fill('preview@example.invalid');await page.getByLabel('PASSWORD',{exact:true}).fill('fixture');await page.getByRole('button',{name:'Sign In',exact:true}).click();await page.locator('.growth-charts').waitFor();
 assert.equal(reads.length,0,'twin is lazy until its tab opens');
 if(width<900)await page.getByRole('button',{name:'Menu',exact:true}).click();await page.getByRole('button',{name:'Sites',exact:true}).click();await page.getByRole('tab',{name:'Digital Twin',exact:true}).click();
 const twin=page.locator('#digital-twin');await twin.getByText('Confirmed fault',{exact:true}).waitFor();assert.equal(reads.length,1);assert.equal(await twin.locator('script').count(),0);
 assert.match(await twin.textContent(),/Actual \/ expected: 0%/);assert.match(await twin.textContent(),/Expected uses a previous configuration/);assert.match(await twin.textContent(),/Monitoring stopped/);
 await twin.getByText('View all attributes',{exact:true}).click();assert.match(await twin.locator('.twin-inputs').textContent(),/Shared override/);
 await page.screenshot({path:`${out}/digital-twin-${width}.png`,fullPage:true});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page fits viewport');
 await twin.getByRole('button',{name:'Edit digital twin for North roof <script>unsafe</script>',exact:true}).click();
 await page.getByLabel('Panel capacity · kW DC',{exact:true}).fill('15');await page.getByText('Inverter panel ratings',{exact:true}).click();await page.getByLabel('Connected panels · W DC',{exact:true}).fill('410');
 await page.getByRole('button',{name:'Save attributes',exact:true}).click();await page.getByText('This site changed while you were editing.',{exact:false}).waitFor();assert.equal(await page.getByLabel('Panel capacity · kW DC',{exact:true}).inputValue(),'15');
 conflict=false;await page.getByRole('button',{name:'Save attributes',exact:true}).click();await twin.getByText('Digital twin attributes saved.',{exact:false}).waitFor();assert.equal(saves[0].idempotencyKey,saves[1].idempotencyKey);assert.equal(saves[0].input.values.tariff_periods[0].rate,.3);assert.equal(saves[0].input.equipment[0].dcPowerW,410);
 await twin.getByRole('button',{name:'Next',exact:true}).click();await twin.getByText('Second page',{exact:true}).waitFor();assert.equal(reads.at(-1).offset,50);assert.match(await twin.textContent(),/No completed-day evidence/);
 await twin.getByLabel('Search digital twins',{exact:true}).fill('missing');await twin.getByRole('button',{name:'Search / refresh',exact:true}).click();await twin.getByText('No sites match these filters.',{exact:true}).waitFor();assert.equal(reads.at(-1).offset,0);
 fail=true;await twin.getByRole('button',{name:'Search / refresh',exact:true}).click();await twin.getByText('Saved evidence unavailable',{exact:true}).waitFor();assert.equal(await twin.locator('[data-twin-results]').textContent(),'');
 fail=false;await twin.getByLabel('Search digital twins',{exact:true}).fill('');await twin.getByLabel('Provider',{exact:true}).selectOption('enphase');await twin.getByRole('button',{name:'Search / refresh',exact:true}).click();await twin.getByText('Confirmed fault',{exact:true}).waitFor();assert.equal(reads.at(-1).provider,'enphase');
 // Delayed reads cannot repopulate the page after sign-out.
 hold=new Promise(resolve=>release=resolve);await twin.getByRole('button',{name:'Search / refresh',exact:true}).click();await twin.getByText('Loading digital twins…',{exact:true}).waitFor();
 if(width<900)await page.getByRole('button',{name:'Menu',exact:true}).click();await page.getByRole('button',{name:'Sign out',exact:true}).click();release();await page.getByRole('button',{name:'Sign In',exact:true}).waitFor();
 await page.waitForTimeout(100);assert.equal(await twin.textContent(),'');assert.deepEqual(errors,[]);await context.close();console.log(`Digital Twin ${width}px passed: lazy reads, data, attributes, edit conflict/retry, pagination, filters, error, sign-out`);
}}finally{await browser.close();await new Promise(r=>server.close(r));}
