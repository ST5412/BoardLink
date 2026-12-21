'use strict'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const core = require('../src/core')
const [side,file] = process.argv.slice(2)
const graph=core.parse(fs.readFileSync(file,'utf8'))
if(['mini','ftdi'].includes(side)){
  const snapshot=core.parse(require('../examples/sparkfun/'+side+'.json'))
  const contacts=g=>g.comps.flatMap(c=>c.pins.map(p=>[c.ref,p.id,p.label,p.net]))
  const compared=g=>contacts(g).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en'))
  assert.deepEqual(compared(graph),compared(snapshot))
  console.log('Verified '+contacts(graph).length+' JP1-related pads on '+side)
  return
}
const ref=side==='A'?'J1':'J2'
const mcu=side==='A'?'U1':'U2'
const board=core.connector(graph,ref,'test')
const tx=['UART_TX','UART_RX'],roles=side==='B'?[1,3,2,4]:[1,2,3,4]
const names=['VDD',...tx,'GND']
assert.deepEqual(board.pins.map(p=>p.id),['1','2','3','4'])
assert.equal(new Set(board.pins.map(p=>p.net)).size,4)
board.pins.forEach((p,i)=>{
  assert.ok(p.net)
  assert.deepEqual(p.trace,[mcu+'.'+roles[i]+' '+names[roles[i]-1]])
})
console.log('Verified four endpoints on '+side)
