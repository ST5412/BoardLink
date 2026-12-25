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
    const synthetic=comps.some(c=>c.name==='BL_Header')&&comps.some(c=>c.name==='BL_UART')
    const excerpt=['mini','ftdi'].includes(data.sparkfun)||comps.some(c=>/^BL_(mini|ftdi)_JP1$/.test(c.name))
    return {comps,nets,synthetic,excerpt}
  }
  // A direction is a whole UART function, never a substring of EMAC_TX,
  // CLK_RX, CAN_TX etc. A multiplexed GPIO needs a separate use decision.
  function uart(label,allowShort=false){
    const m=label.match(/^(?:(?:LPUART|USART|UART)\d*[_-]?|(U\d+)[_-]?)?(TX[DO]?|RX[DI]?)\d*$/i)
    return m&&(!m[1]||allowShort)?m[2].slice(0,2).toUpperCase():'?'
  }
  function netClue(net){
    const parts=net.split('/').filter(t=>signal(uart(t,true)))
    return parts.length===1?{label:parts[0],direction:uart(parts[0],true)}:null
  }
  const ground=net=>/^(?:[AD]?GND|0V|VSS)$/i.test(net)
  const generic=/^(?:P[A-Z]\d+|GPIO[_-]?\d+|IO\d+)(?=$|[\/_,\s.(|:-])/i
  function chipFunction(name,net){
    const simple=uart(name)
    if(signal(simple))return {direction:simple}
    // Some EAGLE symbols use PD1(TXD). Require a matching, explicit
    // signal net as well as the single port alias. Lists stay undecided.
    const alias=name.match(/^P[A-Z]\d+\((TXD|RXD)\)$/i)
    if(alias&&netClue(net)?.direction===uart(alias[1]))return {direction:uart(alias[1])}
    return {direction:'?',configurable:generic.test(name)||/^U\d+[_-]?(?:TXD?|RXD?)$/i.test(name)}
  }
  function pinStamp(p){
    // Stable across sorting, cable previews and edits to the board title.
    const points=(p.contacts||p.trace.map(legacyContact)).map(t=>JSON.stringify([t.ref,t.id,t.label]))
    return JSON.stringify([p.id,p.label,p.net,points.sort(),p.extra||0])
  }
  function expired(p,ref){
    const d=p.decision
    return !!d&&(d.stamp!==pinStamp(p)||(ref!==undefined&&d.ref!==ref)||d.role!==p.role)
  }
  function bind(b,p,via){
    p.decision={via,ref:b.ref,role:p.role,stamp:pinStamp(p)}
    p.hint=suggestion(p)
  }
  function chooseRole(b,p,role,via='manual'){
    need(Object.hasOwn(roles,role),'未知引脚类型')
    if(via==='hint')need(role!=='?'&&role===suggestion(p),'该针脚需要人工确认')
    p.role=role
    delete p.confirmation
    delete p.review
    bind(b,p,via)
  }
  function confirm(b,p,note){
    const text=str(note)
    need(text.length<=120&&signal(p.role)&&!expired(p,b.ref)&&!p.review,'请重新选择方向并填写复用依据')
    if(text)p.confirmation={role:p.role,note:text}
    else delete p.confirmation
    bind(b,p,'manual')
  }
  const sources={sheet:'引脚表',firmware:'板包'}
  function setReference(b,p,source,role){
    need(Object.hasOwn(sources,source)&&(role===''||signal(role)),'无效的方向资料')
    need(!expired(p,b.ref),'原确认已过期，请重新核对')
    p.references={...p.references}
    if(role)p.references[source]=role
    else delete p.references[source]
    if(!Object.keys(p.references).length)delete p.references
    delete p.confirmation
    bind(b,p,p.decision?.via||'manual')
  }
  function evidence(p){
    const facts=[],net=netClue(p.net)
    if(net)facts.push('网名 '+net.label+' · 候选 '+net.direction)
    for(const chip of (p.contacts||p.trace.map(legacyContact)).filter(isChip)){
      const {direction,configurable}=chipFunction(chip.label,p.net)
      if(signal(direction))facts.push('芯片 '+chip.ref+'.'+chip.id+' · '+direction)
      if(configurable){
        const names=chip.label.split(/[\/(),\s|]+/).filter(t=>signal(uart(t,true)))
        facts.push('芯片可选功能'+(names.length?' '+names.join(' / '):' · 需核对配置'))
      }
      const other=chip.label.split('/').find(t=>/^(?:EMAC|ETH|CAN\d*|USB|SPI\d*)_(?:TX|RX)/i.test(t))
      if(other)facts.push('其他外设功能 '+other+' · 不用于判断 UART')
    }
    for(const [key,name] of Object.entries(sources))if(p.references?.[key])facts.push(name+' '+p.references[key])
    if(p.role!=='?'){
      const source={manual:'人工选择',hint:'填入提示',example:'示例设定',saved:'旧档复核'}[p.decision?.via]||'已选用途'
      facts.push(source+' · '+roles[p.role])
    }
    return facts
  }
  const isChip=p=>/^(?:U|IC)\d+[A-Z]?$/i.test(p.ref)
  const describe=p=>p.ref+'.'+p.id+(p.label?' '+p.label:'')
  // 0.1.0 stored formatted traces only. Accept a conventional, unambiguous
  // designator and pad number. New imports also retain structured contacts.
  function legacyContact(t){
    const m=t.match(/^([A-Za-z]+\d+[A-Za-z]?)\.([A-Za-z0-9_-]+)(?: (.*))?$/)
    return m?{ref:m[1],id:m[2],label:m[3]||''}:{ref:'',id:'',label:''}
  }
  function endpointInfo(pin){
    const points=pin.contacts||pin.trace.map(legacyContact)
    const chips=points.filter(isChip)
    const uncertain=(reason,kind='unknown')=>({kind,reason,direction:'?',ready:false})
    if(!pin.net||!pin.trace.length)return uncertain('未找到板内对端')
    if(pin.contacts&&(points.length!==pin.trace.length||points.some((p,i)=>describe(p)!==pin.trace[i])))return uncertain('同网端点与路径不一致')
    if(!chips.length){
      const passive=points.some(p=>/^(?:R|RN|C|L|FB|SJ|D|F)\d/i.test(p.ref))
      return passive?uncertain('仅到中间器件','intermediate'):uncertain('未识别芯片端点')
    }
    if(chips.length>1||(!pin.contacts&&pin.extra))return uncertain('多个或未列全的芯片端点')
    const {direction,configurable}=chipFunction(chips[0].label,pin.net)
    if(configurable){
      if(signal(pin.role)&&pin.confirmation?.role===pin.role&&pin.confirmation.note.trim())
        return {kind:'chip',direction:pin.role,ready:true,reason:'已到芯片 · 人工核实',configurable:true}
      return {...uncertain(signal(pin.role)?'缺少复用依据':'功能待选','chip'),configurable:true}
    }
    if(!signal(direction))return uncertain('芯片串口用途待核','chip')
    if(signal(pin.role)&&pin.role!==direction)return {kind:'chip',direction,ready:false,reason:'与芯片方向不符'}
    return {kind:'chip',direction,ready:true,reason:'已到芯片'}
  }
  function pathInfo(pin){
    const info=endpointInfo(pin)
    const pending=reason=>({...info,direction:'?',ready:false,reason})
    const refs=Object.values(pin.references||{})
    const clash=refs.some(d=>(signal(info.direction)&&d!==info.direction)||
      (pin.role!=='?'&&pin.role!=='SKIP'&&d!==pin.role))
    if(new Set(refs).size>1||clash)
      return {...pending('资料冲突 · 核对引脚表与实际板包'),conflict:true}
    if(pin.review==='changed'||expired(pin))return pending('原确认已过期 · 请重选用途')
    if(pin.review==='legacy')return pending('旧方向来源不明 · 请重选用途')
    return info
  }
  function suggestion(p){
    const info=pathInfo(p)
    // A new, explicit chip direction can be *offered* on reimport. It
    // still needs "填入方向提示" and a confirmation before checking.
    if(!info.conflict&&p.review==='changed'){
      const fresh=endpointInfo(p)
      if(fresh.ready&&!fresh.configurable)return fresh.direction
    }
    if(info.conflict||p.review||expired(p))return '?'
    if(info.ready&&!info.configurable)return info.direction
    return ground(p.net)?'GND':'?'
  }
  function invalidate(p,reason){
    p.role='?'
    p.review=reason
    delete p.decision
    delete p.confirmation
    if(reason==='changed')delete p.references
    p.hint='?'
  }
  // Compare the connector-to-chip mapping, not the temporary cable map.
  function markChanges(before,after){
    for(const pin of after.pins){
      const old=before.pins.find(p=>p.id===pin.id)
      if(!old||!signal(old.role)||pin.role!=='?')continue
      if(before.ref!==after.ref||pinStamp(old)!==pinStamp(pin))invalidate(pin,'changed')
    }
    return after
  }
  function restore(s){
    validate(s)
    for(const b of [s.a,s.b])for(const p of b.pins){
      if(expired(p,b.ref))invalidate(p,'changed')
      else if(!p.decision&&signal(p.role)){
        // Pre-0.1.2 snapshots stored hints but did not identify auto-fill.
        // Re-check a direct path or an explicit manual GPIO note.
        if(pathInfo(p).ready)bind(b,p,'saved')
        else invalidate(p,'legacy')
      }
      p.hint=suggestion(p)
    }
    return s
  }
  function origin(b){
    if(b.synthetic||b.model==='BL_Header')return 'test'
    if(b.source==='excerpt')return 'excerpt'
    if(b.source==='public'||b.source==='simulation')return 'public'
    return 'import'
  }
  function connector(graph,ref,title){
    const c=graph.comps.find(x=>x.ref===ref)
    need(c,'没有找到连接器 '+ref)
    need(c.pins.length<=128,'单个连接器最多支持 128 针')
    const pins=c.pins.map(pin=>{
      const peers=(graph.nets.get(pin.net)||[]).filter(p=>p.ref!==ref)
      const chips=peers.filter(isChip)
      const contacts=chips.concat(peers.filter(p=>!isChip(p))).slice(0,12)
      const p={...pin,role:'?',contacts,trace:contacts.map(describe),extra:peers.length-contacts.length}
      p.hint=suggestion(p)
      return p
    })
    return {title:str(title),ref,pins,model:c.name,source:graph.excerpt?'excerpt':'import',synthetic:!!graph.synthetic}
  }
  function validateBoard(b){
    need(b&&str(b.title)&&str(b.ref)&&Array.isArray(b.pins)&&b.pins.length>0&&b.pins.length<=128,'无效的板卡配置')
    need(b.synthetic===undefined||typeof b.synthetic==='boolean','测试板标记无效')
    need(b.source===undefined||['import','public','simulation','excerpt'].includes(b.source),'板卡来源无效')
    const seen=new Set()
    for(const p of b.pins){
      need(typeof p.id==='string'&&str(p.id)&&!seen.has(p.id),'针号重复或缺失')
      seen.add(p.id)
      need(typeof p.role==='string'&&Object.hasOwn(roles,p.role),'未知引脚类型')
      for(const v of [p.net,p.label]) need(typeof v==='string'&&v===str(v),'网络或引脚名无效')
      need(Array.isArray(p.trace)&&p.trace.length<=12&&p.trace.every(t=>typeof t==='string'&&str(t)),'引脚路径无效')
      need(p.extra===undefined||Number.isSafeInteger(p.extra)&&p.extra>=0,'路径数量无效')
      if(p.contacts!==undefined)need(Array.isArray(p.contacts)&&p.contacts.length<=12&&
        p.contacts.every(t=>t&&[t.ref,t.id,t.label].every(v=>typeof v==='string'&&str(v)===v)&&t.ref&&t.id),'同网端点无效')
      if(p.confirmation!==undefined)need(p.confirmation&&signal(p.confirmation.role)&&typeof p.confirmation.note==='string'&&p.confirmation.note.length<=120&&str(p.confirmation.note),'复用依据无效')
      if(p.references!==undefined)need(isObject(p.references)&&!Array.isArray(p.references)&&
        Object.entries(p.references).every(([k,v])=>Object.hasOwn(sources,k)&&signal(v)),'方向资料无效')
      if(p.decision!==undefined){
        const d=p.decision
        need(d&&['manual','hint','saved','example'].includes(d.via)&&Object.hasOwn(roles,d.role)&&
          typeof d.ref==='string'&&str(d.ref)&&typeof d.stamp==='string'&&d.stamp.length<=65536,'方向来源无效')
      }
      if(p.review!==undefined)need(['changed','legacy'].includes(p.review)&&p.role==='?','复核状态无效')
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
    for(const [side,pin] of [['A',p],['B',q]]){
      if(pin.role==='SKIP'||(rail(pin.role)&&!pin.references))continue
      const path=pathInfo(pin)
      if(path.conflict||pin.review)return ['wait',side+' 端'+path.reason,pin]
    }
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
    for(const [side,pin] of [['A',p],['B',q]]){
      const path=pathInfo(pin)
      if(!path.ready)return ['wait',side+' 端'+path.reason]
    }
    if(x===y) return ['bad',x==='TX'?'发送端相接':'接收端相接']
    return ['ok','收发匹配']
  }
  function check(s){
    validate(s)
    const {a,b,map,locks}=s, right=new Map(b.pins.map(p=>[p.id,p]))
    const issues=[],add=(level,text)=>issues.push({level,text})
    if(origin(a)!==origin(b))add('wait','示例与其他来源混用，请导入配套的另一块板。')
    for(const [side,board] of [['A',a],['B',b]]){
      const active=board.pins.filter(p=>p.role!=='SKIP')
      for(const p of active)if(p.decision&&p.decision.ref!==board.ref)
        add('wait',side+' 板 '+board.ref+'.'+p.id+' 接口已改变，原确认已过期')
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
    const reported=new Set()
    const rows=a.pins.map((p,i)=>{
      const dest=map[i],q=right.get(dest)
      const [level,text,reviewPin]=!dest?(p.role==='SKIP'?['skip','未接入']:p.role==='?'?['wait','用途待确认']:['bad','线束漏接']):
        map.indexOf(dest)!==map.lastIndexOf(dest)?['bad','目标针脚重复']:pair(p,q)
      if(reviewPin)reported.add(reviewPin)
      return {p,q,dest,i,level,text,locked:locks[i]||rail(p.role)||rail(q?.role)}
    })
    for(const q of b.pins)if(q.role!=='SKIP'&&!map.includes(q.id)) add(q.role==='?'?'wait':'bad','B 板 '+b.ref+'.'+q.id+' '+roles[q.role]+' 未连接')
    // A missing or duplicate wire has its own fault. Don't lose a separate
    // direction conflict on an endpoint that never reached pair().
    let referenceConflicts=0
    for(const [side,board] of [['A',a],['B',b]])for(const p of board.pins){
      if(p.role==='SKIP'||!p.references||!pathInfo(p).conflict)continue
      referenceConflicts++
      if(reported.has(p))continue
      add('wait',side+' 板 '+board.ref+'.'+p.id+' 资料冲突 · '+evidence(p).join('，'))
    }
    const bad=rows.filter(r=>r.level==='bad').length+issues.filter(t=>t.level==='bad').length
    const wait=rows.filter(r=>r.level==='wait').length+issues.filter(t=>t.level==='wait').length
    return {rows,issues,bad,wait,referenceConflicts,status:bad?'bad':wait?'wait':'ok'}
  }
  // Dragging is a manual edit. Plan it without touching the saved cable or its baseline.
  // Indices refer to the full connector, even when the drawing hides unused pins.
  function rewire(s,from,to){
    const {a,b,map,locks}=s
    const owner=id=>map.indexOf(id)===map.lastIndexOf(id)?map.indexOf(id):-2
    const right=id=>b.pins.find(p=>p.id===id)
    const ambiguous={error:'同一针脚接了多根线，请从具体连线拖到空针'}
    const empty={error:'请把空针拖到对侧针脚'}
    const invalid={error:'请拖到参与接线的针脚'}
    if(!['wire','a','b'].includes(from.side)||!['a','b'].includes(to.side)||
      !(from.side==='b'?b:a).pins[from.index]||!s[to.side].pins[to.index])return invalid
    const next=map.slice()
    if(from.side!=='b'&&to.side==='a'){
      // Move the A end of a wire, swapping A rows when both are connected.
      if(!right(map[from.index]))return empty
      next[to.index]=map[from.index]
      next[from.index]=map[to.index]
    }else{
      const i=from.side!=='b'?from.index:to.side==='a'?to.index:owner(b.pins[from.index].id)
      if(i===-2)return ambiguous
      if(i<0)return empty
      const id=b.pins[to.side==='b'?to.index:from.index].id
      const other=owner(id)
      if(other===-2)return ambiguous
      next[i]=id
      if(other>=0)next[other]=map[i]
    }
    const changed=map.map((_,i)=>i).filter(i=>next[i]!==map[i])
    if(!changed.length)return {same:true}
    let supply=false
    for(const i of changed){
      if(locks[i])return {error:'A 板 '+a.ref+'.'+a.pins[i].id+' 已锁定，请先在逐针接线中解锁'}
      const dest=right(next[i])
      if(a.pins[i].role==='SKIP'||dest?.role==='SKIP'||(next[i]&&!dest))return invalid
      if(dest&&next.indexOf(dest.id)!==next.lastIndexOf(dest.id))return ambiguous
      if(rail(a.pins[i].role)||rail(right(map[i])?.role)||rail(dest?.role))supply=true
    }
    return {map:next,changed,supply}
  }
  // A confirmed full-duplex UART has exactly one TX and one RX per side.
  // Each has one valid peer, hence every changed endpoint is necessary.
  function propose(s){
    const old=check(s)
    if(!old.bad||old.wait||old.rows.some(r=>r.dest&&!r.q)) return null
    if([s.a,s.b].some(b=>b.pins.some(p=>signal(p.role)&&!pathInfo(p).ready)))return null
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
    function recheck(before,b){
      const pins=b.pins.map(p=>{
        const prev=before.pins.find(t=>t.id===p.id)
        const carried=!p.decision&&prev?.confirmation&&p.confirmation&&
          prev.confirmation.note===p.confirmation.note&&(before.ref!==b.ref||pinStamp(prev)!==pinStamp(p))
        if(!expired(p,b.ref)&&!carried)return p
        const copy={...p}
        invalidate(copy,'changed')
        return copy
      })
      return {...b,pins}
    }
    a=recheck(old.a,a)
    b=recheck(old.b,b)
    const next={a,b,map:a.pins.map(p=>old.map[index(p)]??''),locks:a.pins.map(p=>old.locks[index(p)]??false)}
    const changes=[]
    for(const [side,before,after] of [['A',old.a,a],['B',old.b,b]]){
      if(before.ref!==after.ref) changes.push({side,id:'接口',from:before.ref,to:after.ref})
      const ids=new Set([...before.pins,...after.pins].map(p=>p.id))
      for(const id of ids){
        const p=before.pins.find(x=>x.id===id),q=after.pins.find(x=>x.id===id)
        const summary=t=>t?[t.role,t.net||'无网络',t.label,...t.trace,t.confirmation?.note,
          ...Object.entries(sources).map(([k,name])=>t.references?.[k]?name+' '+t.references[k]:''),
          t.review?pathInfo(t).reason:''].filter(Boolean).join(' · '):'无此针'
        if(summary(p)!==summary(q)) changes.push({side,id,from:summary(p),to:summary(q)})
      }
    }
    const lost=old.a.pins.some((p,i)=>old.map[i]&&!a.pins.some(t=>t.id===p.id))
    const removed=lost||old.map.some(id=>id&&!b.pins.some(p=>p.id===id))
    const verdict=check(next).status
    const unknown=origin(old.a)!==origin(a)||origin(old.b)!==origin(b)||old.a.ref!==a.ref||old.b.ref!==b.ref||old.a.pins.length!==a.pins.length||old.b.pins.length!==b.pins.length||changes.some(c=>c.from==='无此针'||c.to==='无此针')
    return {next,changes,verdict:removed||verdict==='bad'?'bad':unknown||verdict==='wait'||check(old).status!=='ok'?'wait':'ok'}
  }
  const api={roles,rail,signal,origin,pathInfo,parse,connector,validate,validateBoard,check,rewire,propose,reuse,natural,
    suggestion,evidence,chooseRole,confirm,setReference,markChanges,restore}
  if(typeof module!=='undefined'&&module.exports) module.exports=api
  else root.BoardLink=api
})(globalThis)
