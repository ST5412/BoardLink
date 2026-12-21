// Body for lceda-pro invoke --code-file. Never opens, saves or changes a document.
const getPage = () => eda.dmt_SelectControl.getCurrentDocumentInfo()
const page = await getPage()
if (!page || page.documentType !== 1 || !page.uuid) throw Error('NO_SCHEMATIC')
const same = p => p && p.uuid === page.uuid && p.documentType === 1 &&
  p.parentProjectUuid === page.parentProjectUuid
const ready = await eda.sch_Document.waitForAllDocsConsistent({timeoutMs: 25000})
if (!ready?.ok) throw Error('NOT_READY')
if (!same(await getPage())) throw Error('SHEET_CHANGED')
const f = await eda.sch_ManufactureData.getNetlistFile('BoardLink','JLCEDA')
if (!f?.size) throw Error('NO_NETLIST')
const source = (await f.text()).replace(/^\uFEFF/, '')
const data = JSON.parse(source)
const count = Object.keys(data?.components || {}).length
if (!count) throw Error('EMPTY_NETLIST')
if (!same(await getPage())) throw Error('SHEET_CHANGED')
return { count, source }
