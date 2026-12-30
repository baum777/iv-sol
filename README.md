# IV / SOL — Agent Performance Observatory
Read-only, Solana-native performance terminal (SOL-UI-001 revision). Displays only tokens actually traded by canonical FIRE/M01, WATER/M02, AIR/M03 and EARTH/M04, cumulative realized PnL curves, performance statistics, positions, evidence-backed execution feed, and REAL treasury/rewards. No arbitrary market scanner or invented data. PAPER and REAL use independent datasets. The chart range is anchored to the latest observation; no interpolated or seeded history. USD reference amounts must originate from the backend's qualified valuation.
 
## Connect the public backend
Create `observatory-config.json` in the website root containing `{"projectionUrl":"/observatory.json"}` or the HTTPS public projection endpoint (must permit browser CORS). No secrets or credentials. Publish a fresh projection at least every five minutes; client checks every 30 seconds. Only QUALIFIED projections are displayed, stale or missing data are not interpreted as zero. Public projection must contain only approved public facts and must be generated from authoritative execution/settlement evidence, not from unverified model output. Use this contract:
 
- Root: schema `iv-sol-observatory/v1`, asOf ISO UTC, revision, provenance, qualification `QUALIFIED`, modes object keyed PAPER/REAL, optional token {mint, verified}.
- Mode: executionMode (matching key), qualification QUALIFIED, agents [{id, realizedPnlUsd, unrealizedPnlUsd, trades, winRatePct, maxDrawdownPct}], history [{agentId, at, realizedPnlUsd}], tokens [{agentId, mint, symbol, trades, lastTradeAt, avgEntryUsd, realizedPnlUsd, unrealizedPnlUsd}], positions [{agentId, mint, symbol, side (LONG/SHORT/SPOT), exposureUsd, unrealizedPnlUsd}], trades [{agentId, mint, symbol, at, side (BUY/SELL/OPEN/CLOSE), valueUsd, evidenceId (PAPER) OR signature and finality finalized (REAL)}], REAL only rewards {treasuryUsd, fundedUsd, settledUsd}. Dates ISO UTC; numeric values numbers or null, counts nonnegative integers. Include all historically traded mints in tokens so linked position/trade records validate. Do not mark an unqualified mode qualified.
- Mode arrays represent the backend's authorized public projection; use empty arrays for verified empty collections and omit unavailable mode. Include all four agents to derive desk totals.
- Constitution v3.1 allocation is displayed as target, never as realized funding or APY. No trade or wallet signing operations are provided.
 
Deploy repository root on Vercel (Other framework). Agent/PnL data remains unavailable until the TATD-SOL backend supplies this contract.

## Offline browser checks
Run `python3 -B tests/observatory_browser.py` with Playwright and Chrome installed. Requests are intercepted in memory. Synthetic fixtures never reach the public projection.

## PAPER public readback
Set IV_SOL_PUBLIC_PROJECTION_URL on Vercel to the approved, already public UNITERA HTTPS object ending in /observatory.json. Credentials, query strings and redirects are refused. The same-origin endpoint returns 503 UNAVAILABLE until fresh PAPER evidence is available. It never writes to the source. Run node tests/projection.cjs and the browser checks before promotion.

## Deployment attestation
`/desk` renders the revision this deployment was built from, taken from `VERCEL_GIT_COMMIT_SHA` and from nothing else: `Deployment revision</dt><dd><code title="<revision>">` plus the same value as `{"deploymentRevision":"<revision>"}`. It is read by the backend's judge, which compares it with the revision it pinned the contract to. A deployment that cannot name a full object id answers 503 and attests nothing, which is the intended failure. Both 40-hex (SHA-1) and 64-hex (SHA-256) ids are published as-is; the closing quote bounds the marker, so a longer id can never be read as a shorter one.

## The published contract
`lib/public-v2.ts` exports `publicProjection.safeParse`, the contract the backend's judge runs against a produced projection before it is published. It is never served and never bundled, so it adds nothing to the shipped bytes or the gzip budget. It enforces what `api/observatory.js` enforces, and refuses wherever the endpoint would instead drop an undeclared key, a nested object in a scalar field, an unapproved public record or an unverified token — a payload that no longer says what the producer published is drift, so the refusal happens before publication. Freshness stays with the endpoint and the publisher: `asOf` must carry a timezone, but the 300 s window is a property of the moment of reading, not of the document. `node tests/contract.cjs` pins the relationship between the two implementations.

