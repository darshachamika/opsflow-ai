"use strict";
function examples(){
  const rows=[],moves=[],events=[],now=Math.floor(Date.now()/1000);
  const team="Anu Ravi Savi Nimal Kavi Yohan Dilini Ashan Piumi Kasun Isuru Sachini Maya Sanju Dilan".split(" ").map((username,i)=>({username,role:i===0?"owner":i<4?"manager":"operator"}));
  const suppliers="Access Engineering PLC|ACL Cables PLC|Central Finance Company PLC|CIC Holdings PLC|Commercial Bank of Ceylon PLC|DFCC Bank PLC|Dialog Axiata PLC|Hatton National Bank PLC|Hayleys PLC|Hemas Holdings PLC|John Keells Holdings PLC|LOLC Holdings PLC|Melstacorp PLC|National Development Bank PLC|Nations Trust Bank PLC|Sampath Bank PLC|Sunshine Holdings PLC|Vallibel One PLC|Amana Bank PLC|Bank of Ceylon|Cargills Bank PLC|Pan Asia Banking Corporation PLC|Seylan Bank PLC|Union Bank of Colombo PLC|People's Bank".split("|");
  function add(kind,name,input={}){
    const r={id:String(rows.length+1),kind,name,quantity:0,minimum:0,version:1,status:"open",author:team[rows.length%15].username,changed:now,details:{},note:"Practice data",...input};
    rows.push(r);return r;
  }
  suppliers.forEach(n=>add("supplier",n,{note:"Sri Lanka · simulated transactions only"}));
  const cats=["Office","Electronics","Packaging","Safety","Storage"];
  const products="A4 paper|Ballpoint pens|Notebooks|Printer toner|Office laptops|USB-C docks|Barcode scanners|Ethernet cables|Packing tape|Shipping labels|Bubble wrap|Mailer boxes|Work gloves|Safety vests|Face shields|Safety boots|Storage bins|Shelf dividers|Pallets|Tool cabinets".split("|");
  const photos=["1450101499163-c8848c66ca85","1496181133206-80ce9b88a853","1586528116311-ad8dd3c8310d","1504917595217-d4dc5ebe6122","1586528116311-ad8dd3c8310d"];
  for(let i=0;i<100;i++){
    const c=Math.floor(i%20/4);
    const r=add("inventory",products[i%20]+(i>=20?" · "+["North","East","South","West"][Math.floor(i/20)-1]:""),{quantity:i%9===4?1+i%4:25+i%40,minimum:12+i%9,details:{sku:"LK-"+(1000+i),category:cats[c],price:i%20===4?185000:250+i*41,photo:"https://images.unsplash.com/photo-"+photos[c]+"?w=400&fit=crop&auto=format"}});
    for(let j=0;j<24;j++)moves.push({stock:r.id,created:now-(j*15+(i*7+j*5)%14)*86400,delta:j%3===2?10+(i+j)%12:-(2+(i*7+j)%9)});
  }
  for(let i=0;i<60;i++){
    const stock=rows[25+i],changed=now-(i<6?i:i<14?[1,3,7,11,13,18,23,26][i-6]:31+Math.floor((i-14)*7.3))*86400,status=["pending","approved","ordered","shipped","pending","rejected"][i]||"received";
    add("order","PO-"+(2401+i),{changed,status,quantity:4+i%10,stock_id:stock.id,unit_lkr:stock.details.price,details:{supplier:String(i%25+1),due:changed+(i%4-1)*86400}});
  }
  for(let i=0;i<30;i++)add("incident",["Label printer offline","Delayed shipment","Carton damaged","Count mismatch","Scanner fault"][i%5]+" · "+(101+i),{status:i<5?"open":"resolved",changed:now-i*327000});
  for(const r of rows.filter(r=>["incident","order"].includes(r.kind)).sort((a,b)=>b.changed-a.changed).slice(0,30))events.push({created:r.changed,actor:r.author,action:r.status,item:r.name});
  return {user:{name:"Colombo Stores",username:"Anu",role:"owner",details:{}},rows,events,moves,team};
}
