// Interface-only EDA fixtures. No footprints or production intent.
const fs=require('node:fs'),path=require('node:path'),{randomBytes}=require('node:crypto')
const uid=()=>randomBytes(8).toString('hex')
function fixture(side,folder){
  const root=path.resolve(folder),name=path.basename(root)
  const board=uid(),sch=uid(),sheet=uid(),client=uid(),stamp=Date.now()
  const index={name,content:'BoardLink UART interface test',archive:false,format:'folder',ticket:1,g_ticket:1,boards:[],profile:{
    boards:{[board]:{uuid:board,title:'Main',zIndex:1}},
    schematics:{[sch]:{uuid:sch,name:'UART',board,version:String(stamp),source:'',updateTime:stamp}},
    sheets:{[sheet]:{uuid:sheet,title:'Pins',schematic_uuid:sch,zIndex:1,source:'',version:String(stamp),updateTime:stamp}},
    pcbs:{},panels:{}
  }}
  const lines=[]
  let tick=0 // document order
  function record(type,data,id=uid()){
    const head={type,ticket:++tick}
    if(type!=='DOCHEAD')head.id=id
    lines.push(JSON.stringify(head)+'||'+JSON.stringify(data)+'|')
    return id
  }
  function doc(docType,uuid,meta){
    record('DOCHEAD',{docType,client,uuid,updateTime:stamp,version:String(stamp),editVersion:'4.1.128',user:{}})
    record('META',meta,'META')
    if(docType!=='DEVICE')record('CANVAS',{originX:0,originY:0,yAxisDirection:'up'},'CANVAS')
  }
  function attr(parentId,key,value,x=null,y=null,partId='',align='LEFT_MIDDLE'){
    record('ATTR',{parentId,key,value,partId,x,y,align,keyVisible:false,valueVisible:x!==null,
      locked:false,rotation:0,fontSize:7,fontFamily:null,color:null,fillColor:null,version:'2.0',groupId:'',zIndex:tick,yAxisDirection:'up'})
  }
  const render=['mini','ftdi'].includes(side)?publicInterface:testInterface
  render(side,{doc,record,attr,sheet,sch,layer:()=>tick})
  fs.mkdirSync(root,{recursive:false})
  fs.mkdirSync(path.join(root,'sch','UART'),{recursive:true})
  fs.writeFileSync(path.join(root,name+'.eprj3'),JSON.stringify(index,null,2))
  fs.writeFileSync(path.join(root,'sch','UART','Pins.esch2'),lines.join('\n')+'\n')
}
function testInterface(side,{doc,record,attr,sheet,sch,layer}){
  const a=side==='A', v2=side==='C'
  const order=a||v2?[1,2,3,4]:[1,3,2,4]
  const nets=['+3V3',(a?'A':'B')+'_UART_TX',(a?'A':'B')+'_UART_RX','GND']
  function device(jack){
    const title=jack?'BL_Header':'BL_UART',partId=title+'.1',sym=uid(),dev=uid(),dir=jack?1:-1
    doc('SYMBOL',sym,{title,description:'Test only',tags:[],docType:2,source:''})
    record('PART',{BBOX:[-60,-45,60,45],title:partId},partId)
    attr('','Symbol',title,null,null,partId)
    attr('','Designator',jack?'J?':'U?',null,null,partId)
    record('RECT',{partId,groupId:'',locked:false,zIndex:layer(),dotX1:-40,dotY1:42,dotX2:40,dotY2:-42,radiusX:0,radiusY:0,rotation:0,strokeWidth:1,yAxisDirection:'up'})
    for(let i=0;i<4;i++){
      const y=30-i*20
      const id=record('PIN',{partId,groupId:'',locked:false,zIndex:layer(),display:true,x:60*dir,y,length:20,rotation:jack?180:0,color:null,pinShape:'NONE',yAxisDirection:'up'})
      attr(id,'Pin Name',jack?['3V3','TX','RX','GND'][i]:['VDD','UART_TX','UART_RX','GND'][order[i]-1],36*dir,y,partId,jack?'RIGHT_MIDDLE':'LEFT_MIDDLE')
      attr(id,'Pin Number',String(jack?i+1:order[i]),50*dir,y+6,partId,'CENTER_MIDDLE')
      attr(id,'Pin Type','Undefined',null,null,partId)
    }
    doc('DEVICE',dev,{title,source:'',tags:[],images:[],attributes:{Symbol:sym,'Add into BOM':'yes','Convert to PCB':'yes'}})
    return {title,sym,dev,partId}
  }
  const parts=[device(true),device(false)]
  doc('SCH_PAGE',sheet,{title:'Pins',schematic:sch,source:'',zIndex:1})
  for(const [n,p] of parts.entries()){
    const x=200+n*320,y=600
    const id=record('COMPONENT',{partId:p.partId,x,y,rotation:0,isMirror:false,attrs:{Footprints:'[]',Devices:'[]',DeviceName:null,FootprintName:null},zIndex:layer(),yAxisDirection:'up'})
    attr(id,'Symbol',p.sym);attr(id,'Device',p.dev)
    attr(id,'Designator',(n?'U':'J')+(a?1:2),x-40,662)
    attr(id,'Name',p.title,x-40,650)
    attr(id,'Add into BOM','yes');attr(id,'Convert to PCB','yes')
  }
  order.forEach((num,i)=>{
    const y=630-20*i,wire=record('WIRE',{zIndex:layer()})
    record('LINE',{startX:260,startY:y,endX:460,endY:y,lineGroup:wire,yAxisDirection:'up',strokeWidth:null,strokeColor:null,strokeStyle:null,fillColor:null,fillStyle:null})
    attr(wire,'NET',nets[num-1],335,y+5)
  })
}
// Rebuild just the JP1 same-net pads from the verified SparkFun snapshots.
// No third-party drawing, native EAGLE project or production PCB is generated.
function publicInterface(side,{doc,record,attr,sheet,sch,layer}){
  const {components}=require('../examples/sparkfun/'+side+'.json')
  const parts=[]
  for(const [ref,c] of Object.entries(components)){
    const title='BL_'+side+'_'+ref,partId=title+'.1',sym=uid(),dev=uid()
    const pins=Object.entries(c.pins),bottom=-(pins.length-1)*20-12
    doc('SYMBOL',sym,{title,description:'JP1 projection only',tags:[],docType:2,source:''})
    record('PART',{BBOX:[-70,bottom,60,12],title:partId},partId)
    attr('','Symbol',title,null,null,partId)
    attr('','Designator',ref.replace(/\d+$/,'?'),null,null,partId)
    record('RECT',{partId,groupId:'',locked:false,zIndex:layer(),dotX1:-70,dotY1:12,dotX2:40,dotY2:bottom,radiusX:0,radiusY:0,rotation:0,strokeWidth:1,yAxisDirection:'up'})
    pins.forEach(([number,pin],i)=>{
      const y=-i*20
      const id=record('PIN',{partId,groupId:'',locked:false,zIndex:layer(),display:true,x:60,y,length:20,rotation:180,color:null,pinShape:'NONE',yAxisDirection:'up'})
      attr(id,'Pin Name',pin.name,36,y,partId,'RIGHT_MIDDLE')
      attr(id,'Pin Number',number,50,y+6,partId,'CENTER_MIDDLE')
      attr(id,'Pin Type','Undefined',null,null,partId)
    })
    doc('DEVICE',dev,{title,source:'',tags:[],images:[],attributes:{Symbol:sym,'Add into BOM':'yes','Convert to PCB':'yes'}})
    parts.push({sym,dev,ref,partId,pins,name:c.name})
  }
  doc('SCH_PAGE',sheet,{title:'Pins',schematic:sch,source:'',zIndex:1})
  const heights=[820,820,820]
  parts.sort((a,b)=>b.pins.length-a.pins.length)
  for(const p of parts){
    const col=heights.indexOf(Math.max(...heights)),x=160+col*300,y=heights[col]
    heights[col]-=p.pins.length*20+65
    const id=record('COMPONENT',{partId:p.partId,x,y,rotation:0,isMirror:false,attrs:{Footprints:'[]',Devices:'[]',DeviceName:null,FootprintName:null},zIndex:layer(),yAxisDirection:'up'})
    attr(id,'Symbol',p.sym);attr(id,'Device',p.dev)
    attr(id,'Designator',p.ref,x-70,y+36);attr(id,'Name',p.name,x-70,y+24)
    attr(id,'Add into BOM','yes');attr(id,'Convert to PCB','yes')
    p.pins.forEach(([,pin],i)=>{
      const lineGroup=record('WIRE',{zIndex:layer()}),row=y-i*20
      record('LINE',{startX:x+60,startY:row,endX:x+170,endY:row,lineGroup,yAxisDirection:'up',strokeWidth:null,strokeColor:null,strokeStyle:null,fillColor:null,fillStyle:null})
      attr(lineGroup,'NET',pin.net,x+100,row+5)
    })
  }
}
if(!['A','B','C','mini','ftdi'].includes(process.argv[2])||!process.argv[3]) throw Error('Use node tools/fixture.cjs A|B|C|mini|ftdi <new folder>')
fixture(process.argv[2],process.argv[3])
