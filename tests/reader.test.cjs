const test=require('node:test'), assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const body=fs.readFileSync(path.resolve(__dirname,'../tools/read-eda.js'),'utf8')
const read=new (Object.getPrototypeOf(async()=>{}).constructor)('eda',body)
function fake(changes={}){
  let calls=0
  const info={uuid:'page1',parentProjectUuid:'p1',documentType:1}
  const api={
    dmt_SelectControl:{getCurrentDocumentInfo:async()=>++calls===3 && changes.switched?{...info,uuid:'page2'}:changes.empty?null:info},
    sch_Document:{waitForAllDocsConsistent:async()=>({ok:!changes.busy})},
    sch_ManufactureData:{getNetlistFile:async(n,t)=>{
      assert.equal(t,'JLCEDA')
      return new Blob([changes.missing?'{}':'{"components":{"1":{"props":{"Name":"主板"}}}}'])
    }}
  }
  return api
}
test('接口替身保留中文和组件数量',async()=>{
  const res=await read(fake());assert.equal(res.count,1);assert.match(res.source,/主板/)
})
for(const [flag,code] of Object.entries({empty:'NO_SCHEMATIC',busy:'NOT_READY',switched:'SHEET_CHANGED',missing:'EMPTY_NETLIST'})){
  test('接口替身拦截 '+code,()=>assert.rejects(read(fake({[flag]:true})),new RegExp(code)))
}
