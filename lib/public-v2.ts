// The public projection contract for `iv-sol-observatory/v1`.
//
// This file is the authority the publisher's judge runs: it is read out of the pinned revision
// (`git show <revision>:lib/public-v2.ts`), transpiled with this repository's own typescript and
// required to export `publicProjection.safeParse`. It is never served, never bundled into the
// page and never imported by the static frontend, so it adds nothing to the shipped bytes and
// nothing to the gzip budget.
//
// It is hand-written on purpose. The frontend ships no libraries, and the judge only needs
// `safeParse` to answer `{success}` or `{error:{issues:[{path,code,message}]}}`, so a validator
// this small is cheaper and more auditable than a dependency.
//
// What it enforces:
//
//  * Everything `api/observatory.js` enforces when it reads a projection, so a document this
//    accepts is a document the endpoint serves: PAPER-only modes, a qualified mode, no `rewards`,
//    the four agent ids in order, `evidenceId` on every PAPER trade and never a `signature` or a
//    `finality`, a 64-hex revision, and the finalized SOL-USD provenance shape.
//  * Strictly more wherever the endpoint would silently drop data instead of refusing it: an
//    undeclared key anywhere, a nested object in a field the endpoint forwards as a scalar, or a
//    public record that is not APPROVED. Dropping is not refusing - a published payload that no
//    longer says what the producer meant to publish is exactly the drift this contract exists to
//    catch, so the refusal happens before publication rather than in the reader's browser.
//
// What it deliberately does not enforce:
//
//  * Freshness. `asOf` must be a timezone-bearing ISO-8601 timestamp, but the 300 s window is a
//    property of the moment of reading, not of the document, and a verdict that depends on the
//    clock cannot be reproduced from the file. The window is enforced where time is known: by the
//    endpoint on every read and by the publisher before every upload.
//  * Presentation rules the page applies when it renders an entry (a non-empty title or summary,
//    a base58 mint for the Traded, Watching and Rejected categories). Those belong to the page.
//
// Issue codes follow the shape the judge already reports for a zod contract - `unrecognized_keys`,
// `invalid_type`, `invalid_literal`, `invalid_enum_value`, `invalid_string`, `invalid_date`,
// `too_small`, `custom` - so evidence from this consumer and from the zod consumer reads the same.

const SCHEMA = 'iv-sol-observatory/v1'
const AGENT_IDS = ['M01', 'M02', 'M03', 'M04']
const ROOT_KEYS = ['schema', 'qualification', 'revision', 'provenance', 'asOf', 'modes', 'token']
const MODE_KEYS = ['executionMode', 'qualification', 'agents', 'tokens', 'positions', 'trades', 'history', 'publicRecords']
const RECORD_FIELDS: Record<string, string[]> = {
  agents: ['id', 'realizedPnlUsd', 'unrealizedPnlUsd', 'trades', 'winRatePct', 'maxDrawdownPct'],
  tokens: ['agentId', 'mint', 'symbol', 'trades', 'lastTradeAt', 'avgEntryUsd', 'realizedPnlUsd', 'unrealizedPnlUsd'],
  positions: ['agentId', 'mint', 'symbol', 'side', 'exposureUsd', 'unrealizedPnlUsd'],
  trades: ['agentId', 'mint', 'symbol', 'at', 'side', 'valueUsd', 'evidenceId'],
  history: ['agentId', 'at', 'realizedPnlUsd', 'netPnlUsd', 'drawdownPct', 'equityUsd', 'inferenceCostUsd'],
}
const PUBLIC_RECORD_FIELDS = ['agentId', 'category', 'publication', 'at', 'title', 'summary', 'mint', 'selection', 'origin', 'changes', 'evaluation']
const TOKEN_FIELDS = ['mint', 'verified']
const NUMERIC = new Set(['realizedPnlUsd', 'unrealizedPnlUsd', 'winRatePct', 'maxDrawdownPct', 'avgEntryUsd',
  'exposureUsd', 'valueUsd', 'netPnlUsd', 'drawdownPct', 'equityUsd', 'inferenceCostUsd'])
const COUNTS = new Set(['trades'])
const DATES = new Set(['at', 'lastTradeAt'])
const POSITION_SIDES = ['LONG', 'SHORT', 'SPOT']
const TRADE_SIDES = ['BUY', 'SELL', 'OPEN', 'CLOSE']
const HEX64 = /^[a-f0-9]{64}$/
const PROVENANCE = /^Native PAPER \/ finalized SOL-USD evidence [a-f0-9]{64}$/
// A timezone is required: a naive timestamp is ambiguous, and the endpoint would read it in the
// reader's local zone. V8 parses any number of fractional digits and truncates to milliseconds.
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/
// The page's own accept-and-render rules. The page drops a whole mode when a token row does not
// survive its filter, so a document the endpoint would serve can still leave the Observatory dark.
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const META_ID = 'D03'
const AGENT_CATEGORIES = ['Traded', 'Watching', 'Rejected', 'Journal', 'Hypotheses', 'Notes', 'Strategies', 'Tools']
const META_CATEGORIES = ['Findings', 'Competing hypotheses', 'Evaluation', 'Proposals']
const MINT_CATEGORIES = ['Traded', 'Watching', 'Rejected']
const PUBLIC_RECORD_REQUIRED = ['agentId', 'category', 'publication', 'at', 'title', 'summary']
const PUBLIC_RECORD_TEXT = ['title', 'summary', 'selection', 'origin', 'changes', 'evaluation']
const MAX_TEXT = 2000
// A field name that names private reasoning or key material is refused by name as well as by the
// field set, so widening PUBLIC_RECORD_FIELDS later cannot admit one silently. This bounds the
// shape of a record; it cannot judge prose, which is why a record's text is authored as public
// text by the producer that owns it.
const FORBIDDEN_KEY = /reason|prompt|thought|chain|secret|key|token|signature|seed|mnemonic|private|credential/i

type Path = (string | number)[]
type Issue = {path: Path, code: string, message: string}
type Result = {success: true, data: unknown} | {success: false, error: {issues: Issue[]}}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTimestamp(value: unknown): boolean {
  return typeof value === 'string' && ISO_UTC.test(value) && Number.isFinite(Date.parse(value))
}

function collector() {
  const issues: Issue[] = []
  return {
    issues,
    add(path: Path, code: string, message: string) {
      issues.push({path, code, message})
    },
    unrecognized(path: Path, keys: string[]) {
      if (keys.length) {
        issues.push({
          path,
          code: 'unrecognized_keys',
          message: `Unrecognized key(s) in object: ${keys.map(key => `'${key}'`).join(', ')}`,
        })
      }
    },
  }
}

type Collector = ReturnType<typeof collector>

/** One row of a mode array, or of publicRecords. Undeclared keys are refused, never dropped. */
function checkRow(c: Collector, path: Path, fields: string[], row: unknown, ignore: string[] = []) {
  if (!isObject(row)) {
    c.add(path, 'invalid_type', 'row must be an object')
    return
  }
  c.unrecognized(path, Object.keys(row).filter(key => !fields.includes(key) && !ignore.includes(key)))
  for (const [name, value] of Object.entries(row)) {
    if (!fields.includes(name)) continue
    const at: Path = [...path, name]
    if (NUMERIC.has(name)) {
      if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
        c.add(at, 'invalid_type', `${name} must be a finite number or null`)
      }
    } else if (COUNTS.has(name)) {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        c.add(at, 'invalid_type', `${name} must be an integer count`)
      } else if (value < 0) {
        c.add(at, 'too_small', `${name} must not be negative`)
      }
    } else if (DATES.has(name)) {
      if (value !== null && !isTimestamp(value)) {
        c.add(at, 'invalid_date', `${name} must be an ISO-8601 timestamp carrying a timezone, or null`)
      }
    } else if (value !== null && typeof value !== 'string') {
      c.add(at, 'invalid_type', `${name} must be a string or null`)
    }
  }
}

/** One approved public record: the only free-form text this surface publishes. */
function checkPublicRecord(c: Collector, path: Path, row: unknown) {
  if (!isObject(row)) {
    c.add(path, 'invalid_type', 'a public record must be an object')
    return
  }
  for (const key of Object.keys(row)) {
    if (PUBLIC_RECORD_FIELDS.includes(key)) continue
    if (FORBIDDEN_KEY.test(key)) {
      c.add([...path, key], 'custom', `${key} names private reasoning or key material and is never published`)
    } else {
      c.unrecognized(path, [key])
    }
  }
  for (const key of PUBLIC_RECORD_REQUIRED) {
    if (!(key in row)) c.add([...path, key], 'custom', `${key} is required on a public record`)
  }
  const agent = row.agentId
  if (agent !== META_ID && !AGENT_IDS.includes(agent as string)) {
    c.add([...path, 'agentId'], 'invalid_enum_value', 'agentId must be an agent or the meta peer')
  }
  const categories = agent === META_ID ? META_CATEGORIES : AGENT_CATEGORIES
  if (!categories.includes(row.category as string)) {
    c.add([...path, 'category'], 'invalid_enum_value', 'category must be one of that author\'s categories')
  }
  if (row.publication !== 'APPROVED') {
    c.add([...path, 'publication'], 'invalid_literal', 'only APPROVED public records may be published')
  }
  if (!isTimestamp(row.at)) {
    c.add([...path, 'at'], 'invalid_date', 'at must be an ISO-8601 timestamp carrying a timezone')
  }
  for (const key of PUBLIC_RECORD_TEXT) {
    const value = row[key]
    if (value === undefined || value === null) continue
    if (typeof value !== 'string') {
      c.add([...path, key], 'invalid_type', `${key} must be a string or absent`)
      continue
    }
    if ((key === 'title' || key === 'summary') && !value.trim()) {
      c.add([...path, key], 'custom', `${key} must not be empty`)
    }
    if (value.length > MAX_TEXT) {
      c.add([...path, key], 'too_big', `${key} exceeds the public text bound`)
    }
  }
  const mint = row.mint
  if (mint !== undefined && mint !== null && !(typeof mint === 'string' && BASE58.test(mint))) {
    c.add([...path, 'mint'], 'invalid_string', 'mint must be base58')
  }
  if (MINT_CATEGORIES.includes(row.category as string) && (mint === undefined || mint === null)) {
    c.add([...path, 'mint'], 'custom', `a ${String(row.category)} record must name its mint`)
  }
}

/** The page drops a whole mode when a token row does not survive its filter. */
function checkPageCollections(c: Collector, mode: Record<string, unknown>, base: Path) {
  const traded = new Set<string>()
  const tokens = Array.isArray(mode.tokens) ? mode.tokens : []
  tokens.forEach((row, index) => {
    if (!isObject(row)) return
    const at: Path = [...base, 'tokens', index]
    if (!(typeof row.mint === 'string' && BASE58.test(row.mint))) {
      c.add([...at, 'mint'], 'invalid_string', 'a token row must name a base58 mint')
      return
    }
    if (typeof row.trades !== 'number' || !Number.isInteger(row.trades) || row.trades <= 0) {
      c.add([...at, 'trades'], 'too_small', 'a token row must report at least one trade')
    }
    if (!isTimestamp(row.lastTradeAt)) {
      c.add([...at, 'lastTradeAt'], 'invalid_date', 'a token row must carry lastTradeAt')
    }
    const key = `${String(row.agentId)}:${row.mint}`
    if (traded.has(key)) c.add(at, 'custom', 'a token row must be unique per agent and mint')
    traded.add(key)
  })
  for (const name of ['positions', 'trades']) {
    const rows = Array.isArray(mode[name]) ? mode[name] : []
    rows.forEach((row, index) => {
      if (!isObject(row)) return
      const at: Path = [...base, name, index]
      if (!(typeof row.mint === 'string' && BASE58.test(row.mint))) {
        c.add([...at, 'mint'], 'invalid_string', `a ${name} row must name a base58 mint`)
        return
      }
      if (!traded.has(`${String(row.agentId)}:${row.mint}`)) {
        c.add(at, 'custom', `a ${name} row must reference a traded token`)
      }
    })
  }
}

function checkMode(c: Collector, mode: unknown) {
  const base: Path = ['modes', 'PAPER']
  if (!isObject(mode)) {
    c.add(base, 'invalid_type', 'the PAPER mode must be an object')
    return
  }
  if ('rewards' in mode) {
    c.add(base, 'custom', 'rewards are REAL-only and are refused in PAPER')
  }
  c.unrecognized(base, Object.keys(mode).filter(key => key !== 'rewards' && !MODE_KEYS.includes(key)))
  if (mode.executionMode !== 'PAPER') {
    c.add([...base, 'executionMode'], 'invalid_literal', 'executionMode must be PAPER')
  }
  if (mode.qualification !== 'QUALIFIED') {
    c.add([...base, 'qualification'], 'invalid_literal', 'the mode qualification must be QUALIFIED')
  }
  for (const [key, fields] of Object.entries(RECORD_FIELDS)) {
    const rows = mode[key]
    if (!Array.isArray(rows)) {
      c.add([...base, key], 'invalid_type', `${key} must be an array (a verified empty collection is [])`)
      continue
    }
    rows.forEach((row, index) => checkRow(c, [...base, key, index], fields, row,
      key === 'trades' ? ['signature', 'finality'] : []))
  }
  if (Array.isArray(mode.agents)) {
    const ids = mode.agents.map(row => (isObject(row) ? row.id : undefined))
    if (ids.length !== AGENT_IDS.length || ids.some((id, index) => id !== AGENT_IDS[index])) {
      c.add([...base, 'agents'], 'custom', 'agents must be M01, M02, M03, M04 in that order')
    }
  }
  if (Array.isArray(mode.positions)) {
    mode.positions.forEach((row, index) => {
      if (!isObject(row)) return
      if (!POSITION_SIDES.includes(row.side as string)) {
        c.add([...base, 'positions', index, 'side'], 'invalid_enum_value', 'side must be LONG, SHORT or SPOT')
      }
    })
  }
  if (Array.isArray(mode.trades)) {
    mode.trades.forEach((row, index) => {
      if (!isObject(row)) return
      const at: Path = [...base, 'trades', index]
      if (!TRADE_SIDES.includes(row.side as string)) {
        c.add([...at, 'side'], 'invalid_enum_value', 'side must be BUY, SELL, OPEN or CLOSE')
      }
      if (!row.evidenceId) {
        c.add([...at, 'evidenceId'], 'custom', 'a PAPER trade must carry evidenceId')
      }
      if ('signature' in row || 'finality' in row) {
        c.add(at, 'custom', 'a PAPER trade carries evidenceId, never a signature or a finality')
      }
    })
  }
  for (const key of ['tokens', 'positions', 'trades', 'history']) {
    const rows = mode[key]
    if (!Array.isArray(rows)) continue
    rows.forEach((row, index) => {
      if (!isObject(row)) return
      if (!AGENT_IDS.includes(row.agentId as string)) {
        c.add([...base, key, index, 'agentId'], 'invalid_enum_value', 'agentId must be one of M01, M02, M03, M04')
      }
    })
  }
  checkPageCollections(c, mode, base)
  const records = mode.publicRecords
  if (records === undefined || records === null) return
  if (!Array.isArray(records)) {
    c.add([...base, 'publicRecords'], 'invalid_type', 'publicRecords must be an array')
    return
  }
  records.forEach((row, index) => checkPublicRecord(c, [...base, 'publicRecords', index], row))
}

function validate(document: unknown): Issue[] {
  const c = collector()
  if (!isObject(document)) {
    c.add([], 'invalid_type', 'the projection must be an object')
    return c.issues
  }
  c.unrecognized([], Object.keys(document).filter(key => !ROOT_KEYS.includes(key)))
  if (document.schema !== SCHEMA) {
    c.add(['schema'], 'invalid_literal', `schema must be ${SCHEMA}`)
  }
  if (document.qualification !== 'QUALIFIED') {
    c.add(['qualification'], 'invalid_literal', 'qualification must be QUALIFIED')
  }
  if (typeof document.revision !== 'string' || !HEX64.test(document.revision)) {
    c.add(['revision'], 'invalid_string', 'revision must be 64 lowercase hex characters')
  }
  if (typeof document.provenance !== 'string' || !PROVENANCE.test(document.provenance)) {
    c.add(['provenance'], 'invalid_string',
      'provenance must be "Native PAPER / finalized SOL-USD evidence <64 lowercase hex>"')
  }
  if (!isTimestamp(document.asOf)) {
    c.add(['asOf'], 'invalid_date', 'asOf must be an ISO-8601 timestamp carrying a timezone')
  }
  const token = document.token
  if (token !== undefined && token !== null) {
    if (!isObject(token)) {
      c.add(['token'], 'invalid_type', 'token must be an object')
    } else {
      c.unrecognized(['token'], Object.keys(token).filter(key => !TOKEN_FIELDS.includes(key)))
      if (token.verified !== true) {
        c.add(['token', 'verified'], 'invalid_literal', 'a published token must be verified')
      }
      if (typeof token.mint !== 'string' || !BASE58.test(token.mint)) {
        c.add(['token', 'mint'], 'invalid_string', 'token.mint must be a base58 mint')
      }
    }
  }
  const modes = document.modes
  if (!isObject(modes)) {
    c.add(['modes'], 'invalid_type', 'modes must be an object')
    return c.issues
  }
  const keys = Object.keys(modes)
  if (keys.length !== 1 || keys[0] !== 'PAPER') {
    c.add(['modes'], 'custom',
      `modes must contain exactly PAPER (REAL isolation); found ${JSON.stringify(keys)}`)
    return c.issues
  }
  checkMode(c, modes.PAPER)
  return c.issues
}

export const publicProjection = {
  safeParse(input: unknown): Result {
    const issues = validate(input)
    return issues.length ? {success: false, error: {issues}} : {success: true, data: input}
  },
}
