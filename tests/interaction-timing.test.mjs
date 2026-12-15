import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {interactionTiming,boundedRippleDuration,appendRipple} from '../src/lib/interaction-timing.ts';
test('finite interaction timing matches the existing design-system token scale',()=>{
 const css=readFileSync('src/ui/vitrina/tokens.css','utf8');
 for(const [key,value] of Object.entries(interactionTiming)){
  assert.ok(value<=400,key);
  if(key!=='max')assert.match(css,new RegExp('--vt-motion-'+key+':'+value+'ms;'));
 }
});
test('ripple duration is bounded and invalid units use the canonical default',()=>{
 for(const [input,expected] of [['600ms','400ms'],['0ms','80ms'],['280ms','280ms'],['1s','280ms'],['NaN','280ms'],['-10ms','280ms']])assert.equal(boundedRippleDuration(input),expected);
});
test('rapid interactions keep at most three visual waves without mutating prior state',()=>{
 let waves=[];for(let i=0;i<100;i++){const previous=waves;waves=appendRipple(waves,i);assert.ok(waves.length<=3);assert.notEqual(waves,previous);}
 assert.deepEqual(waves,[97,98,99]);
});
