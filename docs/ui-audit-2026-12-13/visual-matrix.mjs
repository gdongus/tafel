import {chromium} from '@playwright/test';
import fs from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--num-raster-threads=2']});
const page=await browser.newPage({viewport:{width:1280,height:850}});
const er=[];page.on('pageerror',e=>er.push(String(e)));
await page.goto(process.env.TAFEL_AUDIT_URL || 'http://127.0.0.1:4173/?sig=&local',{waitUntil:'domcontentloaded',timeout:45000});await page.waitForFunction(()=>window.tafel,null,{timeout:45000});
const result=[];
for(const mode of ['fixe-Seiten','Auto-Mitte','Polygon-und-langes-Textfeld']){
 const x=await page.evaluate(mode=>{
  const {board,renderer,app,linePoints}=tafel;board.remove(board.all().map(o=>o.id));board.undo.destroy();app.setCam({x:0,y:0,z:1});
  const base={w:140,h:120};const a=board.create(mode==='Polygon-und-langes-Textfeld'?{...base,type:'shape',kind:'star',fill:'yellow',stroke:'dark',strokeWidth:2,text:'Form',fontSize:16,x:350,y:260}:{...base,type:'note',color:'pink',text:'Note',fontSize:0,align:'left',x:350,y:260});
  const b=board.create(mode==='Polygon-und-langes-Textfeld'?{...base,type:'text',heading:false,text:'Textfeld mit mehreren Zeilen\nEmoji 🧩\nEnde',fontSize:22,color:'dark',align:'left',bold:false,h:160,x:720,y:500}:{...base,type:'shape',kind:'rect',fill:'yellow',stroke:'dark',strokeWidth:2,text:'Form',fontSize:16,x:720,y:500});
  const line=board.create({type:'line',style:'straight',from:{id:a,x:500,y:320,ax:mode==='Auto-Mitte'?.5:1,ay:.5},to:{id:b,x:790,y:620,ax:.5,ay:mode==='Auto-Mitte'?.5:1},x:0,y:0,w:0,h:0,width:2,startCap:'none',endCap:'arrow',color:'dark',label:'Ein Label mit 🧩'});
  const colors=['dark','gray','red','orange','yellow','green','teal','blue','violet','pink','white','#336699','#33669980'];
  let n=0,missing=0,bad=0,valueMismatch=0;
  for(const style of ['straight','elbow','curve']){
   board.update(line,{style});const initial=JSON.stringify(linePoints(line));
   for(const startCap of ['none','arrow','dot'])for(const endCap of ['none','arrow','dot'])for(const width of [1,2,3,5,8])for(const dashed of [false,true])for(const color of colors){
    board.update(line,{startCap,endCap,width,dashed,color});const o=board.get(line),node=renderer.nodes.get(line);n++;
    if(!node?.c.children.length)missing++;
    if(JSON.stringify(linePoints(line))!==initial)bad++;
    if(o.startCap!==startCap||o.endCap!==endCap||o.width!==width||o.dashed!==dashed||o.color!==color)valueMismatch++;
   }
  }
  return {mode,n,missing,bad,valueMismatch};
 },mode);
 result.push(x);console.log(JSON.stringify(x));fs.writeFileSync('/tmp/tafel-audit-M4.json',JSON.stringify({result,errors:er},null,2));
}
await browser.close();
