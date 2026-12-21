(function(root){
  'use strict'
  function build(core,data,kind='cross'){
    const get=(k,ref,title,roles)=>{
      const board=core.connector(core.parse(data[k]),ref,title)
      board.pins.forEach((p,i)=>p.role=roles[i])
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
    if(kind==='revision'){
      baseline=JSON.parse(JSON.stringify(s))
      s.b=get('display-v2','J2','显示板 B2',['IN','TX','RX','GND'])
    }
    if(kind==='unknown') s.b.pins[1].role='?'
    return {s,baseline}
  }
  if(typeof module!=='undefined'&&module.exports) module.exports=build
  else root.makeDemo=build
})(globalThis)
