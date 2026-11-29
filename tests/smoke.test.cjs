'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const context = vm.createContext({ window: {} });
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
vm.runInContext(read('public-data.js'), context);
// Load the real implementation without attaching browser-only UI handlers.
const app = read('app.js');
const startup = app.indexOf("document.querySelectorAll('[data-tab]').forEach");
assert.ok(startup > 0, 'Application startup marker missing');
vm.runInContext(app.slice(0, startup), context);
const result = vm.runInContext(`
(() => {
  let checked = 0;
  const {groups,total} = infer(CASE.groups);
  const check = (condition, message) => {if (!condition) throw Error(message)};
  check(total.records === 1143, 'Unexpected public record count');
  check(Math.abs(total.spend - 58705.23) < 0.0001, 'Historical spend mismatch');
  check(total.purchases === 1079, 'Historical conversion count mismatch');
  for (const pct of [80, 100, 130])
    for (const flex of [30, 50, 100, 1000])
      for (const objective of ['purchases','leads'])
        for (const power of [0.5,0.75,0.9])
          for (const risk of ['mean','lower']) {
            const s = simulate(groups,total,pct,flex,objective,power,risk);
            check(Math.abs(s.allocated-s.budget)<0.0001, 'Budget mismatch');
            check(Math.abs(s.items.reduce((t,c)=>t+c.displayAlloc,0)-Math.round(s.budget*100)/100)<0.001,'Rounded budget mismatch');
            check(s.items.every(c=>c.alloc>=c.min-1e-6&&c.alloc<=c.max+1e-6),'Activity constraint violation');
            check(Number.isFinite(s.baseValue)&&Number.isFinite(s.newValue),'Non-finite output');
            check(s.newValue>=s.baseValue-1e-7,'Feasible baseline outperforming solution');
            checked++;
          }
  const fixed = simulate(groups,total,100,1000,'purchases',0.75,'mean',[{id:groups[0].id,fixed:40000}]);
  check(Math.abs(fixed.items.find(c=>c.id===groups[0].id).alloc-40000)<1e-6,'Fixed amount mismatch');
  let rejected=false;
  try {simulate(groups,total,100,1000,'purchases',0.75,'mean',[{id:groups[0].id,fixed:90000}])} catch(e) {rejected=true}
  check(rejected,'Infeasible budget was accepted');
  const imported = infer(importRows('campaign,impressions,clicks,spend,leads,purchases\\nA,10000,100,200,30,10\\nB,20000,150,300,20,8'));
  check(imported.total.records===2 && imported.total.spend===500 && imported.total.purchases===18,'CSV import mismatch');
  const sample = simulate(groups,total,100,50,'purchases',0.75,'mean');
  return {checked,budget:sample.budget,baseline:sample.baseValue,optimized:sample.newValue,gain:sample.gain};
})()
`,context);
console.log('PASS: ' + result.checked + ' budget combinations, fixed-amount constraint, infeasible-budget rejection, CSV import and public-case totals.');
console.log('Same-budget case (50% flexibility; purchases):');
console.log(JSON.stringify(result,null,2));
