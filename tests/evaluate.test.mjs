import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate, regressions, replay} from '../src/index.ts';

const cases = [
  {id:'one',prompt:'First letter?', expected:'A'},
  {id:'two',prompt:'Second letter?', expected:'B'},
];
const prices = {inputPerMillion:2,outputPerMillion:5};
const usage = {inputTokens:100,outputTokens:20};
const fixture = [{id:'one', output:' A\n', usage}, {id:'two', output:'b',usage}];
const model = (generate,pricing = prices) => ({id:'custom',generate,pricing});

test('same questions, exact match with trimmed edges, latency and USD cost', async () => {
  const seen=[];
  const [a,b]=await evaluate(cases,[replay('a',fixture,prices),model(async (prompt,id,signal)=>{
    assert.ok(signal instanceof AbortSignal);
    seen.push([prompt,id]);
    await new Promise(resolve=>setTimeout(resolve,4));
    return {output:id==='one'?'A':'B',usage};
  })]);
  assert.deepEqual(seen,cases.map(q=>[q.prompt,q.id]));
  assert.equal(a.total,2);
  assert.equal(a.correct,1);
  assert.equal(a.accuracy,.5);
  assert.equal(a.errors,0);
  assert.deepEqual(a.usage,{inputTokens:200,outputTokens:40});
  assert.ok(Math.abs(a.costUsd-.0006)<1e-12);
  assert.ok(Math.abs(a.rows[1].costUsd-.0003)<1e-12);
  assert.equal(b.accuracy,1);
  assert.ok(b.meanLatencyMs > 0);
  assert.ok(Math.abs(b.meanLatencyMs - b.rows.reduce((n,row)=>n+row.latencyMs,0)/2)<1e-6);
});

test('one unknown usage makes totals unknown, but the known row remains useful', async () => {
  const [result] = await evaluate(cases,[replay('partial',[fixture[0],{id:'two',output:'B'}],prices)]);
  assert.equal(result.usage,null);
  assert.equal(result.costUsd,null);
  assert.ok(result.rows[0].costUsd>0);
  assert.equal(result.rows[1].costUsd,null);
  assert.equal(result.accuracy,1);
});

test('missing pricing is distinct from confirmed zero cost', async () => {
  const [unknown,free]=await evaluate(cases,[replay('unknown',fixture),
    replay('free',fixture,{inputPerMillion:0,outputPerMillion:0})]);
  assert.equal(unknown.usage.inputTokens,200);
  assert.equal(unknown.costUsd,null);
  assert.equal(free.costUsd,0);
});

test('equal accuracy can hide a regression, even with reordered inputs', async () => {
  const [a]=await evaluate(cases,[replay('a',fixture)]);
  const [b]=await evaluate([...cases].reverse(),[replay('b',[{id:'two',output:'B'},{id:'one',output:'C'}])]);
  assert.equal(a.accuracy,b.accuracy);
  assert.deepEqual(regressions(a,b),['one']);
  assert.deepEqual(regressions(b,a),['two']);
  assert.deepEqual(regressions(a,a),[]);
});

test('comparisons reject missing cases or changed references and prompts', async () => {
  const [a] = await evaluate(cases,[replay('a',fixture)]);
  for(const changed of [cases.slice(0,1),[{...cases[0],expected:'z'},cases[1]],
    [cases[0],{...cases[1],prompt:'new question'}]]) {
    const [b] = await evaluate(changed,[replay('b',fixture)]);
    assert.throws(()=>regressions(a,b));
  }
});

test('generation failure is counted, sanitized and isolated from other questions', async () => {
  const [baseline,broken] = await evaluate(cases,[replay('a',fixture),model((_,id)=>{
    if(id==='one') throw new Error('private provider body');
    return {output:'B',usage};
  })]);
  assert.deepEqual(broken.rows.map(r=>r.status),['error','pass']);
  assert.equal(broken.errors,1);
  assert.equal(broken.accuracy,.5);
  assert.equal(broken.costUsd,null);
  assert.equal(broken.rows[0].output,null);
  assert.doesNotMatch(JSON.stringify(broken),/private provider body/);
  assert.deepEqual(regressions(baseline,broken),['one']);
});

test('a stalled provider receives an abort and cannot block the report', {timeout:3000},async()=>{
  let aborted=false;
  const [r]=await evaluate(cases.slice(0,1),[model((_,__,signal)=>new Promise(()=>{
    signal.addEventListener('abort',()=>{aborted=true;});
  }))],{timeoutMs:25});
  assert.equal(aborted,true);
  assert.equal(r.errors,1);
  assert.match(r.rows[0].error,/timed out/i);
  assert.equal(r.accuracy,0);
});

test('replay lookup uses IDs and reports a missing response instead of shifting rows',async()=>{
  const [r]=await evaluate(cases,[replay('partial',[{id:'two',output:'B'}])]);
  assert.deepEqual(r.rows.map(row=>row.status),['error','pass']);
  assert.equal(r.total,2);
});

test('rejects unusable datasets and pricing before running a model',async()=>{
  let called=false;
  const x=model(()=>{ called=true; return {output:'A'}; });
  for (const data of [[],[cases[0],cases[0]],[{...cases[0],expected:' '}],[{...cases[0],prompt:''}]]) {
    await assert.rejects(async()=>evaluate(data,[x]));
  }
  await assert.rejects(async()=>evaluate(cases,[x,x]));
  await assert.rejects(async()=>evaluate(cases,[]));
  await assert.rejects(async()=>evaluate(cases,[x],{timeoutMs:0}));
  await assert.rejects(async()=>evaluate(cases,[model(x.generate,{...prices,outputPerMillion:-4})]));
  assert.equal(called,false);
});

test('malformed replay data and invalid metering never produce an invented cost',async()=>{
  assert.throws(()=>replay('alias',[fixture[0],fixture[0]]));
  for(const bad of [-1,Infinity,1.2,Number.MAX_SAFE_INTEGER+1]){
    const response={...fixture[0],usage:{...usage,outputTokens:bad}};
    assert.throws(()=>replay('bad',[response]));
    const [r]=await evaluate(cases,[model(()=>response)]);
    assert.equal(r.errors,2);
    assert.equal(r.costUsd,null);
  }
});

test('an unsafe token total becomes unknown without losing valid row counts',async()=>{
  const [r] = await evaluate(cases,[model(()=>({
    output:'A',usage:{inputTokens:Number.MAX_SAFE_INTEGER,outputTokens:1},
  }))]);
  assert.equal(r.usage,null);
  assert.equal(r.costUsd,null);
  assert.equal(r.rows[0].usage.inputTokens,Number.MAX_SAFE_INTEGER);
});

test('mutating fixture data after replay creation cannot alter a comparison',async()=>{
  const inputs=structuredClone(fixture);
  const pricing={...prices};
  const cached=replay('stored',inputs,pricing);
  inputs[0].output='changed';
  inputs[0].usage.inputTokens=0;
  pricing.inputPerMillion=0;
  const [r]=await evaluate(cases,[cached]);
  assert.equal(r.rows[0].status,'pass');
  assert.equal(r.usage.inputTokens,200);
  assert.ok(Math.abs(r.costUsd-.0006)<1e-12);
});
