// The source must already be public. Never forward cookies, user URLs or credentials.
module.exports = async function observatory(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end()
  let stage = 'configuration'
  try {
    const url = new URL(process.env.IV_SOL_PUBLIC_PROJECTION_URL)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw Error()
    stage = 'self-reference'
    if (
        ['iv-sol.vercel.app','iv.uniterasystems.com','iv-sol-forgedfromwood.vercel.app',process.env.VERCEL_URL].includes(url.hostname) || url.host === req.headers.host) throw Error()
    stage = 'path'
    if (
        !url.pathname.endsWith('/observatory.json')) throw Error()
    stage = 'connection'
    const upstream = await fetch(url, {redirect:'error', cache:'no-store', signal:AbortSignal.timeout(6000)})
    stage = 'upstream-' + upstream.status
    if (upstream.status !== 200) throw Error()
    stage = 'payload'
    const chunks = []
    let size = 0
    for await (const chunk of upstream.body) {
      size += chunk.length
      if (size > 4000000) throw Error()
      chunks.push(chunk)
    }
    const doc = JSON.parse(Buffer.concat(chunks).toString())
    const age = Date.now() - Date.parse(doc.asOf)
    stage = 'timestamp'
    if (!Number.isFinite(age) || age < 0) throw Error()
    if (age > 300000) {
      stage = 'expired'
      throw Error()
    }
    stage = 'schema'
    if (doc.schema !== 'iv-sol-observatory/v1' || doc.qualification !== 'QUALIFIED') throw Error()
    stage = 'mode'
    const mode = doc.modes.PAPER
    if (Object.keys(doc.modes).join() !== 'PAPER' ||
        mode.executionMode !== 'PAPER' || mode.qualification !== 'QUALIFIED') throw Error()
    stage = 'provenance'
    if (!/^[a-f0-9]{64}$/.test(doc.revision) ||
        !/^Native PAPER \/ finalized SOL-USD evidence .*?[a-f0-9]{64}$/.test(doc.provenance)) throw Error()
    stage = 'records'
    if (mode.agents.map(a=>a.id).join() !== 'M01,M02,M03,M04' ||
        ![mode.history,mode.tokens,mode.positions,mode.trades].every(Array.isArray) ||
        'rewards' in mode || mode.trades.some(t=>!t.evidenceId || 'signature' in t || 'finality' in t)) throw Error()
    // Forward only the public contract. Reject nested objects in scalar fields.
    const pick = (obj, keys) => Object.fromEntries(keys.split(' ')
      .filter(k => obj && (obj[k] === null || ['string','number','boolean'].includes(typeof obj[k])))
      .map(k => [k, obj[k]]))
    const result = pick(doc, 'schema qualification revision provenance asOf')
    if (doc.token) result.token = pick(doc.token, 'mint verified')
    const paper = pick(mode, 'executionMode qualification')
    result.modes = {PAPER: paper}
    const fields = {
      agents: 'id realizedPnlUsd unrealizedPnlUsd trades winRatePct maxDrawdownPct',
      tokens: 'agentId mint symbol trades lastTradeAt avgEntryUsd realizedPnlUsd unrealizedPnlUsd',
      positions: 'agentId mint symbol side exposureUsd unrealizedPnlUsd',
      trades: 'agentId mint symbol at side valueUsd evidenceId',
      history: 'agentId at realizedPnlUsd netPnlUsd drawdownPct equityUsd inferenceCostUsd'
    }
    for (const [key, names] of Object.entries(fields)) paper[key] = mode[key].map(row => pick(row, names))
    if (Array.isArray(mode.publicRecords)) paper.publicRecords = mode.publicRecords
      .filter(r => r?.publication === 'APPROVED')
      .map(r => pick(r, 'agentId category publication at title summary mint selection origin changes evaluation'))
    return res.status(200).end(req.method === 'HEAD' ? undefined : JSON.stringify(result))
  } catch {
    // Fixed labels only, never expose the upstream URL, exception or response.
    res.setHeader('X-Projection-Stage', stage)
    return res.status(503).end(req.method === 'HEAD' ? undefined :
      JSON.stringify({schema:'iv-sol-observatory/v1',qualification:'UNAVAILABLE',modes:{}}))
  }
}
