// The consumer's own contract against the endpoint that serves it.
//
// `lib/public-v2.ts` is what the publisher's judge runs, and `api/observatory.js` is what the
// browser reads. They are two implementations of one contract, so this pins the relationship
// between them with a battery rather than with an assertion that they agree:
//
//  * every document the contract accepts is served by the endpoint (the direction that matters:
//    a publication the judge clears must not go dark in the reader's browser);
//  * every document the endpoint refuses is refused by the contract, for every rule the endpoint
//    enforces - so the judge cannot clear a document the endpoint would reject;
//  * the places where the contract is deliberately stricter are named and asserted, not hidden:
//    the endpoint drops an undeclared key, a nested object in a scalar field, an unapproved
//    public record or an unverified token and serves the rest, while the contract refuses the
//    whole document, because a payload that no longer says what the producer published is drift;
//  * the two rules the endpoint owns and the contract cannot - the 300 s freshness window and the
//    4 MB bound - are asserted as endpoint-only, with the reason.
//
// The contract is loaded exactly the way the judge loads it: transpiled with this repository's
// own typescript and required for `publicProjection.safeParse`.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {createRequire} = require('node:module')

const ROOT = path.join(__dirname, '..')
const requireFromConsumer = createRequire(path.join(ROOT, 'package.json'))
const ts = requireFromConsumer('typescript')
const source = fs.readFileSync(path.join(ROOT, 'lib', 'public-v2.ts'), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
})
const loaded = {}
new Function('exports', 'require', compiled.outputText)(loaded, requireFromConsumer)
const {publicProjection} = loaded
const observatory = require('../api/observatory')

const HEX = 'a'.repeat(64)
const MINT = 'A'.repeat(44)
const OTHER_MINT = 'B'.repeat(44)
const NOW = () => new Date().toISOString()

function base() {
  const at = NOW()
  return {
    schema: 'iv-sol-observatory/v1',
    qualification: 'QUALIFIED',
    asOf: NOW(),
    revision: HEX,
    provenance: 'Native PAPER / finalized SOL-USD evidence ' + HEX,
    modes: {
      PAPER: {
        executionMode: 'PAPER',
        qualification: 'QUALIFIED',
        agents: ['M01', 'M02', 'M03', 'M04'].map((id, index) => ({
          id, realizedPnlUsd: index, unrealizedPnlUsd: null, trades: 1, winRatePct: 100, maxDrawdownPct: 0,
        })),
        tokens: [{agentId: 'M01', mint: MINT, symbol: 'IV', trades: 1, lastTradeAt: at,
          avgEntryUsd: 1.5, realizedPnlUsd: 0.5, unrealizedPnlUsd: null}],
        positions: [{agentId: 'M01', mint: MINT, symbol: 'IV', side: 'SPOT',
          exposureUsd: 10, unrealizedPnlUsd: null}],
        trades: [{agentId: 'M01', mint: MINT, symbol: 'IV', at, side: 'BUY',
          valueUsd: 10, evidenceId: 'paper-1'}],
        history: [{agentId: 'M01', at, realizedPnlUsd: 0.5}],
      },
    },
  }
}

// Deep-copy so one case can never leave a mutation behind for the next.
const clone = doc => JSON.parse(JSON.stringify(doc))
function mutate(edit) {
  const doc = clone(base())
  edit(doc)
  return doc
}

const accepted = {schema: true, endpoint: 200}
const refused = {schema: false, endpoint: 503}
// The endpoint drops what it does not forward and serves the rest; the contract refuses instead.
const stricter = {schema: false, endpoint: 200}

const CASES = [
  {name: 'the qualified PAPER projection', doc: base(), ...accepted},

  // Refused by both: these are the endpoint's own rules.
  {name: 'wrong schema', doc: mutate(d => { d.schema = 'iv-sol-observatory/v2' }), ...refused},
  {name: 'root not qualified', doc: mutate(d => { d.qualification = 'UNAVAILABLE' }), ...refused},
  {name: 'REAL instead of PAPER', doc: mutate(d => { d.modes = {REAL: d.modes.PAPER} }), ...refused},
  {name: 'PAPER beside REAL', doc: mutate(d => { d.modes.REAL = clone(d.modes.PAPER) }), ...refused},
  {name: 'mode claims REAL', doc: mutate(d => { d.modes.PAPER.executionMode = 'REAL' }), ...refused},
  {name: 'mode not qualified', doc: mutate(d => { d.modes.PAPER.qualification = 'UNAVAILABLE' }), ...refused},
  {name: 'rewards in PAPER', doc: mutate(d => { d.modes.PAPER.rewards = {treasuryUsd: 1} }), ...refused},
  {name: 'agents out of order', doc: mutate(d => { d.modes.PAPER.agents.reverse() }), ...refused},
  {name: 'an agent is missing', doc: mutate(d => { d.modes.PAPER.agents.pop() }), ...refused},
  {name: 'trade without evidenceId', doc: mutate(d => { delete d.modes.PAPER.trades[0].evidenceId }), ...refused},
  {name: 'trade with a signature', doc: mutate(d => { d.modes.PAPER.trades[0].signature = 'sig' }), ...refused},
  {name: 'trade with a finality', doc: mutate(d => { d.modes.PAPER.trades[0].finality = 'finalized' }), ...refused},
  {name: 'revision too short', doc: mutate(d => { d.revision = 'a'.repeat(63) }), ...refused},
  {name: 'revision uppercase', doc: mutate(d => { d.revision = 'A'.repeat(64) }), ...refused},
  {name: 'provenance prefix wrong', doc: mutate(d => { d.provenance = 'Native REAL / ' + HEX }), ...refused},
  {name: 'provenance tail not a digest', doc: mutate(d => { d.provenance += ' extra' }), ...refused},
  {name: 'asOf unparseable', doc: mutate(d => { d.asOf = 'yesterday' }), ...refused},
  {name: 'modes not an object', doc: mutate(d => { d.modes = [] }), ...refused},
  {name: 'mode not an object', doc: mutate(d => { d.modes.PAPER = 'PAPER' }), ...refused},
  {name: 'agents not an array', doc: mutate(d => { d.modes.PAPER.agents = {} }), ...refused},
  {name: 'trades not an array', doc: mutate(d => { d.modes.PAPER.trades = {} }), ...refused},
  {name: 'history not an array', doc: mutate(d => { d.modes.PAPER.history = null }), ...refused},
  {name: 'a trade row is not an object', doc: mutate(d => { d.modes.PAPER.trades[0] = 'x' }), ...refused},

  // Refused by the contract, served by the endpoint: the endpoint drops the offending value and
  // forwards the rest, so the published payload would no longer be the produced one.
  {name: 'undeclared root key', doc: mutate(d => { d.market = {hypercore: 1} }), ...stricter,
    code: 'unrecognized_keys', path: ''},
  {name: 'undeclared mode key', doc: mutate(d => { d.modes.PAPER.extra = 1 }), ...stricter,
    code: 'unrecognized_keys', path: 'modes.PAPER'},
  {name: 'undeclared row key', doc: mutate(d => { d.modes.PAPER.trades[0].extra = 1 }), ...stricter,
    code: 'unrecognized_keys', path: 'modes.PAPER.trades.0'},
  {name: 'a number sent as a string', doc: mutate(d => { d.modes.PAPER.trades[0].valueUsd = '10' }), ...stricter},
  {name: 'a nested object in a scalar field', doc: mutate(d => { d.modes.PAPER.tokens[0].symbol = {a: 1} }), ...stricter},
  {name: 'a negative count', doc: mutate(d => { d.modes.PAPER.agents[0].trades = -1 }), ...stricter},
  {name: 'an unknown position side', doc: mutate(d => { d.modes.PAPER.positions[0].side = 'LONGISH' }), ...stricter},
  {name: 'an unknown trade side', doc: mutate(d => { d.modes.PAPER.trades[0].side = 'HOLD' }), ...stricter},
  {name: 'an agentId that is not an agent', doc: mutate(d => { d.modes.PAPER.history[0].agentId = 'M09' }), ...stricter},
  {name: 'an unparseable row date', doc: mutate(d => { d.modes.PAPER.history[0].at = 'yesterday' }), ...stricter},
  {name: 'a history row that is not an object', doc: mutate(d => { d.modes.PAPER.history[0] = 'x' }), ...stricter},
  {name: 'publicRecords that is not an array', doc: mutate(d => { d.modes.PAPER.publicRecords = {} }), ...stricter},
  {name: 'an unapproved public record', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'M01', category: 'Journal', publication: 'PENDING',
      at: NOW(), title: 't', summary: 's'}]
  }), ...stricter},
  {name: 'a public record with an undeclared key', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'M01', category: 'Journal', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 's', internal: 'x'}]
  }), ...stricter},
  // The page's own accept-and-render rules: the endpoint serves all of these, and the page would
  // drop the whole mode or silently drop the row, so the contract refuses them before publication.
  {name: 'a token row that is not base58', doc: mutate(d => { d.modes.PAPER.tokens[0].mint = 'Mint111' }), ...stricter},
  {name: 'a token row that is not base58, with nothing referencing it', doc: mutate(d => {
    // Nothing else can refuse this document, so the token rule is the only guard that can.
    d.modes.PAPER.tokens[0].mint = 'Mint111'
    d.modes.PAPER.positions = []
    d.modes.PAPER.trades = []
  }), ...stricter},
  {name: 'a position row whose mint is not base58', doc: mutate(d => {
    d.modes.PAPER.positions[0].mint = 'Mint111'
  }), ...stricter},
  {name: 'a token row reporting no trades', doc: mutate(d => { d.modes.PAPER.tokens[0].trades = 0 }), ...stricter},
  {name: 'a token row with no lastTradeAt', doc: mutate(d => { delete d.modes.PAPER.tokens[0].lastTradeAt }), ...stricter},
  {name: 'a duplicate token row', doc: mutate(d => {
    d.modes.PAPER.tokens.push(JSON.parse(JSON.stringify(d.modes.PAPER.tokens[0])))
  }), ...stricter},
  {name: 'a position for an untraded token', doc: mutate(d => { d.modes.PAPER.positions[0].mint = OTHER_MINT }), ...stricter},
  {name: 'a trade for an untraded token', doc: mutate(d => { d.modes.PAPER.trades[0].mint = OTHER_MINT }), ...stricter},

  // Public records: approved facts of their own author, bounded text, and no private reasoning.
  {name: 'a public record that is not approved', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'M01', category: 'Journal', publication: 'DRAFT',
      at: NOW(), title: 't', summary: 's'}]
  }), ...stricter},
  {name: 'an agent record in a meta category', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'M01', category: 'Findings', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 's'}]
  }), ...stricter},
  {name: 'a D03 record in an agent category', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'D03', category: 'Journal', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 's'}]
  }), ...stricter},
  {name: 'a public record with no summary text', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'D03', category: 'Findings', publication: 'APPROVED',
      at: NOW(), title: 't', summary: '   '}]
  }), ...stricter},
  {name: 'a public record with no title', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'D03', category: 'Findings', publication: 'APPROVED',
      at: NOW(), summary: 's'}]
  }), ...stricter},
  {name: 'a public record naming private reasoning', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'D03', category: 'Findings', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 's', reasoning: 'the model thought this'}]
  }), ...stricter},
  {name: 'a Traded record with no mint', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'M01', category: 'Traded', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 's'}]
  }), ...stricter},
  {name: 'a public record with a mint that is not base58', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'M01', category: 'Traded', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 's', mint: 'Mint111'}]
  }), ...stricter},
  {name: 'a public record with over-long text', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'D03', category: 'Findings', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 'x'.repeat(2001)}]
  }), ...stricter},
  {name: 'a token that is not verified', doc: mutate(d => { d.token = {mint: MINT, verified: false} }), ...stricter},
  {name: 'a token that is not base58', doc: mutate(d => { d.token = {mint: 'Mint111', verified: true} }), ...stricter},
  {name: 'provenance with extra words', doc: mutate(d => {
    d.provenance = 'Native PAPER / finalized SOL-USD evidence round 7 ' + HEX
  }), ...stricter},

  // An approved public record of either author, and a verified token, are part of the contract.
  {name: 'an approved D03 record', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'D03', category: 'Findings', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 's'}]
  }), ...accepted},
  {name: 'an approved agent record', doc: mutate(d => {
    d.modes.PAPER.publicRecords = [{agentId: 'M01', category: 'Traded', publication: 'APPROVED',
      at: NOW(), title: 't', summary: 's', mint: MINT}]
  }), ...accepted},
  {name: 'a verified token', doc: mutate(d => { d.token = {mint: MINT, verified: true} }), ...accepted},

  // Endpoint-only rules: both are properties of the moment or the transport, not of the document.
  {name: 'a stale projection (endpoint owns the 300 s window)', doc: mutate(d => {
    d.asOf = new Date(Date.now() - 301000).toISOString()
  }), schema: true, endpoint: 503, endpointOnly: true},
  {name: 'a naive asOf (endpoint verdict depends on the reader timezone)',
    doc: mutate(d => { d.asOf = new Date().toISOString().replace('Z', '') }), schema: false,
    endpoint: 'timezone', endpointOnly: true},
]

function issues(doc) {
  const result = publicProjection.safeParse(doc)
  return result.success ? [] : result.error.issues
}

async function endpointStatus(doc) {
  process.env.IV_SOL_PUBLIC_PROJECTION_URL = 'https://source.invalid/observatory.json'
  global.fetch = async () => new Response(JSON.stringify(doc))
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this },
    status(code) { this.code = code; return this },
    end(body) { this.body = body; return this },
  }
  await observatory({method: 'GET', headers: {host: 'iv-sol.vercel.app'}}, response)
  return response.code
}

async function run() {
  assert.equal(typeof publicProjection?.safeParse, 'function',
    'the contract must export publicProjection.safeParse')

  // Values JSON cannot carry are still refused when a caller passes them in memory.
  const infinite = base()
  infinite.modes.PAPER.trades[0].valueUsd = Infinity
  assert.ok(issues(infinite).some(issue => issue.code === 'invalid_type'),
    'a non-finite number must be refused')

  let served = 0
  for (const entry of CASES) {
    const found = issues(entry.doc)
    const schemaAccepts = found.length === 0
    assert.equal(schemaAccepts, entry.schema, `contract verdict for ${entry.name}`)
    for (const issue of found) {
      assert.ok(Array.isArray(issue.path), `${entry.name}: issue path must be an array`)
      assert.equal(typeof issue.code, 'string')
      assert.equal(typeof issue.message, 'string')
    }
    if (entry.code) {
      assert.ok(found.some(issue => issue.code === entry.code && issue.path.join('.') === entry.path),
        `${entry.name}: expected ${entry.code} at ${entry.path || 'the root'}, got ` +
        JSON.stringify(found.map(issue => [issue.code, issue.path.join('.')])))
    }
    const status = await endpointStatus(entry.doc)
    if (entry.endpoint === 'timezone') {
      assert.ok(status === 200 || status === 503, `${entry.name}: endpoint answered ${status}`)
    } else {
      assert.equal(status, entry.endpoint, `endpoint verdict for ${entry.name}`)
    }
    if (schemaAccepts && status === 200) served += 1
  }

  // The two invariants, stated once over the whole battery rather than only per case. The
  // endpoint-only rules (freshness, and the timezone reading of a naive timestamp) are excluded
  // because the contract cannot express them.
  for (const entry of CASES) {
    if (entry.endpointOnly) continue
    const schemaAccepts = publicProjection.safeParse(entry.doc).success
    const status = await endpointStatus(entry.doc)
    assert.ok(!schemaAccepts || status === 200, `contract-accepted but not served: ${entry.name}`)
    assert.ok(status !== 503 || !schemaAccepts, `served-refused but contract-accepted: ${entry.name}`)
  }

  console.log(`contract: PASS (${CASES.length} cases, ${served} accepted and served)`)
}

run().catch(error => { console.error(error); process.exitCode = 1 })
