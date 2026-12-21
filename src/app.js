'use strict'
const C=BoardLink, $=id=>document.getElementById(id)
const examples={cross:'重复交叉',normal:'正确直通',revision:'旧线束遇到改版',open:'信号漏接',reverse:'电源地线反接',unknown:'方向待确认'}
const levels={ok:'符合规则',bad:'接线冲突',wait:'待确认',skip:'已排除'}
const copy=x=>JSON.parse(JSON.stringify(x))
const own=(o,k)=>Object.hasOwn(o,k)
const options=(o,val)=>Object.entries(o).map(([k,v])=>`<option ${val===k?'selected':''} value="${E(k)}">${E(v)}</option>`).join('')
const btn=(act,t,cl='',attr='')=>`<button data-act="${act}" class="${cl}" ${attr}>${t}</button>`
const flag=(level,t)=>`<span class="flag ${level}">${E(t||levels[level])}</span>`
const tag=p=>E(roleName[p?.role]||'—')
const sideName=k=>k==='a'?'A':'B'
let {s,baseline}=makeDemo(C,EXAMPLES),example='cross',preview=null,selected=-1,history=[],timer
let draft=null,upload='',view='pins',dirty=false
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
  return `<div class="boardtag"><span class="letter ${k}">${sideName(k)}</span><div><b title="${E(b.title)}">${E(b.title)}</b><small>${E(b.ref)} · ${b.pins.length} 针 · ${b.synthetic?'测试板':'已导入'}</small></div><div class="spacer"></div>${btn('config','引脚','plain',`data-side="${k}"`)}${btn('import','导入','outline',`data-side="${k}"`)}</div>`
}
const what=(p)=>`${E(p.net||'未连网')}<small>${E(p.trace[0]||'无同网器件')}</small>`
function endpoint(b,p){
  if(!p)return '未连接'
  return `${E(refPin(b,p))} · ${tag(p)}`
}
function evidence(b,p){
  if(!p)return '线束未接至有效针脚'
  return `<div class="trace"><b>${endpoint(b,p)}</b><span>标识 ${E(p.label||'—')}　网络 ${E(p.net||'空')}</span><span class="mono">${p.trace.length?p.trace.map(E).join(' · '):'未找到同网器件'}${p.extra?' 等另 '+E(p.extra)+' 个端点':''}</span></div>`
}
function resultPanel(r){
  const cur=r.rows[selected],map=C.propose(s)
  const faults=r.rows.filter(x=>['bad','wait'].includes(x.level))
  const title=r.bad?`${r.bad} 项冲突`:r.wait?`${r.wait} 项待确认`:'接线检查通过'
  const desc=preview?'本次预览未改动原线序。':r.status==='ok'?'在所选 UART 规则下未发现冲突。':map?'两端均已确认，可调整信号线。':'请按针号核对连接及引脚用途。'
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
      r.status==='ok'?btn('export','导出接线图　↗','primary wide'):r.wait?btn('config','核对引脚用途','outline wide',`data-side="${s.a.pins.some(p=>p.role==='?')?'a':'b'}"`):`<p class="caution">没有可自动应用的接法。检查电源与地线、锁定项和缺失针脚，不要带电改线。</p>`}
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
function render(){
  const a=state(),r=C.check(a),base=baseline?C.reuse(baseline,s.a,s.b):null
  const locked=preview?'disabled':''
  $('main').innerHTML=`<div class="heading"><div><h1>双板接线检查 <span class="type">UART</span></h1>
    <p>核对两端针号，追踪芯片连接，检查旧线束能否沿用。</p></div>
    <div class="samples"><span>${[s.a,s.b].some(b=>b.synthetic)?'含测试数据':'自定义工程'}</span><select id="example" aria-label="载入示例"><option value="">切换示例…</option>${options(examples,example)}</select></div></div>
    <div class="layout"><div class="panel drawingbox"><div class="between top"><h2>线束视图 ${preview?flag('wait','模拟中'):''}</h2><div class="rowbtn">${btn('undo','↶ 撤销','plain',history.length&&!preview?'':'disabled')}
    ${btn('straight','同号直通','outline',locked)}${btn('reverse','反序','outline',locked)}</div></div>
    <div class="boards">${boardlabel('a')}${boardlabel('b')}</div>
    <div class="canvas">${wiring(a,r,selected)}</div>
    <div class="legend"><span><i></i>信号</span><span><i></i>电源</span><span><i></i>地线</span><span><i></i>冲突</span><div class="spacer"></div>点击连线查看路径</div>
    </div>${resultPanel(r)}</div>
    <div class="panel lower"><div class="between tabs"><div class="rowbtn">
    ${btn('pins','逐针接线',view==='pins'?'tab active':'tab')}
    ${btn('compare','改版对比'+(base?' · '+base.changes.length:''),view==='compare'?'tab active':'tab')}</div>
    ${base?btn('compare',oldVerdict(base.verdict),'flag '+base.verdict):btn('baseline','＋ 设为基准','plain',preview||r.status!=='ok'?'disabled':'')}</div>
    ${view==='compare'?compareTab():`<div class="scroll"><table><thead><tr><th>A 板针脚</th><th>A 板网络</th><th>连接至 B 板 ▾</th><th>B 板网络</th><th>检查结论</th><th>保护</th><th>详情</th></tr></thead><tbody>${connectionRows(r)}</tbody></table></div>`}
    </div>
    <footer><span>BoardLink 0.1　 ·　 数据仅在本机处理</span><span>仅检查指定接线关系，电平、供电能力与实物通信需另行验证。</span></footer>`
}
function modal(title,body){
  $('modal').innerHTML=`<div class="between mtop"><h2 id="modtitle">${E(title)}</h2>${btn('close','×','x','aria-label="关闭"')}</div><div class="modalbody">${body}</div>`
  if(!$('modal').open)$('modal').showModal()
}
$('modal').addEventListener('close',()=>{
  if(!$('modal').open){$('modal').replaceChildren();draft=null}
})
function editBoard(k,graph=null,file=''){
  draft={k,graph,file,board:copy(s[k])}
  if(graph){
    const found=graph.comps.find(c=>c.pins.length<=128)
    if(!found)throw Error('未找到 128 针以内的元件')
    draft.board=C.connector(graph,found.ref,file)
  }
  drawDraft()
}
function drawDraft(){
  const {k,graph,board:b}=draft
  const choose=graph?`<select id="connector" aria-label="选择连接器">${graph.comps.filter(c=>c.pins.length<=128).map(c=>`<option value="${E(c.ref)}" ${c.ref===b.ref?'selected':''}>${E(c.ref+' · '+c.name+' · '+c.pins.length+' 针')}</option>`).join('')}</select>`:`<b>${E(b.ref+' · '+(b.model||''))}</b>`
  modal(`${sideName(k)} 板 · 确认连接器与针脚`,`
    <div class="fields"><label>板卡名称<input id="boardtitle" maxlength="100" value="${E(b.title)}"></label><label>连接器 ${choose}</label></div>
    <p>按照板内芯片实际功能选择方向。TX 表示此板向外发送。芯片引脚提示优先于网络名，仍需查图确认。每侧只选一组 TX、RX 和公共地，其余不用的针脚选“不接入”。</p>
    <div class="between">${btn('hints','填入方向提示','outline')}${btn('exclude','剩余待确认改为不接入','plain')}</div>
    <div class="scroll"><table><thead><tr><th>针号 / 标识</th><th>网络及同网端点</th><th>提示</th><th>实际用途</th></tr></thead>
    <tbody>${b.pins.map((p,i)=>`<tr><td>${E(p.id)} · ${E(p.label||'—')}</td><td>${E(p.net||'无网络')}<small>${E(p.trace.join('，')||'无同网器件')}${p.extra?' 等另 '+E(p.extra)+' 个端点':''}</small></td><td>${E(roleName[p.hint]||'—')}</td><td><select aria-label="针脚 ${E(p.id)}" data-role="${i}">${options(C.roles,p.role)}</select></td></tr>`).join('')}</tbody></table></div>
    <p class="muted">导入新板时保留原线束针号。按实际线序修改后再判断是否匹配。更换一端后，另一端仍可能是测试板。</p>
    <div class="rowbtn end">${btn('close','取消','outline')}${btn('useboard','确认并检查','primary')}</div>`)
}
function useDraft(){
  const {k,board:b}=draft
  b.title=$('boardtitle').value.trim()
  if(!b.title) throw Error('请填写板卡名称')
  const next=C.reuse(s,k==='a'?b:s.a,k==='b'?b:s.b).next
  record();s=next;selected=-1;$('modal').close();render()
}
function showHelp(){
  modal('如何用 BoardLink 检查接线',`<div class="guide">
  <h3>先体验一次</h3><p>默认示例的显示板内部已交换收发信号。点红线，核对 J2.2 标识与 U2.3 的实际功能。点“模拟改线并复查”查看直通效果，选“应用线序”才会写入当前方案。</p>
  <h3>导入两块板</h3><p>在嘉立创 EDA 专业版的原理图界面选择“导出 → 网表”，使用嘉立创专业版格式。或在 BoardLink 目录用 PowerShell 执行 <code>.\\tools\\export.ps1 -Side A</code>，再将 A 换成 B 读取另一块板。脚本写入 work 目录。</p>
  <p>分别点 A、B 板的“导入”，选择 .enet。选对连接器并人工确认用途，点击“逐针接线”下的下拉框设置对端针号。所有图都按端子编号显示，不根据插头正视图推测方向。未接入的线需选“未连接”。</p>
  <h3>自动配线与改版</h3><p>本版支持共地全双工 UART 单通道。供电与地线只允许人工编辑，模拟不会调整它们。勾选锁定可禁止改变指定信号线。信号针脚缺失、信息不足或有其他冲突时，可能无法给出可行建议。</p>
  <p>检查通过后设为基准，再导入改版网表。改版对比始终用原来的线序复查。切换示例可体验“旧线束遇到改版”。</p>
  <h3>保留结果</h3><p>刷新会清空修改。保存方案会下载 .bl.json，可重新打开。导出接线图会生成可打印的 HTML，包含网络名和器件信息，分享前请核对。预览期间保存的仍是当前原方案，接线图会标记模拟结果。</p>
  <p>仅追踪板内同一网络的引脚，不跨越串联器件。请核实信号极性、电平、电源预算及真实插接方向。独立测试工程仅用于验证算法和接口。</p></div>`)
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
  const pathRows=r.rows.map(row=>`<tr><td>${evidence(s.a,row.p)}</td><td>${E(before[row.i]||'空')} → ${E(row.dest||'空')}${row.locked?'（固定）':''}</td><td>${evidence(s.b,row.q)}</td><td>${E(row.text)}</td></tr>`).join('')
  const status=preview?'模拟改线预览':'当前方案'
  const label=b=>`${E(b.title+' · '+b.ref)}${b.synthetic?'（测试板）':''}`
  const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>BoardLink | ${status}</title>
  <style>body{font:14px/1.6 "Microsoft YaHei",sans-serif;max-width:1040px;margin:3% auto;padding:15px;color:#153c48}h1{font-size:23px}h2{font-size:17px}header{display:flex;justify-content:space-between;gap:16px}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border-bottom:1px solid #bdcbd0;overflow-wrap:anywhere;text-align:left;padding:10px}span{display:block;font-size:12px}svg{max-height:510px;width:100%}tr{break-inside:avoid}h2{break-after:avoid}th{background:#e3f2f1}@page{size:A4;margin:12mm}@media print{body{margin:0;padding:0;font-size:11px}svg{max-height:295px}*{print-color-adjust:exact}}</style>
  <body><header><b>BoardLink　/　UART 双板检查</b>${E(new Date().toLocaleString())}</header>
  <h1>${status}　·　${levels[r.status]}　/　${r.bad} 项冲突　${r.wait} 项待确认</h1>
  <header><b>A　${label(s.a)}</b><b>B　${label(s.b)}</b></header>
  ${r.rows.length<=16&&s.b.pins.length<=16?wiring(current,r,-1,true):'<p>多针接线以完整的逐针表为准。</p>'}
  ${r.issues.map(i=>`<p>${E(i.text)}</p>`).join('')}
  <table><thead><tr><th>A 端路径</th><th>B 端针号 · 原线序 → 报告</th><th>B 端路径</th><th>结论</th></tr></thead><tbody>${pathRows}</tbody></table>
  ${ref}<p>检查范围为已确认的单组共地 UART。端点列表最多显示前 12 项。仅检查连线关系，需另行验证电压、供电能力、插接方向及实物通信。图中针序为逻辑编号。</p></body></html>`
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
      C.validate(data.s)
      if(data.baseline)C.validate(data.baseline)
      reset({s:data.s,baseline:data.baseline||null});notify('已打开本地方案')
    }else editBoard(k,C.parse(data),file.name.replace(/\.(enet|json)$/i,''))
  }catch(e){notify(e instanceof SyntaxError?'文件格式不正确，请检查所选文件。':e.message)}
}
function focusWire(i){
  selected=selected===i?-1:i
  const y=document.querySelector('.canvas').scrollTop
  render()
  document.querySelector('.canvas').scrollTop=y
  if(selected>=0&&innerWidth<940)document.querySelector('.evidence').scrollIntoView({block:'nearest'})
}
function act(action,b){
  const k=b.dataset.side
  switch(action){
    case 'close':return $('modal').close()
    case 'help':return showHelp()
    case 'focus':return focusWire(Number(b.dataset.i))
    case 'deselect':selected=-1;break
    case 'import':return fileDialog(k)
    case 'load':return fileDialog('load')
    case 'config':return editBoard(k)
    case 'useboard':return useDraft()
    case 'hints':case 'exclude':
      draft.board.title=$('boardtitle').value
      for(const pin of draft.board.pins) if(pin.role==='?'){
        if(action==='exclude')pin.role='SKIP'
        else if(own(C.roles,pin.hint))pin.role=pin.hint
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
document.addEventListener('change',e=>{
  const el=e.target,d=el.dataset
  try{
    if(el.id==='example'&&el.value)reset(makeDemo(C,EXAMPLES,el.value),el.value)
    if(el.id==='connector'){
      draft.board=C.connector(draft.graph,el.value,$('boardtitle').value)
      drawDraft()
    }
    if(d.role!==undefined)draft.board.pins[+d.role].role=el.value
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
