import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {readFileSync,rmSync} from 'node:fs';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import React from 'react';
import {PremiumAdminBreadcrumb,PremiumAdminProfile} from '../../components/admin/PremiumAdminChrome';
const baseline='ed8b0af2832ee7b323d815bd058e3799416213ce';
const liveBaseline='552a49055757ecaf44cf708c1e50fcd2f60f344c';
const source=readFileSync('components/admin/DholeraDashboard.tsx','utf8');
const previous=execFileSync('git',['show',baseline+':components/admin/DholeraDashboard.tsx'],{encoding:'utf8'});
async function loadDashboard(contents:string,suffix:string){
 const output=`.premium-dashboard-test-${suffix}.mjs`;
 await build({stdin:{contents,resolveDir:process.cwd()+'/components/admin',loader:'tsx'},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic',loader:{'.css':'empty'}});
 try{return (await import(new URL('../../'+output,import.meta.url).href+'?'+Date.now())).default;}finally{rmSync(output);}
}
const calls:unknown[]=[];
const docs={enquiries:[{id:'synthetic-enquiry-1',name:'SYNTHETIC <script> enquiry',phone:'TEST contact',property:'SYNTHETIC property',status:'follow-up',createdAt:'2026-12-19T08:00:00Z'}],contacts:[{id:'synthetic-contact-1',name:'SYNTHETIC contact',phone:'TEST contact',budget:'20-50-lakhs',status:'new',createdAt:'2026-12-19T08:00:00Z'}]};
const payload={count:async(input:{collection:string;where?:{status?:unknown;createdAt?:unknown}})=>{calls.push(input);return {totalDocs:input.collection==='contact-messages'?9:input.where?.status?7:input.where?.createdAt?3:31};},find:async(input:{collection:string})=>{calls.push(input);return {docs:input.collection==='enquiries'?docs.enquiries:docs.contacts};}};
test('queries, permission guard, KPI destinations and table contents match the verified LIVE dashboard',async()=>{
 const Before=await loadDashboard(previous,'before'),After=await loadDashboard(source,'after');
 const req={payload,user:{id:'synthetic-admin',name:'SYNTHETIC Administrator',role:'super-admin'}};
 calls.length=0;const before=renderToStaticMarkup(await Before({req}));const oldCalls=JSON.parse(JSON.stringify(calls));calls.length=0;const after=renderToStaticMarkup(await After({req}));assert.deepEqual(calls,oldCalls);assert.equal(calls.length,6);
 const hrefs=(html:string)=>[...html.matchAll(/href="([^"]+)"/g)].map(match=>match[1]);assert.deepEqual(hrefs(after),hrefs(before));assert.equal(hrefs(after).length,6);
 for(const value of ['31','3','7','9','40','TEST contact','SYNTHETIC property','follow up','₹20 - ₹50 Lakhs'])assert.ok(after.includes(value),value);
 assert.ok(!after.includes('<script>'));assert.match(after,/Dashboard Overview/);assert.match(after,/DHOLERA ADMIN · OMANA PROJECTS/);assert.match(after,/website activity from one place/);assert.equal((after.match(/scope="col"/g)||[]).length,10);assert.equal((after.match(/role="region"/g)||[]).length,2);
 for(const role of ['salesperson','team-leader']){calls.length=0;const html=renderToStaticMarkup(await After({req:{...req,user:{...req.user,role}}}));assert.equal(calls.length,0);assert.match(html,/Open your assigned office dashboard/);assert.ok(!html.includes('omana-admin-overview'));}
});
test('empty states, budgets and status meaning remain intact without invented records',async()=>{
 const After=await loadDashboard(source,'empty');const html=renderToStaticMarkup(await After({req:{payload:{count:async()=>({totalDocs:0}),find:async()=>({docs:[]})},user:{name:'SYNTHETIC',role:'super-admin'}}}));assert.match(html,/No enquiries found/);assert.match(html,/No contact messages found/);assert.ok(!html.includes('SYNTHETIC property'));
});
test('existing dynamic navigation, routes, native controls and every unrelated dashboard are byte-for-byte preserved',()=>{
 for(const file of ['components/admin/CrmNavLink.tsx','components/admin/ResidentialNavLink.tsx','components/admin/OmanaNavLink.tsx','components/admin/Estate2NavLink.tsx','components/admin/DholeraEstatesNavLink.tsx','components/admin/IndustrialNavLink.tsx','components/admin/CrmDashboardClient.tsx','components/admin/ResidentialDashboard.tsx','components/admin/OmanaDashboard.tsx','components/admin/Estate2Dashboard.tsx','components/admin/DholeraEstatesDashboard.tsx','components/admin/IndustrialDashboard.tsx','components/admin/OmanaAdminBrand.tsx','payload.config.ts','app/(payload)/custom.css','app/(payload)/layout.tsx'])assert.equal(readFileSync(file,'utf8'),execFileSync('git',['show',liveBaseline+':'+file],{encoding:'utf8'}),file);
 const currentPackage=JSON.parse(readFileSync('package.json','utf8'));
 const baselinePackage=JSON.parse(execFileSync('git',['show',liveBaseline+':package.json'],{encoding:'utf8'}));
 for(const key of ['dependencies','devDependencies','overrides'])assert.deepEqual(currentPackage[key],baselinePackage[key],key);
 for(const [key,value] of Object.entries(baselinePackage.scripts))assert.equal(currentPackage.scripts[key],value,key);
 const css=readFileSync('components/admin/premium-admin-dashboard.css','utf8');assert.ok(!/(^|})\s*(?:body|\.nav|\.app-header)\s*\{/.test(css));assert.match(css,/body:has\(\.omana-admin-overview\)/);assert.match(css,/prefers-reduced-motion/);assert.match(css,/focus-visible/);assert.match(css,/>span:not\(\.step-nav__last\)/);assert.ok(!css.includes('.app-header__step-nav>span{display:none}'));for(const breakpoint of ['1440px','1100px','767px','480px'])assert.ok(css.includes(breakpoint));
});
test('header uses supplied authenticated identity and exposes existing account and dashboard routes',()=>{
 const html=renderToStaticMarkup(<><PremiumAdminProfile name="SYNTHETIC <Administrator>" role="Super Admin"/><PremiumAdminBreadcrumb/></>);assert.match(html,/SYNTHETIC &lt;Administrator&gt;/);assert.match(html,/Super Admin/);assert.match(html,/href="\/admin\/account"/);assert.match(html,/aria-label="Breadcrumb"/);assert.match(html,/aria-current="page"/);assert.match(readFileSync('components/admin/PremiumAdminChrome.tsx','utf8'),/alt="Omana Projects"/);
});
