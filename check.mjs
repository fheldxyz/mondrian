import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync('dist/index.html','utf8');
assert.equal(html.match(/<body>([\s\S]*?)<script>/)[1].replace(/<[^>]*>/g,'').trim(),'');
const code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function run({initial=null,mode='download'}={}){
 const children=[], downloads=[], shared=[], stores=[], exportRects=[];
 let files=0, exportSide=0;
 const node=props=>Object.assign({style:{}, dataset:{}, events:{}, addEventListener(event,cb){this.events[event]=cb;},setAttribute(name,value){this[name]=value;}},props);
 const canvas=(onRect=()=>{})=>node({getContext:()=>({fillRect:onRect}),toDataURL(){exportSide=this.width;return 'data:image/png;base64,iVBORw0KGgo=';}});
 const display=canvas();
 const board=node({querySelector:()=>display, append(el){children.push(el);},getBoundingClientRect:()=>({width:358})});
 const ex=node();
 const navigator=mode==='download'?{}:{
   canShare:({files})=>files[0].type==='image/png',
   share:async p=>{shared.push(p); if(mode==='abort'||mode==='reject')throw Object.assign(new Error(),{name:mode==='abort'?'AbortError':'NotAllowedError'});}
 };
 const context=vm.createContext({
   navigator, atob, URL:{createObjectURL:()=> 'blob:png',revokeObjectURL:()=>{}},
   File:class{constructor(bytes,name,options){files++;this.name=name;this.type=options.type;this.bytes=bytes;}},
   localStorage:{getItem:()=>initial,setItem:(key,c)=>stores.push(JSON.parse(c))},
   ResizeObserver:class{observe(){}},window:{devicePixelRatio:3,addEventListener(){}},
   setTimeout:()=>0,clearTimeout(){},
   document:{
     querySelector:s=>s==='.board'?board:ex,
     createElement:kind=>kind==='canvas'?canvas((...r)=>exportRects.push(r)):node({click(){downloads.push(this.download);},remove(){}}),
     body:{append(){}}
   }
 });
 vm.runInContext(code,context);
 const get=s=>JSON.parse(vm.runInContext('JSON.stringify('+s+')',context));
 return {children,ex,downloads,shared,stores,display,get,exportRects,side:()=>exportSide,files:()=>files};
}
const a=run(), rs=a.get('rects'), n=a.get('N');
assert.equal(a.children.length,24);
assert.equal(a.display.width,1074);
assert.equal(new Set(rs.map(r=>r.slice(2).sort((a,b)=>a-b).join(','))).size,24);
for(const [i,[x,y,w,h]] of rs.entries()){
 assert.ok(w>0&&h>0&&x>=0&&y>=0&&x+w<=n&&y+h<=n&&24*w*h===n*n);
 for(const [a,b,c,d] of rs.slice(i+1))assert.ok(x+w<=a||a+c<=x||y+h<=b||b+d<=y);
}
for(const [i,tile] of a.children.entries()){
 for(const color of ['Red','Yellow','Blue','Ivory']){
  tile.events.click();
  assert.ok(tile['aria-label'].includes(color));
  assert.equal(a.stores.at(-1)[i],['Ivory','Red','Yellow','Blue'].indexOf(color));
 }
}
a.children[0].events.click();
assert.match(run({initial:JSON.stringify(a.stores.at(-1))}).children[0]['aria-label'],/Red/);
assert.match(run({initial:'[999]'}).children[0]['aria-label'],/Ivory/);
await a.ex.events.click();
assert.equal(a.side(),2400); assert.equal(a.exportRects.length,25);
assert.deepEqual(a.downloads,['mondrian.png']);
for(const mode of ['share','abort','reject']){
 const t=run({mode});
 await t.ex.events.click();
 assert.equal(t.shared.length,1);
 assert.equal(t.downloads.length,+(mode==='reject'));
 assert.equal(t.ex.dataset.state,mode==='abort'?undefined:'saved');
}
console.log('PASS: geometry; text-free body; all tile cycles; storage; 2400px PNG path; native share, cancel, download fallback');

