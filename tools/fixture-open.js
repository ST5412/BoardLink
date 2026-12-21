// Only for the generated single-page test project.
let available=false
for(let i=0;i<16;i++){
  if(await eda.dmt_Project.waitForReady(undefined,1200)){available=true;break}
  await new Promise(resolve=>eda.sys_Timer.setTimeoutTimer('bl-'+Math.random(),400,resolve))
}
if(!available) throw Error('PROJECT_NOT_READY '+JSON.stringify(await eda.dmt_Project.getReadyState()))
const pages=await eda.dmt_Schematic.getAllSchematicPagesInfo()
if (pages.length!==1 || !pages[0].uuid) throw Error('EXPECTED_TEST_PAGE')
const tab=await eda.dmt_EditorControl.openDocument(pages[0].uuid)
if(!tab || !await eda.dmt_EditorControl.waitForDocumentReady(pages[0].uuid,20000)) throw Error('OPEN_FAILED')
return {ready:true}
