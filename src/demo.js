(function(root){
  'use strict'
  function sparkfun(core,data,kind){
    const get=(k,title,roles)=>{
      const board=core.connector(core.parse(data[k]),'JP1',title)
      board.pins.forEach((p,i)=>core.chooseRole(board,p,roles[i],'example'))
      board.source='public'
      return board
    }
    const a=get('mini','Pro Mini · v14',['SKIP','TX','RX','SKIP','SKIP','GND'])
    const b=get('ftdi','FTDI Basic · v24',['GND','SKIP','SKIP','TX','RX','SKIP'])
    const s={a,b,map:['','5','4','','','1'],locks:[false,false,false,false,false,true]}
    let baseline=null
    if(kind==='public-cross')s.map=['','4','5','','','1']
    if(kind==='public-revision'){
      baseline=JSON.parse(JSON.stringify(s))
      const revision=JSON.parse(JSON.stringify(data.ftdi))
      const jp=Object.values(revision.components).find(c=>c.props?.Designator==='JP1')||revision.components.JP1
      const pins=jp.pinInfoMap||jp.pins
      ;[pins[4].net,pins[5].net]=[pins[5].net,pins[4].net]
      s.b=core.connector(core.parse(revision),'JP1','FTDI Basic · 模拟改版')
      s.b.source='simulation'
      s.b.pins.forEach((p,i)=>core.chooseRole(s.b,p,i===3?'RX':i===4?'TX':b.pins[i].role,'example'))
    }
    return {s,baseline}
  }
  function build(core,data,kind='cross'){
    if(kind.startsWith('public'))return sparkfun(core,data,kind)
    const get=(k,ref,title,roles)=>{
      const board=core.connector(core.parse(data[k]),ref,title)
      board.pins.forEach((p,i)=>core.chooseRole(board,p,roles[i],'example'))
      board.synthetic=true
      return board
    }
    const a=get('controller','J1','主控板 A1',['OUT','TX','RX','GND'])
    const b=get('display','J2','显示板 B1',['IN','RX','TX','GND'])
    const s={a,b,map:['1','2','3','4'],locks:[false,false,false,false]}
    let baseline=null
    if(kind==='cross') s.map=['1','3','2','4']
    if(kind==='reverse') s.map=['4','3','2','1']
    if(kind==='open') s.map[2]=''
    if(kind==='resistor'){
      const raw=JSON.parse(JSON.stringify(data.controller))
      const chip=Object.values(raw.components).find(c=>c.props.Designator==='U1')
      const tx=chip.pinInfoMap['2']
      raw.components.R1={pins:{1:tx.net,2:'AFTER_R1'}}
      tx.net='AFTER_R1'
      s.a=core.connector(core.parse(raw),'J1','主控板 · 串联电阻')
      s.a.pins.forEach((p,i)=>core.chooseRole(s.a,p,a.pins[i].role,'example'))
    }
    if(kind==='revision'){
      baseline=JSON.parse(JSON.stringify(s))
      s.b=get('display-v2','J2','显示板 B2',['IN','TX','RX','GND'])
    }
    if(kind==='unknown') core.chooseRole(s.b,s.b.pins[1],'?','example')
    return {s,baseline}
  }
  if(typeof module!=='undefined'&&module.exports) module.exports=build
  else root.makeDemo=build
})(globalThis)
