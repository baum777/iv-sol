'use strict'
const roles=['Conviction & impulse','Adaptation & flow','Abstraction & signal','Structure & preservation']
const canvas=$('world'),ctx=canvas.getContext('2d'),tau=2*Math.PI
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
let focus=-1,tab=0,zoom=1,target=1,yaw=0,pitch=.45,panX=0,panZ=0,drag,hits=[],W,H
let flowMix=0,labelMix=0,particles=0
const hex2rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]
const mixColor=(a,b,k)=>{const A=hex2rgb(a),B=hex2rgb(b);return 'rgb('+A.map((v,i)=>Math.round(v+(B[i]-v)*k)).join(',')+')'}
function roomState(){const d=data(),active=Boolean(d);return {active,flow:active&&d.trades.length>0,mode:active?mode:''}}
function roomText(){
 const rs=roomState()
 $('cap-state').textContent=rs.active?(rs.flow?rs.mode+' · '+(rs.mode==='REAL'?'finalized receipts':'evidence flowing'):rs.mode+' · no activity reported yet'):'Offline · no verified activity'
 const label=rs.active?(rs.flow?'Four agents, '+rs.mode+' mode, evidence available.':'Four agents, '+rs.mode+' mode, no activity reported yet.'):'Four agents and one meta peer, offline, no verified activity.'
 canvas.setAttribute('aria-label',label)
 const live=$('world-live');if(live&&live.textContent!==label)live.textContent=label
}
let arrived=false,arrivalStart=performance.now()
const TL={hub:[0,240],ring:j=>[60+60*j,240],agent:i=>[180+120*i,240],link:[740,240]}
const prog=(ms,delay,dur)=>arrived||reduce.matches?1:Math.max(0,Math.min(1,(ms-arrivalStart-delay)/dur))
new IntersectionObserver((entries,obs)=>{if(!entries.some(e=>e.isIntersecting))return;obs.disconnect();arrived=false;arrivalStart=performance.now()},{threshold:.25}).observe(canvas)
const buttons=agents.map((a,i)=>{
 const b=make('button')
 b.style.setProperty('--tone',a.color)
 b.innerHTML=sigilSVG(a.sigil,a.color,36,a.name)+'<span>'+a.name+' / '+a.id+'<small>'+roles[i]+'</small></span>'
 b.onclick=()=>select(i)
 $('keys').append(b)
 return b
})
function select(i){
 focus=i;tab=0;target=i===4?.73:i<0?1:1.88
 buttons.forEach((b,j)=>b.setAttribute('aria-pressed',j===i))
 $('network').setAttribute('aria-pressed',i!==4)
 $('meta').setAttribute('aria-pressed',i===4)
 $('view').textContent='01 / '+(i===4?'System':agents[i]?.name||'Agent network')
 workspace()
}
$('network').onclick=$('closeWork').onclick=()=>select(-1)
$('meta').onclick=()=>select(4)
$('reset').onclick=()=>{yaw=0;pitch=.45;select(-1)}
function step(out){
 if(out&&target>1&&focus===-1)target=1;else if(out)select(focus>=0&&focus<4?-1:4)
 else if(focus===4)select(-1)
 else target=Math.min(2.6,target+.25)
}
$('minus').onclick=()=>step(true)
$('plus').onclick=()=>step(false)
canvas.onwheel=e=>{if(e.deltaY>0&&focus===4||e.deltaY<0&&target>=2.6)return;e.preventDefault();step(e.deltaY>0)}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch]}
canvas.onpointermove=e=>{
 const x=e.clientX-canvas.getBoundingClientRect().left,y=e.clientY-canvas.getBoundingClientRect().top
 if(drag){yaw=drag[2]+(e.clientX-drag[0])*.006;pitch=Math.max(.2,Math.min(1.15,drag[3]+(e.clientY-drag[1])*.005))}
 canvas.style.cursor=drag?'grabbing':hit(x,y)?'pointer':'grab'
}
function hit(x,y){return hits.map(h=>({...h,d:Math.hypot(h.x-x,h.y-y)})).filter(h=>h.d<h.r).sort((a,b)=>a.d-b.d)[0]}
canvas.onpointercancel=()=>drag=null
canvas.onpointerup=e=>{
 const click=drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<6
 drag=null
 if(click){const h=hit(e.offsetX,e.offsetY);select(h&&h.i!==focus?h.i:-1)}
}
new ResizeObserver(()=>{
 W=canvas.clientWidth;H=canvas.clientHeight
 const d=Math.min(devicePixelRatio,2)
 canvas.width=W*d;canvas.height=H*d;ctx.setTransform(d,0,0,d,0,0)
}).observe(canvas)
const logo=new Image()
logo.src='data:image/svg+xml,'+encodeURIComponent(new XMLSerializer().serializeToString(document.querySelector('.mark svg')))
const DAMP_MS=180
let last=0
function frame(ms){
 requestAnimationFrame(frame)
 if(!W||ms-last<32||canvas.getBoundingClientRect().bottom<0)return
 const dt=Math.min(ms-last,100)
 last=ms
 if(!arrived&&ms-arrivalStart>1000)arrived=true
 const hubP=prog(ms,TL.hub[0],TL.hub[1]),linkP=prog(ms,TL.link[0],TL.link[1])
 const agentP=i=>prog(ms,TL.agent(i)[0],TL.agent(i)[1])
 const ringP=[0,1,2,3].map(j=>prog(ms,TL.ring(j)[0],TL.ring(j)[1]))
 const t=reduce.matches?0:ms*.00028,mobile=W<730
 const X=mobile?W*.245:W*.346,Z=mobile?H*.41:H*.33
 const nodes=[[-X,-Z],[-(mobile?X*.84:X*.57),Z],[mobile?X*.84:X*.57,Z],[X,-Z],[0,0]]
 const [cx,cz]=nodes[focus]||nodes[4],ease=reduce.matches?1:1-Math.exp(-dt/DAMP_MS)
 panX+=(cx-panX)*ease;panZ+=(cz-panZ)*ease;zoom+=(target-zoom)*ease
 const rs=roomState()
 flowMix+=((rs.flow?1:0)-flowMix)*ease;labelMix+=((rs.active?1:0)-labelMix)*ease
 particles=0
 const R=Math.min(W/(mobile?9.8:19),H*.128)
 const co=Math.cos(yaw),si=Math.sin(yaw),s=Math.sin(pitch),c=Math.cos(pitch)
 function project(x,y,z){
  x-=panX;z-=panZ
  const depth=z*co+x*si,k=zoom*2200/Math.max(800,2200-depth*c-y*s)
  return [W/2+(x*co-z*si)*k,H*.468+(depth*s-y*c)*k,k,depth]
 }
 function path(pts,color,width=1,close=false){
  ctx.beginPath();for(const [x,y] of pts)ctx.lineTo(x,y)
  if(close)ctx.closePath()
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
 }
 function loop(n,f,col,width){path(Array.from({length:n},(_,j)=>f(tau*j/n)),col,width,true)}
 ctx.clearRect(0,0,W,H)
 for(let i=-1500;i<=1500;i+=60){
  path([project(i,-R,-1500),project(i,-R,1500)],'#ffffff0c')
  path([project(-1500,-R,i),project(1500,-R,i)],'#ffffff0c')
 }
 const center=project(0,0,0)
 for(const [j,r] of [.46,.91,1,1.22].entries()){
  ctx.globalAlpha=ringP[j]
  if(r===1)ctx.setLineDash([1,6])
  loop(160,a=>project(X*1.17*r*Math.cos(a),0,Z*1.82*r*Math.sin(a)),'#ffffff27')
  ctx.setLineDash([])
 }
 ctx.globalAlpha=1
 hits=[]
 nodes.map(([x,z],i)=>({x,z,i,p:project(x,0,z)})).sort((a,b)=>a.p[3]-b.p[3]).forEach(({x,z,i,p})=>{
  const [u,v,k]=p,col=agents[i]?.color||'#F4F4F4',r=R*k*(i===4?.56*(.6+.4*hubP):1)
  if(u<-2*r||u>W+2*r||v<-2*r||v>H+2*r)return
  const lit=!(focus>=0&&focus<4&&focus!==i),base=(lit?1:.22)*(i===4?hubP:agentP(i))
  ctx.globalAlpha=base*linkP
  if(i<4){
   if(rs.active)path([center,p],col+'88');else{ctx.setLineDash([3,5]);path([center,p],col+'59');ctx.setLineDash([])}
  }
  ctx.globalAlpha=base
  if(i<4&&flowMix>.02&&lit){ctx.globalAlpha=base*flowMix;for(let j=0;j<4;j++){const f=(t*.3+j*.25)%1;ctx.fillStyle=col;ctx.fillRect(u+(center[0]-u)*f,v+(center[1]-v)*f,2,2);particles++}ctx.globalAlpha=base}
  const glow=ctx.createRadialGradient(u,v,0,u,v,r*2)
  glow.addColorStop(0,col+'38');glow.addColorStop(1,col+'00')
  ctx.fillStyle=glow;ctx.fillRect(u-r*2,v-r*2,4*r,4*r)
  const pt=(a,b,d)=>project(x+a*R,b*R,z+d*R)
  if(i===4){
   for(const f of [1,1.25,1.55]){
    ctx.beginPath();ctx.arc(u,v,r*f,0,tau)
    ctx.strokeStyle=rs.active?'#ffffff55':'#ffffff22'
    if(f===1.25)ctx.setLineDash(rs.active&&rs.mode==='PAPER'?[3,5]:[])
    ctx.stroke();ctx.setLineDash([])
    if(f===1){ctx.fillStyle='#101010';ctx.fill()}
   }
   if(logo.naturalWidth)ctx.drawImage(logo,u-r*.85,v-r*.85,r*1.7,r*1.7)
  }else{
   for(let j=0;j<3;j++)loop(80,a=>pt((1.22+j*.14)*Math.cos(a),-.87,(1.22+j*.14)*Math.sin(a)),col+(j?'44':'99'))
   for(let j=0;j<24;j++){
    const f=j/23,h=f*1.72-.86
    if(i===0)loop(3,a=>pt((1-f)*1.25*Math.cos(a+t+f),h*1.22,(1-f)*1.25*Math.sin(a+t+f)),col+'bb',1.25)
    if(i===1)loop(64,a=>pt(Math.cos(a)*(.92+.15*Math.sin(h*4+t)),h*.8+.17*Math.sin(a*3+f*5+t*2),Math.sin(a)*(.92+.15*Math.sin(h*4+t))),col+'a8')
    if(i===2)loop(64,a=>pt(Math.cos(a)*Math.cos(f*Math.PI+t),Math.sin(a),Math.cos(a)*Math.sin(f*Math.PI+t)),col+'88')
    if(i===3)loop(4,a=>pt(Math.cos(a+t*.35+.5),h*.88,Math.sin(a+t*.35+.5)),col+(j%5?'77':'ff'),j%5?1:1.65)
   }
   for(let j=0;j<145;j++){
    const a=j*2.4+t,b=1.38*Math.sin(j*31),d=Math.sqrt(2-b*b)
    const [px,py]=pt(d*Math.cos(a),b,d*Math.sin(a))
    ctx.fillStyle=col+(j%4?'88':'dd');ctx.fillRect(px,py,j%4?1:2,j%4?1:2)
   }
  }
  ctx.textAlign='center';ctx.font='500 12px "IBM Plex Mono",monospace';ctx.fillStyle=mixColor('#A0A0A0',col,labelMix)
  if(i<4||focus===4)ctx.fillText(i===4?'D03':agents[i].name+' / '+agents[i].id,u,v+r*1.52+14)
  hits.unshift({x:u,y:v,i,r:r*1.55+16})
 })
 ctx.globalAlpha=1
}
requestAnimationFrame(frame)
const sections=['Traded','Watching','Rejected','Journal','Hypotheses','Notes','Strategies','Tools']
const metaTabs=['Findings','Competing hypotheses','Evaluation','Proposals']
function workspace(){
 $('work').hidden=focus<0
 if(focus<0)return
 const meta=focus===4,a=agents[focus],id=meta?'D03':a.id
 $('who').textContent=meta?'D03 / Meta intelligence':a.name+' / Cognitive workspace'
 $('who').style.color=a?.color||'var(--fg)'
 const categories=meta?metaTabs:sections,category=categories[tab]
 $('tabs').replaceChildren(...categories.map((name,i)=>{
  const b=make('button','',name)
  b.setAttribute('aria-pressed',i===tab)
  b.onclick=()=>{tab=i;workspace();$('tabs').children[i].focus({preventScroll:true})}
  return b
 }))
 const box=$('records'),d=data()
 box.replaceChildren(make('div','k',mode+' · '+(meta?'Independent research peer · No veto or trading authority':roles[focus])))
 const rows=(Array.isArray(d?.publicRecords)?d.publicRecords:[]).filter(r=>r?.agentId===id&&r.category===category&&r.publication==='APPROVED'&&validDate(r.at)&&typeof r.title==='string'&&typeof r.summary==='string'&&r.summary.trim()&&(!['Traded','Watching','Rejected'].includes(category)||base58(r.mint)))
 if(category==='Traded'){
  for(const token of d?.tokens.filter(x=>x.agentId===id)||[]){
   const el=make('article')
   el.append(make('strong','',(token.symbol||short(token.mint))+' · '+count(token.trades)+' trades · '+usd(token.realizedPnlUsd,true)))
   const matches=rows.filter(x=>x.mint===token.mint)
   if(!matches.length)el.append(make('div','sub','No decision summary published.'))
   for(const r of matches)el.append(make('div','',date(r.at)+' · '+r.summary))
   box.append(el)
  }
 }else for(const r of rows){
  const el=make('article')
  el.append(make('strong','',r.title),make('div','sub',date(r.at)),make('div','',r.summary))
  if(category==='Tools')for(const [field,label] of Object.entries({selection:'Selection',origin:'Development',changes:'Modifications',evaluation:'Evaluation'})){
   if(typeof r[field]==='string')el.append(make('div','',label+' · '+r[field]))
  }
  box.append(el)
 }
 if(box.children.length===1){
  const note=make('p','empty-note'),traded=category==='Traded'&&d
  note.append(make('strong','',traded?'No trades reported for '+a.name:'No public entries available for '+id+' / '+category),make('span','',traded?'Tokens this agent traded in the selected mode.':'Approved public entries of this category, published by the agent.'),make('span','why','Why it is empty · '+(d?(traded?'no traded token is reported for this agent in this mode.':'no approved entry of this category is published.'):stateWhy())),make('span','when','When it fills · '+(traded?'as soon as a traded token for this agent is reported (checked every 30 s).':'as soon as the agent publishes an approved entry.')))
  box.append(note)
 }
}
$('measure').onchange=()=>{
 $('chart').setAttribute('aria-label',$('measure').selectedOptions[0].text+' by agent')
 draw()
}
let routeIndex=-1,flowView='SOL proposal'
function treasury(){
 const box=$('flows'),history=$('history'),d=projection?.modes.REAL
 const txs=(Array.isArray(d?.flows)?d.flows:[]).filter(t=>t?.finality==='finalized'&&sig(t.signature)&&validDate(t.at)&&validNumber(t.valueUsd)&&t.valueUsd>0&&[t.from,t.to].every(s=>typeof s==='string'&&s.trim()&&s.length<=64))
 const policy=flowView==='SOL proposal'
 const links=[]
 if(policy) for(const item of document.querySelectorAll('#rewards .rlegend span')){
  const share=item.querySelector('b').textContent
  links.push({from:'Eligible profit',to:item.textContent.slice(share.length).trim(),value:parseInt(share,10)})
 }
 else for(const t of txs){
  let link=links.find(l=>l.from===t.from&&l.to===t.to)
  if(!link){link={from:t.from,to:t.to,value:0};links.push(link)}
  link.value+=t.valueUsd
 }
 const controls=make('div','control')
 for(const v of ['SOL proposal','REAL transfers']){
  const b=make('button','',v);b.setAttribute('aria-pressed',v===flowView)
  b.onclick=()=>{flowView=v;routeIndex=-1;treasury()};controls.append(b)
 }
 box.replaceChildren(controls,make('p','',policy?'Proposed shares only · Select a band to inspect its allocation.':'Creator fees, trading profits, wallet distribution and inference funding · Finalized USD transfers only'))
 history.replaceChildren()
 if(!links.length){
  const note=make('p','empty-note')
  note.append(make('strong','','No verified transfers available'),make('span','','Creator fees, trading profits, wallet distribution and inference funding appear here as finalized USD transfers with a Solscan receipt.'),make('span','why','Why it is empty · '+(projection?.modes.REAL?'no finalized transfer is reported.':'no qualified REAL report is connected.')),make('span','when','When it fills · as soon as a finalized transfer is reported (checked every 30 s).'))
  box.append(note);return
 }
 const total=links.reduce((n,l)=>n+l.value,0),height=Math.max(280,links.length*40)
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('viewBox','0 0 820 '+height)
 svg.style.maxHeight=height+'px'
 function node(tag,props,parent){
  const el=document.createElementNS(svg.namespaceURI,tag)
  for(const [k,v] of Object.entries(props))el.setAttribute(k,v)
  parent.append(el);return el
 }
 const fmt=v=>policy?v+'%':usd(v)
 const selected=links[routeIndex]
 function inspect(i){
  routeIndex=i
  Array.from(svg.querySelectorAll('g')).forEach((g,j)=>g.classList.toggle('chosen',j===i))
  const l=links[i]
  history.replaceChildren(make('strong','',l?l.from+' → '+l.to+' · '+fmt(l.value)+(policy?' proposed':''):(policy?'Proposed allocation':'Transaction history')))
  if(!policy)for(const t of txs.filter(t=>!l||l.from===t.from&&l.to===t.to).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))){
   const el=make('article','',date(t.at)+' · '+t.from+' → '+t.to+' · '+usd(t.valueUsd)+' ')
   const a=make('a','','Solscan ↗');a.href='https://solscan.io/tx/'+t.signature;a.target='_blank';a.rel='noopener';el.append(a);history.append(el)
  }
 }
 const scale=(height-30-links.length*16)/total
 for(const side of ['from','to']){
  let y=15
  for(const name of new Set(links.map(l=>l[side]))){
   const group=links.filter(l=>l[side]===name),start=y
   for(const l of group){l[side+'Y']=y+scale*l.value/2;y+=scale*l.value}
   const left=side==='from',x=left?200:620
   node('rect',{x:x-3,y:start,width:6,height:Math.max(1,y-start),fill:'#aaa'},svg)
   const label=node('text',{x:left?185:635,y:(start+y)/2+4,'text-anchor':left?'end':'start',fill:'#eee','font-size':14},svg)
   label.textContent=(name.length>16?name.slice(0,12)+'…':name)+(left?'':' '+fmt(group.reduce((n,l)=>n+l.value,0)))
   y+=16
  }
 }
 links.forEach((l,i)=>{
  const g=node('g',{tabindex:0,role:'button','aria-label':l.from+' to '+l.to+' '+fmt(l.value)},svg)
  node('path',{d:'M200 '+l.fromY+' C410 '+l.fromY+' 410 '+l.toY+' 620 '+l.toY,fill:'none',stroke:'#eee','stroke-width':Math.max(1,l.value*scale),'stroke-opacity':.25+i%4*.1},g)
  node('rect',{x:610,y:l.toY-7,width:204,height:14,fill:'transparent'},g)
  g.onclick=()=>inspect(routeIndex===i?-1:i)
  g.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();g.onclick()}}
 })
 box.append(svg);inspect(selected?routeIndex:-1)
}
select(-1)
function launchFees(){
 const box=$("launch-fees-body")
 if(!box)return
 const api=globalThis.SOL_LAUNCH_FEE_POLICY
 const show=m=>box.replaceChildren(make("p","sub",m))
 if(!api){show("Launch fee policy unavailable.");return}
 let v
 try{
  const errors=api.validate()
  if(!Array.isArray(errors))throw new Error("no error list")
  if(errors.length){show("Launch fee policy invalid: "+errors.join("; "));return}
  v=api.view()
  if(!v||!Array.isArray(v.rows))throw new Error("no rows")
 }catch(e){show("Launch fee policy unavailable.");return}
 const bar=make("div","allocation")
 const rows=v.rows.map(r=>({...r,label:({trading:"Trading capital",inference:"Inference budget"})[r.id]||r.label}))
 bar.setAttribute("aria-label",rows.map(r=>r.pct+"% "+r.label).join(", "))
 for(const r of rows){const s=make("span");s.style.flex=String(r.pct);bar.append(s)}
 const legend=make("div","rlegend")
 for(const r of rows){const item=make("span");item.append(make("b","",r.pct+"%"),document.createTextNode(" "+r.label));legend.append(item)}
 const meta=make("p","sub",v.policyId+" · v"+v.policyVersion+" · "+v.chain+" · "+v.assets.intake+" → "+v.assets.distribution+" · "+v.basis)
 const published=Array.isArray(v.receipts)&&v.receipts.length>0
 const receipts=make("p","sub",published?"Verified receipts published.":"No verified receipts published.")
 const detail=make("details")
 detail.append(make("summary","","Policy details"),meta)
 box.replaceChildren(bar,legend,detail,receipts)
}
