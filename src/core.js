/* BoardLink. All IDs in a cable are physical pin numbers, scoped by board. */
(function (root) {
  'use strict'
  const roles = Object.freeze({ '?':'待确认', TX:'TX · 发送', RX:'RX · 接收', GND:'GND · 地', OUT:'电源输出', IN:'电源输入', SKIP:'不接入' })
  const signal = r => r === 'TX' || r === 'RX'
  const power = r => r === 'OUT' || r === 'IN'
  const rail = r => r === 'GND' || power(r)
  const isObject = o => o && typeof o === 'object'
  const natural = (a,b) => a.localeCompare(b,'en',{numeric:true})
  function need(ok,msg){ if (!ok) throw new Error(msg) }
  function str(s){
    need(typeof s === 'string' || typeof s === 'number','字段应为文本或数字')
    const t=String(s).trim()
    need(t.length<=420 && !/[\u0000-\u001f]/.test(t),'网表字段过长或包含无效字符')
    return t
  }
  function parse(data){
    if(typeof data==='string') data=JSON.parse(data.replace(/^\uFEFF/,''))
    need(isObject(data?.components),'找不到 components。请导入嘉立创专业版原理图 .enet 网表。')
    const comps=[], nets=new Map(), refs=new Set()
    let count=0
    for(const [key,c] of Object.entries(data.components)){
      need(isObject(c),'元件数据不完整')
      const attr=c.props||{}, ref=str(attr.Designator||c.designator||c.ref||key)
      const name=str(attr['Manufacturer Part']||attr.DeviceName||attr.Value||c.name||'')
      const dict=c.pinInfoMap||c.pins
      if(!isObject(dict)||!Object.keys(dict).length) continue
      need(ref && !refs.has(ref),'元件位号缺失或重复，无法区分 '+ref)
      refs.add(ref)
      const pins=[], seen=new Set()
      for(const [k,val] of Object.entries(dict)){
        need(++count<=120000,'网表超过 12 万个引脚，请缩小导出范围')
        const pin=typeof val==='string'?{net:val}:val
        need(isObject(pin),'无效引脚 '+ref)
        const id=str(pin.number??pin.pinNumber??pin.pinNo??pin.props?.['Pin Number']??(Array.isArray(dict)?'':k))
        need(id&&!seen.has(id),ref+' 引脚编号缺失或重复 '+id)
        seen.add(id)
        const label=str(pin.name??pin.pinName??''), net=str(pin.net??pin.netName??'')
        pins.push({id,label,net})
        if(!net) continue
        if(!nets.has(net)) nets.set(net,[])
        nets.get(net).push({ref,id,label})
      }
      pins.sort((a,b)=>natural(a.id,b.id))
      comps.push({ref,name,pins,likely:/^(J|P|H|X|CN|CON|JP|HDR|UART)\d/i.test(ref)||/pinhead|header|排针|连接器|connector/i.test(name)})
    }
    need(comps.length,'没有可读取的引脚，请检查网表导出选项')
    comps.sort((a,b)=>Number(b.likely)-Number(a.likely)||natural(a.ref,b.ref))
    return {comps,nets}
  }
  function guess(s){
    s=s.toUpperCase()
    const hints=[]
    if(/(^|[^A-Z])(?:U?S?ART\d*[_-]?)?TXD?\d*(?![A-Z])/.test(s)) hints.push('TX')
    if(/(^|[^A-Z])(?:U?S?ART\d*[_-]?)?RXD?\d*(?![A-Z])/.test(s)) hints.push('RX')
    if(/^(?:[AD]?GND|0V|VSS)$/.test(s)) hints.push('GND')
    return hints.length===1?hints[0]:'?'
  }
  function connector(graph,ref,title){
    const c=graph.comps.find(x=>x.ref===ref)
    need(c,'没有找到连接器 '+ref)
    need(c.pins.length<=128,'单个连接器最多支持 128 针')
    const pins=c.pins.map(pin=>{
      const peers=(graph.nets.get(pin.net)||[]).filter(p=>p.ref!==ref)
      const chips=peers.filter(p=>/^(U|IC)\d/i.test(p.ref))
      const unique=[...new Set(chips.map(p=>guess(p.label)).filter(r=>r!=='?'))]
      const hint=unique.length===1?unique[0]:unique.length?'?':guess(pin.net)
      const trace=chips.concat(peers.filter(p=>!chips.includes(p))).slice(0,12).map(p=>p.ref+'.'+p.id+(p.label?' '+p.label:''))
      return {...pin,role:'?',hint,trace,extra:Math.max(0,peers.length-trace.length)}
    })
    return {title:str(title),ref,pins,model:c.name}
  }
  function validateBoard(b){
    need(b&&str(b.title)&&str(b.ref)&&Array.isArray(b.pins)&&b.pins.length>0&&b.pins.length<=128,'无效的板卡配置')
    const seen=new Set()
    for(const p of b.pins){
      need(typeof p.id==='string'&&str(p.id)&&!seen.has(p.id),'针号重复或缺失')
      seen.add(p.id)
      need(typeof p.role==='string'&&Object.hasOwn(roles,p.role),'未知引脚类型')
      for(const v of [p.net,p.label]) need(typeof v==='string'&&v===str(v),'网络或引脚名无效')
      need(Array.isArray(p.trace)&&p.trace.length<=12&&p.trace.every(t=>typeof t==='string'&&str(t)),'引脚路径无效')
      need(!p.extra||Number.isSafeInteger(p.extra),'路径数量无效')
    }
    return b
  }
  function validate(s){
    validateBoard(s.a);validateBoard(s.b)
    need(Array.isArray(s.map)&&s.map.length===s.a.pins.length&&s.map.every(x=>typeof x==='string'&&str(x)===x),'线束对应表无效')
    if(s.before!==undefined)need(Array.isArray(s.before)&&s.before.length===s.map.length&&s.before.every(x=>typeof x==='string'&&str(x)===x),'旧线序无效')
    need(Array.isArray(s.locks)&&s.locks.length===s.map.length&&s.locks.every(v=>typeof v==='boolean'),'锁定信息无效')
    return s
  }
  const opposite={TX:'RX',RX:'TX'}
  // Conventional rail names are hints only. They do not establish ratings.
  function nominal(net){
    const m=net.toUpperCase().match(/^\+?(\d{1,2})(?:\.(\d+))?V(\d*)$/)
    if(!m||m[2]&&m[3]) return null
    return Number(m[1]+'.'+(m[2]||m[3]||'0'))
  }
  function pair(p,q){
    if(!q) return ['bad','目标针脚不存在']
    const x=p.role, y=q.role
    if(x==='?'||y==='?') return ['wait','用途待确认']
    if(x==='SKIP'||y==='SKIP') return ['bad','接入了排除的针脚']
    if(!p.net||!q.net) return ['bad','板内网络缺失']
    if((power(x)&&y==='GND')||(x==='GND'&&power(y))) return ['bad','电源与地误连']
    if(rail(x)||rail(y)){
      if(x==='GND'&&y==='GND') return ['ok','共地']
      if(power(x)&&power(y)){
        if(x===y) return ['bad',x==='OUT'?'电源输出相接':'缺少电源输出']
        const v=nominal(p.net), w=nominal(q.net)
        if(v!==null&&w!==null&&v!==w) return ['wait','电源网络标称电压不同']
        return ['ok','供电方向匹配']
      }
      return ['bad','供电或地线接入信号']
    }
    if(x===y) return ['bad',x==='TX'?'发送端相接':'接收端相接']
    return ['ok','收发匹配']
  }
  function check(s){
    validate(s)
    const {a,b,map,locks}=s, right=new Map(b.pins.map(p=>[p.id,p]))
    const issues=[],add=(level,text)=>issues.push({level,text})
    for(const [side,board] of [['A',a],['B',b]]){
      const active=board.pins.filter(p=>p.role!=='SKIP')
      for(const r of ['TX','RX','GND']){
        const n=active.filter(p=>p.role===r).length
        if(n===0) add(active.some(p=>p.role==='?')?'wait':'bad',side+' 板缺少已确认的 '+r)
        if(n>1&&signal(r)) add('wait',side+' 板有多个 '+r+'，请只保留同一组串口')
      }
      for(const net of new Set(active.map(p=>p.net).filter(Boolean))){
        const ties=active.filter(p=>p.net===net&&p.role!=='?')
        if(ties.length>1&&(new Set(ties.map(p=>p.role)).size>1||signal(ties[0].role))){
          add('bad',side+' 板网络 '+net+' 被多个不兼容的针脚共用')
        }
      }
    }
    const rows=a.pins.map((p,i)=>{
      const dest=map[i],q=right.get(dest)
      let [level,text]=!dest?(p.role==='SKIP'?['skip','未接入']:p.role==='?'?['wait','用途待确认']:['bad','线束漏接']):
        map.indexOf(dest)!==map.lastIndexOf(dest)?['bad','目标针脚重复']:pair(p,q)
      if(level==='ok'&&[p,q].some(pin=>signal(pin.role)&&!pin.trace.length)) {level='wait';text='未找到板内对端'}
      return {p,q,dest,i,level,text,locked:locks[i]||rail(p.role)||rail(q?.role)}
    })
    for(const q of b.pins)if(q.role!=='SKIP'&&!map.includes(q.id)) add(q.role==='?'?'wait':'bad','B 板 '+b.ref+'.'+q.id+' '+roles[q.role]+' 未连接')
    const bad=rows.filter(r=>r.level==='bad').length+issues.filter(t=>t.level==='bad').length
    const wait=rows.filter(r=>r.level==='wait').length+issues.filter(t=>t.level==='wait').length
    return {rows,issues,bad,wait,status:bad?'bad':wait?'wait':'ok'}
  }
  // A confirmed full-duplex UART has exactly one TX and one RX per side.
  // Each has one valid peer, hence every changed endpoint is necessary.
  function propose(s){
    const old=check(s)
    if(!old.bad||old.wait||old.rows.some(r=>r.dest&&!r.q)) return null
    const map=s.map.slice()
    for(const {p,i,locked} of old.rows) if(signal(p.role)){
      const targets=s.b.pins.filter(q=>q.role===opposite[p.role])
      if(targets.length!==1) return null
      if(locked&&map[i]!==targets[0].id) return null
      map[i]=targets[0].id
    }
    if(check({...s,map}).status!=='ok') return null
    return map
  }
  // Keep physical numbers, including disappeared pins. Never silently reindex.
  function reuse(old,a,b){
    validate(old);validateBoard(a);validateBoard(b)
    const index=p=>old.a.pins.findIndex(x=>x.id===p.id)
    const next={a,b,map:a.pins.map(p=>old.map[index(p)]??''),locks:a.pins.map(p=>old.locks[index(p)]??false)}
    const changes=[]
    for(const [side,before,after] of [['A',old.a,a],['B',old.b,b]]){
      if(before.ref!==after.ref) changes.push({side,id:'接口',from:before.ref,to:after.ref})
      const ids=new Set([...before.pins,...after.pins].map(p=>p.id))
      for(const id of ids){
        const p=before.pins.find(x=>x.id===id),q=after.pins.find(x=>x.id===id)
        const summary=t=>t?[t.role,t.net||'无网络',t.label,...t.trace].filter(Boolean).join(' · '):'无此针'
        if(summary(p)!==summary(q)) changes.push({side,id,from:summary(p),to:summary(q)})
      }
    }
    const lost=old.a.pins.some((p,i)=>old.map[i]&&!a.pins.some(t=>t.id===p.id))
    const removed=lost||old.map.some(id=>id&&!b.pins.some(p=>p.id===id))
    const verdict=check(next).status
    const unknown=old.a.ref!==a.ref||old.b.ref!==b.ref||old.a.pins.length!==a.pins.length||old.b.pins.length!==b.pins.length||changes.some(c=>c.from==='无此针'||c.to==='无此针')
    return {next,changes,verdict:removed||verdict==='bad'?'bad':unknown||verdict==='wait'||check(old).status!=='ok'?'wait':'ok'}
  }
  const api={roles,rail,parse,connector,validate,validateBoard,check,propose,reuse,natural}
  if(typeof module!=='undefined'&&module.exports) module.exports=api
  else root.BoardLink=api
})(globalThis)
