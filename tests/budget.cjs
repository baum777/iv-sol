const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {gzipSync} = require('node:zlib')
const path = require('node:path')

const root = path.join(__dirname, '..')
const files = ['index.html', 'room.js', 'room.css']
const LIMIT = 25 * 1024

let total = 0
for (const file of files) {
  const bytes = gzipSync(readFileSync(path.join(root, file)), {level: 9}).length
  total += bytes
  console.log(file + ' ' + bytes + ' B gzip')
}
console.log('total ' + total + ' B gzip (limit ' + LIMIT + ' B)')
assert.ok(total <= LIMIT, 'transfer budget exceeded: ' + total + ' B > ' + LIMIT + ' B')
