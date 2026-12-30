// Adversarial checks for the deployment-attestation route.
//
// The judge reads /desk and takes the build revision out of two fixed markers. These checks pin
// what the route publishes and, more importantly, what it refuses: an absent or malformed
// revision must never render a partial id, because a partial id in the marker position is the one
// input that could make an unattested deployment look attested.
const assert = require('node:assert/strict')
const handler = require('../api/desk')

// The judge's own markers, at both object-id lengths it must support.
const MARKERS = length => [
  new RegExp('Deployment revision<\\/dt><dd><code title="([a-f0-9]{' + length + '})"(?![a-f0-9])'),
  new RegExp('"deploymentRevision":"([a-f0-9]{' + length + '})"(?![a-f0-9])'),
]
const HEX40 = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4'
const HEX64 = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'

async function call(method, revision) {
  const previous = process.env.VERCEL_GIT_COMMIT_SHA
  if (revision === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA
  else process.env.VERCEL_GIT_COMMIT_SHA = revision
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; return this },
    status(code) { this.code = code; return this },
    end(body) { this.body = body; return this },
  }
  try {
    await handler({method, headers: {host: 'iv-sol.vercel.app'}}, response)
  } finally {
    if (previous === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA
    else process.env.VERCEL_GIT_COMMIT_SHA = previous
  }
  return response
}

async function run() {
  // A route that cannot name a full revision attests nothing.
  for (const bad of [undefined, '', 'abc', 'a'.repeat(39), 'a'.repeat(41), 'a'.repeat(63),
    'a'.repeat(65), 'A'.repeat(40), 'z'.repeat(40), HEX40 + ' ', HEX64.slice(0, 63)]) {
    const response = await call('GET', bad)
    assert.equal(response.code, 503, 'a malformed revision must refuse')
    assert.equal(response.headers['x-attestation-state'], 'UNAVAILABLE')
    assert.ok(!/[a-f0-9]{40}/.test(response.body), 'a refused page must not render any revision')
  }

  for (const [revision, length] of [[HEX40, 40], [HEX64, 64]]) {
    const response = await call('GET', revision)
    assert.equal(response.code, 200)
    assert.equal(response.headers['x-attestation-state'], 'ATTESTED')
    assert.equal(response.headers['cache-control'], 'no-store')
    assert.match(response.headers['content-type'], /^text\/html/)
    const found = MARKERS(length).map(marker => marker.exec(response.body))
    assert.ok(found.every(Boolean), 'both markers must be present at this object-id length')
    assert.equal(new Set(found.map(match => match[1])).size, 1, 'the markers must agree')
    assert.equal(found[0][1], revision)
    // The other length must not read this page: a 64-hex id must never be read as a 40-hex one,
    // which is the truncation the length-bound markers exist to prevent.
    const other = length === 40 ? 64 : 40
    assert.ok(MARKERS(other).every(marker => !marker.test(response.body)),
      'a marker of the wrong length must not match')
    // Exactly one distinct revision is published anywhere on the page.
    const ids = new Set(response.body.match(/[a-f0-9]{40,}/g) || [])
    assert.deepEqual([...ids], [revision])
  }

  const head = await call('HEAD', HEX64)
  assert.equal(head.code, 200)
  assert.equal(head.body, undefined, 'HEAD carries no body')

  const post = await call('POST', HEX64)
  assert.equal(post.code, 405)
  assert.equal(post.body, undefined)

  console.log('attestation: PASS')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
