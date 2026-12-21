const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const C=require('../src/core')
const make=require('../src/demo')
const inputs=Object.fromEntries(['controller','display','display-v2'].map(k=>[k,JSON.parse(fs.readFileSync(path.join(__dirname,'../examples',k+'.enet')))]))
const demo=k=>make(C,inputs,k)
const good=()=>demo('normal').s
test('01 直通线接已内交叉的显示板',()=>{
  const s=good()
  assert.equal(C.check(s).status,'ok')
  assert.equal(s.b.pins[1].label,'TX')
  assert.equal(s.b.pins[1].hint,'RX')
  assert.deepEqual(s.b.pins[1].trace,['U2.3 UART_RX'])
  assert.equal(C.propose(s),null)
})
test('02 重复交叉逐针定位',()=>{
  const {s}=demo('cross')
  assert.deepEqual(C.check(s).rows.filter(x=>x.level==='bad').map(x=>[x.p.id,x.q.id,x.text]),
    [['2','3','发送端相接'],['3','2','接收端相接']])
  assert.deepEqual(C.propose(s),['1','2','3','4'])
})
test('03 改版保留旧线束',()=>{
  const {s,baseline}=demo('revision')
  const r=C.reuse(baseline,s.a,s.b)
  assert.equal(r.verdict,'bad')
  assert.deepEqual(r.changes.map(c=>c.side+c.id),['B2','B3'])
  assert.equal(C.check(r.next).bad,2)
})
test('04 预览不改原连接且只动两个信号',()=>{
  const {s}=demo('revision'), map=C.propose(s)
  assert.deepEqual(map,['1','3','2','4'])
  assert.equal(C.check({...s,map}).status,'ok')
  assert.equal(C.check(s).bad,2)
})
test('漏接、锁定与待确认分别处理',()=>{
  const {s}=demo('open')
  assert.equal(C.check(s).rows[2].text,'线束漏接')
  assert.equal(C.propose(s)[2],'3')
  s.locks[2]=true
  assert.equal(C.propose(s),null)
  assert.equal(C.check(demo('unknown').s).status,'wait')
})
test('电源与地反接不自动修正',()=>{
  const {s}=demo('reverse')
  assert.equal(C.check(s).rows[0].text,'电源与地误连')
  assert.equal(C.propose(s),null)
  s.map=['1','4','3','2']
  assert.equal(C.propose(s),null)
})
test('同目标、同网短接和网表空网络不能通过',()=>{
  const s=good();s.map[2]='2'
  assert.equal(C.check(s).rows[1].text,'目标针脚重复')
  s.map[2]='3';s.a.pins[1].net='GND'
  assert.equal(C.check(s).status,'bad')
  s.a.pins[1].net=''
  assert.equal(C.check(s).rows[1].text,'板内网络缺失')
})
test('插头编号非连续时依旧按针号比对',()=>{
  const a=good(),n=good()
  n.a.pins.reverse()
  assert.deepEqual(C.reuse(a,n.a,n.b).next.map,['4','3','2','1'])
  n.a.pins.pop()
  assert.equal(C.reuse(a,n.a,n.b).verdict,'bad')
  n.b.pins[2].id='A11'
  assert.equal(C.reuse(a,n.a,n.b).verdict,'bad')
})
test('自动识别不越权确认，导入时留待用户判断',()=>{
  const a=C.connector(C.parse(inputs.controller),'J1','A')
  assert.ok(a.pins.every(p=>p.role==='?'))
  assert.equal(C.check({...good(),a}).status,'wait')
})
test('电源输出相接、电压名称不一致时均不自动改线',()=>{
  const s=good()
  s.b.pins[0].role='OUT'
  assert.equal(C.check(s).rows[0].text,'电源输出相接')
  s.b.pins[0].role='IN';s.b.pins[0].net='5V'
  assert.equal(C.check(s).status,'wait');assert.equal(C.propose(s),null)
  s.b.pins[0].net='3.3V'
  assert.equal(C.check(s).status,'ok')
})
test('多个串口和单端无芯片连接不授予通过',()=>{
  const s=good()
  s.a.pins.push({role:'TX',label:'TX2',net:'TX2',id:'7',trace:['U1.6']})
  s.map.push('');s.locks.push(false)
  assert.equal(C.propose(s),null)
  s.a.pins[4].role='SKIP'
  assert.equal(C.check(s).status,'ok')
  s.b.pins[2].trace=[]
  assert.equal(C.check(s).status,'wait')
})
test('pins 数组、字典、非数字针号、无名网络',()=>{
  const graph=C.parse({components:[{designator:'J8',pins:[{number:'A2',net:'IO'},{number:'A1',net:''}]},{designator:'U1',pins:{7:{name:'TXD',net:'IO'}}}]})
  const p=C.connector(graph,'J8','A').pins
  assert.equal(p[0].id,'A1');assert.equal(p[0].trace.length,0);assert.equal(p[1].hint,'TX')
})
test('非法结构、重复针号及重复位号拒绝载入',()=>{
  assert.throws(()=>C.parse('{}'))
  assert.throws(()=>C.parse({components:[{pins:[{number:1},{number:1}]}]}))
  assert.throws(()=>C.parse({components:[{ref:'J',pins:['A']},{ref:'J',pins:['B']}]}))
  assert.throws(()=>C.parse({components:[{ref:'J',pins:{1:'A'}},{ref:'J',pins:{1:'B'}}]}))
})
test('穷举四针的全部 24 种线序，正确的只有一组，能自动复查的只有一组',()=>{
  const perm=arr=>arr.length?arr.flatMap((p,i)=>perm(arr.filter((_,j)=>j!==i)).map(q=>[p,...q])):[[]]
  const s=good(),cases=perm(s.map)
  assert.equal(cases.length,24)
  assert.equal(cases.filter(map=>C.check({...s,map}).status==='ok').length,1)
  assert.equal(cases.filter(map=>C.propose({...s,map})).length,1)
})
