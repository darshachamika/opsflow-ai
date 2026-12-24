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
  const res=await fetch("/api/live/"+path,{method:data?"POST":"GET",cache:"no-store",
    headers:{"Content-Type":"application/json","X-Opsflow":"workspace"},body:JSON.stringify(data)});
  const result=await res.json();
  if(!res.ok){
    if(res.status===401) clear();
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
el("logout").onclick=run(async()=>{await api("logout",{});clear();location.reload()});
el("refresh").onclick=run(refresh);
el("brief").onclick=run(async()=>{
  const current=state;
  const reply=await api("brief",{});
  if(current===state) el("advice").textContent=reply.text;
});
function select(k){kind=k;el("search").value="";render()}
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
  el("alerts").textContent=alerts.map(a=>a.name+" · "+a.shortage+" below minimum").join(" / ")||"No items below minimum.";
  for(const id of ["metrics","tabs","rows","feed"])el(id).replaceChildren();
  for(const [k,label] of Object.entries(labels)){
    const metric=button(el("metrics"),label,()=>select(k));
    metric.className="metric";
    node(metric,"b",rows.filter(r=>r.kind===k).length);
    button(el("tabs"),label,()=>select(k)).setAttribute("aria-pressed",String(kind===k));
  }
  el("heading").textContent=labels[kind];
  el("add").textContent="+ Add "+kind;
  el("upload").hidden=kind!=="inventory";
  el("hint").textContent=kind==="inventory"?"CSV columns · name,quantity,minimum,note · 250 new items maximum":
    kind==="order"?"A different manager or owner must approve each request. Approval records a decision only. No purchase is sent.":"";
  for(const e of events)node(el("feed"),"li",new Date(e.created*1000).toLocaleString()+" · "+e.actor+" · "+e.action+" · "+e.item);
  const term=el("search").value.toLowerCase();
  for(const r of rows.filter(r=>r.kind===kind && [r.name,r.note,r.status].join(" ").toLowerCase().includes(term))){
    const card=node(el("rows"),"article","",""+(kind==="inventory"&&r.quantity<r.minimum?"warn":""));
    const top=node(card,"div","","line");
    node(top,"b",r.name);
    if(kind==="inventory")node(top,"span",r.quantity+" on hand / "+r.minimum+" minimum");
    else node(top,"span",kind==="order"?r.quantity+" units · "+r.status:r.status,"tag");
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
    }else if(r.status==="pending"&&r.author!==user.username&&user.role!=="operator"){
      action("approve");action("reject");
    }else if(r.status==="approved"&&user.role==="owner"){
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
function edit(r,team=false){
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
    field("name",kind==="order"?"Request reference and product":"Name or identifier");
    if(["inventory","order"].includes(kind))field("quantity","Quantity","number");
    if(kind==="inventory")field("minimum","Minimum stock","number");
    field("note",kind==="supplier"?"Contact and delivery details":"Notes");
  }
  el("editor").onsubmit=run(async()=>{
    const data=Object.fromEntries(new FormData(el("editor")));
    await api(team?"members":"records",team?data:[{kind,...data,id:r?.id,version:r?.version}]);
    el("modal").close();fields.replaceChildren();
    await refresh();if(team)message("Teammate added.");
  });
  el("modal").showModal();
}
el("export").onclick=()=>{
  const keys=["name","quantity","minimum","note","status","author","reviewer"];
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
