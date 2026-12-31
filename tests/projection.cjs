const assert = require('node:assert/strict')
const handler = require('../api/observatory')
async function check(method, expected, stage) {
  const headers = {}
  const response = {setHeader(name,value){headers[name]=value},status(code){assert.equal(code,expected);return this},end(body){
    if (expected===200) assert.equal(JSON.parse(body).modes.PAPER.executionMode,'PAPER')
    else if (method==='GET') assert.deepEqual(JSON.parse(body).modes,{})
  }}
  await handler({method,headers:{host:'iv-sol.vercel.app'}},response)
  if (stage) assert.equal(headers['X-Projection-Stage'], stage)
}
async function run(){
  delete process.env.IV_SOL_PUBLIC_PROJECTION_URL
  await check('GET',503)
  await check('POST',405)
  process.env.IV_SOL_PUBLIC_PROJECTION_URL='https://source.invalid/observatory.json'
  global.fetch=async()=>new Response('{"modes":{"REAL":{}}}')
  await check('GET',503)
  await check('HEAD',503)
  const doc={schema:'iv-sol-observatory/v1',qualification:'QUALIFIED',asOf:new Date().toISOString(),
    revision:'0'.repeat(64),provenance:'Native PAPER / finalized SOL-USD evidence '+'0'.repeat(64),
    modes:{PAPER:{executionMode:'PAPER',qualification:'QUALIFIED',agents:['M01','M02','M03','M04'].map(id=>({id})),
    history:[],tokens:[],positions:[],trades:[]}}}
  global.fetch=async()=>new Response(JSON.stringify(doc))
  await check('GET',200)
  for (const [date, stage] of [[new Date(0).toISOString(),'expired'],[new Date(Date.now()+60000).toISOString(),'timestamp'],['invalid','timestamp']]) {
    doc.asOf=date
    await check('GET',503,stage)
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
