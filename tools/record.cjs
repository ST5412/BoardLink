'use strict'
// Record the real offline app with Playwright. No access to desktop or camera.
const {chromium}=require('playwright'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url')
const root=path.resolve(__dirname,'..')
const main=async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const temp=fs.mkdtempSync(path.join(root,'work','record-'))
  const p=await browser.newPage({viewport:{width:1344,height:786}})
  p.setDefaultTimeout(6000)
  await p.route(/^https?:/,r=>r.abort())
  const scenes=[]
  const shot=async (stage,text,focus='',duration=4300)=>{
    await p.mouse.move(1,1)
    await p.waitForTimeout(220)
    const object=focus?await p.locator(focus).first().boundingBox():null
    scenes.push({stage,text,object,duration,src:'data:image/png;base64,'+(await p.screenshot()).toString('base64')})
  }
  const click=act=>p.locator(`[data-act="${act}"]`).first().click()
  const example=key=>p.selectOption('#example',key)
  const upload=async (k,name)=>{
    const request=p.waitForEvent('filechooser')
    await p.click(`[data-act="import"][data-side="${k}"]`)
    await (await request).setFiles(path.join(root,'examples',name+'.enet'))
    await p.waitForSelector('#boardtitle')
    await click('hints')
    await p.selectOption('[data-role="0"]',k==='a'?'OUT':'IN')
    await p.fill('#boardtitle',k==='a'?'主控板 A1':name==='display'?'显示板 B1':'显示板 B2')
  }
  await p.goto(pathToFileURL(path.join(root,'BoardLink.html')).href)
  await shot('双板串口联调','两块板收发都交叉了一次，还能通信吗？先看 BoardLink 找到的两处冲突。','.summary',5100)
  await upload('a','controller')
  await shot('读取工程','这里用独立测试工程经嘉立创 EDA CLI 导出的网表，先确认 J1 每个针脚的用途。','.modalbody table',5100)
  await click('useboard')
  await upload('b','display')
  await shot('检查板内连接','显示板 2 脚标着 TX，实际连到 U2 的 RX。确认信号方向时，要追到芯片引脚。','.modalbody tbody tr:nth-child(2)',5500)
  await click('useboard')
  await p.locator('[data-wire="2"]').focus()
  await p.keyboard.press('Enter')
  await shot('重复交叉','线束再次交叉，导致发送端相接、接收端相接。点击连线，右侧可查看完整路径。','.evidence',5300)
  await click('deselect')
  await shot('配线建议','保留电源和地线，调整两根串口信号线。先做模拟，不修改原理图。','.fix')
  await click('preview')
  await shot('模拟复查','直通线通过检查。退出预览可以保留原方案，应用线序则更新当前方案。','[data-act="apply"]')
  await click('apply')
  await click('baseline')
  await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight))
  await shot('保留基准','把通过检查的接线设为基准。现在假设显示板改版，我们想知道旧线束能否继续用。','.diff')
  await upload('b','display-v2')
  await shot('替换显示板','导入 B2 的测试网表。显示板改版后，2、3 脚对应的芯片功能发生了交换。','.modalbody table')
  await click('useboard')
  await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight))
  await shot('沿用旧线束','同一条直通线在 B2 上出现冲突。对照表指出受影响的针号和两版的网表路径。','.lower tbody',5200)
  await click('preview')
  await shot('验证改线','改用交叉线后，当前方案通过检查。下方旧线束的判断保持不变。','.summary')
  await click('apply')
  await p.evaluate(()=>window.scrollTo(0,0))
  const evt=p.waitForEvent('download')
  await click('export')
  const report=path.join(temp,'report.html')
  await (await evt).saveAs(report)
  await p.goto(pathToFileURL(report).href)
  await shot('接线图与对照表','导出本地 HTML 报告，保留两端芯片路径、原线序和新针号，浏览器中可打印。','table:first-of-type',5100)
  await p.goto(pathToFileURL(path.join(root,'BoardLink.html')).href)
  await example('reverse')
  await shot('异常保护','电源和地线反接时，软件标出冲突，停止推荐自动改线。此处仅演示测试数据。','.messages',4800)
  await example('unknown')
  await shot('验证范围','方向不明时标为待确认。工具只核验接线关系，电压、供电能力和实物通信仍需核实。','.summary',5300)
  await example('normal')
  await shot('离线复现','打开 BoardLink.html，切换内置示例即可复现。也可以使用自己的两份 .enet 网表。','#example',4800)
  const rec=await browser.newPage()
  rec.setDefaultTimeout(120000)
  const payload=await rec.evaluate(async scenes=>{
    const c=document.createElement('canvas')
    c.width=1344;c.height=928
    document.body.append(c)
    const ctx=c.getContext('2d',{alpha:false})
    const shots=await Promise.all(scenes.map(async o=>{
      const img=new Image()
      img.src=o.src;await img.decode()
      return {...o,img}
    }))
    const stream=c.captureStream(12),chunks=[]
    const mimeType='video/mp4;codecs=avc1.4D4028'
    const writer=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4500000})
    writer.ondataavailable=ev=>chunks.push(ev.data)
    const done=new Promise(resolve=>{writer.onstop=resolve})
    const total=shots.reduce((x,y)=>x+y.duration,0)
    writer.start(1000)
    const begin=performance.now()
    for(let i=0;i<shots.length;i++){
      const o=shots[i], start=performance.now()
      do{
        ctx.drawImage(o.img,0,0)
        if(o.object){
          const {x,y,width,height}=o.object
          ctx.lineJoin='round'
          ctx.lineWidth=3;ctx.strokeStyle='#e3892c'
          ctx.beginPath();ctx.roundRect(x-3,y-3,width+6,height+6,8);ctx.stroke()
        }
        ctx.fillStyle='#0b2637';ctx.fillRect(0,786,1344,142)
        ctx.fillStyle='#66e4bd';ctx.font='bold 21px "Microsoft YaHei"'
        ctx.fillText('BoardLink   /   '+String(i+1).padStart(2,'0')+'   '+o.stage,42,832)
        ctx.fillStyle='#adc8d5';ctx.font='18px "Microsoft YaHei"'
        ctx.fillText('#嘉立创EDA AI生态热身赛',1070,832)
        ctx.fillStyle='white';ctx.font='bold 25px "Microsoft YaHei"';ctx.fillText(o.text,42,883,1260)
        ctx.fillStyle='#47d4a9';ctx.fillRect(0,921,1344*Math.min(1,(performance.now()-begin)/total),7)
        await new Promise(r=>setTimeout(r,90))
      }while(performance.now()-start<o.duration)
    }
    writer.stop();await done
    const blob=new Blob(chunks,{type:'video/mp4'})
    const reader=new FileReader()
    const output=new Promise(res=>reader.onload=()=>res(reader.result))
    reader.readAsDataURL(blob);return await output
  },scenes)
  const file=path.join(root,'BoardLink-操作演示.mp4')
  fs.writeFileSync(file,Buffer.from(payload.split(',')[1],'base64'))
  console.log(scenes.length,fs.statSync(file).size)
 }finally{await browser.close()}
}
fs.mkdirSync(path.join(root,'work'),{recursive:true})
main().catch(err=>{console.error(err);process.exitCode=1})
