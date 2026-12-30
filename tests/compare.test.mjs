import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { compare } from '../compare.ts';
import { cases } from '../examples/cases.ts';

const cwd = new URL('../',import.meta.url);
const read = name => JSON.parse(readFileSync(new URL('examples/' + name + '.json',cwd),'utf8'));
const cli = (args,input='') => spawnSync(process.execPath,['compare.ts',...args],{cwd,encoding:'utf8',timeout:8000,input});
const replay = () => ({cases: structuredClone(cases),baseline:read('baseline'),candidate:read('candidate')});

test('the retrieval export exposes three improvements and three regressions at a flat score',async () => {
  const report = await compare(read('retrieval'));
  assert.deepEqual([report.total,report.baseline,report.candidate],[12,6,6]);
  assert.deepEqual(report.regressions,['force-markdown','local-file','preview-v1']);
  assert.deepEqual(report.improvements,['encrypt-output','alphabetical','embedded']);
  assert.equal(report.pass,false);
  const review = cli(['examples/retrieval.json','--json','--check']);
  assert.equal(review.status,1,review.stderr);
  assert.deepEqual(JSON.parse(review.stdout),report);
  assert.equal(cli(['examples/retrieval.json']).status,0);
});

test('file and stream inputs match by ID regardless of order and keep prompt and answers private',async () => {
  const data = replay();
  data.candidate.reverse();
  data.cases[0].prompt = 'private prompt';
  data.cases[0].expected = 'private reference';
  data.candidate[0].output = 'private answer';
  const expected = await compare(data);
  for (const json of [true,false]) {
    const stream = cli(json ? ['--json','-'] : ['-'],JSON.stringify(data));
    assert.equal(stream.status,0,stream.stderr);
    assert.doesNotMatch(stream.stdout + stream.stderr,/private|Leafnote|JSON|Markdown/);
    if (json) assert.deepEqual(JSON.parse(stream.stdout),expected);
  }
  const files = cli(['--cases','-','--baseline','examples/baseline.json','--candidate','examples/candidate.json','--json'],JSON.stringify(cases));
  assert.equal(files.status,0,files.stderr);
  const report = JSON.parse(files.stdout);
  assert.deepEqual(report.regressions,['v1-format']);
  assert.deepEqual(report.improvements,['v2-images']);
});

test('an unchanged imperfect baseline passes a regression check', async () => {
  const data = replay();
  data.candidate = [...data.baseline].reverse();
  const result = cli(['--check','--json','-'],JSON.stringify(data));
  assert.equal(result.status,0,result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.candidate,5);
  assert.equal(summary.pass,true);
  assert.deepEqual(summary.regressions,[]);
});

test('unknown fields, missing, extra, duplicate or unsafe IDs and impossible usage fail before scoring', async () => {
  for (const mutate of [
    data=>data.cases[0].id='private\nvalue', data=>data.cases[0].id=data.cases[1].id,
    data=>data.baseline.pop(), data=>data.candidate.push(data.candidate[0]),
    data=>data.baseline[1].id=data.baseline[0].id, data=>data.candidate[0].id='unknown',
    data=>data.baseline[0].usage.inputTokens=-1, data=>data.candidate[0].output=null,
    data=>data.cases[0].extra=true, data=>data.candidate[0].usage=null,
    data=>data.cases[0].expected=' ',data=>data.cases=[],data=>data.baseline[1].usage.extra=0,
  ]) {
    const value = replay();
    mutate(value);
    await assert.rejects(compare(value));
  }
  for (const [args,input] of [[['-'],'private'], [['--cases','-','--candidate','-','--baseline','-'],''],
      [['-'],' '.repeat(4 * 1024 * 1024 + 1)], [['examples/nosuch.json'],''], [[], '']]) {
    const failure = cli(args,input);
    assert.equal(failure.status,2);
    assert.doesNotMatch(failure.stderr, /private|nosuch|at file:/);
    assert.equal(failure.stdout,'');
  }
});
