"use strict";
const day=86400;
function figures(){
  const end=Math.floor(Date.now()/1000),days=Number(el("period").value),from=end-days*day;
  const orders=state.rows.filter(x=>x.kind==="order"),received=orders.filter(x=>x.status==="received"&&x.changed>=from);
  const moves=state.moves.filter(x=>x.created>=from);
  const cost=o=>BigInt(o.unit_lkr||0)*BigInt(o.quantity);
  const spend=received.reduce((a,o)=>a+cost(o),0n);
  const value=stock().reduce((a,x)=>a+BigInt(x.quantity)*BigInt(x.details?.price||0),0n);
  const forecast=stock().map(x=>{
    const usage=state.moves.filter(m=>m.stock===x.id&&m.delta<0&&m.created>=end-90*day);
    const span=Math.min(90,Math.ceil((end-Math.min(end,...usage.map(m=>m.created)))/day));
    let rate=usage.length>=3&&span>=14?usage.reduce((s,m)=>s-m.delta,0)/span:0;
    // Blend recent demand with a 12-week exponential moving average when history permits.
    const smoothed=span>=84&&usage.length>=8;
    if(smoothed){
      const weeks=Array(12).fill(0);
      for(const m of usage){
        const age=Math.floor((end-m.created)/(7*day));
        if(age>=0&&age<12)weeks[11-age]-=m.delta;
      }
      rate=weeks.reduce((level,n)=>.3*n+.7*level)/7;
    }
    const pending=orders.filter(o=>o.stock_id===x.id&&!["received","rejected"].includes(o.status)).reduce((s,o)=>s+o.quantity,0);
    return {x,rate,smoothed,days:rate?Math.floor(x.quantity/rate):Infinity,need:Math.max(0,Math.ceil(rate*14)+x.minimum-x.quantity-pending)};
  }).sort((a,b)=>a.days-b.days);
  const suppliers=state.rows.filter(x=>x.kind==="supplier").map(x=>{
    const done=received.filter(o=>o.details?.supplier===x.id&&o.details.due);
    return {x,n:done.length,onTime:done.filter(o=>o.changed<=o.details.due).length};
  }).filter(s=>s.n).sort((a,b)=>b.onTime/b.n-a.onTime/a.n||b.n-a.n);
  return {days,end,from,moves,orders,received,spend,value,forecast,suppliers,cost};
}
function plot(box,values,caption,format){
  const max=Math.max(1,...values),path=values.map((n,i)=>(i?"L":"M")+(i*450/(values.length-1))+" "+(133-117*n/max)).join(" ");
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","-4 0 458 145");svg.setAttribute("class","plot");svg.setAttribute("aria-label",caption);
  svg.innerHTML='<path d="M0 16H450M0 74H450M0 133H450" stroke="currentColor" opacity=".1"/><path d="'+path+'L450 136H0Z" fill="#a438ff22"/><path d="'+path+'" stroke="#ae54ff" stroke-width="3" fill="none"/>';
  const detail=node(box,"p",caption);
  box.append(svg);
  values.forEach((n,i)=>{
    const c=document.createElementNS(svg.namespaceURI,"circle");
    c.setAttribute("cx",i*450/(values.length-1));c.setAttribute("cy",133-117*n/max);c.setAttribute("r",5);c.setAttribute("fill","#c585ff");c.setAttribute("tabindex",0);
    c.onfocus=c.onclick=c.onmouseenter=()=>detail.textContent=format(n,i);svg.append(c);
  });
}
function drawAnalytics(f){
  const box=el("charts");box.replaceChildren();
  const panel=title=>{const a=node(box,"article");node(a,"h2",title);return a};
  const finance=state.user.role!=="operator";
  const bins=Array(10).fill(0),bucket=t=>Math.min(9,Math.max(0,Math.floor(10*(t-f.from)/(f.days*day))));
  const date=i=>new Date((f.from+i*f.days*day/10)*1000).toLocaleDateString("en-GB",{day:"numeric",month:"short"});
  if(finance){
    for(const o of f.received)bins[bucket(o.changed)]+=Number(f.cost(o));
    const a=panel("Received orders · estimated cost");
    node(a,"b",money(f.spend)+" · "+f.days+" days");
    plot(a,bins,"From "+date(0)+" to "+date(10)+" · select a point", (v,i)=>date(i)+" – "+date(i+1)+" · "+money(v));
    node(a,"small","Priced receipts only · inventory value "+money(f.value)+" at entered unit prices");
  }
  const a=panel("Inventory mix"),cats={};
  for(const r of stock()){const k=r.details?.category||"Other";if(!Object.hasOwn(cats,k))Object.defineProperty(cats,k,{value:0,writable:true,enumerable:true});cats[k]++}
  let pct=0;
  const shades=["#a438ff","#5c7cff","#22c7af","#f4b55b","#f482bb","#8d90ae"];
  const ring=node(a,"div","","ring");node(ring,"b",stock().length);
  const pieces=Object.entries(cats).map(([k,n],i)=>{
    const start=pct,color=shades[i%6];pct+=100*n/stock().length;
    const b=button(a,k+" · "+n,()=>{openList("inventory");el("category").value=k;render()});b.style.borderLeft="4px solid "+color;
    return color+" "+start+"% "+pct+"%";
  });
  ring.style.background=pieces.length?"conic-gradient("+pieces.join(",")+")":"var(--line)";
  const b=panel("Stock movements"),bars=node(b,"div","","bars"),desc=node(b,"small","Purple · received / added     Teal · issued / removed");
  const data=Array(20).fill(0);
  for(const m of f.moves)data[2*bucket(m.created)+Number(m.delta<0)]+=Math.abs(m.delta);
  data.forEach((n,i)=>{
    const label=date(i>>1)+" · "+n+(i%2?" removed":" added"),bar=button(b,"",()=>desc.textContent=label);
    bar.title=label;bar.setAttribute("aria-label",label);bar.style.height=100*n/Math.max(1,...data)+"%";
    if(i%2)bar.style.background="#24beaa";
  });
  if(!f.moves.length)desc.textContent="No recorded stock changes during this period.";
  const d=panel("Demand outlook"),known=f.forecast.filter(v=>v.rate);
  const daily=known.reduce((s,v)=>s+v.rate,0);
  if(!known.length)node(d,"p","Record at least three decreases over 14 days for an item to see estimates.");
  else{
    plot(d,Array.from({length:8},(_,i)=>Math.ceil(i*daily)),Math.ceil(daily*7)+" units projected over 7 days",(n,i)=>"Day "+i+" · "+n+" cumulative units");
    node(d,"small",known.length+" products · recent average or smoothed weekly demand");
  }
  if(view!=="analytics")return;
  if(finance){
    const month=panel("Monthly receipt estimates");
    const months=new Map();
    for(const o of [...f.received].sort((a,b)=>a.changed-b.changed)){
      const m=new Date(o.changed*1000).toISOString().slice(0,7);
      months.set(m,(months.get(m)||0n)+f.cost(o));
    }
    let previous=null;
    for(const [key,total] of months){
      node(month,"p",key+" · "+money(total)+(previous===null?"":" · "+money(total-previous)+" vs previous displayed month"));
      previous=total;
    }
    node(month,"small","Only months with receipts in the selected range. Boundary months may be incomplete.");
  }
  const perf=panel("On-time delivery");
  if(!f.suppliers.length)node(perf,"p","Link suppliers and due dates to start tracking deliveries.");
  for(const s of f.suppliers){
    const bar=button(perf,s.x.name+" · "+s.onTime+"/"+s.n,()=>openList("supplier",s.x.name));
    const progress=node(bar,"progress");progress.max=s.n;progress.value=s.onTime;
  }
  const activity=panel("Movement frequency"),heat=node(activity,"div","","heat"),label=node(activity,"p","Daily changes · latest 28 days");
  for(let i=27;i>=0;i--){
    const t=f.end-i*day,n=f.moves.filter(m=>m.created<=t&&m.created>t-day).length;
    const text=new Date(t*1000).toLocaleDateString()+" · "+n+" changes";
    const cell=button(heat,"",()=>label.textContent=text);cell.title=text;cell.setAttribute("aria-label",text);cell.style.background="rgba(164,56,255,"+Math.min(1,.06+n/12)+")";
  }
}
function auxiliary(f){
  const box=el("extra");box.replaceChildren();
  const panel=title=>{const a=node(box,"article");node(a,"h2",title);return a};
  const financial=state.user.role!=="operator";
  const risk=f.forecast.filter(v=>v.days<=7),known=f.forecast.filter(v=>v.rate);
  const riskText=known.length?(risk.map(v=>v.x.name+" · "+v.days+" days").join(", ")||"No estimated stockouts within seven days among tracked products."):"Insufficient movement history.";
  const summary=f.days+" days · "+f.received.length+" deliveries · "+state.alerts.length+" low items · "+f.orders.filter(o=>o.status==="pending").length+" pending requests"+(financial?" · "+money(f.spend)+" estimated receipt value":"");
  if(view==="forecast"){
    const a=panel("Replenishment planning");
    node(a,"p","Estimates use stock decreases as a proxy for demand over up to 90 days. After 84 days and eight decreases the estimate switches to exponential smoothing of weekly totals. Corrections can affect results. Suggested quantities cover 14 days plus your minimum, less outstanding requests.");
    if(financial)node(a,"p","Next 30 days · "+(f.received.length>=3?money(Math.round(Number(f.spend)*30/f.days))+" at the current receipt rate":"Need three or more receipts for a spending estimate."));
    const late=f.orders.filter(o=>o.details?.due&&o.details.due<f.end&&["approved","ordered","shipped"].includes(o.status));
    node(a,"p",late.length+" overdue · "+f.suppliers.filter(s=>s.n>=2&&s.onTime/s.n<.8).map(s=>s.x.name+" has under 80% on-time delivery").join(", "));
    for(const v of f.forecast){
      const row=node(box,"article","","line");node(row,"b",v.x.name);
      node(row,"span",v.rate?v.rate.toFixed(2)+(v.smoothed?" / day (smoothed) · ":" / day · ")+v.days+" days left"+(v.days>90?" · Overstock risk":""):"History needed · minimum rule");
      if(v.need)button(row,"Request "+v.need,()=>{openList("order");edit(null,false,v.x,v.need)});
    }
  }
  if(view==="assistant"){
    const a=panel("Ask OpsFlow");
    node(a,"p","Local workspace search · ask about stockouts, purchase approvals, suppliers, reports or cost. Use Generate brief on Overview for optional Gemini analysis.");
    const output=node(a,"p");
    button(a,"Generate operational brief",async()=>{
      output.textContent="Preparing…";
      try{output.textContent=(await api("brief",{})).text}
      catch(err){output.textContent=err.message}
    });
    node(a,"small","Only counts are sent to Gemini when configured.");
    const log=node(a,"div"),q=node(a,"input");q.placeholder="Which products could run out next week?";
    function answer(){
      const ask=q.value.trim();if(!ask)return;
      node(log,"b",ask);
      const reply=/cost|spend|spent|expense/i.test(ask)?financial?money(f.spend)+" · estimated cost of priced receipts over "+f.days+" days.":"Financial reports require a manager.":/supplier/i.test(ask)?f.suppliers.slice(0,5).map(s=>s.x.name+" · "+s.onTime+"/"+s.n+" on time").join(", ")||"No dated deliveries yet.":/approv|pending/i.test(ask)?f.orders.filter(o=>o.status==="pending").map(o=>o.name).join(", ")||"No pending approvals.":/stock|run out|short|demand/i.test(ask)?riskText:/report|summary/i.test(ask)?summary:"Try asking about stock, suppliers, approvals or spending.";
      node(log,"p",reply);q.value="";
    }
    q.onkeydown=e=>{if(e.key==="Enter")answer()};button(a,"Ask",answer);
    for(const s of ["Stockouts","Best suppliers","Pending approvals","Spending","Report"])button(a,s,()=>{q.value=s;answer()});
  }
  if(view==="reports"){
    const a=panel(state.user.name+" · Operations report");node(a,"p",summary);node(a,"h3","Seven-day stockout risks");node(a,"p",riskText);
    for(const o of f.received)node(a,"p",o.name+" · "+o.quantity+" units"+(financial&&o.unit_lkr!=null?" · "+money(f.cost(o)):""));
    button(a,"Print / Save PDF",()=>window.print());
  }
  if(view==="team"){
    const a=panel("Team directory");node(a,"p","Owners can create accounts using Add teammate. Give each person their own sign-in.");
    for(const m of state.team)node(a,"p",m.username+" · "+m.role);
  }
  if(view==="settings"){
    const u=state.user,a=panel(u.name);button(a,"Switch theme",()=>el("theme").click());
    if(demo){node(a,"p","Exit practice to edit your real profile.");return}
    button(a,"Switch company",()=>{if(confirm("Sign out to use a different company account?"))el("logout").click()});
    if(!u.verified&&u.username.includes("@"))button(a,"Verify email",()=>mailDialog("verify"));
    function upload(title,path){
      const file=node(node(a,"label",title),"input");file.type="file";file.accept="image/*";
      file.onchange=run(async()=>{const photo=await thumbnail(file.files[0]);if(!photo)return;await api(path,path==="avatar"?{photo}:{...u.details,logo:photo});await refresh()});
    }
    upload("Profile photo","avatar");
    if(u.role==="owner"){
      upload("Company logo","branding");
      const inputs={};
      for(const k of ["owner","industry","size","country","contact"]){const x=node(node(a,"label",k),"input");x.value=u.details[k]||"";inputs[k]=x}
      button(a,"Save company",async()=>{await api("branding",{...u.details,...Object.fromEntries(Object.entries(inputs).map(([k,x])=>[k,x.value]))});await refresh();message("Company updated")});
    }
  }
}
