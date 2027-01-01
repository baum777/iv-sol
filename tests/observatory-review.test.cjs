const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const read = file => fs.readFileSync(require('node:path').join(__dirname,'..',file),'utf8')
const html = read('index.html')
const room = read('room.js')
test('SOL proposal and flow agree; REAL never inherits the proposal',()=>{
 const legend = html.split('id="rewards"')[1].split('class="rlegend">')[1].split('</div>')[0]
 const items = [...legend.matchAll(/<b>(\d+%)<\/b> ([^<]+)/g)].map(([,share,name])=>({
   textContent:share+' '+name,querySelector:()=>({textContent:share})
 }))
 const make = (tag,cls,textContent)=>({
   tag,textContent,children:[],style:{},setAttribute(){},querySelectorAll(){return []},
   append(...els){this.children.push(...els)},replaceChildren(...els){this.children=els}
 })
 const nodes={flows:make(),history:make()}
 const document={querySelectorAll:s=>s==='#rewards .rlegend span'?items:[],createElementNS:(_,tag)=>make(tag)}
 const source=room.slice(room.indexOf('let routeIndex='),room.indexOf('\nselect(-1)',room.indexOf('let routeIndex=')))
 vm.runInNewContext(source+'\ntreasury()', {make,document,$:id=>nodes[id],projection:null})
 const [controls,,svg]=nodes.flows.children
 assert.deepEqual(svg.children.filter(n=>n.tag==='text').map(n=>n.textContent),
  ['Eligible profit','Agents 30%','Treasury 5%','Liquidity 30%','Burn 10%','Holder share 25%'])
 controls.children[1].onclick()
 assert.equal(nodes.flows.children[2].children[0].textContent,'No verified transfers available')
})
