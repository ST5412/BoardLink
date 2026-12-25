'use strict'
const C=BoardLink, $=id=>document.getElementById(id)
const examples={cross:'重复交叉',normal:'正确直通',revision:'旧线束遇到改版',open:'信号漏接',reverse:'电源地线反接',unknown:'方向待确认',resistor:'串联电阻待核'}
const sparkExamples={public:'公开板 · 原始接线','public-cross':'公开板 · 互换收发','public-revision':'公开板 · 模拟改版'}
const source=b=>C.origin(b)==='test'?'自制测试':b.source==='simulation'?'模拟改版':b.source==='public'?'公开工程':b.source==='excerpt'?'接口摘录':b.source==='import'?'本地导入':'旧版方案'
const sourceTitle=()=>C.origin(s.a)!==C.origin(s.b)?'来源混用':C.origin(s.a)==='public'?'SparkFun · JP1':source(s.a)
function pathLabel(p){
  const info=C.pathInfo(p)
  if(!info.conflict&&(!C.signal(p.role)&&p.role!=='?'||p.role==='?'&&C.suggestion(p)==='GND'))return ''
  const note=p.confirmation?' · '+E(p.confirmation.note):''
  const text=info.kind==='chip'&&!info.ready?'已到芯片 · '+info.reason:info.reason
  return `<small class="pathlabel ${info.ready?'direct':'uncertain'}">${E(text)}${note}</small>`
}
function facts(p){
  return C.evidence(p).map(t=>`<small class="fact">${E(t)}</small>`).join('')
}
function firstReview(){
  return ['a','b'].find(k=>s[k].pins.some(p=>p.role!=='SKIP'&&C.pathInfo(p).conflict))||
    ['a','b'].find(k=>s[k].pins.some(p=>p.role==='?'||C.signal(p.role)&&!C.pathInfo(p).ready))||'a'
}
const levels={ok:'符合规则',bad:'接线冲突',wait:'待确认',skip:'已排除'}
const copy=x=>JSON.parse(JSON.stringify(x))
const options=(o,val)=>Object.entries(o).map(([k,v])=>`<option ${val===k?'selected':''} value="${E(k)}">${E(v)}</option>`).join('')
const btn=(act,t,cl='',attr='')=>`<button data-act="${act}" class="${cl}" ${attr}>${t}</button>`
const flag=(level,t)=>`<span class="flag ${level}">${E(t||levels[level])}</span>`
const tag=p=>E(roleName[p?.role]||'—')
const sideName=k=>k==='a'?'A':'B'
let {s,baseline}=makeDemo(C,EXAMPLES),example='cross',preview=null,selected=-1,history=[],timer
let draft=null,upload='',view='pins',dirty=false,cancelDrag=null
function notify(msg){
  if($('modal').open){
    let error=$('dialog-error')
    if(!error){ error=document.createElement('p');error.id='dialog-error';error.className='msg bad';document.querySelector('.modalbody').append(error) }
    error.textContent=msg;error.scrollIntoView({block:'nearest'});return
  }
  $('toast').textContent=msg;$('toast').classList.add('show')
  clearTimeout(timer);timer=setTimeout(()=>$('toast').classList.remove('show'),3200)
}
function record(){
  history.push(copy({s,baseline,example}));if(history.length>20)history.shift()
  example='';preview=null;dirty=true
}
function reset(data,k=''){
  if(history.length||dirty) record()
  s=data.s;baseline=data.baseline;preview=null;selected=-1;example=k;dirty=!k
  view=baseline?'compare':'pins'
  render()
}
function state(){return preview?{...s,map:preview}:s}
function boardlabel(k){
  const b=s[k]
  return `<div class="boardtag"><span class="letter ${k}">${sideName(k)}</span><div><b title="${E(b.title)}">${E(b.title)}</b><small>${E(b.ref)} · ${b.pins.length} 针 · ${source(b)}</small></div><div class="spacer"></div>${btn('config','引脚','plain',`data-side="${k}"`)}${btn('import','导入','outline',`data-side="${k}"`)}</div>`
}
const what=(p)=>`${E(p.net||'未连网')}<small>${E(p.trace[0]||'无同网器件')}</small>${pathLabel(p)}`
function endpoint(b,p){
  if(!p)return '未连接'
  return `${E(refPin(b,p))} · ${tag(p)}`
}
function evidence(b,p){
  if(!p)return '线束未接至有效针脚'
  return `<div class="trace"><b>${endpoint(b,p)}</b><span>标识 ${E(p.label||'—')}　网络 ${E(p.net||'空')}</span><span class="mono">${p.trace.length?p.trace.map(E).join(' · '):'未找到同网器件'}${p.extra?' 等另 '+E(p.extra)+' 个端点':''}</span>${facts(p)}${pathLabel(p)}</div>`
}
function referenceWarning(r){
  return r.referenceConflicts? `${r.referenceConflicts} 个针脚的方向资料不一致。请核对实际板包与引脚用途，暂不建议换线。`:''
}
function resultPanel(r){
  const cur=r.rows[selected],map=C.propose(s)
  const faults=r.rows.filter(x=>['bad','wait'].includes(x.level))
  const title=r.bad?`${r.bad} 项冲突${r.wait?' · '+r.wait+' 项待确认':''}`:r.wait?`${r.wait} 项待确认`:'接线检查通过'
  const desc=referenceWarning(r)||(preview?'本次预览未改动原线序。':r.status==='ok'?'在所选 UART 规则下未发现冲突。':map?'两端均已确认，可调整信号线。':r.wait?'待核实的路径不会自动改线。':'请按针号核对连接及引脚用途。')
  return `<div class="panel results">
    <div class="between"><h2>${preview?'模拟复查':'检查结果'}</h2><small>实时分析</small></div>
    <div class="summary ${r.status}"><span class="mark">${r.status==='ok'?'✓':r.bad?'!':'?'}</span><div><strong>${title}</strong><small>${desc}</small></div></div>
    <div class="messages">
    ${r.issues.map(i=>`<p class="msg ${i.level}">${E(i.text)}</p>`).join('')}
    ${faults.map(row=>btn('focus',`<b>${E(row.text)}</b><small>${endpoint(s.a,row.p)}　↔　${endpoint(s.b,row.q)}</small>`,'fault '+row.level+(selected===row.i?' current':''),`data-i="${row.i}"`)).join('')}
    ${cur?`<div class="evidence"><div class="between"><b>同网端点</b>${btn('deselect','收起','plain')}</div>${evidence(s.a,cur.p)}${evidence(s.b,cur.q)}</div>`:''}
    ${!cur&&r.status==='ok'?`<p class="okdesc">两条串口信号均为 TX → RX。点击图中的任意连线，查看针号、网络和芯片引脚。</p>`:''}
    ${!preview&&s.before?`<p class="okdesc">已应用改线，报告中保留变更前后的针号。</p>`:''}
    </div>
    ${map?`<div class="fix"><b>${preview?'预览线序':'改线建议'}</b> <span> · 保留电源与地线</span>
      ${map.map((v,i)=>v===s.map[i]?'':`<div>${E(refPin(s.a,s.a.pins[i]))}　${E(s.map[i]?s.b.ref+'.'+s.map[i]:'未接')} <span>→</span> <b>${E(s.b.ref+'.'+v)}</b></div>`).join('')}
      ${preview?`<div class="rowbtn">${btn('cancel','退出预览','outline')}${btn('apply','应用线序','primary')}</div>`:btn('preview','模拟改线并复查　→','primary wide')}</div>`:
      r.status==='ok'?btn('export','导出接线图　↗','primary wide'):r.wait?btn('config','核对引脚用途','outline wide',`data-side="${firstReview()}"`):`<p class="caution">没有可自动应用的接法。检查电源与地线、锁定项和缺失针脚，不要带电改线。</p>`}
    </div>`
}
function connectionRows(r){
  return r.rows.map(row=>{
    const {p,q,i,dest,level,locked}=row,hard=C.rail(p.role)||C.rail(q?.role)
    const list=[`<option value="">未连接</option>`]
    if(dest&&!q)list.push(`<option selected value="${E(dest)}">缺失 · ${E(dest)}</option>`)
    for(const t of s.b.pins) list.push(`<option value="${E(t.id)}" ${dest===t.id?'selected':''}>${E(s.b.ref+'.'+t.id)}　${tag(t)}</option>`)
    const fixed=preview||s.locks[i]
    return `<tr class="${selected===i?'selected':''}"><td><b>${E(refPin(s.a,p))}</b>　${tag(p)}</td><td>${what(p)}</td>
    <td><select data-pin="${i}" aria-label="${E(refPin(s.a,p))} 对侧针号" ${fixed?'disabled':''}>${list.join('')}</select></td>
    <td>${q?what(q):'—'}</td><td>${flag(level,row.text)}</td>
    <td><label class="lock" title="勾选后禁止更改本行，自动配线始终保留电源与地线"><input type="checkbox" data-lock="${i}" ${preview?'disabled':''} ${s.locks[i]?'checked':''}>${hard?'锁定供电':'锁定'}</label></td>
    <td>${btn('focus','路径','plain',`data-i="${i}"`)}</td></tr>`
  }).join('')
}
function diffTable(r){
  if(!r.changes.length)return '<p class="empty">两端针脚定义与基准相同。</p>'
  return `<div class="scroll"><table><thead><tr><th>板卡 · 针号</th><th>基准定义</th><th>当前定义</th></tr></thead><tbody>${r.changes.map(c=>`<tr><td>${E(c.side+' · '+c.id)}</td><td>${E(c.from)}</td><td>${E(c.to)}</td></tr>`).join('')}</tbody></table></div>`
}
function oldVerdict(v){
  return {bad:'旧线束需要调整',wait:'旧线束复用待确认',ok:'旧线束在当前规则下可复用'}[v]
}
function compareTab(){
  if(!baseline)return `<div class="empty"><h3>用旧线束检查新版本</h3><p>先将通过检查的接线设为基准，再导入改版网表或调整引脚。软件会按原来的针号复查旧线束。</p>${btn('baseline','设为基准','primary',preview||C.check(s).status!=='ok'?'disabled':'')} ${btn('revision','试用改版示例','outline')}</div>`
  const r=C.reuse(baseline,s.a,s.b)
  return `<div class="diff"><div class="between"><div>${flag(r.verdict,oldVerdict(r.verdict))}　${E(baseline.a.title)} ↔ ${E(baseline.b.title)}</div>
    <div>${btn('old','套用旧线序','outline',preview?'disabled':'')} ${btn('baseline','更新基准','outline',preview||C.check(s).status!=='ok'?'disabled':'')} ${btn('clearbase','清除基准','plain')}</div></div>
    <p>按基准线序复查，当前改线不会改变旧线束结论。请另行核对连接器型号、朝向和物理尺寸。</p></div>${diffTable(r)}`
}
function commitDrag({map,changed,supply}){
  if(preview)return
  const original=s.map
  const apply=()=>{
    if(preview||s.map!==original)return
    record()
    s.before=original.slice()
    s.map=map
    selected=-1
    render()
    notify(changed.length===2?'已交换两条线，可撤销':'已更新线序，可撤销')
  }
  if(!supply)return apply()
  const name=id=>id?E(s.b.ref+'.'+id)+' · '+tag(s.b.pins.find(p=>p.id===id)):'未连接'
  modal('确认调整电源或地线',`<p>这次拖动涉及电源或地线。请核对下列针脚，确认后只更新当前方案。</p>
    <div class="scroll"><table class="power-changes"><thead><tr><th>A 板针脚</th><th>原 B 端</th><th>改接至 B 端</th></tr></thead>
    <tbody>${changed.map(i=>`<tr><td>${endpoint(s.a,s.a.pins[i])}</td><td>${name(original[i])}</td><td>${name(map[i])}</td></tr>`).join('')}</tbody></table></div>
    <div class="rowbtn end">${btn('close','取消','outline')}<button id="confirm-wire" class="primary">确认调整</button></div>`)
  $('confirm-wire').onclick=()=>{$('modal').close();apply()}
}
function render(){
  cancelDrag?.()
  const top=document.querySelector('.canvas')?.scrollTop||0
  const a=state(),r=C.check(a),base=baseline?C.reuse(baseline,s.a,s.b):null
  const locked=preview?'disabled':''
  $('main').innerHTML=`<div class="heading"><div><h1>双板接线检查 <span class="type">UART</span></h1>
    <p>核对两端针号，追踪芯片连接，检查旧线束能否沿用。</p></div>
    <div class="samples"><span>${sourceTitle()}</span>${btn('cases','方向案例','outline')}<select id="example" aria-label="载入示例"><option value="">切换示例…</option><optgroup label="自制接口工程">${options(examples,example)}</optgroup><optgroup label="SparkFun · 真实工程摘录">${options(sparkExamples,example)}</optgroup></select></div></div>
    ${C.origin(s.a)!==C.origin(s.b)?'<div class="notice mixed">两侧的数据来源不同。请分别导入自己的 A、B 两板，再按实际线序复核。</div>':
      C.origin(s.a)==='public'?'<div class="notice"><b>SparkFun · 三线 UART</b><span>仅用收发和地线，排除供电、复位与流控。A 板 JP1.2 的符号标识是 RXI，芯片端为 TXD。</span>'+btn('sources','查看依据','plain')+'</div>':''}
    <div class="layout"><div class="panel drawingbox"><div class="between top"><h2>线束视图 ${preview?flag('wait','模拟中'):''}</h2><div class="rowbtn">${btn('undo','↶ 撤销','plain',history.length&&!preview?'':'disabled')}
    ${btn('straight','同号直通','outline',locked)}${btn('reverse','反序','outline',locked)}</div></div>
    <div class="boards">${boardlabel('a')}${boardlabel('b')}</div>
    <div class="wire-stage${preview?' readonly':''}"><div class="canvas">${wiring(a,r,selected)}</div><div class="drag-hint" role="status" hidden></div></div>
    <div class="legend"><span><i></i>信号</span><span><i></i>电源</span><span><i></i>地线</span><span><i></i>冲突</span>${r.wait?'<span><i></i>待确认</span>':''}<div class="spacer"></div><div class="wire-tip">${preview?'预览中 · 退出后可拖线':'<b>拖线到针脚调序</b> · 点击查看路径'}</div></div>
    </div>${resultPanel(r)}</div>
    <div class="panel lower"><div class="between tabs"><div class="rowbtn">
    ${btn('pins','逐针接线',view==='pins'?'tab active':'tab')}
    ${btn('compare','改版对比'+(base?' · '+base.changes.length:''),view==='compare'?'tab active':'tab')}</div>
    ${base?btn('compare',oldVerdict(base.verdict),'flag '+base.verdict):btn('baseline','＋ 设为基准','plain',preview||r.status!=='ok'?'disabled':'')}</div>
    ${view==='compare'?compareTab():`<div class="scroll"><table><thead><tr><th>A 板针脚</th><th>A 板网络</th><th>连接至 B 板 ▾</th><th>B 板网络</th><th>检查结论</th><th>保护</th><th>详情</th></tr></thead><tbody>${connectionRows(r)}</tbody></table></div>`}
    </div>
    <footer><span>BoardLink 0.1.3　 ·　 数据仅在本机处理</span><span>仅检查指定接线关系，电平、供电能力与实物通信需另行验证。</span></footer>`
  const canvas=document.querySelector('.canvas')
  canvas.scrollTop=top
  cancelDrag=preview?null:bindWiring(canvas,s,{focus:focusWire,commit:commitDrag,notify})
}
function modal(title,body){
  cancelDrag?.()
  $('modal').innerHTML=`<div class="between mtop"><h2 id="modtitle">${E(title)}</h2>${btn('close','×','x','aria-label="关闭"')}</div><div class="modalbody">${body}</div>`
  if(!$('modal').open)$('modal').showModal()
}
$('modal').addEventListener('close',()=>{
  if(!$('modal').open){$('modal').replaceChildren();draft=null}
})
function pickConnector(ref,title){
  const b=C.connector(draft.graph,ref,title),old=s[draft.k]
  draft.board=C.origin(old)===C.origin(b)?C.markChanges(old,b):b
}
function editBoard(k,graph=null,file=''){
  draft={k,graph,board:copy(s[k])}
  if(graph){
    const found=graph.comps.find(c=>c.pins.length<=128)
    if(!found)throw Error('未找到 128 针以内的元件')
    pickConnector(found.ref,file)
  }
  drawDraft()
}
// Single-board trials share the editor, never the user's active cable.
function directionCase(key){
  const input=EXAMPLES[key]
  const board=C.connector(C.parse(input),input.ref,input.title)
  for(const p of board.pins){
    for(const [name,role] of Object.entries(input.references?.[p.id]||{})){
      C.setReference(board,p,name,role)
    }
  }
  draft={sample:key,board}
  drawDraft()
}
function roleField(p,i){
  const note=C.pathInfo(p).configurable
    ? `<label class="basis" ${C.signal(p.role)?'':'hidden'}>复用依据<input maxlength="120" data-note="${i}" value="${E(p.confirmation?.note)}" placeholder="如固件串口配置"></label>`:''
  return `<select aria-label="针脚 ${E(p.id)}" data-role="${i}">${options(C.roles,p.role)}</select>${note}`
}
function referenceFields(p,i){
  if((C.pathInfo(p).kind!=='chip'||C.suggestion(p)==='GND')&&!p.references)return ''
  const control=(key,label)=>`<label>${label}<select data-ref="${i}" data-source="${key}" aria-label="${E(p.id)} 脚${label}">${options({'':'未录入',TX:'TX',RX:'RX'},p.references?.[key]||'')}</select></label>`
  return `<details class="refs" ${p.references?'open':''}><summary>对照引脚表和板包</summary>
    <div>${control('sheet','引脚表')}${control('firmware','板包')}</div></details>`
}
function draftStatus(p){
  const info=C.pathInfo(p),hint=C.suggestion(p)
  if(info.conflict)return flag('wait','资料冲突')
  if(p.role==='SKIP')return flag('skip','已排除')
  if(p.review&&hint==='?')return flag('wait','请重新选择')
  if(C.signal(p.role)&&!info.ready)return flag('wait','待核实')
  if(info.configurable&&p.role==='?')return flag('wait','功能待选')
  if(info.configurable&&info.ready)return flag('ok','人工核实')
  if(hint==='?')return '—'
  return flag('ok',(p.review?'新提示 ':'')+roleName[hint])
}
function draftRow(b,p,i){
  const trace=E(p.trace.join('，')||'无同网器件')+(p.extra?' 等另 '+E(p.extra)+' 个端点':'')
  const points=trace.length>62?`<details class="points"><summary>${E(short(p.trace[0],30))}</summary><small>${trace}</small></details>`:`<small>${trace}</small>`
  return `<tr data-row="${i}"><td><b>${E(refPin(b,p))}</b><small>${E(p.label)}</small></td>
    <td>${E(p.net||'无网络')}${points}<div class="pin-facts">${facts(p)}${pathLabel(p)}</div>${referenceFields(p,i)}</td>
    <td class="hint">${draftStatus(p)}</td><td>${roleField(p,i)}</td></tr>`
}
function casePins(){
  const {board,sample,focused}=draft
  const previous=EXAMPLES[sample].previousHints
  const ids=previous?[...Object.keys(previous),'3']:Object.keys(EXAMPLES[sample].references)
  return ids.map(id=>{
    const p=board.pins.find(t=>t.id===id),r=p.references
    const before=previous?(previous[id]?'旧提示 '+previous[id]:'网名 U1TXD'):
      '引脚表 '+(r?.sheet||'—')+' / 板包 '+(r?.firmware||'—')
    return btn('inspect',`<b>${E(refPin(board,p))}</b><small>${E(before)}</small>${draftStatus(p)}`,'case-pin',
      `data-id="${id}" aria-pressed="${id===focused}"`)
  }).join('')
}
function inspectPin(id){
  draft.focused=id
  const list=$('modal').querySelector('.pin-editor')
  const i=draft.board.pins.findIndex(p=>p.id===id)
  const row=list.querySelector('[data-row="'+i+'"]')
  list.querySelector('.selected')?.classList.remove('selected')
  row.classList.add('selected')
  list.scrollTop+=row.getBoundingClientRect().top-list.getBoundingClientRect().top-list.querySelector('thead').offsetHeight
  for(const button of document.querySelectorAll('.case-pin'))button.setAttribute('aria-pressed',String(button.dataset.id===id))
}
function sampleHeader(key){
  const tabs=[['uext','UEXT · 复用脚'],['micromod','MicroMod · 资料冲突']]
  const text=key==='uext'?'旧提示取自 V0.1.1。点击针号查看当前依据，试填提示后观察哪些脚仍需手选。':
    '引脚表和仓库板包的方向已人工录入。两者相反时暂停换线建议，需核实实际编译版本。'
  return `<div class="case-tabs">${tabs.map(([id,label])=>btn('cases',label,key===id?'primary':'outline',`data-case="${id}" aria-pressed="${key===id}"`)).join('')}</div>
    <p class="case-info"><b>${E(draft.board.title)}</b>　${text}</p>
    <div class="case-pins ${key}">${casePins()}</div>`
}
function drawDraft(){
  const {k,graph,board:b,sample}=draft
  const choose=graph?`<select id="connector" aria-label="选择连接器">${graph.comps.filter(c=>c.pins.length<=128).map(c=>`<option value="${E(c.ref)}" ${c.ref===b.ref?'selected':''}>${E(c.ref+' · '+c.name+' · '+c.pins.length+' 针')}</option>`).join('')}</select>`:`<b>${E(b.ref+' · '+(b.model||''))}</b>`
  const header=sample?sampleHeader(sample):`
    <div class="fields"><label>板卡名称<input id="boardtitle" maxlength="100" value="${E(b.title)}"></label><label>连接器 ${choose}</label></div>
    <p>每侧保留一组 TX、RX 和地线。复用脚需手选用途并填写依据。可展开“对照引脚表和板包”录入方向，资料冲突时将暂停换线建议。</p>`
  const foot=sample?'单板资料摘录，仅供试用。切换案例或关闭后清空试填，不影响当前线束。':
    graph&&newSource(k,b)?'首次换成其他来源时，将清空示例线序、锁定和基准。请导入配套板卡，再按真实线束配线。':'同类来源换板按原针号保留线序。请按实际连接核对两端，确认用途后再检查。'
  modal(sample?'方向核对案例':sideName(k)+' 板 · 确认连接器与针脚',`${header}
    <div class="between">${btn('hints','填入方向提示','outline')}${sample?btn('cases','重置试填','plain',`data-case="${sample}"`):btn('exclude','剩余待确认改为不接入','plain')}</div>
    <div class="scroll pin-editor"><table><thead><tr><th>针号 / 标识</th><th>网络、端点与判断依据</th><th>提示</th><th>实际用途</th></tr></thead>
    <tbody>${b.pins.map((p,i)=>draftRow(b,p,i)).join('')}</tbody></table></div>
    <div class="draft-end"><p class="muted">${foot}</p><div class="rowbtn end">${sample?btn('close','返回工作台','primary'):btn('close','取消','outline')+btn('useboard','确认并检查','primary')}</div></div>`)
  if(sample)inspectPin(draft.focused||(sample==='uext'?'5':'17'))
}
function newSource(k,b){
  return C.origin(s.a)===C.origin(s.b)&&C.origin(s[k])!==C.origin(b)
}
function useDraft(){
  const {k,board:b}=draft
  b.title=$('boardtitle').value.trim()
  if(!b.title) throw Error('请填写板卡名称')
  const next=C.reuse(s,k==='a'?b:s.a,k==='b'?b:s.b).next
  const clear=draft.graph&&newSource(k,b)
  record()
  if(clear){
    next.map.fill('');next.locks.fill(false)
    baseline=null;view='pins'
  }
  s=next;selected=-1;$('modal').close();render()
  if(clear)notify('已清空旧来源的线序和基准。请导入另一侧并按实际针号配线。')
}
function showSources(){
  modal('公开工程 · 核针对照',`<div class="guide">
    <h3>用两套独立数据核对方向</h3><p>从 SparkFun 的 EAGLE 原理图提取 JP1 上的网络，按 PCB 焊盘号复核。在嘉立创专业版中重建这些接口，内置数据来自 CLI 导出的网表。A 为 Pro Mini 328 v14，B 为 FTDI Basic 3.3V v24。顶面从 BLK 到 GRN，A 端为 6 至 1，B 端为 1 至 6。</p>
    <h3>原版三线接法</h3><p>A2 · U1.31 TXD → B5 · U1.5 RXD<br>A3 · U1.30 RXD ← B4 · U1.1 TXD<br>A6 · GND ↔ B1 · GND</p>
    <p>仅比对串口和地线。模拟改版在副本中调换 B 端 4、5 脚网络。改线、实物插接、供电及固件需独立核实。</p>
    <h3>数据来源</h3><p>Pro Mini · bcf8de4 · Team Arduino、Nathan Seidle、Pete Lewis，CC BY-SA 3.0。FTDI Basic · 7f19f16 · SparkFun Electronics，CC BY-SA 4.0。仅摘录相关网络。详见项目内 examples/sparkfun/README.md。</p>
    </div>`)
}
function showHelp(){
  modal('如何用 BoardLink 检查接线',`<div class="guide">
  <h3>先体验一次</h3><p>默认示例的显示板内部已交换收发信号。点红线，核对 J2.2 标识与 U2.3 的实际功能。点“模拟改线并复查”查看直通效果，选“应用线序”才会写入当前方案。</p>
  <h3>直接拖线调序</h3><p>把从 J1.2 出发的红线拖到右侧 J2.2，松开即可交换两条线。也能拖动金色针脚，在同侧换位置或跨板接线。拖到空白处松开或按 Esc 取消，改完可点“撤销”。锁定的线不能交换。涉及电源或地线时需确认。要断开一根线，在“逐针接线”中选“未连接”。</p>
  <h3>复查公开工程</h3><p>用右上角示例菜单依次切换“公开板 · 原始接线”“公开板 · 互换收发”“公开板 · 模拟改版”。在三线示例上方点“查看依据”查看针号对照。</p>
  <h3>核对复用脚与资料冲突</h3><p>打开“方向案例”试用两组单板摘录。芯片复用列表和网名只供参考。点“引脚”可分别录入引脚表、板包的方向，TX 均表示本板发送。两份资料相反时，先查实际编译版本。改动资料或切换方向会清空复用依据，需要重新填写。切换案例不会修改当前接线。</p>
  <h3>导入两块板</h3><p>在嘉立创 EDA 专业版的原理图界面选择“导出 → 网表”，使用嘉立创专业版格式。或在 BoardLink 目录用 PowerShell 执行 <code>.\\tools\\export.ps1 -Side A</code>，再将 A 换成 B 读取另一块板。脚本写入 work 目录。</p>
  <p>分别点 A、B 板的“导入”，选择 .enet。从示例切换到自己的工程会清空示例线序和基准。选对连接器并人工确认用途，点击“逐针接线”下的下拉框设置对端针号。所有图都按端子编号显示，不根据插头正视图推测方向。未接入的线需选“未连接”。</p>
  <h3>自动配线与改版</h3><p>本版支持共地全双工 UART 单通道。供电与地线只允许人工编辑，模拟不会调整它们。勾选锁定可禁止改变指定信号线。信号针脚缺失、信息不足或有其他冲突时，可能无法给出可行建议。</p>
  <p>检查通过后设为基准，再导入改版网表。改版对比始终用原来的线序复查。切换示例可体验“旧线束遇到改版”。</p>
  <h3>保留结果</h3><p>刷新会清空修改。保存方案会下载 .bl.json，可重新打开。导出接线图会生成可打印的 HTML，包含网络名和器件信息，分享前请核对。预览期间保存的仍是当前原方案，接线图会标记模拟结果。</p>
  <p>根据常见 U、IC 位号识别芯片端点。信号只接到电阻、没有明确芯片脚、连到多个芯片脚或方向矛盾时，保留待确认。仅凭网名不自动认定收发方向。单个 PA9、GPIO1 等通用端点可在选择方向后填写复用依据，需自行核实。</p>
  <p>仅追踪板内同一网络的引脚，不跨越串联器件。请核实信号极性、电平、电源预算及真实插接方向。独立测试工程仅用于验证算法和接口。</p>
  <details><summary>许可证与示例来源</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font:inherit">${E(NOTICES)}</pre></details></div>`)
}
function save(name,text,type){
  const a=document.createElement('a')
  const url=URL.createObjectURL(new Blob([text],{type}))
  a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),15000)
}
function report(){
  const current=state(),r=C.check(current)
  const before=preview?s.map:s.before||s.map
  const comparison=baseline?C.reuse(baseline,s.a,s.b):null
  const ref=comparison?`<h2>旧线束判定 · ${oldVerdict(comparison.verdict)}</h2><p>${E(baseline.a.title)} ↔ ${E(baseline.b.title)}　${E(baseline.a.pins.map((p,i)=>p.id+'→'+(baseline.map[i]||'空')).join('，'))}</p>${diffTable(comparison)}`:''
  const excluded=b=>b.pins.filter(p=>p.role==='SKIP').map(p=>refPin(b,p)).join('、')||'无'
  const omit=[s.a,s.b].some(b=>b.pins.some(p=>p.role==='SKIP'))
    ? `<p>排除的针脚　A 板 ${E(excluded(s.a))}　/　B 板 ${E(excluded(s.b))}</p>`:''
  const pathRows=r.rows.filter(row=>row.level!=='skip').map(row=>`<tr><td>${evidence(s.a,row.p)}</td><td>${E(before[row.i]||'空')} → ${E(row.dest||'空')}${row.locked?'（固定）':''}</td><td>${evidence(s.b,row.q)}</td><td class="${row.level}">${E(row.text)}</td></tr>`).join('')
  const status=preview?'模拟改线预览':'当前方案'
  const label=b=>E(b.title+' · '+b.ref+'（'+source(b)+'）')
  const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>BoardLink | ${status}</title>
  <style>body{font:14px/1.6 "Microsoft YaHei",sans-serif;max-width:1040px;margin:3% auto;padding:15px;color:#153c48}h1{font-size:23px}h2{font-size:17px}header{display:flex;justify-content:space-between;gap:16px}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border-bottom:1px solid #bdcbd0;overflow-wrap:anywhere;text-align:left;padding:10px}.bad{color:#ae352b}.wait,.uncertain{color:#915517}.ok,.direct{color:#067260}small,span{display:block;font-size:12px}small{font-weight:600}svg{max-height:510px;width:100%}tr{break-inside:avoid}h2{break-after:avoid}th{background:#e3f2f1}@page{size:A4;margin:12mm}@media print{body{margin:0;padding:0;font-size:11px}small,span{font-size:10px}svg{max-height:295px}*{print-color-adjust:exact}}</style>
  <body><header><b>BoardLink 0.1.3　/　UART 双板检查</b>${E(new Date().toLocaleString())}</header>
  <h1>${status}　·　${r.bad?r.bad+' 项冲突　':''}${r.wait?r.wait+' 项待确认':''}${r.status==='ok'?levels.ok:''}</h1>
  ${r.referenceConflicts?`<p class="wait">${referenceWarning(r)}</p>`:''}
  <header><b>A　${label(s.a)}</b><b>B　${label(s.b)}</b></header>
  ${r.rows.length<=16&&s.b.pins.length<=16?wiring(current,r,-1,true):'<p>多针接线以完整的逐针表为准。</p>'}
${r.issues.map(i=>`<p>${E(i.text)}</p>`).join('')}
  <table><thead><tr><th>A 端路径</th><th>B 端针号 · 原线序 → 报告</th><th>B 端路径</th><th>结论</th></tr></thead><tbody>${pathRows}</tbody></table>${omit}
  ${ref}${[s.a,s.b].some(b=>['excerpt','public'].includes(C.origin(b)))?'<p>SparkFun JP1 网络摘录 · Pro Mini 328 (bcf8de4) · Team Arduino、Nathan Seidle、Pete Lewis · CC BY-SA 3.0。FTDI Basic 3.3V (7f19f16) · SparkFun Electronics · CC BY-SA 4.0。来源见 examples/sparkfun/README.md，模拟改版仅用于复查。</p>':''}<p>检查范围为已确认的单组共地 UART。路径按 U、IC 位号和芯片引脚名判断，不跨串联器件。端点列表最多显示前 12 项。仅检查连线关系，需另行验证电压、供电能力、插接方向及实物通信。图中针序为逻辑编号。</p></body></html>`
  save('BoardLink-'+status+'.html',html,'text/html;charset=utf-8')
}
function fileDialog(k){
  upload=k
  $('file').accept=k==='load'?'.json':'.enet,.json'
  $('file').value='';$('file').click()
}
$('file').onchange=async e=>{
  const file=e.target.files[0],k=upload
  if(!file)return
  try{
    if(file.size>32*1024*1024)throw Error('单个文件不能超过 32 MB')
    const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''))
    if(k==='load'){
      if(data.format!=='BoardLink/1')throw Error('请选择 BoardLink 保存的 .bl.json 方案')
      const current=C.restore(data.s),base=data.baseline?C.restore(data.baseline):null
      const review=[current,base].some(item=>item&&[item.a,item.b].some(b=>b.pins.some(p=>p.review)))
      reset({s:current,baseline:base})
      notify(review?'旧方向需要复核，请检查两侧引脚与基准':'已打开本地方案')
    }else editBoard(k,C.parse(data),file.name.replace(/\.(enet|json)$/i,''))
  }catch(e){notify(e instanceof SyntaxError?'文件格式不正确，请检查所选文件。':e.message)}
}
function focusWire(i){
  selected=selected===i?-1:i
  render()
  if(selected>=0){
    const pane=document.querySelector('.messages')
    pane.scrollTop=Math.max(0,pane.scrollHeight-pane.clientHeight)
  }
  if(selected>=0&&innerWidth<940)document.querySelector('.evidence').scrollIntoView({block:'nearest'})
}
function act(action,b){
  const k=b.dataset.side
  switch(action){
    case 'close':return $('modal').close()
    case 'help':return showHelp()
    case 'sources':return showSources()
    case 'cases':return directionCase(b.dataset.case||'uext')
    case 'inspect':return inspectPin(b.dataset.id)
    case 'focus':return focusWire(Number(b.dataset.i))
    case 'deselect':selected=-1;break
    case 'import':return fileDialog(k)
    case 'load':return fileDialog('load')
    case 'config':return editBoard(k)
    case 'useboard':return useDraft()
    case 'hints':case 'exclude':
      if(!draft.sample)draft.board.title=$('boardtitle').value
      for(const pin of draft.board.pins)if(pin.role==='?'&&!C.pathInfo(pin).conflict){
        const role=action==='exclude'?'SKIP':C.suggestion(pin)
        if(role!=='?')C.chooseRole(draft.board,pin,role,action==='exclude'?'manual':'hint')
      }
      return drawDraft()
    case 'preview':
      preview=C.propose(s);selected=-1;break
    case 'cancel':preview=null;selected=-1;break
    case 'apply':{
      const next=preview
      if(!next||C.check({...s,map:next}).status!=='ok')return
      record();s.before=s.map.slice();s.map=next;selected=-1;notify('已应用线序，可撤销。原工程保持不变。');break
    }
    case 'save':save('BoardLink.bl.json',JSON.stringify({format:'BoardLink/1',s,baseline},null,2),'application/json')
      dirty=false;return notify(preview?'已保存预览前的原方案':'已生成本地方案')
    case 'export':return report()
    case 'straight':case 'reverse':{
      const usable=s.b.pins.filter(p=>p.role!=='SKIP')
      const active=s.a.pins.filter(p=>p.role!=='SKIP')
      const map=s.a.pins.map((p,i)=>{
        if(s.locks[i])return s.map[i]
        if(p.role==='SKIP')return ''
        if(action==='reverse')return usable[usable.length-1-active.indexOf(p)]?.id||''
        return usable.find(q=>q.id===p.id)?.id||''
      })
      record();delete s.before;s.map=map;selected=-1;break
    }
    case 'compare':view='compare';break
    case 'pins':view='pins';break
    case 'baseline':
      if(preview||C.check(s).status!=='ok')return
      record();baseline=copy(s);view='compare';notify('已记录两份板卡定义和当前线序');break
    case 'old':record();s=C.reuse(baseline,s.a,s.b).next;selected=-1;break
    case 'clearbase':record();baseline=null;break
    case 'revision':return reset(makeDemo(C,EXAMPLES,'revision'),'revision')
    case 'undo':{
      const prev=history.pop()
      if(!prev)return
      s=prev.s;baseline=prev.baseline;example=prev.example
      selected=-1;dirty=true;break
    }
  }
  render()
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act],[data-wire]')
  if(!b||b.disabled)return
  try{
    if(b.hasAttribute('data-wire'))focusWire(Number(b.dataset.wire))
    else act(b.dataset.act,b)
  }catch(err){notify(err.message)}
})
document.addEventListener('keydown',e=>{
  if(e.target.hasAttribute('data-wire')&&['Enter',' '].includes(e.key)){e.preventDefault();focusWire(Number(e.target.dataset.wire))}
})
function refreshPath(el,pin){
  const row=el.closest('tr')
  row.querySelector('.pin-facts').innerHTML=facts(pin)+pathLabel(pin)
  row.querySelector('.hint').innerHTML=draftStatus(pin)
  if(draft.sample)$('modal').querySelector('.case-pins').innerHTML=casePins()
}
document.addEventListener('input',e=>{
  const el=e.target
  if(el.dataset.note===undefined)return
  const pin=draft.board.pins[+el.dataset.note]
  try{
    C.confirm(draft.board,pin,el.value)
    refreshPath(el,pin)
  }catch(err){notify(err.message)}
})
document.addEventListener('change',e=>{
  const el=e.target,d=el.dataset
  try{
    if(el.id==='example'&&el.value)reset(makeDemo(C,EXAMPLES,el.value),el.value)
    if(el.id==='connector'){
      pickConnector(el.value,$('boardtitle').value)
      drawDraft()
    }
    if(d.role!==undefined||d.ref!==undefined){
      const pin=draft.board.pins[+(d.role??d.ref)]
      if(d.role!==undefined)C.chooseRole(draft.board,pin,el.value)
      else C.setReference(draft.board,pin,d.source,el.value)
      const field=el.closest('tr').querySelector('.basis')
      if(field){field.hidden=!C.signal(pin.role);field.querySelector('input').value=''}
      refreshPath(el,pin)
    }
    if(d.pin!==undefined||d.lock!==undefined){
      const sc=document.querySelector('.scroll').scrollLeft
      record();selected=-1
      if(d.pin!==undefined){delete s.before;s.map[+d.pin]=el.value}
      else s.locks[+d.lock]=el.checked
      render();document.querySelector('.scroll').scrollLeft=sc
    }
  }catch(err){notify(err.message)}
})
render()
