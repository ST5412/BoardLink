'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const C=require('../src/core')
const uext=require('../examples/direction/uext.json')
const micro=require('../examples/direction/micromod.json')
const from=d=>C.connector(C.parse(d),d.ref,d.title)
const at=(b,id)=>b.pins.find(p=>p.id===String(id))
const one= (label,net='GPIO')=>C.connector(C.parse({components:{
  J9:{pins:{1:net}},U3:{pins:{5:{net,name:label}}}
}}),'J9','测试').pins[0]

test('UEXT1 的五处复用名均不能填充方向，3 脚仅有网络候选',()=>{
  const b=from(uext)
  assert.deepEqual(b.pins.map(p=>p.hint),['?','GND','?','?','?','?','?','?','?','?'])
  for(const id of [3,5,6,7,9,10]){
    const p=at(b,id)
    assert.equal(C.pathInfo(p).configurable,true)
    assert.equal(C.pathInfo(p).ready,false)
    assert.match(C.pathInfo(p).reason,/功能待选/)
    assert.equal(C.suggestion(p),'?')
  }
  assert.match(C.evidence(at(b,3)).join(' '),/网名.*U1TXD.*TX/)
  assert.match(C.evidence(at(b,5)).join(' '),/可选.*U2RXD/)
  assert.doesNotMatch(C.evidence(at(b,9)).join(' '),/候选 TX/)
})
test('只认可明确的串口名，保留有同向网名佐证的 PD1(TXD)',()=>{
  for(const name of ['EMAC_TX','EMAC_RX_ER','U2RXD','CAN1_TX','USB_RX','GPIO17/U1TXD','PA9(USART1_TX)','TX/RX','PA9/SPI_TX/UART_TX','PD1(TXD)','GPIO2|TX','GPIO12_EMAC_TXD0','SPI2_TXD','USB_TXD','RX_LED']){
    const p=one(name)
    assert.equal(p.hint,'?',name)
    assert.equal(C.pathInfo(p).ready,false,name)
  }
  for(const [name,net,direction] of [['PD1(TXD)','TXO','TX'],['PD0(RXD)','RXI','RX'],['TXD','X','TX'],['USART1_RX','N2','RX'],['UART_TX','T','TX']]){
    assert.equal(one(name,net).hint,direction)
  }
})
function session(){
  const a=from(micro)
  const b=C.connector(C.parse(require('../examples/direction/uart-peer.json')),'J5','测试对端')
  for(const [board,roles] of [[a,['GND','TX','RX']],[b,['GND','RX','TX']]]){
    board.pins.forEach((p,i)=>C.chooseRole(board,p,roles[i]))
  }
  for(const p of a.pins.slice(1))C.confirm(a,p,'已核实当前 UART 板包')
  return {a,b,map:['1','3','2'],locks:[true,false,false]}
}
test('MicroMod J2.17 和 19 的引脚表与板包定义相反，不能用手选、保存或漏接绕过',()=>{
  const s=session()
  for(const p of s.a.pins.slice(1)){
    const refs=micro.references[p.id]
    for(const [k,v] of Object.entries(refs))C.setReference(s.a,p,k,v)
    C.confirm(s.a,p,'人工选择同引脚表')
    assert.equal(C.suggestion(p),'?')
    assert.equal(C.pathInfo(p).conflict,true)
    assert.match(C.evidence(p).join(' '),new RegExp('引脚表 '+refs.sheet+'.*板包 '+refs.firmware))
  }
  assert.deepEqual(C.check(s).rows.slice(1).map(r=>r.level),['wait','wait'])
  assert.equal(C.propose(s),null)
  const round=C.restore(JSON.parse(JSON.stringify(s)))
  assert.equal(C.propose(round),null)
  assert.equal(C.check(round).wait,2)
  round.map[1]=''
  assert.equal(C.propose(round),null)
  assert.equal(C.reuse(s,round.a,round.b).verdict,'wait')
})
test('手工复核只在指定方向、针位和端点生效，反向和来源编辑均清空旧依据',()=>{
  const s=session(),p=at(s.a,17)
  assert.deepEqual(C.propose(s),['1','2','3'])
  C.chooseRole(s.a,p,'RX')
  assert.equal(p.confirmation,undefined)
  C.chooseRole(s.a,p,'TX')
  assert.equal(C.propose(s),null)
  C.confirm(s.a,p,'应用 UART1 TX')
  C.setReference(s.a,p,'sheet','TX')
  assert.equal(p.confirmation,undefined)
  C.confirm(s.a,p,'应用 UART1 TX')
  assert.deepEqual(C.propose(s),['1','2','3'])
  C.setReference(s.a,p,'firmware','RX')
  assert.equal(C.propose(s),null)
  C.setReference(s.a,p,'firmware','TX')
  assert.equal(C.propose(s),null)
  C.confirm(s.a,p,'按实际板包重核')
  assert.deepEqual(C.propose(s),['1','2','3'])
})
test('同号针端点、网、接口、针号改变时旧确认作废，基准保持不变',()=>{
  const old=session()
  old.map=['1','2','3']
  for(const alter of [
    (b,p)=>{p.contacts[0].id='55';p.trace[0]='U2.55 PB31(SER5_0)'},
    (b,p)=>{p.net='NEW'}, b=>{b.ref='J12'}, (b,p)=>{p.id='18'},
    (b,p)=>{p.label='新版标识'}
  ]){
    const s=structuredClone(old),p=at(s.a,17)
    alter(s.a,p)
    const r=C.reuse(old,s.a,s.b)
    const q=r.next.a.pins[1]
    assert.equal(q.role,'?')
    assert.equal(q.confirmation,undefined)
    assert.match(C.pathInfo(q).reason,/已过期/)
    assert.ok(r.changes.some(c=>c.side==='A'&&c.id==='17'))
    assert.notEqual(r.verdict,'ok')
    const saved=C.restore(JSON.parse(JSON.stringify(s)))
    assert.equal(saved.a.pins[1].role,'?')
    assert.equal(C.propose({...saved,map:['1','3','2']}),null)
    assert.equal(C.check(old).status,'ok')
  }
})
test('旧存档明确方向与人工说明可恢复，未知提示不得沿用，重算旧版地线提示',()=>{
  const s=session()
  for(const b of [s.a,s.b])for(const p of b.pins)delete p.decision
  const restored=C.restore(structuredClone(s))
  assert.deepEqual(C.propose(restored),['1','2','3'])
  const p=at(s.a,17)
  delete p.confirmation
  p.hint='TX'
  const a=C.restore(s)
  assert.equal(at(a.a,17).role,'?')
  assert.equal(at(a.a,17).hint,'?')
  assert.equal(C.propose(a),null)
  const old=from(uext)
  at(old,5).hint='RX'
  at(old,5).role='RX'
  at(old,6).hint='GND'
  const rev=C.restore({...s,a:old,map:Array(10).fill(''),locks:Array(10).fill(false)})
  assert.equal(at(rev.a,5).role,'?')
  assert.equal(C.suggestion(at(rev.a,6)),'?')
})
test('导入重新选取同号针可见过期提示，重新核实可用，改线预览不抹去有效确认',()=>{
  const s=session(),a=from(micro)
  at(a,17).net='RENAMED'
  C.markChanges(s.a,a)
  assert.match(C.pathInfo(at(a,17)).reason,/已过期/)
  assert.equal(at(a,19).review,undefined)
  for(const [i,p] of a.pins.entries()){
    C.chooseRole(a,p,s.a.pins[i].role)
    if(C.signal(p.role))C.confirm(a,p,'已核实当前串口')
  }
  const next=C.reuse(s,a,s.b).next
  assert.deepEqual(C.propose(next),['1','2','3'])
  assert.equal(C.check({...next,map:C.propose(next)}).status,'ok')
})
test('拒绝不合法的证据来源、角色与伪造输入',()=>{
  const s=session(),p=at(s.a,17)
  for(const references of [{firmware:'SKIP'},{sheet:'<b>'},{other:'TX'},'TX',null,[]]){
    p.references=references
    assert.throws(()=>C.restore(s))
  }
  delete p.references
  p.decision.via='forged'
  assert.throws(()=>C.restore(s))
})
test('两侧资料同时冲突、未接入及重复目标都保留核对依据',()=>{
  const s=session(),a=at(s.a,17),b=at(s.b,3)
  for(const [board,p] of [[s.a,a],[s.b,b]]){
    C.setReference(board,p,'sheet','TX')
    C.setReference(board,p,'firmware','RX')
    assert.equal(p.hint,'?')
  }
  for(const map of [s.map,['1','','2'],['1','3','3']]){
    const r=C.check({...s,map})
    assert.equal([...r.rows,...r.issues].filter(t=>t.text.includes('资料冲突')).length,2)
    assert.equal(C.propose({...s,map}),null)
  }
})
test('板包与明确芯片方向相反时，批量填入和改线均被拦截',()=>{
  const s=session(),p=at(s.b,3)
  C.chooseRole(s.b,p,'?')
  assert.equal(C.suggestion(p),'TX')
  C.setReference(s.b,p,'firmware','RX')
  assert.throws(()=>C.chooseRole(s.b,p,'TX','hint'))
  assert.equal(C.suggestion(p),'?')
  C.chooseRole(s.b,p,'TX')
  assert.equal(C.pathInfo(p).conflict,true)
  assert.equal(C.propose(s),null)
})
test('板卡改名不会误清空复用依据，连接器标号变化则必须复核',()=>{
  const s=session()
  s.a.title='自定义名称'
  assert.deepEqual(C.propose(s),['1','2','3'])
  s.a.ref='J4'
  assert.equal(C.propose(s),null)
  assert.equal(C.check({...s,map:['1','2','3']}).status,'wait')
})
test('手填说明不能越过模糊的多芯片、非串口专用端点或断开的路径',()=>{
  for(const label of ['CAN_TX','EMAC_TXD0','USB_RX','VDD','TX/RX']){
    const p=one(label)
    p.role='TX'
    p.confirmation={role:'TX',note:'仅为测试'}
    assert.equal(C.pathInfo(p).ready,false)
  }
  const p=at(from(uext),8)
  p.role='TX'
  p.confirmation={role:'TX',note:'仅为测试'}
  assert.equal(C.pathInfo(p).ready,false)
  const s=session()
  at(s.a,17).trace=[]
  assert.equal(C.propose(s),null)
})
test('可打开的 MicroMod 样例保留两处待核实，只有按实核对后才允许预览',()=>{
  const saved=require('../examples/direction/micromod-conflict.bl.json')
  const s=C.restore(structuredClone(saved.s))
  assert.equal(saved.format,'BoardLink/1')
  const r=C.check(s)
  assert.deepEqual([r.bad,r.wait,r.referenceConflicts],[0,2,2])
  assert.equal(C.propose(s),null)
  for(const p of s.a.pins.slice(1)){
    assert.deepEqual(p.references,micro.references[p.id])
    C.setReference(s.a,p,'firmware',p.references.sheet)
  }
  assert.equal(C.propose(s),null)
  for(const p of s.a.pins.slice(1))C.confirm(s.a,p,'模拟已核实方向，仅用于测试')
  assert.deepEqual(C.propose(s),['1','2','3'])
})
