"use strict";
function intro(){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const canvas=el("intro").querySelector("canvas"),ctx=canvas.getContext("2d"),w=canvas.width=innerWidth,h=canvas.height=innerHeight,start=performance.now();
  const stars=Array.from({length:125},()=>[Math.random()*w,Math.random()*h,Math.random()*Math.PI*2]);
  function frame(t){
    const f=Math.min(1,(t-start)/1250);
    ctx.clearRect(0,0,w,h);ctx.fillStyle="#d5a5ff";ctx.strokeStyle="#a438ff42";
    let prev;
    for(const [x,y,a] of stars){
      const k=1-(1-f)**3,r=120+80*(1-k);
      const X=x*(1-k)+(w/2+r*Math.cos(a+t/1400))*k,Y=y*(1-k)+(h/2+r*Math.sin(a+t/1400))*k;
      ctx.fillRect(X,Y,2,2);
      if(prev&&Math.hypot(X-prev[0],Y-prev[1])<75){ctx.beginPath();ctx.moveTo(...prev);ctx.lineTo(X,Y);ctx.stroke()}
      prev=[X,Y];
    }
    if(t-start<2300)requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
async function thumbnail(file){
  if(!file)return "";
  if(file.size>5000000||!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error("Choose a JPG, PNG or WebP under 5 MB.");
  const pic=await createImageBitmap(file),canvas=document.createElement("canvas");
  canvas.width=canvas.height=200;
  const side=Math.min(pic.width,pic.height);
  canvas.getContext("2d").drawImage(pic,(pic.width-side)/2,(pic.height-side)/2,side,side,0,0,200,200);
  pic.close();return canvas.toDataURL("image/jpeg",.78);
}
function setupAccount(){
  intro();
  const form=el("auth"),fields=form.elements,steps=[...form.querySelectorAll("fieldset")];
  let stage=0;
  function show(){
    el("authTitle").textContent=signup?"Create your company":"Log in";
    el("stage").textContent=signup?"Step "+(stage+1)+" of 5 · "+["Owner","Company","Location","Brand","Team"][stage]:"Use your company account to continue.";
    steps.forEach((s,i)=>{s.hidden=i!==stage;s.disabled=i!==stage});
    el("ownerLabel").hidden=!signup;fields.owner.required=signup;
    fields.username.type=signup?"email":"text";
    el("loginLabel").textContent=signup?"Work email":"Email or username";
    fields.password.autocomplete=signup?"new-password":"current-password";
    el("enter").textContent=signup?stage===4?"Create workspace":"Continue →":"Log in";
    el("toggle").textContent=signup?"Already registered? Log in":"Create a company";
    el("back").hidden=!stage;el("forgot").hidden=signup;
  }
  function route(){
    const page=location.hash.slice(1)||"welcome";
    if(el("modal").open)el("modal").close();
    if(page==="dashboard"){
      demo=false;view=view==="team"&&fields.invite.checked?"team":view;
      refresh().catch(err=>{location.hash="login";setTimeout(()=>message(err.message),100)});return
    }
    if(page==="demo"){el("explore").click();return}
    if(state&&!demo)el("resume").hidden=false;
    view="home";demo=false;epoch++;state=null;el("desk").hidden=true;el("access").hidden=false;
    document.body.classList.remove("inside","collapsed");
    form.reset();fields.password.type="password";
    el("landing").hidden=["login","signup"].includes(page);
    el("account").hidden=!el("landing").hidden;
    signup=page==="signup";stage=0;show();message("");
    if(["features","steps","faq"].includes(page))el(page).scrollIntoView();else window.scrollTo(0,0);
  }
  window.addEventListener("hashchange",route);
  el("start").onclick=el("create").onclick=()=>location.hash="signup";
  el("signin").onclick=()=>location.hash="login";
  el("toggle").onclick=()=>location.hash=signup?"login":"signup";
  el("back").onclick=()=>{stage--;show()};
  el("show").onchange=e=>fields.password.type=e.target.checked?"text":"password";
  form.onsubmit=run(async()=>{
    if(signup&&stage<4){stage++;show();return}
    const data={username:fields.username.value.trim(),password:fields.password.value,remember:fields.remember.checked};
    if(signup){
      data.company=fields.company.value;
      data.profile={logo:await thumbnail(el("logo").files[0])};
      for(const k of ["owner","industry","size","country","contact"])data.profile[k]=fields[k].value;
    }
    el("enter").disabled=true;
    try{await api(signup?"register":"login",data);view=signup&&fields.invite.checked?"team":"home";form.reset();fields.password.type="password";location.hash="dashboard"}
    finally{el("enter").disabled=false}
  });
  el("forgot").onclick=()=>mailDialog("reset");
  ["Create company","Add stock","Review orders","Receive goods"].forEach((name,i)=>{
    const b=button(el("walk"),(i+1)+" · "+name,()=>{
      for(const x of el("walk").children)x.setAttribute("aria-pressed",String(x===b));
      el("explanation").textContent=["Set up a private workspace and give each colleague a role.","Enter products or import a CSV. Choose a minimum for each item to trigger alerts.","Request missing units. A different manager approves the cost before you place the order.","Confirm the delivery once. OpsFlow adds the quantity and records who received it."][i];
    });
    if(!i)b.click();
  });
  route();
}
function mailDialog(purpose){
  const f=el("fields");f.replaceChildren();el("problem").textContent="";
  el("title").textContent=purpose==="reset"?"Reset password":"Verify email";
  const email=node(node(f,"label","Account email"),"input");email.type="email";email.required=true;email.value=state?.user.username||"";
  const send=button(f,"Send code",async()=>{
    await api("mail",{username:email.value,purpose});message("If eligible, check your inbox for a 15-minute code.");
  });send.type="button";
  const code=node(node(f,"label","Email code"),"input");code.required=true;
  let pw;
  if(purpose==="reset"){pw=node(node(f,"label","New password · 15–256 characters"),"input");pw.type="password";pw.minLength=15;pw.required=true}
  el("editor").onsubmit=run(async()=>{
    await api("redeem",{username:email.value,purpose,code:code.value,password:pw?.value});
    el("modal").close();f.replaceChildren();if(state)await refresh();message("Account updated.");
  });el("modal").showModal();
}
