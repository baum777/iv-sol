// Server-only pinned poll origin. No cookies, credentials or arbitrary paths.
module.exports = async function poll(req,res) {
  res.setHeader('Cache-Control','no-store')
  const method=req.method
  if(!['GET','POST'].includes(method)) return res.status(405).end()
  try {
    const origin=new URL(process.env.IV_LOYALTY_ORIGIN)
    if(origin.protocol!=='https:' || origin.username || origin.password || origin.href!==origin.origin+'/') throw Error()
    let body
    if(method==='POST'){
      if(req.headers['content-type']?.split(';')[0]!=='application/json') return res.status(415).end()
      body=JSON.stringify(req.body)
      if(!body || Buffer.byteLength(body)>1024) return res.status(400).end()
    }
    const r=await fetch(new URL('/v1/loyalty',origin),{method,body,redirect:'error',
      headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(6000)})
    if(!r.ok) return res.status([400,409,429].includes(r.status)?r.status:503).end()
    const {mint,epoch,now,ends,counts}=await r.json()
    if(!process.env.IV_LOYALTY_MINT || mint!==process.env.IV_LOYALTY_MINT ||
       !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) || !Number.isSafeInteger(epoch) ||
       epoch%21600 || ends!==epoch+21600 || !Number.isSafeInteger(now) ||
       now<epoch || now>=ends || Math.abs(Date.now()/1000-now)>60) throw Error()
    const safe={}
    for(const c of ['SOL','HYPE','ZEC','BTC','USDC']){
      if(!Number.isSafeInteger(counts[c]) || counts[c]<0) throw Error()
      safe[c]=counts[c]
    }
    return res.status(200).json({mint,epoch,now,ends,counts:safe})
  } catch { return res.status(503).end() }
}
