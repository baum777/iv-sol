// The source must already be public. Never forward cookies, user URLs or credentials.
module.exports = async function observatory(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end()
  try {
    const url = new URL(process.env.IV_SOL_PUBLIC_PROJECTION_URL)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        url.hostname === 'iv-sol.vercel.app' || url.host === req.headers.host ||
        !url.pathname.endsWith('/observatory.json')) throw Error()
    const upstream = await fetch(url, {redirect:'error', cache:'no-store', signal:AbortSignal.timeout(6000)})
    if (upstream.status !== 200) throw Error()
    const chunks = []
    let size = 0
    for await (const chunk of upstream.body) {
      size += chunk.length
      if (size > 4000000) throw Error()
      chunks.push(chunk)
    }
    const doc = JSON.parse(Buffer.concat(chunks).toString())
    const age = Date.now() - Date.parse(doc.asOf)
    const mode = doc.modes.PAPER
    if (doc.schema !== 'iv-sol-observatory/v1' || doc.qualification !== 'QUALIFIED' ||
        !(age >= 0 && age <= 300000) || Object.keys(doc.modes).join() !== 'PAPER' ||
        mode.executionMode !== 'PAPER' || mode.qualification !== 'QUALIFIED' ||
        !/^[a-f0-9]{64}$/.test(doc.revision) ||
        !/^Native PAPER \/ finalized SOL-USD evidence .*?[a-f0-9]{64}$/.test(doc.provenance) ||
        mode.agents.map(a=>a.id).join() !== 'M01,M02,M03,M04' ||
        ![mode.history,mode.tokens,mode.positions,mode.trades].every(Array.isArray) ||
        'rewards' in mode || mode.trades.some(t=>!t.evidenceId || 'signature' in t || 'finality' in t)) throw Error()
    return res.status(200).end(req.method === 'HEAD' ? undefined : JSON.stringify(doc))
  } catch {
    return res.status(503).end(req.method === 'HEAD' ? undefined :
      JSON.stringify({schema:'iv-sol-observatory/v1',qualification:'UNAVAILABLE',modes:{}}))
  }
}
