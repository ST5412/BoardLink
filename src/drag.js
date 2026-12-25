// The SVG is recreated on render. Keep all temporary drag state on this drawing.
function bindWiring(canvas,cable,{focus,commit,notify}){
  const svg=canvas.querySelector('svg')
  const hint=canvas.parentElement.querySelector('.drag-hint')
  const ports=Array.from(svg.querySelectorAll('[data-port]'),el=>{
    const {port:side,index}=el.dataset,ring=el.querySelector('.port-ring')
    return {el,side,index:+index,id:cable[side].pins[index].id,x:ring.cx.baseVal.value,y:ring.cy.baseVal.value}
  })
  const a=new Map(ports.filter(p=>p.side==='a').map(p=>[p.index,p]))
  const b=new Map(ports.filter(p=>p.side==='b').map(p=>[p.id,p]))
  const wires=new Map(Array.from(svg.querySelectorAll('.wire'),el=>[+el.dataset.i,el]))
  const owner=port=>port.side==='b'?cable.map.indexOf(port.id):port.index
  const handle=target=>{
    const el=target.closest('[data-port],.wire')
    if(!el)return null
    return el.dataset.port?ports.find(p=>p.el===el):{side:'wire',index:+el.dataset.i,el}
  }
  let drag=null,ignoreClick=false,frame=0
  const clearMarks=()=>{
    for(const el of svg.querySelectorAll('.lifted,.snap,.anchor'))el.classList.remove('lifted','snap','anchor')
  }
  function draw(x,y,u,z){
    const path=document.createElementNS(svg.namespaceURI,'path')
    path.setAttribute('d',wireCurve(x,y,u,z))
    drag.ghost.append(path)
  }
  function paint(){
    const {clientX,clientY,from,ghost}=drag
    const box=canvas.getBoundingClientRect()
    const inside=clientX>=box.left&&clientX<=box.right&&clientY>=box.top&&clientY<=box.bottom
    const {x,y}=new DOMPoint(clientX,clientY).matrixTransform(svg.getScreenCTM().inverse())
    const target=inside?ports.find(p=>Math.abs(y-p.y)<=25&&
      (p.side==='a'?x>=p.x-168&&x<=p.x+32:x>=p.x-32&&x<=p.x+168)):null
    const i=owner(from),left=a.get(i),right=from.side==='b'?from:b.get(cable.map[i])
    const plan=target?BoardLink.rewire(cable,from,target):null
    clearMarks()
    ghost.replaceChildren()
    const tone=plan?.error?'blocked':plan?.supply?'supply':'move'
    svg.dataset.drag=tone
    hint.dataset.tone=tone
    hint.classList.toggle('below',clientY<box.top+box.height/2)
    target?.el.classList.add('snap')
    if(plan?.map){
      const labels=[]
      for(const j of plan.changed){
        const p=a.get(j),q=b.get(plan.map[j])
        wires.get(j).classList.add('lifted')
        if(q){
          draw(p.x,p.y,q.x,q.y)
          p.el.classList.add('anchor')
          q.el.classList.add('anchor')
        }
        labels.push('A'+short(p.id,12)+' → '+(q?'B'+short(q.id,12):'未连接'))
      }
      const action=plan.supply?'需确认':plan.changed.length===2?'交换':'改接'
      hint.textContent=action+' · '+labels.join('，')
    }else{
      // Keep the opposite end attached for a same-side move. An empty pin
      // has no opposite end, so the rubber band always starts there.
      const moveA=right&&(!left||target?.side==='a'||(!target&&
        (from.side==='b'?x<530:from.side==='a'?x<270:clientX<drag.startX)))
      const anchor=moveA?right:left
      anchor?.el.classList.add('anchor')
      if(i>=0)wires.get(i).classList.add('lifted')
      const tip=target||{x,y}
      if(anchor&&anchor!==tip){
        if(moveA)draw(tip.x,tip.y,anchor.x,anchor.y)
        else draw(anchor.x,anchor.y,tip.x,tip.y)
      }
      hint.textContent=plan?.error||(plan?.same?'原接线不变':'拖到目标针脚，松开空白处取消')
    }
    return plan
  }
  function scroll(){
    frame=0
    if(!drag?.ghost)return
    const {clientX,clientY}=drag,box=canvas.getBoundingClientRect()
    if(clientX<box.left||clientX>box.right||clientY<box.top||clientY>box.bottom)return
    const delta=Math.max(0,clientY-box.bottom+24)-Math.max(0,box.top+24-clientY)
    if(!delta)return
    const before=canvas.scrollTop
    canvas.scrollTop+=delta/2
    if(canvas.scrollTop!==before){
      paint()
      frame=requestAnimationFrame(scroll)
    }
  }
  function cancel(){
    if(!drag)return
    const {from,id,ghost}=drag
    drag=null
    cancelAnimationFrame(frame)
    frame=0
    window.removeEventListener('keydown',escape)
    window.removeEventListener('blur',cancel)
    if(from.el.hasPointerCapture(id))from.el.releasePointerCapture(id)
    if(!ghost)return
    ignoreClick=true
    clearMarks()
    ghost.remove()
    delete svg.dataset.drag
    hint.hidden=true
    hint.textContent=''
  }
  function escape(e){
    if(e.key==='Escape')cancel()
  }
  svg.addEventListener('pointerdown',e=>{
    if(!e.isPrimary){cancel();return}
    if(e.button!==0||drag)return
    ignoreClick=false
    if(e.pointerType==='touch'&&!e.target.closest('.port-hit,.wire'))return
    const from=handle(e.target)
    if(!from)return
    from.el.setPointerCapture(e.pointerId)
    drag={from,id:e.pointerId,startX:e.clientX,startY:e.clientY}
    window.addEventListener('blur',cancel)
    window.addEventListener('keydown',escape)
  })
  // Mobile browsers may start scrolling despite touch-action on SVG children.
  // Leave the board background usable for scrolling through long connectors.
  svg.addEventListener('touchmove',e=>{
    if(drag&&e.cancelable&&e.touches.length===1)e.preventDefault()
  },{passive:false})
  svg.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return
    if(!drag.ghost){
      if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<5)return
      drag.ghost=document.createElementNS(svg.namespaceURI,'g')
      drag.ghost.setAttribute('class','drag-lines')
      svg.append(drag.ghost)
      hint.hidden=false
    }
    drag.clientX=e.clientX
    drag.clientY=e.clientY
    paint()
    if(!frame&&canvas.scrollHeight>canvas.clientHeight)frame=requestAnimationFrame(scroll)
  })
  svg.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return
    drag.clientX=e.clientX
    drag.clientY=e.clientY
    const plan=drag.ghost&&paint()
    cancel()
    if(plan?.map)commit(plan)
    else if(plan?.error)notify(plan.error)
  })
  for(const event of ['pointercancel','lostpointercapture']){
    svg.addEventListener(event,e=>{if(drag?.id===e.pointerId)cancel()})
  }
  svg.addEventListener('click',e=>{
    if(ignoreClick&&e.detail){e.stopPropagation();return}
    const port=handle(e.target)
    if(!port||port.side==='wire')return
    const i=owner(port)
    if(i>=0)focus(i)
    else notify('这个针脚还没有接线，可拖到对侧针脚')
  })
  return cancel
}
