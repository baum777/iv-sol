const {test}=require('node:test')
const assert=require('node:assert/strict')
const poll=require('../api/loyalty.js')
const {readFileSync}=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const mint='2'.repeat(44)
const now=Math.floor(Date.now()/1000),epoch=now-now%21600
const data={mint,epoch,now,ends:epoch+21600,counts:{SOL:0,HYPE:0,ZEC:0,BTC:1,USDC:0}}
test('proxy pins mint, origin, shape, clock and method',async t=>{
  process.env.IV_LOYALTY_ORIGIN='https://example.test'
  process.env.IV_LOYALTY_MINT=mint
  const res={setHeader(){},status(s){this.s=s;return this},end(){},json(x){this.data=x}}
  const mock=t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(url.href,'https://example.test/v1/loyalty')
    assert.equal(options.redirect,'error')
    return {ok:true,json:async()=>({...data,secret:'never forward'})}
  })
  await poll({method:'GET'},res)
  assert.deepEqual(res.data,data)
  await poll({method:'PUT'},res)
  assert.equal(res.s,405)
  await poll({method:'POST',headers:{'content-type':'application/json'},body:{x:'z'.repeat(1025)}},res)
  assert.equal(res.s,400)
  assert.equal(mock.mock.callCount(),1)
  process.env.IV_LOYALTY_MINT='3'.repeat(44)
  await poll({method:'GET'},res)
  assert.equal(res.s,503)
})
test('ballot uses the backend domain and cannot sign a transfer',async()=>{
  const nodes={}
  function node(){return {children:[],append(x){this.children.push(x)},reset(){},querySelector(){return {style:{},value:'BTC'}}}}
  const document={createElement:node,querySelector:s=>nodes[s]??=node()}
  document.querySelector('input:checked').value='BTC'
  let signed,posted
  const window={solana:{connect:async()=>({publicKey:'test'}),
    signMessage:async bytes=>{signed=new TextDecoder().decode(bytes);return {signature:new Uint8Array(64)}}}}
  const fetch=async(url,o)=>{
    assert.equal(url,'/api/loyalty')
    if(o.method==='POST')posted=JSON.parse(o.body)
    return {ok:true,json:async()=>data}
  }
  vm.runInNewContext(readFileSync(path.join(__dirname,'../vote.js'),'utf8'),
    {document,window,fetch,performance,TextEncoder,btoa,setInterval(){}})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(nodes.fieldset.children.length,5)
  await nodes.form.onsubmit({preventDefault(){}})
  assert.equal(signed,'IV SOL loyalty vote v1 | mainnet-beta | '+mint+' | '+epoch+' | test | BTC')
  assert.equal(posted.currency,'BTC')
  assert.equal(nodes.button.disabled,true)
})
