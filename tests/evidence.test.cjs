'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const C=require('../src/core')
const make=require('../src/demo')
const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples',name),'utf8'))
const data={controller:read('controller.enet'),display:read('display.enet'),
  mini:read('sparkfun/mini.enet'),ftdi:read('sparkfun/ftdi.enet')}
const demo=k=>make(C,data,k)
const normal=()=>demo('normal').s
const original=['','5','4','','','1'], crossed=['','4','5','','','1']
function withPeer(ref,label,other={}){
  const raw=structuredClone(data.controller)
  const tx=raw.components.gge2.pinInfoMap['2']
  const net=tx.net
  tx.net='AFTER'
  raw.components.other={ref,pins:{7:{net,name:label}}}
  Object.assign(raw.components,other)
  const a=C.connector(C.parse(raw),'J1','主控板')
  const s=normal()
  a.pins.forEach((p,i)=>p.role=s.a.pins[i].role)
  return {...s,a}
}
test('公开板两侧 JP1 的针号、网络和芯片焊盘符合独立对照表',()=>{
  const {s}=demo('public')
  assert.deepEqual(s.a.pins.map(p=>p.net),['DTR','TXO','RXI','VCC','GND','GND'])
  assert.deepEqual(s.b.pins.map(p=>p.net),['GND','CTS','POWER','TXO','RXI','DTR'])
  assert.deepEqual(s.a.pins.slice(1,3).map(p=>[p.label,p.hint,...p.trace]),
    [['RXI','TX','U1.31 PD1(TXD)','JP7.12 12'],['TXO','RX','U1.30 PD0(RXD)','JP7.11 11']])
  assert.deepEqual(s.b.pins.slice(3,5).map(p=>[p.hint,...p.trace]),[['TX','U1.1 TXD'],['RX','U1.5 RXD']])
  assert.deepEqual(s.map,original)
  assert.equal(C.check(s).status,'ok')
  assert.equal(C.propose(s),null)
  assert.equal(s.locks[5],true)
})
test('公开板互换两根信号线，报同发、同收并保持原来的地线',()=>{
  const {s}=demo('public-cross')
  assert.deepEqual(C.check(s).rows.filter(r=>r.level==='bad').map(r=>[r.p.id,r.dest,r.text]),
    [['2','4','发送端相接'],['3','5','接收端相接']])
  assert.deepEqual(C.propose(s),original)
  assert.deepEqual(s.map,crossed)
  s.locks[1]=true
  assert.equal(C.propose(s),null)
})
test('公开板模拟改版只变 B4 与 B5，复查后旧线序仍报错',()=>{
  const {s,baseline}=demo('public-revision')
  const after={...s,map:C.propose(s)}
  const old=C.reuse(baseline,after.a,after.b)
  assert.deepEqual(old.changes.map(c=>c.side+c.id),['B4','B5'])
  assert.deepEqual(after.map,crossed)
  assert.equal(C.check(after).status,'ok')
  assert.equal(old.verdict,'bad')
  assert.equal(C.check(old.next).bad,2)
  assert.deepEqual(old.next.map,original)
  assert.deepEqual(demo('public').s,baseline)
})
test('公开板漏接地线，保留 B 端缺线记录且拒绝改线',()=>{
  const {s}=demo('public')
  s.map[5]=''
  assert.equal(C.check(s).rows[5].text,'线束漏接')
  assert.match(C.check(s).issues[0].text,/JP1\.1.*未连接/)
  assert.equal(C.propose(s),null)
})
test('串联电阻截断路径，手选方向、互换线序、漏线和改版均不能绕过',()=>{
  const {s}=demo('resistor')
  const pin=s.a.pins[1]
  assert.deepEqual(pin.trace,['R1.1'])
  assert.equal(pin.hint,'?')
  assert.equal(C.pathInfo(pin).kind,'intermediate')
  assert.equal(C.check(s).status,'wait')
  assert.equal(C.reuse(normal(),s.a,s.b).verdict,'wait')
  for(const map of [['1','3','2','4'],['1','','3','4']]){
    assert.equal(C.propose({...s,map}),null)
    assert.notEqual(C.check({...s,map}).status,'ok')
  }
})
test('连接器、测试点、未知器件或芯片上无关的引脚均不能证明收发功能',()=>{
  for(const [ref,label] of [['J9','TXD'],['TP1','TX'],['R2','TX'],['U8','VDD'],['U4','TXLED'],['IC8','CAN_TX'],['U5','RX/TX'],['U3','']]){
    const s=withPeer(ref,label)
    assert.equal(C.check(s).status,'wait',ref+label)
    assert.equal(s.a.pins[1].hint,'?')
    assert.equal(C.propose({...s,map:['1','3','2','4']}),null)
  }
})
test('同网上存在两个芯片脚时，即使都叫 TX 也必须核对',()=>{
  for(const name of ['RX','TX','PA0']){
    const s=withPeer('IC3','TX',{U8:{pins:{2:{name,net:'A_UART_TX'}}}})
    assert.equal(s.a.pins[1].hint,'?')
    assert.equal(C.check(s).status,'wait')
  }
})
test('直接芯片脚与人工方向相反，不能自动通过或调整',()=>{
  const s=withPeer('IC3','USART1_RX')
  assert.equal(s.a.pins[1].hint,'RX')
  assert.equal(C.check(s).status,'wait')
  assert.equal(C.propose({...s,map:['1','3','2','4']}),null)
})
test('单个 GPIO 需要人工填写对应方向的复用依据，不能跨方向或跨电阻生效',()=>{
  const s=withPeer('U7','PA9')
  assert.equal(C.check(s).status,'wait')
  const p=s.a.pins[1]
  p.confirmation={role:'TX',note:'原理图 U7.7，固件 USART1_TX'}
  assert.equal(C.check(s).status,'ok')
  p.confirmation.role='RX'
  assert.equal(C.check(s).status,'wait')
  const passive=withPeer('R8','PA9')
  passive.a.pins[1].confirmation={role:'TX',note:'TX'}
  assert.equal(C.check(passive).status,'wait')
})
test('自制板、导入板和公开样例混用时不能通过或自动改线',()=>{
  const s=normal()
  assert.equal(C.connector(C.parse(data.controller),'J1','改名').synthetic,true)
  s.a.synthetic=false;s.a.model='User A'
  assert.equal(C.check(s).status,'wait')
  assert.equal(C.propose({...s,map:['1','3','2','4']}),null)
  s.b.synthetic=false;s.b.model='User B'
  assert.equal(C.check(s).status,'ok')
  assert.equal(C.reuse(normal(),s.a,s.b).verdict,'wait')
  s.a.source='public'
  assert.equal(C.check(s).status,'wait')
})
test('两份专业版 CLI 导出与原始工程摘录的全部 59 个焊盘逐一相符',()=>{
  function rows(raw){
    return C.parse(raw).comps.flatMap(c=>c.pins.map(p=>[c.ref,p.id,p.net,p.label])).sort()
  }
  for(const k of ['mini','ftdi']){
    const expected=read('sparkfun/'+k+'.json')
    assert.deepEqual(rows(data[k]),rows(expected))
    assert.equal(rows(data[k]).length,k==='mini'?38:21)
    for(const raw of [data[k],expected])assert.equal(C.origin(C.connector(C.parse(raw),'JP1',k)),'excerpt')
  }
})
test('旧版只存路径文字的方案可打开，电阻、缺失端点及旧提示不可当作通过',()=>{
  const s=normal()
  for(const b of [s.a,s.b]){
    delete b.source
    for(const p of b.pins)delete p.contacts
  }
  assert.equal(C.check(s).status,'ok')
  s.a.pins[1].trace=['R1.1 TX']
  assert.equal(C.check(s).status,'wait')
  s.a.pins[1].trace=[]
  assert.equal(C.check(s).status,'wait')
})
test('摘要截断前优先提供芯片端点，发现摘要不一致则要求复核',()=>{
  const others=Object.fromEntries(Array.from({length:15},(_,i)=>['R'+i,{pins:{1:'A_UART_TX'}}]))
  const s=withPeer('IC3','TXD',others)
  const p=s.a.pins[1]
  assert.equal(p.trace[0],'IC3.7 TXD')
  assert.equal(p.trace.length,12)
  assert.equal(p.extra,4)
  assert.equal(C.check(s).status,'ok')
  p.trace[0]='R1.1'
  assert.equal(C.check(s).status,'wait')
})
