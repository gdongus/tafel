import {test, expect} from 'vitest';
import {writeFileSync,appendFileSync} from 'node:fs';
import {offsetAnchor,resolveEnds,polyOf,shapePolygon,pointInPolygon,roundRadius} from '../../src/model/geom';
import {SHAPE_KINDS} from '../../src/model/types';
const TYPES=['note','text','heading',...SHAPE_KINDS,'image','stamp'];
const EXTRA=['frame','comment','pen','highlighter','line'];
const DIR=[
 ['N',.5,0],['E',1,.5],['S',.5,1],['W',0,.5],['auto',.5,.5],
 ['NW',0,0],['NE',1,0],['SE',1,1],['SW',0,1],
 ['N25',.25,0],['N75',.75,0],['E25',1,.25],['E75',1,.75],['S25',.25,1],['S75',.75,1],['W25',0,.25],['W75',0,.75]
] as const;
const ST=['straight','elbow','curve'] as const;
const P=[
 ['SE',410,220],['E',290,0],['NE',290,-185],['N',0,-210],['NW',-280,-190],['W',-300,0],['SW',-280,185],['S',0,210],
 ['eng',151,0],['Teilüberlappung',90,70],['Textwachstum',280,220],['Resize-beide',355,-105]
] as const;
const all=[...TYPES,...EXTRA];
const rect=(kind:string,x:number,y:number,w=140,h=120,id='p')=>({type:SHAPE_KINDS.includes(kind as any)?'shape':kind==='heading'?'text':kind==='highlighter'?'pen':kind,kind,x,y,w,h,id,z:0} as any);
test('M1 fixture port positions for Chromium',()=>{
 const rows=Object.fromEntries(all.map(k=>[k,DIR.slice(0,5).map(([_n,ax,ay],i)=>{
  const o=rect(k,0,0);
  if(i===4)return [70,60];
  const p=offsetAnchor(o,{ax,ay},14);
  return [p.x,p.y];
 })]));
 writeFileSync('/tmp/tafel-audit-port-fixtures.json',JSON.stringify(rows));expect(Object.keys(rows)).toHaveLength(18);
});
const close=(a:number,b:number)=>Math.abs(a-b)<1e-6;
type Poly = number[]|null;
type Model={o:any,polygon:Poly,r:number};
const model=(o:any):Model=>({o,polygon:o.type==='shape'?shapePolygon(o.kind,o.w,o.h):null,r:o.type==='shape'&&o.kind==='round'?roundRadius(o):0});
function inside(m:Model,wx:number,wy:number){
 const {o,polygon,r}=m,x=wx-o.x,y=wy-o.y;
 if(x<=.7||y<=.7||x>=o.w-.7||y>=o.h-.7)return false;
 if(polygon)return pointInPolygon(x,y,polygon) && pointInPolygon(x+.55,y,polygon)&& pointInPolygon(x-.55,y,polygon)&&pointInPolygon(x,y+.55,polygon)&&pointInPolygon(x,y-.55,polygon);
 if(o.kind==='ellipse')return ((x-o.w/2)/(o.w/2-.65))**2+((y-o.h/2)/(o.h/2-.65))**2<1;
 if(r){const dx=x-Math.max(r,Math.min(x,o.w-r)),dy=y-Math.max(r,Math.min(y,o.h-r));return dx*dx+dy*dy<(r-.5)**2;}
 return true;
}
function crosses(path:number[],m:Model){
 const {o}=m;
 for(let i=2;i<path.length;i+=2){
  let x=path[i-2],y=path[i-1],dx=path[i]-x,dy=path[i+1]-y,lo=0,hi=1;
  if(!dx){if(x<=o.x+.7||x>=o.x+o.w-.7)continue;}else{const s=(o.x+.7-x)/dx,t=(o.x+o.w-.7-x)/dx;lo=Math.max(lo,Math.min(s,t));hi=Math.min(hi,Math.max(s,t));}
  if(!dy){if(y<=o.y+.7||y>=o.y+o.h-.7)continue;}else{const s=(o.y+.7-y)/dy,t=(o.y+o.h-.7-y)/dy;lo=Math.max(lo,Math.min(s,t));hi=Math.min(hi,Math.max(s,t));}
  if(lo>=hi)continue;
  if(!m.polygon&&!m.r&&o.kind!=='ellipse')return true;
  const n=Math.max(2,Math.ceil(Math.hypot(dx,dy)*(hi-lo)/2.5));
  for(let j=0;j<=n;j++){const v=lo+(hi-lo)*j/n;if(inside(m,x+dx*v,y+dy*v))return true;}
 }
 return false;
}
test('M2 path audit on current runtime for moved, resized and text-grown objects',()=>{
 const rows:any={};let runs=0;const examples:any={};let endpointChanges=0;
 const selection=process.env.TAFEL_AUDIT_CASE?.split(',').map(s=>s.trim());
 if(selection&&selection.length!==6)throw new Error('TAFEL_AUDIT_CASE=source,sourceAnchor,target,targetAnchor,style,layout');
 const one=selection?.join(',');
 let chosen:unknown;
 const out=one?'/tmp/tafel-audit-M2-case':'/tmp/tafel-audit-M2';
 const journal=out+'.ndjson';writeFileSync(journal,'');
 for(const [pose,dx,dy] of P){
  if(selection&&pose!==selection[5])continue;
  for(const ak of TYPES)for(const bk of TYPES){
   if(selection&&(ak!==selection[0]||bk!==selection[2]))continue;
   const texty=(k:string)=>k==='text'||k==='heading';
   const a=rect(ak,300,310,pose==='Resize-beide'?190:140,pose==='Resize-beide'?78:pose==='Textwachstum'&&texty(ak)?205:120,'a');
   const b=rect(bk,300+dx,310+dy,pose==='Resize-beide'?98:140,pose==='Resize-beide'?170:pose==='Textwachstum'&&texty(bk)?218:120,'b');
   const ao=model(a),bo=model(b);
   const get=(id:string)=>id==='a'?a:b;
   for(const [an,ax,ay] of DIR)for(const [bn,bx,by] of DIR){
    if(selection&&(an!==selection[1]||bn!==selection[3]))continue;
    const from={id:'a',ax,ay,x:300+ax*a.w,y:310+ay*a.h},to={id:'b',ax:bx,ay:by,x:b.x+bx*b.w,y:b.y+by*b.h};
    const ends=resolveEnds({from,to},get);
    for(const style of ST){
     if(selection&&style!==selection[4])continue;
     runs++;const key=pose+' '+style;
     const m=rows[key]??={total:0,nonFinite:0,crossA:0,crossB:0,crossEither:0,insideEnd:0,collapse:0,changedEnds:0};
     m.total++;
     const pts=polyOf({from,to,style},get);
     const ev=(tag:string)=>{if((examples[key]??={})[tag]===undefined)examples[key][tag]={pose,style,a:ak,b:bk,an,bn,aBox:[a.x,a.y,a.w,a.h],bBox:[b.x,b.y,b.w,b.h],pts:pts.length<85?pts:pts.filter((_,i)=>i<16||i>=pts.length-16)};};
     if(!pts.every(Number.isFinite)){m.nonFinite++;ev('nonFinite');}
     if(!close(pts[0],ends.a.x)||!close(pts[1],ends.a.y)||!close(pts.at(-2)!,ends.b.x)||!close(pts.at(-1)!,ends.b.y)){m.changedEnds++; endpointChanges++;ev('changedEnds');}
     const ca=crosses(pts,ao),cb=crosses(pts,bo);
     if(ca)m.crossA++;if(cb)m.crossB++;
     if(ca||cb){m.crossEither++;ev('crossEither');}
     if(inside(ao,ends.a.x,ends.a.y)||inside(bo,ends.b.x,ends.b.y)){m.insideEnd++;ev('insideEnd');}
     if(pts.length<4||pts.every((v,i)=>close(v,pts[i%2]))){m.collapse++;ev('collapse');}
     if(one)chosen={case:one,sourceBox:[a.x,a.y,a.w,a.h],targetBox:[b.x,b.y,b.w,b.h],sourceEnd:[ends.a.x,ends.a.y],targetEnd:[ends.b.x,ends.b.y],checks:{...m},points:pts};
    }
   }
  }
  appendFileSync(journal,JSON.stringify({pose,runs,results:Object.fromEntries(Object.entries(rows).filter(([k])=>k.startsWith(pose+' ')))})+'\n');
 }
 writeFileSync(out+'.json',JSON.stringify({runs,endpointChanges,rows,examples,chosen},null,2));
 expect(runs).toBe(one?1:1758276);
},120000);
