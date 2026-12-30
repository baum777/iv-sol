// Deployment attestation: the revision this deployment was built from.
//
// The publisher's judge reads /desk and compares the revision rendered here with the revision it
// pinned the consumer contract to, so the contract it read is the contract this deployment serves.
// The value comes from VERCEL_GIT_COMMIT_SHA and from nowhere else. A fallback would publish a
// revision the deployment was not built from, which is the one thing this route must never do, so
// an absent or malformed value refuses instead of rendering an empty or partial revision and the
// gate reports the deployment as unattested.
//
// The markup is fixed by the judge's own marker: `Deployment revision</dt><dd><code title="…"`
// with nothing between `</dt>` and `<dd>`. The same value is also emitted as JSON, so either
// marker reads it. Nothing else about the deployment is published here.
const REVISION = /^[a-f0-9]{40}([a-f0-9]{24})?$/

module.exports = async function desk(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end()
  const revision = process.env.VERCEL_GIT_COMMIT_SHA || ''
  if (!REVISION.test(revision)) {
    res.setHeader('X-Attestation-State', 'UNAVAILABLE')
    return res.status(503).end(req.method === 'HEAD' ? undefined :
      '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<title>Deployment revision unavailable</title></head><body>' +
      '<h1>Deployment revision unavailable</h1>' +
      '<p>No full build revision is bound to this deployment, so it attests nothing.</p>' +
      '</body></html>')
  }
  const body = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<title>Deployment revision</title></head><body><h1>Deployment revision</h1>' +
    '<dl><dt>Deployment revision</dt><dd><code title="' + revision + '">' + revision +
    '</code></dd></dl>' +
    '<script type="application/json" id="deployment">{"deploymentRevision":"' + revision +
    '"}</script></body></html>'
  res.setHeader('X-Attestation-State', 'ATTESTED')
  return res.status(200).end(req.method === 'HEAD' ? undefined : body)
}
