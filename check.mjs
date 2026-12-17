import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync('dist/index.html','utf8');
const body=html.match(/<body>([\s\S]*?)<script>/);
assert.ok(body);
assert.equal(body[1].replace(/<[^>]*>/g,'').trim(),'');
const script=html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(script);
const code=script[1];
/** @param {{initial?: string | null, protocol?: string, mode?: string}} [options] */
function run({protocol='file:',initial=null,mode='download'}={}){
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
 const sockets=[], timers=new Map();
 let id=0;
 const context=vm.createContext({
   location:{protocol,host:'studio.test'},
   WebSocket:class {
     static OPEN=1;
     readyState=1;
     sent=[];
     onclose=()=>{};
     constructor(url){this.url=url;sockets.push(this);}
     send(data){this.sent.push(data);}
     close(){this.readyState=3;this.onclose();}
   },
   navigator, atob, URL:{createObjectURL:()=> 'blob:png',revokeObjectURL:()=>{}},
   File:class{constructor(bytes,name,options){files++;this.name=name;this.type=options.type;this.bytes=bytes;}},
   localStorage:{getItem:()=>initial,setItem:(key,c)=>stores.push(JSON.parse(c))},
   ResizeObserver:class{observe(){}},window:{devicePixelRatio:3,addEventListener(){}},
   setTimeout:fn=>{timers.set(++id,fn);return id;},clearTimeout:key=>timers.delete(key),
   document:{
     querySelector:s=>s==='.board'?board:ex,
     createElement:kind=>kind==='canvas'?canvas((...r)=>exportRects.push(r)):node({click(){downloads.push(this.download);},remove(){}}),
     body:{append(){}}
   }
 });
 vm.runInContext(code,context,{filename:process.cwd()+'/.checks/app.js',lineOffset:html.split('<script>')[0].split('\n').length-1});
 const get=s=>JSON.parse(vm.runInContext('JSON.stringify('+s+')',context));
 return {sockets,board,tick(){const entry=timers.entries().next().value;assert.ok(entry);const [key,fn]=entry;timers.delete(key);fn();},children,ex,downloads,shared,stores,display,get,exportRects,side:()=>exportSide,files:()=>files};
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

a.tick();
a.tick();
const live=run({protocol:'https:',initial:'{'});
const [first]=live.sockets;
const tile=live.children[0];
assert.equal(first.url,'wss://studio.test/sync');
assert.equal(tile.disabled,true);
tile.events.click();
assert.deepEqual(first.sent,[]);
const rest='0'.repeat(23);
first.onmessage({data:'1'+rest});
assert.equal(tile.disabled,false);
assert.match(tile['aria-label'],/Red/);
tile.events.click();
tile.events.click();
assert.deepEqual(first.sent,['0','0']);
assert.match(tile['aria-label'],/Blue/);
first.onmessage({data:'2'+rest});
assert.match(tile['aria-label'],/Ivory/);
assert.equal(live.stores.at(-1)[0],2);
first.onmessage({data:'+3'+rest});
assert.match(tile['aria-label'],/Ivory/);
first.onmessage({data:'+0'+rest});
assert.match(tile['aria-label'],/Ivory/);
tile.events.click();
first.close();
assert.equal(tile.disabled,true);
live.tick();
const second=live.sockets[1];
second.onmessage({data:'3'+rest});
assert.match(tile['aria-label'],/Blue/);
assert.deepEqual(second.sent,[]);
second.onmessage({data:'4'+rest});
assert.equal(tile.disabled,true);
live.tick();
live.tick();
assert.equal(live.sockets[2].readyState,3);
assert.equal(run({protocol:'http:'}).sockets[0].url,'ws://studio.test/sync');
console.log('PASS: shared state, concurrent edits, acknowledgements, reconnect, timeout');
