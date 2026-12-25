'use strict'
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const short=(t,n=16)=>String(t).length>n?String(t).slice(0,n-1)+'…':String(t)
const roleName={TX:'TX',RX:'RX',IN:'V IN',OUT:'V OUT',GND:'GND','?':'待确认',SKIP:'排除'}
const refPin=(board,p)=>board.ref+'.'+p.id
function wireCurve(x,y,u,z){
  const offset=Math.abs(z-y)>=112?Math.sign(y-z)*78:0
  const bend=(u-x)/384
  return `M${x} ${y} C${x+(175+offset)*bend} ${y} ${u-(175-offset)*bend} ${z} ${u} ${z}`
}
function wiring(s,res,selected=-1,print=false){
  const width=800,start=50,pitch=56
  const showB=s.b.pins.filter(p=>p.role!=='SKIP'||s.map.includes(p.id))
  const rows=res.rows.filter(r=>r.level!=='skip')
  const height=Math.max(2,showB.length,rows.length)*pitch+44
  const pos=(i,n)=>start+i*pitch+Math.max(0,(height-44-n*pitch)/2)
  const bg=(flip,board)=>{
    const off=flip?width-208:12
    let items=''
    for(let i=0;i<2;i++)for(let j=0;j<2;j++){
      const x=i?182:14,y=j?height-24:24
      items+=`<circle cx="${x}" cy="${y}" r="5" fill="#c3be92"/><circle cx="${x}" cy="${y}" r="2.6" fill="#183d3c"/>`
    }
    return `<g transform="translate(${off},0)">
      <rect y="10" width="196" height="${height-20}" rx="12" fill="url(#${flip?'pcbB':'pcbA'})" stroke="#133e45"/>
      <rect x="5" y="15" width="186" height="${height-30}" rx="9" stroke="#e4fff6" stroke-opacity=".19" fill="none"/>
      <rect x="18" y="28" width="160" height="${height-56}" fill="url(#grid)"/>${items}</g>`
  }
  const pin=(p,y,right,index)=>{
    const x=right?592:208,dir=right?1:-1
    const textX=x+dir*147,tx=right?'end':'start'
    const tag=p.role==='SKIP'?'#a0b9be':'#f4ffff'
    const port=print?'':`data-port="${right?'b':'a'}" data-index="${index}"`
    return `<g ${port}><path d="M${x} ${y}h${dir*31}l${dir*10} -10h${dir*9}" stroke="#77c4b8" stroke-width="2" fill="none" opacity=".6"/>
    <rect x="${x+(right?8:-36)}" y="${y-13}" width="28" height="26" rx="4" fill="#102935" stroke="#679d99"/>
    <text x="${x+dir*22}" y="${y+5}" fill="#f6e7bf" font-size="${p.id.length>2?10:14}" text-anchor="middle">${E(short(p.id,4))}</text>
    <circle cx="${x}" cy="${y}" r="7.5" stroke="#835e16" fill="#ffdc88"/><circle cx="${x}" cy="${y}" r="3.5" fill="#604921"/>
    <text x="${textX}" y="${y-1}" font-size="16" font-weight="700" text-anchor="${tx}" fill="${tag}">${roleName[p.role]}</text>
    <text x="${textX}" y="${y+15}" font-size="11.5" text-anchor="${tx}" fill="#bee0df">${E(short(p.net||'无网络',15))}</text>
    ${print?'':`<circle class="port-ring" cx="${x}" cy="${y}" r="13" fill="none"/>
    <rect class="port-hit" x="${x-(right?18:46)}" y="${y-24}" width="64" height="48" fill="transparent"/>`}</g>`
  }
  // Separate the crossing points of long diagonals. Keep the selected wire on top.
  const priority=r=>r.i===selected?3:r.level==='bad'?2:r.level==='wait'?1:0
  const wires=rows.map((r,i)=>({r,i})).sort((a,b)=>priority(a.r)-priority(b.r)).map(({r,i})=>{
    const {level,p,q}=r
    const y=pos(i,rows.length),z=q?pos(showB.indexOf(q),showB.length):y
    const color=level==='bad'?'#e34d3f':level==='wait'?'#ba7911':p.role==='GND'?'#5d7387':p.role==='IN'||p.role==='OUT'?'#d79727':'#009982'
    const offset=Math.abs(z-y)>=pitch*1.5?Math.sign(y-z)*78:0
    const d=q?wireCurve(208,y,592,z):`M208 ${y}H394`
    const label=level==='bad'?'!':level==='wait'?'?':p.role==='TX'||p.role==='OUT'?'→':p.role==='RX'||p.role==='IN'?'←':'⏚'
    const x=263+offset*.294,ly=y+(z-y)*.039
    return `<g class="wire${!print&&s.locks[r.i]?' fixed':''}" ${print?'':`data-act="focus" data-i="${r.i}"`}><title>${E(p.id+' → '+(r.dest||'未接')+' '+r.text+(s.locks[r.i]?' · 已锁定':''))}</title>
    <path d="${d}" fill="none" stroke="#f5f9fb" stroke-width="10"/>
    <path d="${d}" fill="none" stroke="${color}" stroke-width="${selected===r.i?6:3.6}" stroke-linecap="round" ${q&&level!=='wait'?'':'stroke-dasharray="7 6"'}/>
    <path d="${d}" fill="none" stroke="transparent" stroke-width="21"/>
    <g ${print?'':`data-wire="${r.i}" tabindex="0" role="button" aria-label="${E(p.id+' 脚 '+r.text)}"`}>
    <circle cx="${x}" cy="${ly}" r="11" fill="#fff" stroke="${color}" stroke-width="1.8"/>
    <text x="${x}" y="${ly+5.1}" fill="${color}" text-anchor="middle" font-size="15" font-weight="bold">${label==='⏚'?'−':label}</text></g>
    ${!print&&s.locks[r.i]?`<g transform="translate(232 ${y})"><circle r="10" fill="#edf2f5"/><path d="M-3 0v-3a3 3 0 0 1 6 0v3" fill="none" stroke="#385262" stroke-width="1.6"/><rect x="-5" y="-1" width="10" height="7" rx="1.5" fill="#385262"/></g>`:''}
    ${!q?`<text x="406" y="${y+5}" font-size="13" fill="${color}">${E(r.dest?'无此针':'未连接')}</text>`:''}</g>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 ${height}" class="drawing" style="font-family:Consolas,'Microsoft YaHei',sans-serif" aria-label="从 A 到 B 的逐针接线图">
  <defs><linearGradient id="pcbA" x2=".8" y2="1"><stop stop-color="#126659"/><stop offset="1" stop-color="#08443f"/></linearGradient>
  <linearGradient id="pcbB" x2=".8" y2="1"><stop stop-color="#1c5971"/><stop offset="1" stop-color="#133b55"/></linearGradient>
  <pattern id="grid" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".85" fill="white" fill-opacity=".12"/></pattern></defs>
  ${bg(false,s.a)}${bg(true,s.b)}${wires}${rows.map((r,i)=>pin(r.p,pos(i,rows.length),false,r.i)).join('')}${showB.map((p,i)=>pin(p,pos(i,showB.length),true,s.b.pins.indexOf(p))).join('')}</svg>`
}
