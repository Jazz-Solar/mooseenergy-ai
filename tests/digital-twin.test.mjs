import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comparison,number,attributesTable,twinRow} from '../admin/digital-twin.js';
test('Zero production remains zero and unknown/zero expectation has no ratio',()=>{
 assert.equal(number(0),'0');for(const v of [null,undefined,NaN,Infinity,'0'])assert.equal(number(v),'Unavailable');
 assert.equal(comparison({actualKwh:0,expectedKwh:10}),'0%');assert.equal(comparison({actualKwh:10,expectedKwh:0}),'Unavailable');assert.equal(comparison({actualKwh:null,expectedKwh:10}),'Unavailable');
});
test('All effective inputs render with source, default and escaped values',()=>{
 const html=attributesTable({effectiveValues:{tilt_degrees:55,custom:'<script>bad</script>'},overrides:{tilt_degrees:55},defaults:{tilt_degrees:20}});
 assert(html.includes('55'));assert(html.includes('Shared override'));assert(html.includes('20'));assert(html.includes('custom'));assert(html.includes('&lt;script&gt;'));assert(!html.includes('<script>'));
});
test('Old configuration, stopped collection, and unavailable health are visible independently',()=>{
 const html=twinRow({display_name:'<img>',system_id:'f:test',provider:'fronius',monitoring:'stopped',production:{date:'2026-11-30',actualKwh:0,expectedKwh:100,stale:true,configurationMatches:false}},0);
 for(const s of ['&lt;img&gt;','Monitoring stopped','Older recorded day','Expected uses a previous configuration','Unavailable','0%'])assert(html.includes(s));assert(!html.includes('<img>'));assert(!html.includes('Healthy'));
});
