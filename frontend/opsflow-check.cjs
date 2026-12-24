process.chdir(require("node:path").join(__dirname,"public"));
const assert=require('node:assert/strict'),fs=require('fs'),vm=require("vm");
const code=["practice.js","insights.js","live.js"].map(p=>fs.readFileSync(p,"utf8")).join("\n");
const ids=new Map();
function dummy(){return {children:[],style:{},classList:{add(){},toggle(){},remove(){}},value:"",setAttribute(){},append(el){this.children.push(el)},replaceChildren(){this.children=[]},prepend(){},insertAdjacentHTML(){},reset(){}}}
const document={body:dummy(),documentElement:dummy(),getElementById(id){if(!ids.has(id))ids.set(id,dummy());return ids.get(id)},createElement:dummy,createElementNS:dummy};
vm.runInNewContext(code.replace("setupAccount();","")+ `
(async()=>{
  demo=true;practice=examples();el("period").value="365";await refresh();
  assert.equal(stock().length,100);assert.equal(state.team.length,15);assert.equal(state.moves.length,2400);
  el("period").value="30";assert(figures().spend>0n);assert.equal(figures().received.length,8);el("period").value="365";const f=figures();assert.equal(f.orders.length,60);assert.equal(f.received.length,54);
  assert(f.forecast.every(x=>x.rate>0));
  for(view of ["home","analytics","assistant","forecast","reports","team","settings",...Object.keys(labels)]){
    if(labels[view])kind=view;
    render();
  }
  const o=f.orders[0],x=stock().find(r=>r.id===o.stock_id),qty=x.quantity;
  for(const action of ["approve","order","ship","receive"])simulate("records/"+o.id+"/"+action);
  assert.equal(x.quantity,qty+o.quantity);
  state.moves=[];assert(figures().forecast.every(v=>v.rate===0));
  console.log("Demo checks passed");
})();`,{assert,document,localStorage:{},console});
