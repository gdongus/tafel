import {chromium} from '@playwright/test';
import fs from 'node:fs';
const ports=JSON.parse(fs.readFileSync('/tmp/tafel-audit-port-fixtures.json','utf8'));
const palette=Object.keys(ports);
const accept=new Set(palette.slice(0,13));
const csv='/tmp/tafel-audit-M1.ndjson';
const prior=process.env.AUDIT_RESUME&&fs.existsSync(csv)?fs.readFileSync(csv,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
const done=new Set(prior.filter(r=>r.a&&r.b).map(r=>r.a+'|'+r.b));
fs.writeFileSync(csv,prior.filter(r=>!r.done).map(r=>JSON.stringify(r)+'\n').join(''));

const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--num-raster-threads=2']});
const page=await browser.newPage({viewport:{width:1280,height:850}});
const errors=[];page.on('pageerror',e=>errors.push(String(e)));
await page.goto(process.env.TAFEL_AUDIT_URL || 'http://127.0.0.1:4173/?sig=&local');await page.waitForFunction(()=>window.tafel,null,{timeout:20000});
await page.evaluate(()=>{
 const{board,app}=tafel;
 board.listeners.clear();app.state.listeners.delete('selection');app.state.listeners.delete('drag');
 app.renderer.requestRender=()=>{};app.setCam({x:0,y:0,z:1});
 app.onPointer=undefined;
 // Retain the native interaction reset but skip toolbar rendering in the synthetic sweep.
 const tools=app.state.listeners.get('tool');
 if(tools){const keep=[...tools].filter(fn=>fn.toString().includes('pendingLine'));if(keep.length){tools.clear();keep.forEach(fn=>tools.add(fn));}}
 board.undo.destroy();

});
for(const a of palette){
 const rest=palette.filter(b=>!done.has(a+'|'+b));
 for(let k=0;k<rest.length;k+=6){
  const batch=rest.slice(k,k+6).map(b=>({a,b,ap:ports[a],bp:ports[b],okA:accept.has(a),okB:accept.has(b)}));
  const summary=await page.evaluate(cases=>cases.map(({a,b,ap,bp,okA,okB})=>{
   const {board,app}=tafel;
   const shape=new Set(['rect','round','ellipse','triangle','diamond','hexagon','star','arrow']);
   const img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAYoz1soAAAAASUVORK5CYII=';
   const fixture=(kind,x,y)=>{
    const base={x,y,w:140,h:120};
    if(shape.has(kind))return {...base,type:'shape',kind,fill:'yellow',stroke:'dark',strokeWidth:2,text:'Form',fontSize:16};
    if(kind==='note')return {...base,type:'note',color:'pink',text:'Note',fontSize:0,align:'left'};
    if(kind==='text'||kind==='heading')return {...base,type:'text',heading:kind==='heading',text:'Text',fontSize:22,color:'dark',align:'left',bold:false};
    if(kind==='image')return {...base,type:'image',src:img};
    if(kind==='stamp')return {...base,type:'stamp',emoji:'⭐'};
    if(kind==='frame')return {...base,type:'frame',title:'Frame',fill:'none'};
    if(kind==='line')return {...base,type:'line',style:'straight',from:{x,y},to:{x:x+140,y:y+120},width:2,startCap:'none',endCap:'arrow',color:'dark'};
    if(kind==='comment')return {...base,type:'comment',entries:[],resolved:false};
    return {...base,type:'pen',points:[0,0,140,120],color:'dark',width:5,highlighter:kind==='highlighter'};
   };
   const host=document.querySelector('.board-canvas').parentElement;
   host.setPointerCapture=()=>{};host.releasePointerCapture=()=>{};
   const canvas=document.querySelector('.board-canvas'),r=canvas.getBoundingClientRect();
   const event=(type,p)=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:0,buttons:type==='pointerdown'?1:0,clientX:r.x+p[0],clientY:r.y+p[1]}));
   board.remove(board.all().map(o=>o.id));
   const A=[295,275],B=[700,493],ai=board.create(fixture(a,...A)),bi=board.create(fixture(b,...B));
   const along=(g,p)=>[g[0]+p[0],g[1]+p[1]];
   const raw=[[.5,0],[1,.5],[.5,1],[0,.5],[.5,.5]];
   let n=0,passed=0,missing=0,unexpectedStart=0,unexpectedTarget=0,styleMismatch=0;const bad=[];
   for(const style of ['straight','elbow','curve'])for(let i=0;i<5;i++)for(let j=0;j<5;j++)for(const g of ['drag','two-click']){
    app.state.setTool('select');app.state.clearSelection();app.state.lineStyle=style;app.state.setTool('line');
    const p=along(A,ap[i]),q=along(B,bp[j]);
    event('pointermove',[200,220]);event('pointermove',p);event('pointerdown',p);
    if(g==='two-click')event('pointerup',p);
    event('pointermove',[(p[0]+q[0])/2,(p[1]+q[1])/2]);event('pointermove',q);
    if(g==='two-click')event('pointerdown',q);
    event('pointerup',q);
    const l=board.all().find(o=>o.type==='line'&&o.id!==ai&&o.id!==bi);
    const validate=(e,allowed,id,k)=>!!e&&(allowed?e.id===id&&e.ax===raw[k][0]&&e.ay===raw[k][1]:!e.id);
    const f=validate(l?.from,okA,ai,i),t=validate(l?.to,okB,bi,j);
    n++; if(!l)missing++;if(!f)unexpectedStart++;if(!t)unexpectedTarget++;if(l&&l.style!==style)styleMismatch++;
    if(l&&f&&t&&l.style===style)passed++;
    if((!f||!t||!l||l.style!==style)&&bad.length<2)bad.push({i,j,style,g,from:l?.from,to:l?.to});
    if(l)board.remove([l.id]);
   }
   return {a,b,n,passed,missing,unexpectedStart,unexpectedTarget,styleMismatch,bad};
  }),batch);
  fs.appendFileSync(csv,summary.map(row=>JSON.stringify(row)+'\n').join(''));
 }
 console.log('M1 source done:',a);
}
fs.appendFileSync(csv,JSON.stringify({done:true,errors})+'\n');
await browser.close();
