"use strict";
const el=id=>document.getElementById(id);
const labels={inventory:"Inventory",supplier:"Suppliers",incident:"Incidents",order:"Purchase requests"};
let state,kind="inventory",signup=false,epoch=0;
let toast;
function message(s){
  const modal=el("modal").open;
  el(modal?"problem":"message").textContent=s;
  if(!modal){clearTimeout(toast);toast=setTimeout(()=>el("message").textContent="",6000)}
}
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
    if(res.status===401&&!demo&&state){clear();location.hash="login"}
    throw Error(typeof result.detail==="string"?result.detail:"Check your entries and try again.");
  }
  return result;
}
el("logout").onclick=run(async()=>{if(!demo)await api("logout",{});location.replace(location.pathname+(demo&&returnToDesk?"#dashboard":"#welcome"));location.reload()});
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
theme(localStorage.opsTheme!=="light");
el("theme").onclick=()=>{
  const dark=!document.documentElement.classList.contains("dark");
  theme(dark);localStorage.opsTheme=dark?"dark":"light";
};
let returnToDesk=false;
el("explore").onclick=()=>{
  if(!demo)returnToDesk=!!state;
  demo=true;history.replaceState(null,"","#demo");el("auth").reset();el("search").value="";
  practice=examples();view="home";message("");refresh();window.scrollTo(0,0);
};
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
    if(r.id){
      const old=rows.find(x=>x.id===r.id);
      if(r.kind==="inventory"&&old.quantity!==r.quantity)practice.moves.push({stock:r.id,delta:r.quantity-old.quantity,created:Date.now()/1000});
      Object.assign(old,r);
    }
    else rows.unshift({...r,id:String(rows.length+1),author:"Practice",status:r.kind==="order"?"pending":"open",version:1});
    log("Saved",r.name);return;
  }
  if(!path.startsWith("records/"))throw Error("Unavailable in practice mode");
  const [,id,action]=path.split("?")[0].split("/");
  const r=rows.find(x=>x.id===id);
  if(action==="receive"&&["approved","ordered","shipped"].includes(r.status)){
    rows.find(x=>x.id===r.stock_id).quantity+=r.quantity;
    practice.moves.push({stock:r.stock_id,delta:r.quantity,created:Date.now()/1000});
  }
  r.changed=Date.now()/1000;
  if(["approve","reject"].includes(action))r.reviewer="Simulated reviewer";
  r.status={order:"ordered",ship:"shipped",approve:"approved",reject:"rejected",receive:"received",resolve:"resolved"}[action];
  log(action,r.name);
}
function openList(k,term=""){
  view=k;kind=k;el("category").value="";el("search").value=term;render();window.scrollTo(0,0);
}
function dashboard(){
  const {rows,user,alerts}=state;
  const items=stock(),orders=rows.filter(r=>r.kind==="order");
  const pending=orders.filter(r=>r.status==="pending"),open=rows.filter(r=>r.kind==="incident"&&r.status==="open");
  const home=view==="home", analytics=view==="analytics";
  el("overview").hidden=!(home||analytics);
  const pages={home:"Overview",...labels,analytics:"Analytics",forecast:"Predictions",assistant:"AI assistant",reports:"Reports",team:"Team",settings:"Settings"};
  if(user.role==="operator")delete pages.team;
  el("records").hidden=!labels[view];
  el("extra").hidden=home||analytics||!!labels[view];
  el("pageTitle").textContent=pages[view];
  el("companyName").textContent=user.name;
  avatar(el("companyName"),user.details?.logo);
  avatar(el("identity"),user.photo);
  el("sampleNote").hidden=!demo;
  el("logout").textContent=demo?"Exit demo":"Sign out";
  el("period").hidden=!!labels[view]||view==="settings"||view==="team";
  el("team").hidden=demo||user.role!=="owner";
  el("guide").hidden=!home;
  el("guide").open=home&&!rows.length;
  for(const id of ["chart","alerts","pipeline","tabs"])el(id).replaceChildren();
  const icons={home:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",inventory:"M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10",supplier:"M2 6h12v11H2zM14 10h5l3 4v3h-8M5 17v3h3v-3M16 17v3h3v-3",incident:"M12 3L2 21h20zM12 9v5m0 2v2",order:"M5 3h14v18H5zM8 8h8M8 12h8M8 16h5",analytics:"M4 20V9m7 11V3m7 17V6",forecast:"M2 18l7-8 5 4 8-10M14 4h8v8",assistant:"M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2",reports:"M4 3h12l4 5v13H4zM8 12h8M8 16h8",team:"M3 20v-4q8-6 16 0v4M7 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0",settings:"M3 6h18M3 17h18M8 3v6m9 5v6"};
  for(const [k,label] of Object.entries(pages)){
    if(["home","analytics","settings"].includes(k))node(el("tabs"),"small",({home:"WORKSPACE",analytics:"INSIGHTS",settings:"ACCOUNT"})[k]);
    const b=button(el("tabs"),label,()=>{
      if(innerWidth<=880)document.body.classList.remove("collapsed");
      if(labels[k])openList(k);else{view=k;render();window.scrollTo(0,0)}
    });
    b.setAttribute("aria-pressed",String(view===k));
    b.insertAdjacentHTML("afterbegin",'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>');
  }
  button(el("tabs"),demo?"Reset demo":"Explore demo",()=>el("explore").click());
  button(el("tabs"),"Opening page ↗",()=>location.hash="welcome");
  const facts=figures();
  if(home||analytics){
    const samples=facts.moves;
    const stats=el("metrics").children;
    if(samples.length){
      const trend=Array(10).fill(0);
      for(const m of samples)trend[Math.min(9,Math.max(0,Math.floor(10*(m.created-facts.from)/(facts.days*day))))]+=Math.abs(m.delta);
      const path=trend.map((x,i)=>(i?"L":"M")+i*10+" "+(30-26*x/Math.max(1,...trend))).join(" ");
      stats[0].insertAdjacentHTML("beforeend",'<svg viewBox="0 0 92 34" aria-label="Movement volume"><path d="'+path+'" fill="none" stroke="#b359ff" stroke-width="3"/></svg>');
    }
  }
  if(home||analytics)drawAnalytics(facts);
  if(!el("extra").hidden)auxiliary(facts);
  el("bell").textContent="Alerts · "+(open.length+pending.length+alerts.length);
  const sorted=items.filter(i=>i.minimum).sort((a,b)=>a.quantity/a.minimum-b.quantity/b.minimum);
  for(const i of sorted.slice(0,analytics?undefined:5)){
    const b=button(el("chart"),i.name+" · "+i.quantity+" / "+i.minimum,()=>openList("inventory",i.name));
    const bar=node(b,"progress");bar.max=i.minimum;bar.value=i.quantity;
    if(i.quantity<i.minimum)bar.style.accentColor="#df9029";
  }
  if(!sorted.length)button(el("chart"),"Set minimum stock in Inventory →",()=>openList("inventory"));
  const active=orders.filter(r=>["pending","approved","ordered","shipped"].includes(r.status));
  const total=active.reduce((n,r)=>n+BigInt(r.unit_lkr||0)*BigInt(r.quantity),0n);
  const missing=active.filter(r=>r.unit_lkr==null).length;
  el("cost").hidden=user.role==="operator";
  el("cost").textContent=money(total)+" estimated · open pipeline"+(missing?" · "+missing+" unpriced":"");
  for(const status of ["pending","approved","ordered","shipped","received","rejected"]){
    const n=orders.filter(r=>r.status===status).length;
    const b=button(el("pipeline"),status+" · "+n,()=>openList("order",status));
    const bar=node(b,"progress");bar.max=orders.length||1;bar.value=n;
  }
  const panel=el("alerts");
  if(open.length)button(panel,open.length+" open incidents →",()=>openList("incident","open"));
  if(pending.length)button(panel,pending.length+" requests awaiting review →",()=>openList("order","pending"));
  if(active.length>pending.length)button(panel,"Check approved deliveries →",()=>openList("order"));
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
  document.body.classList.add("loading");
  let next;
  try{next=await api("workspace")}finally{document.body.classList.remove("loading")}
  if(id!==epoch)return;
  state=next;
  document.body.classList.add("inside");
  el("hits").hidden=true;el("global").value="";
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
  if(!labels[view]){for(const e of events)node(el("feed"),"li",new Date(e.created*1000).toLocaleString()+" · "+e.actor+" · "+e.action+" · "+e.item);return;}
  const filter=el("category"),value=filter.value;
  filter.replaceChildren();filter.hidden=kind!=="inventory";
  node(filter,"option","All categories").value="";
  for(const k of new Set(stock().map(r=>r.details?.category||"Other")))node(filter,"option",k);
  filter.value=value;
  if(filter.selectedIndex<0)filter.selectedIndex=0;
  el("heading").textContent=({inventory:"Track available units",order:"Review and receive purchases",supplier:"Manage supplier contacts",incident:"Track disruptions"})[kind];
  el("add").textContent=kind==="order"?"+ New request":"+ Add "+kind;
  el("upload").hidden=demo||kind!=="inventory";
  el("hint").textContent=demo?"Practice only · You can simulate a second reviewer.":kind==="inventory"?"CSV columns · name,quantity,minimum,note · 250 new items maximum":
    kind==="order"?"A different manager or owner must approve each request. Approval records a decision only. No purchase is sent.":"";
  for(const e of events)node(el("feed"),"li",new Date(e.created*1000).toLocaleString()+" · "+e.actor+" · "+e.action+" · "+e.item);
  const term=el("search").value.toLowerCase();
  const linkedNames=new Map(stock().map(i=>[i.id,i.name]));
  for(const r of rows.filter(r=>r.kind===kind && (kind!=="inventory"||!filter.value||(r.details?.category||"Other")===filter.value) && [r.name,r.note,r.details?.sku,r.status,linkedNames.get(r.stock_id)||"",rows.find(z=>z.id===r.details?.supplier)?.name].join(" ").toLowerCase().includes(term))){
    const card=node(el("rows"),"article","",""+(kind==="inventory"&&r.quantity<r.minimum?"warn":""));
    const top=node(card,"div","","line");
    avatar(top,r.details?.photo);
    node(top,"b",r.name);
    if(kind==="inventory")node(top,"small",[r.details?.sku,r.details?.category,r.details?.price!=null?money(Number(r.details.price)):""].filter(Boolean).join(" · "));
    if(kind==="supplier"){
      const orders=rows.filter(o=>o.kind==="order"&&o.details?.supplier===r.id);
      const delivered=orders.filter(o=>o.status==="received"&&o.details?.due);
      node(card,"small",orders.length+" linked orders"+(delivered.length?" · "+delivered.filter(o=>o.changed<=o.details.due).length+"/"+delivered.length+" on time":""));
      if(orders.length)button(card,"Purchase history",()=>openList("order",r.name));
    }
    if(kind==="inventory")node(top,"span",r.quantity+" on hand / "+r.minimum+" minimum");
    else node(top,"span",kind==="order"?r.quantity+" units · "+r.status:r.status,"tag");
    if(kind==="order"){
      node(top,"small",[rows.find(x=>x.id===r.details?.supplier)?.name,r.details?.due?"Due "+new Date(r.details.due*1000).toLocaleDateString():""].filter(Boolean).join(" · "));
      const linked=stock().find(x=>x.id===r.stock_id);
      node(card,"p",(linked?.name||"Unlinked request")+(r.unit_lkr!=null?" · "+money(BigInt(r.quantity)*BigInt(r.unit_lkr))+" estimated":" · Unpriced"));
    }
    node(card,"p",r.note);
    const actions=node(card,"div","","line");
    node(actions,"b","By "+r.author+(r.reviewer?" · Reviewed by "+r.reviewer:""));
    function action(key){
      button(actions,({order:"Mark ordered",ship:"Mark shipped"})[key]||key,async()=>{
        if(!confirm(key+" — "+r.name+"?"))return;
        await api("records/"+r.id+"/"+key+"?version="+r.version,{});
        await refresh();
      });
    }
    if(kind!=="order"){
      if(r.status==="open")button(actions,"Edit",()=>edit(r));
      if(kind==="incident"&&r.status==="open")action("resolve");
      if(!demo&&user.role==="owner")action("delete");
    }else if(r.status==="pending"&&(demo||r.author!==user.username)&&user.role!=="operator"){
      action("approve");action("reject");
    }else if(["approved","ordered","shipped"].includes(r.status)&&r.stock_id){
      if(user.role!=="operator"&&r.status!=="shipped")action(r.status==="approved"?"order":"ship");
      button(actions,"Receive",async()=>{
        if(!confirm("Confirm delivery and add "+r.quantity+" units to stock?"))return;
        await api("records/"+r.id+"/receive?version="+r.version,{});
        await refresh();message("Delivery recorded. Stock updated.");
      });
    }
    if(!demo&&kind==="order"&&r.status==="approved"&&user.role==="owner"){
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
      const suppliers=node(node(fields,"label","Supplier (optional)"),"select");suppliers.name="supplier";
      node(suppliers,"option","Choose supplier").value="";
      for(const x of state.rows.filter(x=>x.kind==="supplier"))node(suppliers,"option",x.name).value=x.id;
      field("due","Expected delivery","date").required=false;
      const price=field("unit_lkr","Estimated unit price (LKR)","number");
      price.min=0;price.max=1000000000;
    }
    if(["inventory","order"].includes(kind))field("quantity","Quantity","number");
    if(kind==="order")el("editor").elements.quantity.value=qty;
    if(kind==="inventory")field("minimum","Minimum stock","number");
    if(kind==="inventory"){
      for(const k of ["sku","category",...(state.user.role==="operator"?[]:["price"])]){
        const x=field(k,({sku:"SKU / barcode",category:"Category",price:"Unit value in LKR"})[k],k==="price"?"number":"text");
        x.required=false;x.value=r?.details?.[k]??"";
      }
    }
    if(["inventory","supplier"].includes(kind)){
      const x=field("photo",kind==="supplier"?"Supplier logo":"Product photo","file");x.accept="image/*";x.required=false;
    }
    field("note",kind==="supplier"?"Contact and delivery details":"Notes");
  }
  el("editor").onsubmit=run(async()=>{
    const data=Object.fromEntries(new FormData(el("editor")));
    if(!team){
      data.details={...r?.details};
      for(const key of ["sku","category","price","supplier","due","photo"]){
        if(!(key in data))continue;
        const value=data[key];delete data[key];
        if(key==="photo"){if(value?.size)data.details.photo=await thumbnail(value)}
        else if(key==="price")data.details.price=value===""?null:Number(value);
        else if(key==="due")data.details.due=value?Math.floor(Date.parse(value+"T23:59:59Z")/1000):0;
        else data.details[key]=value;
      }
    }
    await api(team?"members":"records",team?data:[{kind,...data,id:r?.id,version:r?.version}]);
    el("modal").close();fields.replaceChildren();
    el("search").value="";await refresh();if(team)message("Teammate added.");
  });
  el("modal").showModal();
}
el("export").onclick=()=>{
  const keys=["name","quantity","minimum","note","status","author","reviewer"];
  if(state.user.role!=="operator"&&kind==="order")keys.push("unit_lkr","stock_id");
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
function avatar(parent,src){
  if(!src)return;
  const img=document.createElement("img");img.className="avatar";img.alt="";img.loading="lazy";img.src=src;parent.prepend(img);
}
el("category").onchange=render;
el("period").onchange=render;
el("menu").onclick=()=>document.body.classList.toggle("collapsed");
el("quick").onclick=()=>{if(!labels[view])openList("inventory");edit()};
el("bell").onclick=()=>{view="home";render();el("alerts").scrollIntoView({block:"center"})};
el("layout").onclick=()=>{
  const compact=el("rows").classList.toggle("compact");
  el("rows").classList.toggle("tiles",!compact);el("layout").textContent=compact?"Grid view":"Table view";
};
el("rows").classList.add("tiles");
el("global").oninput=e=>{
  const term=e.target.value.toLowerCase().trim(),hits=el("hits");
  hits.replaceChildren();hits.hidden=!term;
  if(!term)return;
  for(const r of state.rows.filter(r=>[r.name,r.note,r.details?.sku].join(" ").toLowerCase().includes(term)).slice(0,8)){
    button(hits,labels[r.kind]+" · "+r.name,()=>{openList(r.kind,r.name);hits.hidden=true;el("global").value=""});
  }
  if(!hits.children.length)node(hits,"p","No matches");
};
setupAccount();
