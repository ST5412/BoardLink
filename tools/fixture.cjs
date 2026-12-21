// Original, deliberately minimal EDA fixtures. No footprint or production intent.
const fs=require('node:fs'),path=require('node:path'),{randomBytes}=require('node:crypto')
const uid=()=>randomBytes(8).toString('hex')
function fixture(side,folder){
  const a=side==='A', v2=side==='C'
  const root=path.resolve(folder),name=path.basename(root)
  const board=uid(),sch=uid(),sheet=uid(),client=uid(),stamp=Date.now()
  const index={name,content:'BoardLink UART interface test',archive:false,format:'folder',ticket:1,g_ticket:1,boards:[],profile:{
    boards:{[board]:{uuid:board,title:'Main',zIndex:1}},
    schematics:{[sch]:{uuid:sch,name:'UART',board,version:String(stamp),source:'',updateTime:stamp}},
    sheets:{[sheet]:{uuid:sheet,title:'Pins',schematic_uuid:sch,zIndex:1,source:'',version:String(stamp),updateTime:stamp}},
    pcbs:{},panels:{}
  }}
  const lines=[]
  let tick=0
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
  const order=a||v2?[1,2,3,4]:[1,3,2,4]
  const nets=['+3V3',(a?'A':'B')+'_UART_TX',(a?'A':'B')+'_UART_RX','GND']
  function device(jack){
    const title=jack?'BL_Header':'BL_UART',partId=title+'.1',sym=uid(),dev=uid(),dir=jack?1:-1
    doc('SYMBOL',sym,{title,description:'Test only',tags:[],docType:2,source:''})
    record('PART',{BBOX:[-60,-45,60,45],title:partId},partId)
    attr('','Symbol',title,null,null,partId)
    attr('','Designator',jack?'J?':'U?',null,null,partId)
    record('RECT',{partId,groupId:'',locked:false,zIndex:tick,dotX1:-40,dotY1:42,dotX2:40,dotY2:-42,radiusX:0,radiusY:0,rotation:0,strokeWidth:1,yAxisDirection:'up'})
    for(let i=0;i<4;i++){
      const y=30-i*20
      const id=record('PIN',{partId,groupId:'',locked:false,zIndex:tick,display:true,x:60*dir,y,length:20,rotation:jack?180:0,color:null,pinShape:'NONE',yAxisDirection:'up'})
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
    const id=record('COMPONENT',{partId:p.partId,x,y,rotation:0,isMirror:false,attrs:{Footprints:'[]',Devices:'[]',DeviceName:null,FootprintName:null},zIndex:tick,yAxisDirection:'up'})
    attr(id,'Symbol',p.sym);attr(id,'Device',p.dev)
    attr(id,'Designator',(n?'U':'J')+(a?1:2),x-40,662)
    attr(id,'Name',p.title,x-40,650)
    attr(id,'Add into BOM','yes');attr(id,'Convert to PCB','yes')
  }
  order.forEach((num,i)=>{
    const y=630-20*i,wire=record('WIRE',{zIndex:tick})
    record('LINE',{startX:260,startY:y,endX:460,endY:y,lineGroup:wire,yAxisDirection:'up',strokeWidth:null,strokeColor:null,strokeStyle:null,fillColor:null,fillStyle:null})
    attr(wire,'NET',nets[num-1],335,y+5)
  })
  fs.mkdirSync(root,{recursive:false})
  fs.mkdirSync(path.join(root,'sch','UART'),{recursive:true})
  fs.writeFileSync(path.join(root,name+'.eprj3'),JSON.stringify(index,null,2))
  fs.writeFileSync(path.join(root,'sch','UART','Pins.esch2'),lines.join('\n')+'\n')
}
if(!['A','B','C'].includes(process.argv[2])||!process.argv[3]) throw Error('Use node tools/fixture.cjs A|B|C <new folder>')
fixture(process.argv[2],process.argv[3])
