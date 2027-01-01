'use strict'
const el=s=>document.querySelector(s)
const fields=el('fieldset'), button=el('button'), notice=el('#status')
const assets=['SOL','HYPE','ZEC','BTC','USDC']
let round, deadline=0, busy=false, loading=false, voted=false
for(const asset of assets){
  const row=document.createElement('label')
  row.className='row'
  row.innerHTML='<input required type="radio" name="currency" value="'+asset+'"><b>'+asset+'</b><span class="track"><i></i></span><span class="count">—</span>'
  fields.append(row)
}
function tick(){
  const left=Math.ceil((deadline-performance.now())/1000)
  const open=round && left>0
  fields.disabled=button.disabled=!open || busy || voted
  el('#clock').textContent=open?'CLOSES IN '+new Date(left*1000).toISOString().slice(11,19):'POLL OFFLINE'
}
function render(data){
  if(data.epoch!==round?.epoch || data.mint!==round?.mint){
    el('form').reset()
    voted=false
    notice.textContent='Select one currency. No transaction or token approval.'
  }
  round=data
  deadline=performance.now()+1000*(data.ends-data.now)
  el('#mint').textContent='IV MINT / '+data.mint
  const total=Object.values(data.counts).reduce((a,b)=>a+b,0)
  for(const row of fields.children){
    const n=data.counts[row.querySelector('input').value]
    row.querySelector('i').style.width=100*n/(total||1)+'%'
    row.querySelector('.count').textContent=n+(n===1?' vote':' votes')
  }
  tick()
}
async function refresh(){
  if(loading || busy)return
  loading=true
  try{
    const r=await fetch('/api/loyalty',{cache:'no-store'})
    if(!r.ok)throw Error()
    const data=await r.json()
    if(!busy)render(data)
  }catch{
    if(!busy){
      round=null
      notice.textContent='No verified poll available. Voting is disabled.'
      el('#mint').textContent=''
      for(const row of fields.children){
        row.querySelector('i').style.width='0'
        row.querySelector('.count').textContent='—'
      }
    }
  }finally{loading=false;tick()}
}
el('form').onsubmit=async event=>{
  event.preventDefault()
  if(!round || button.disabled || deadline<=performance.now())return
  const {mint,epoch}=round, currency=el('input:checked').value
  const provider=window.phantom?.solana || window.solana
  if(!provider?.signMessage){notice.textContent='Open in a Solana wallet browser with message signing.';return}
  busy=true;tick()
  try{
    const wallet=(await provider.connect()).publicKey.toString()
    const bytes=new TextEncoder().encode(['IV SOL loyalty vote v1','mainnet-beta',mint,epoch,wallet,currency].join(' | '))
    const signed=await provider.signMessage(bytes,'utf8')
    if(deadline<=performance.now())throw Error()
    const signature=btoa(String.fromCharCode(...signed.signature))
    const r=await fetch('/api/loyalty',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({epoch,wallet,currency,signature})})
    if(r.status===409){notice.textContent='This wallet has already voted.';return}
    if(r.status===400){notice.textContent='Check eligibility, signature and round.';return}
    if(!r.ok)throw Error()
    render(await r.json())
    voted=true
    notice.textContent='Vote recorded for '+currency+'.'
  }catch{notice.textContent='Vote not confirmed. Check your wallet and try again.'}
  finally{busy=false;tick()}
}
setInterval(tick,1000)
setInterval(refresh,15000)
refresh()
