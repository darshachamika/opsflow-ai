"use strict";
const el=id=>document.getElementById(id);
const labels={inventory:"Inventory",supplier:"Suppliers",incident:"Incidents",order:"Purchase requests"};
let state,kind="inventory",signup=false,epoch=0;
const message=s=>el(el("modal").open?"problem":"message").textContent=s;
const run=fn=>async e=>{
  e?.preventDefault();
  message("");
  try{await fn(e)}catch(err){message(err.message)}
};
function node(parent,tag,value="",cls=""){
  const n=document.createElement(tag);
  n.textContent=value;
  n.className=cls;
  parent.append(n);
  return n;
}
function button(parent,text,fn){
  const n=node(parent,"button",text);
  n.onclick=run(fn);
  return n;
}
function clear(){
  epoch++;
  state=null;
  el("modal").close();
  el("desk").hidden=true;
  el("access").hidden=false;
  for(const id of ["rows","feed","metrics","identity","alerts","advice","fields"]) el(id).replaceChildren();
  el("search").value="";
}
async function api(path,data){
  if(demo)return simulate(path,data);
  const res=await fetch("/api/live/"+path,{method:data?"POST":"GET",cache:"no-store",
    headers:{"Content-Type":"application/json","X-Opsflow":"workspace"},body:JSON.stringify(data)});
  const result=await res.json();
  if(!res.ok){
    if(res.status===401&&!demo) clear();
    throw Error(typeof result.detail==="string"?result.detail:"Check your entries and try again.");
  }
  return result;
}
el("toggle").onclick=()=>{
  signup=!signup;
  el("company").hidden=!signup;
  el("auth").elements.company.required=signup;
  el("enter").textContent=signup?"Create workspace":"Sign in";
  el("toggle").textContent=signup?"Back to sign in":"Create company";
  el("auth").elements.password.autocomplete=signup?"new-password":"current-password";
};
el("auth").onsubmit=run(async()=>{
  await api(signup?"register":"login",Object.fromEntries(new FormData(el("auth"))));
  el("auth").reset();
  await refresh();
});
el("logout").onclick=run(async()=>{if(!demo)await api("logout",{});clear();location.reload()});
el("refresh").onclick=run(refresh);
el("brief").onclick=run(async()=>{
  const current=state;
  const reply=await api("brief",{});
  if(current===state) el("advice").textContent=reply.text;
});
let demo=false, view="home", practice;
const money=n=>"LKR "+n.toLocaleString("en-US");
const stock=()=>state.rows.filter(r=>r.kind==="inventory");
function theme(dark){
  document.documentElement.classList.toggle("dark",dark);
  el("theme").textContent=dark?"Light mode":"Dark mode";
}
theme(localStorage.opsTheme==="dark");
el("theme").onclick=()=>{
  const dark=!document.documentElement.classList.contains("dark");
  theme(dark);localStorage.opsTheme=dark?"dark":"light";
};
function access(create){
  if(signup!==create)el("toggle").click();
  el("auth").scrollIntoView({block:"center"});
  el("auth").elements[create?"company":"username"].focus();
}
el("start").onclick=()=>access(true);
el("signin").onclick=()=>access(false);
function examples(){
  const rows=[];
  const add=(kind,name,quantity=0,minimum=0,status="open",extra={})=>{
    rows.push({kind,name,quantity,minimum,status,id:String(rows.length+1),author:"Stores",note:"Practice data",version:1,...extra});
  };
  for(const row of [["Office laptops",3,8],["A4 paper reams",16,40],["Barcode scanners",4,6],["Packing tape",45,30],["USB-C docks",12,10],["Thermal labels",62,50],["Safety gloves",110,75],["Toner cartridges",6,10],["Ethernet cables",30,18],["Storage bins",23,15]])add("inventory",...row);
  for(const n of ["Dialog Axiata PLC","ACL Cables PLC","Hayleys PLC","John Keells Holdings PLC","Hemas Holdings PLC","Access Engineering PLC","CIC Holdings PLC","Sunshine Holdings PLC"])add("supplier",n,0,0,"open",{note:"Sri Lanka · Example only. No supplier relationship implied."});
  add("order","PR-101 · A4 paper",24,0,"pending",{stock_id:"2",unit_lkr:1650});
  add("order","PR-102 · Scanners",2,0,"approved",{stock_id:"3",unit_lkr:24500,reviewer:"Manager"});
  add("order","PR-103 · Storage bins",8,0,"received",{stock_id:"10",unit_lkr:1100,reviewer:"Manager"});
  add("order","PR-104 · Safety gloves",12,0,"rejected",{stock_id:"7",unit_lkr:450,reviewer:"Manager"});
  add("incident","Printer jam in dispatch");
  add("incident","Damaged carton at receiving");
  add("incident","Label roll replaced",0,0,"resolved");
  return {user:{name:"Colombo · Demo",username:"Practice",role:"manager"},rows,events:rows.slice(-5).reverse().map((r,i)=>({created:Date.now()/1000-900*i,actor:r.author,action:r.status,item:r.name}))};
}
el("explore").onclick=()=>{demo=true;el("auth").reset();el("search").value="";practice=examples();view="home";message("");refresh()};
function simulate(path,data){
  const {rows,events}=practice;
  if(path==="workspace"){
    practice.alerts=rows.filter(r=>r.kind==="inventory"&&r.quantity<r.minimum).map(r=>({name:r.name,shortage:r.minimum-r.quantity}));
    return practice;
  }
  if(path==="brief")return {text:"Practice summary · "+el("priority").textContent+" Review pending requests before reordering."};
  function log(action,item){events.unshift({action,item,actor:"Practice",created:Date.now()/1000})}
  if(path==="records"){
    const r=data[0];
    if(rows.some(x=>x.id!==r.id&&x.kind===r.kind&&x.name===r.name))throw Error("Choose another name.");
    Object.assign(r,{quantity:Number(r.quantity||0),minimum:Number(r.minimum||0)});
    if(r.id)Object.assign(rows.find(x=>x.id===r.id),r);
    else rows.unshift({...r,id:String(rows.length+1),author:"Practice",status:r.kind==="order"?"pending":"open",version:1});
    log("Saved",r.name);return;
  }
  if(!path.startsWith("records/"))throw Error("Unavailable in practice mode");
  const [,id,action]=path.split("?")[0].split("/");
  const r=rows.find(x=>x.id===id);
  if(action==="receive"&&r.status==="approved")rows.find(x=>x.id===r.stock_id).quantity+=r.quantity;
  if(["approve","reject"].includes(action))r.reviewer="Simulated reviewer";
  r.status={approve:"approved",reject:"rejected",receive:"received",resolve:"resolved"}[action];
  log(action,r.name);
}
function openList(k,term=""){
  view=k;kind=k;el("search").value=term;render();window.scrollTo(0,0);
}
function dashboard(){
  const {rows,user,alerts}=state;
  const items=stock(),orders=rows.filter(r=>r.kind==="order");
  const pending=orders.filter(r=>r.status==="pending"),open=rows.filter(r=>r.kind==="incident"&&r.status==="open");
  const home=view==="home", analytics=view==="analytics";
  el("overview").hidden=!(home||analytics);
  el("records").hidden=home||analytics;
  el("pageTitle").textContent=home?"Operations overview":analytics?"Analytics":labels[kind];
  el("sampleNote").hidden=!demo;
  el("logout").textContent=demo?"Exit demo":"Sign out";
  el("team").hidden=demo||user.role!=="owner";
  el("guide").open=home&&!rows.length;
  for(const id of ["chart","alerts","pipeline","tabs"])el(id).replaceChildren();
  for(const [k,label] of Object.entries({home:"Overview",...labels,analytics:"Analytics"})){
    button(el("tabs"),label,()=>{if(labels[k])openList(k);else{view=k;render();window.scrollTo(0,0)}}).setAttribute("aria-pressed",String(view===k));
  }
  button(el("tabs"),demo?"Reset demo":"Explore demo",()=>el("explore").click());
  const sorted=items.filter(i=>i.minimum).sort((a,b)=>a.quantity/a.minimum-b.quantity/b.minimum);
  for(const i of sorted.slice(0,analytics?undefined:5)){
    const b=button(el("chart"),i.name+" · "+i.quantity+" / "+i.minimum,()=>openList("inventory",i.name));
    const bar=node(b,"progress");bar.max=i.minimum;bar.value=i.quantity;
    if(i.quantity<i.minimum)bar.style.accentColor="#df9029";
  }
  if(!sorted.length)button(el("chart"),"Set minimum stock in Inventory →",()=>openList("inventory"));
  const active=orders.filter(r=>["pending","approved"].includes(r.status));
  const total=active.reduce((n,r)=>n+BigInt(r.unit_lkr||0)*BigInt(r.quantity),0n);
  const missing=active.filter(r=>r.unit_lkr==null).length;
  el("cost").textContent=money(total)+" estimated · pending and approved"+(missing?" · "+missing+" unpriced":"");
  for(const status of ["pending","approved","received","rejected"]){
    const n=orders.filter(r=>r.status===status).length;
    const b=button(el("pipeline"),status+" · "+n,()=>openList("order",status));
    const bar=node(b,"progress");bar.max=orders.length||1;bar.value=n;
  }
  const panel=el("alerts");
  if(open.length)button(panel,open.length+" open incidents →",()=>openList("incident","open"));
  if(pending.length)button(panel,pending.length+" requests awaiting review →",()=>openList("order","pending"));
  if(active.length>pending.length)button(panel,"Check approved deliveries →",()=>openList("order","approved"));
  let needed=0;
  for(const a of alerts){
    const i=items.find(x=>x.name===a.name);
    const outstanding=active.filter(o=>o.stock_id===i.id).reduce((sum,o)=>sum+o.quantity,0);
    const qty=Math.max(0,a.shortage-outstanding);
    if(qty)needed++;
    button(panel,i.name+" · short "+a.shortage+(qty?" · Request "+qty+" →":" · Already requested →"),()=>{
      if(!qty)return openList("order",i.name);
      openList("order");edit(null,false,i,qty);
    });
  }
  if(!panel.children.length)node(panel,"p","No outstanding alerts.");
  el("priority").textContent=needed?needed+" stock lines still need replenishment. Use Notifications to request only the uncovered quantities.":open.length?"Check open incidents and record each resolution.":pending.length?"Review outstanding requests with a second manager.":items.length?"No uncovered shortages. Check incoming deliveries.":"Add inventory with minimum levels to start tracking shortages.";
}

async function refresh(){
  const id=++epoch;
  const next=await api("workspace");
  if(id!==epoch)return;
  state=next;
  el("access").hidden=true;
  el("desk").hidden=false;
  el("advice").textContent="";
  render();
}
function render(){
  if(!state)return;
  const {user,rows,alerts,events}=state;
  el("identity").textContent=[user.name,user.username,user.role].join(" · ");
  el("team").hidden=user.role!=="owner";
  el("alerts").replaceChildren();
  for(const id of ["metrics","tabs","rows","feed"])el(id).replaceChildren();
  for(const [k,label] of Object.entries(labels)){
    const metric=button(el("metrics"),label,()=>openList(k));
    metric.className="metric";
    node(metric,"b",rows.filter(r=>r.kind===k).length);
    node(metric,"small",({inventory:alerts.length+" low stock",supplier:"Contact directory",incident:rows.filter(x=>x.kind==="incident"&&x.status==="open").length+" unresolved",order:rows.filter(x=>x.status==="pending").length+" pending"})[k]);
  }
  dashboard();
  el("heading").textContent=({inventory:"Track available units",order:"Review and receive purchases",supplier:"Manage supplier contacts",incident:"Track disruptions"})[kind];
  el("add").textContent=kind==="order"?"+ New request":"+ Add "+kind;
  el("upload").hidden=demo||kind!=="inventory";
  el("hint").textContent=demo?"Practice only · You can simulate a second reviewer.":kind==="inventory"?"CSV columns · name,quantity,minimum,note · 250 new items maximum":
    kind==="order"?"A different manager or owner must approve each request. Approval records a decision only. No purchase is sent.":"";
  for(const e of events)node(el("feed"),"li",new Date(e.created*1000).toLocaleString()+" · "+e.actor+" · "+e.action+" · "+e.item);
  const term=el("search").value.toLowerCase();
  const linkedNames=new Map(stock().map(i=>[i.id,i.name]));
  for(const r of rows.filter(r=>r.kind===kind && [r.name,r.note,r.status,linkedNames.get(r.stock_id)||""].join(" ").toLowerCase().includes(term))){
    const card=node(el("rows"),"article","",""+(kind==="inventory"&&r.quantity<r.minimum?"warn":""));
    const top=node(card,"div","","line");
    node(top,"b",r.name);
    if(kind==="inventory")node(top,"span",r.quantity+" on hand / "+r.minimum+" minimum");
    else node(top,"span",kind==="order"?r.quantity+" units · "+r.status:r.status,"tag");
    if(kind==="order"){
      const linked=stock().find(x=>x.id===r.stock_id);
      node(card,"p",(linked?.name||"Unlinked request")+(r.unit_lkr!=null?" · "+money(BigInt(r.quantity)*BigInt(r.unit_lkr))+" estimated":" · Unpriced"));
    }
    node(card,"p",r.note);
    const actions=node(card,"div","","line");
    node(actions,"b","By "+r.author+(r.reviewer?" · Reviewed by "+r.reviewer:""));
    function action(key){
      button(actions,key,async()=>{
        if(!confirm(key+" — "+r.name+"?"))return;
        await api("records/"+r.id+"/"+key+"?version="+r.version,{});
        await refresh();
      });
    }
    if(kind!=="order"){
      if(r.status==="open")button(actions,"Edit",()=>edit(r));
      if(kind==="incident"&&r.status==="open")action("resolve");
      if(user.role==="owner")action("delete");
    }else if(r.status==="pending"&&(demo||r.author!==user.username)&&user.role!=="operator"){
      action("approve");action("reject");
    }else if(r.status==="approved"&&r.stock_id){
      button(actions,"Receive",async()=>{
        if(!confirm("Confirm delivery and add "+r.quantity+" units to stock?"))return;
        await api("records/"+r.id+"/receive?version="+r.version,{});
        await refresh();message("Delivery recorded. Stock updated.");
      });
    }
    if(kind==="order"&&r.status==="approved"&&user.role==="owner"){
      button(actions,"Notify n8n",async()=>{
        if(confirm("Send this approved order ID to the configured notification workflow?")){
          await api("notify/"+r.id,{});
          await refresh();message("Notification accepted");
        }
      });
    }
  }
  if(!el("rows").children.length)node(el("rows"),"article",term?"No matches":"No records yet. Add your first "+kind+".");
}
el("search").oninput=render;
el("team").onclick=()=>edit(null,true);
el("add").onclick=()=>edit();
el("cancel").onclick=()=>el("modal").close();
function edit(r,team=false,item=null,qty=1){
  const fields=el("fields");
  fields.replaceChildren();
  el("problem").textContent="";
  el("title").textContent=team?"Add teammate":(r?"Edit ":"Add ")+kind;
  function field(key,label,type="text"){
    const input=node(node(fields,"label",label),"input");
    input.type=type;input.name=key;input.required=key!=="note";
    input.value=r?.[key]??"";
    if(type==="number")input.min=kind==="order"?1:0;
    return input;
  }
  if(team){
    field("username","Username");
    field("password","Password · 15–256 characters","password").minLength=15;
    const role=node(node(fields,"label","Role"),"select");role.name="role";
    for(const name of ["operator","manager"])node(role,"option",name);
  }else{
    const name=field("name",kind==="order"?"Request reference":"Name or identifier");
    name.maxLength=120;
    if(kind==="order"){
      const list=node(node(fields,"label","Inventory to replenish"),"select");
      list.name="stock_id";list.required=true;
      node(list,"option","Select inventory").value="";
      for(const i of stock())node(list,"option",i.name).value=i.id;
      if(item)list.value=item.id;
      if(!stock().length)node(fields,"p","Add inventory before creating a request.");
      name.value="PR-"+Date.now();
      const price=field("unit_lkr","Estimated unit price (LKR)","number");
      price.min=0;price.max=1000000000;
    }
    if(["inventory","order"].includes(kind))field("quantity","Quantity","number");
    if(kind==="order")el("editor").elements.quantity.value=qty;
    if(kind==="inventory")field("minimum","Minimum stock","number");
    field("note",kind==="supplier"?"Contact and delivery details":"Notes");
  }
  el("editor").onsubmit=run(async()=>{
    const data=Object.fromEntries(new FormData(el("editor")));
    await api(team?"members":"records",team?data:[{kind,...data,id:r?.id,version:r?.version}]);
    el("modal").close();fields.replaceChildren();
    el("search").value="";await refresh();if(team)message("Teammate added.");
  });
  el("modal").showModal();
}
el("export").onclick=()=>{
  const keys=["name","quantity","minimum","note","status","author","reviewer"];
  if(kind==="order")keys.push("unit_lkr","stock_id");
  if(kind==="inventory")keys.length=4;
  const quote=s=>'"'+String(s??"").replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"';
  const csv=[keys.join(","),...state.rows.filter(r=>r.kind===kind).map(r=>keys.map(k=>quote(r[k])).join(","))].join("\r\n");
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));
  a.download=kind+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
el("file").onchange=run(async e=>{
  const file=e.target.files[0];e.target.value="";
  if(!file)return;
  if(file.size>500000)throw Error("Use a CSV under 500 KB");
  const result=await api("import",{csv:await file.text()});
  await refresh();message(result.count+" items imported.");
});
refresh().catch(err=>{if(err.message!=="Sign in to your workspace")message(err.message)});
