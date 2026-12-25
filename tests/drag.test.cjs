'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const C=require('../src/core')
const make=require('../src/demo')
const data=Object.fromEntries(['controller','display','display-v2','sparkfun/mini','sparkfun/ftdi']
  .map(k=>[path.basename(k),JSON.parse(fs.readFileSync(path.join(__dirname,'../examples',k+'.enet')))]))
const demo=k=>make(C,data,k).s
const handle=(side,index)=>({side,index})
const move=(s,side,i,end,j)=>C.rewire(s,handle(side,i),handle(end,j))

test('拖红线、拖两侧端点或跨板接线，均一次交换，不改动原方案',()=>{
  const s=demo('cross'),original=structuredClone(s)
  for(const [side,i,end,j] of [['wire',1,'b',1],['wire',1,'a',2],['a',1,'a',2],
    ['b',2,'b',1],['a',2,'b',2],['b',1,'a',1]]){
    const result=move(s,side,i,end,j)
    assert.deepEqual(result,{map:['1','2','3','4'],changed:[1,2],supply:false})
    assert.equal(C.check({...s,map:result.map}).status,'ok')
    assert.deepEqual(s,original)
  }
})

test('拖动两端任意一条锁定线都不能交换，原位松手不产生编辑',()=>{
  for(const i of [1,2]){
    const s=demo('cross')
    s.locks[i]=true
    assert.match(move(s,'wire',1,'b',1).error,/锁定/)
    assert.match(move(s,'b',1,'a',1).error,/锁定/)
    assert.deepEqual(move(s,'wire',1,'b',2),{same:true})
    assert.deepEqual(s.map,['1','3','2','4'])
  }
})

test('空针能从任一侧接回，移到空针后原目标空出',()=>{
  const s=demo('open')
  for(const args of [['wire',2,'b',2],['a',2,'b',2],['b',2,'a',2]]){
    assert.deepEqual(move(s,...args),{map:['1','2','3','4'],changed:[2],supply:false})
  }
  assert.deepEqual(move(s,'wire',1,'b',2).map,['1','3','','4'])
  assert.deepEqual(move(s,'wire',1,'a',2).map,['1','','2','4'])
  assert.deepEqual(move(s,'b',2,'a',1).map,['1','3','','4'])
  assert.match(move(s,'b',2,'b',1).error,/空针/)
})

test('涉及原电源、目标地线或已接电源的另一条线时要求确认',()=>{
  const s=demo('normal')
  for(const args of [['wire',0,'b',1],['wire',2,'b',3],['a',3,'a',0],['b',3,'a',2]]){
    assert.equal(move(s,...args).supply,true)
  }
  s.map=['','1','3','4']
  assert.equal(move(s,'wire',1,'b',1).supply,true)
  s.locks[1]=true
  assert.match(move(s,'wire',1,'b',1).error,/锁定/)
})

test('不猜测重复或缺失的接线，允许将明确选中的错误线移到空针',()=>{
  const s=demo('cross')
  s.map[1]='2'
  assert.match(move(s,'b',1,'b',2).error,/多根线/)
  assert.match(move(s,'wire',3,'b',1).error,/多根线/)
  assert.match(move(s,'wire',1,'b',3).error,/多根线/)
  assert.deepEqual(move(s,'wire',1,'b',2).map,['1','3','2','4'])
  s.map[1]='missing'
  assert.ok(move(s,'wire',1,'b',1).error)
  assert.deepEqual(move(s,'wire',1,'b',2).map,['1','3','2','4'])
})

test('按实际针脚而非图上序号交换，保留排除项、地线和非数字针号',()=>{
  const s=demo('public-cross')
  assert.deepEqual(move(s,'wire',1,'b',4).map,['','5','4','','','1'])
  assert.ok(move(s,'wire',1,'b',1).error)
  assert.ok(move(s,'wire',1,'a',3).error)
  assert.ok(move(s,'wire',1,'b',23).error)
  assert.match(move(s,'wire',1,'b',0).error,/锁定/)
  s.b.pins[4].id='B-05'
  s.map[2]='B-05'
  assert.deepEqual(move(s,'b',4,'b',3).map,['','B-05','4','','','1'])
})
