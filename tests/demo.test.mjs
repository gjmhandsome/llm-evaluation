import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {cases} from '../examples/cases.ts';
import {evaluate, replay, regressions} from '../src/index.ts';

const root=new URL('../',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL('examples/'+name+'.json',root),'utf8'));
const cli=(...args)=>{
  const result=spawnSync(process.execPath,['examples/demo.ts',...args],{
    env:{}, cwd:root, encoding:'utf8',timeout:5000
  });
  assert.ifError(result.error);
  return result;
};

test('the fixture deliberately trades one correct answer for a new error',async()=>{
  const [a,b]=await evaluate(cases,['baseline','candidate'].map(id=>replay(id,read(id))));
  for(const r of [a,b]){
    assert.equal(r.total,6);
    assert.equal(r.correct,5);
    assert.equal(r.errors,0);
  }
  assert.deepEqual(regressions(a,b),['v1-format']);
  assert.deepEqual(regressions(b,a),['v2-images']);
});

test('regression check changes the exit status and accepts an identical candidate',()=>{
  const demo=cli();
  assert.equal(demo.status,0,demo.stderr);
  assert.match(demo.stdout,/v1-format/);
  const fail=cli('--check');
  assert.equal(fail.status,1);
  assert.match(fail.stdout+fail.stderr,/v1-format/);
  const unchanged=cli('--candidate','examples/baseline.json','--check');
  assert.equal(unchanged.status,0,unchanged.stderr);
});

test('malformed and absent input files cannot produce a passing CLI check',()=>{
  for (const name of ['examples/not-found.json','README.md','package.json']){
    const result=cli('--candidate',name,'--check');
    assert.notEqual(result.status,0);
    assert.doesNotMatch(result.stderr,/node:internal/);
  }
});
