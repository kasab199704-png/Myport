/* ชุดทดสอบอัตโนมัติของแอป: ตรวจสูตรคำนวณเงิน/ภาษี/ผลตอบแทน/ซิงก์ และเปิดทุกหน้าทั้งธีมสว่าง-มืดว่าไม่มี error
   รัน: node tests/run.js   (ต้องมี playwright + chromium) */
const {chromium}=require("playwright"), http=require("http"), fs=require("fs"), path=require("path");
const ROOT=path.join(__dirname,"..");
let fails=0, passes=0;
const ok=(name,cond,info="")=>{ if(cond){ passes++; } else { fails++; console.log("✗ "+name+(info?" → "+info:"")); } };
const near=(a,b,eps=1e-6)=>a!=null&&Math.abs(a-b)<=eps;

const k=(y,m)=>`${y}-${String(m).padStart(2,"0")}`;
const month=()=>({income:[{id:"i1",name:"เงินเดือน",amt:38000},{id:"i2",name:"วิทยฐานะ",amt:3500}],
  deduct:[{id:"d1",name:"กบข. (สะสม)",amt:0,mode:"pct",pct:3,gov:5,base:"",link:"gpf"},{id:"d2",name:"ภาษี ณ ที่จ่าย",amt:900},{id:"d3",name:"ช.พ.ค.",amt:500}],
  budget:[{id:"b1",name:"เงินสำรอง",amt:5000,link:"hi"},{id:"b3",name:"ค่ากิน",amt:7000,link:""}],expenses:[]});
const Y=new Date().getFullYear(), months={}; for(let i=1;i<=12;i++) months[k(Y,i)]=month();
const FIX={tab:"today",seenToday:1,backupAt:new Date().toISOString(),btc:{qty:0.05,cost:90000},gold:{qty:4,cost:180000,offset:0},hi:{balance:60000,rate:2},fxManual:34,
  stocks:[{sym:"BDMS",shares:1000,cost:22}],salary:{months},
  hist:{"2026-01-01":100,"2026-01-02":110,"2026-01-03":220},dca:[{date:"2026-01-03",amount:100,alloc:{gold:100}}],
  bench:{"2026-01-01":{s:10,g:40000},"2026-01-03":{s:11,g:42000}}};

const srv=http.createServer((q,r)=>{ const f=path.join(ROOT,decodeURIComponent(q.url.split("?")[0]).replace(/^\/$/,"/index.html"));
  if(!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
  fs.readFile(f,(e,d)=>{ if(e){ r.writeHead(404); r.end(); } else { r.writeHead(200,{"Content-Type":f.endsWith(".html")?"text/html; charset=utf-8":"application/json"}); r.end(d); } }); });

srv.listen(0,async()=>{
  const url=`http://localhost:${srv.address().port}/index.html?test`;
  const b=await chromium.launch();
  async function page(theme,fix){
    const c=await b.newContext({viewport:{width:390,height:844},colorScheme:theme}), p=await c.newPage(), errs=[];
    p.on("pageerror",e=>errs.push(e.message));
    await p.route(/^https:\/\//,r=>r.fulfill({status:404,body:""}));          // ไม่ออกเน็ต: ทดสอบด้วยข้อมูลในเครื่องเท่านั้น
    await p.addInitScript(([fix,theme])=>{ if(!localStorage.getItem("t.init")){ localStorage.setItem("t.init","1"); localStorage.setItem("myPortfolio.v1",JSON.stringify(Object.assign({themeMode:theme},fix))); }
      window.WebSocket=class{ constructor(){ setTimeout(()=>{ const m=(s,c,o)=>this.onmessage&&this.onmessage({data:JSON.stringify({data:{s,c,o}})}); m("BTCUSDT","60000","59000"); m("PAXGUSDT","3600","3550"); },50); } close(){} }; },[fix,theme]);
    await p.goto(url); await p.waitForTimeout(700); return {p,errs};
  }

  /* 1) สูตรคำนวณ */
  const {p,errs}=await page("light",FIX);
  const r=await p.evaluate(async()=>{ const M=window.__myport, y=new Date().getFullYear(), o={};
    o.tax=[0,150000,300000,500000,750000,1000000,2000000,5000000,6000000].map(M.taxOf);
    const t=M.taxCalc(y); o.calc={I:t.I,exp:t.exp,ded:t.ded,net:t.net,tax:t.tax,wh:t.wh,step:t.step,stepSave:t.stepSave,rmfRoom:t.rmfRoom,esgRoom:t.esgRoom};
    M.S.tax={[y]:{life:20000,rmf:30000}}; o.calc2=M.taxCalc(y).tax;
    M.S.tax={[y]:{life:90000,health:25000,rmf:400000,esg:999999}}; const t3=M.taxCalc(y); o.calc3={items:t3.items,rmfRoom:t3.rmfRoom,esgRoom:t3.esgRoom};
    M.S.tax={};
    const ps=[["2026-01-01",100],["2026-01-02",110],["2026-01-03",220]];
    o.twr=M.twrOf(ps); o.dietz=M.dietzOf(ps);
    o.bench=[M.benchRet("s","2026-01-01","2026-01-03"),M.benchRet("g","2026-01-01","2026-01-03"),M.benchRet("s","2025-06-01","2026-01-03")];
    const sv=M.S.dca; M.S.dca=[]; o.xirr=M.xirrOf([["2025-01-01",100],["2026-01-01",110]]); M.S.dca=sv;
    // ซิงก์: เข้ารหัส-ถอดรหัสกลับได้ · รหัสผิดถอดไม่ได้ · ค่าที่แอปจดเองไม่นับเป็นการแก้ · รวมประวัติจากสองเครื่อง
    const salt=crypto.getRandomValues(new Uint8Array(16)), key=await M.syDerive("pass-1234",salt), bad=await M.syDerive("wrong-pass",salt);
    const body=JSON.stringify({a:1,ไทย:"ทดสอบ"}), file=JSON.parse(await M.syEncrypt({key,salt:"x",dev:"t"},body));
    o.round=(await M.syDecrypt(key,file)).body===body; o.ctHidden=!JSON.stringify(file).includes("ทดสอบ");
    try{ await M.syDecrypt(bad,file); o.badOk=true; }catch(e){ o.badOk=false; }
    const A={x:1,tab:"port",hist:{"2026-01-01":1},bench:{}}, B={x:1,tab:"today",hist:{"2026-01-02":2},boardSeen:["e"]};
    o.coreSame=M.syCore(A)===M.syCore(B); o.coreDiff=M.syCore(A)!==M.syCore({...A,x:2});
    const m=M.syMergeAuto({},A,B); o.merged=Object.keys(m.hist).length===2&&m.boardSeen.length===1;
    return o; });
  ok("ภาษีขั้นบันได",JSON.stringify(r.tax)===JSON.stringify([0,0,7500,27500,65000,115000,365000,1265000,1615000]),JSON.stringify(r.tax));
  ok("เงินได้ทั้งปีจากหน้าเงินเดือน",r.calc.I===498000,r.calc.I);
  ok("หักค่าใช้จ่ายไม่เกิน 100,000",r.calc.exp===100000);
  ok("ลดหย่อน = ส่วนตัว + กบข. 3%",r.calc.ded===60000+1140*12,r.calc.ded);
  ok("ภาษีทั้งปี",r.calc.tax===9932,r.calc.tax);
  ok("ภาษีหัก ณ ที่จ่ายทั้งปี",r.calc.wh===10800,r.calc.wh);
  ok("ลดหย่อนเพิ่มถึงขั้นภาษีถัดลงไป",r.calc.step===24320&&r.calc.stepSave===2432&&r.calc.rmfRoom===149400&&r.calc.esgRoom===149400,JSON.stringify(r.calc));
  ok("ประกันชีวิต + RMF ลดภาษี",r.calc2===6216,r.calc2);
  ok("เพดานประกันชีวิต+สุขภาพ 100,000",r.calc3.items.find(x=>x[0]==="ประกันชีวิต/สุขภาพ")[1]===100000);
  ok("RMF ไม่เกิน 30% ของเงินได้",r.calc3.items.find(x=>x[0]==="RMF")[1]===149400&&r.calc3.rmfRoom===0);
  ok("ThaiESG ไม่เกิน 30% / 300,000",r.calc3.items.find(x=>x[0]==="ThaiESG")[1]===149400&&r.calc3.esgRoom===0);
  ok("TWR ตัดเงินใส่เพิ่มออก",near(r.twr,0.2),r.twr);
  ok("Modified Dietz",near(r.dietz,0.2),r.dietz);
  ok("XIRR 1 ปี 10%",near(r.xirr,0.1,1e-4),r.xirr);
  ok("เทียบ SET50 / ทอง",near(r.bench[0],0.1)&&near(r.bench[1],0.05)&&r.bench[2]===null,JSON.stringify(r.bench));
  ok("ซิงก์: เข้ารหัสแล้วถอดกลับได้",r.round&&r.ctHidden);
  ok("ซิงก์: รหัสผิดถอดไม่ได้",r.badOk===false);
  ok("ซิงก์: ค่าเฉพาะเครื่อง/ที่แอปจดเองไม่นับเป็นการแก้",r.coreSame&&r.coreDiff);
  ok("ซิงก์: รวมประวัติสองเครื่อง",r.merged);
  ok("ไม่มี error ตอนโหลด",!errs.length,errs.join(" | "));
  await p.context().close();

  /* 2) เปิดทุกหน้า + แผงสำคัญ ทั้งสองธีม */
  for(const theme of ["light","dark"]){
    const {p,errs}=await page(theme,FIX);
    for(const t of ["port","salary","today"]){ await p.click(`.tabs [data-tab=${t}]`); await p.waitForTimeout(150); }
    await p.click("#pageToday [data-do=perf]").catch(()=>{}); await p.waitForTimeout(150);
    ok(`[${theme}] แผงผลงานมีตารางผลตอบแทน`,!!await p.$("#sheet .rtab"));
    await p.click("#pClose").catch(()=>{});
    await p.click(".tabs [data-tab=salary]"); await p.click("[data-s=tax]"); await p.waitForTimeout(150);
    ok(`[${theme}] แผงภาษีเปิดได้`,(await p.textContent("#sheet h3"))==="วางแผนภาษี");
    await p.click("#pClose");
    await p.click("#btnSettings"); await p.click("#sheet [data-do=sy]"); ok(`[${theme}] หน้าซิงก์เปิดได้`,!!await p.$("#syRepo"));
    await p.click("#pClose"); await p.click("#btnSettings"); await p.click("#sheet [data-go=horo]"); await p.waitForTimeout(100);
    ok(`[${theme}] หน้าดวงเปิดได้`,(await p.textContent("#pageTitle")).length>0);
    ok(`[${theme}] ไม่มี error`,!errs.length,errs.join(" | "));
    await p.context().close();
  }

  /* 3) ผู้ใช้ใหม่ (ไม่มีข้อมูล) ต้องไม่พัง */
  { const {p,errs}=await page("light",{}); for(const t of ["port","salary","today"]){ await p.click(`.tabs [data-tab=${t}]`); await p.waitForTimeout(100); }
    ok("ผู้ใช้ใหม่เปิดทุกหน้าได้",!errs.length,errs.join(" | ")); await p.context().close(); }

  /* 4) ผู้ส่งแจ้งเตือน: สร้างข้อความถูกต้อง */
  { const N=await import(path.join(ROOT,"tools","notify.mjs"));
    const mk={updated:"2026-12-08T06:00+07:00",board:{events:[{d:"2026-12-08",k:"growthw",t:"CRM เปลี่ยนเป็นแดง",a:"CRM",from:"YELLOW",to:"RED"},{d:"2026-12-08",k:"growthw",t:"UNH เปลี่ยนเป็นแดง",a:"UNH"},{d:"2026-12-07",k:"rule",t:"เก่า"},{d:"2026-12-08",k:"news",t:"ข่าว"}],upcoming:[{d:"2026-12-09",t:"ประชุมเฟด"}]}};
    const m1=N.buildMessage({watch:["CRM"],payday:8,prefs:{}},mk,"2026-12-08");
    ok("แจ้งเตือน: เฉพาะหุ้นที่ถือ + วันเงินเดือน + พรุ่งนี้",m1&&m1.title==="สัญญาณเปลี่ยน 1 เรื่อง"&&m1.body.split("\n").length===3&&!m1.body.includes("UNH")&&!m1.body.includes("ข่าว"),JSON.stringify(m1));
    ok("แจ้งเตือน: ปิดทุกเรื่อง = ไม่ส่ง",N.buildMessage({watch:["CRM"],payday:8,prefs:{sig:false,pay:false,cal:false}},mk,"2026-12-08")===null);
    ok("แจ้งเตือน: ข้อมูลตลาดเก่าไม่แจ้งสัญญาณ",!(N.buildMessage({watch:["CRM"],prefs:{cal:false}},mk,"2026-12-09")||{body:""}).body.includes("CRM"));
    const m2=N.buildMessage({watch:[],payday:25,tax:{y:2026,step:24320,save:2432},prefs:{}},{},"2026-12-01");
    ok("แจ้งเตือน: ภาษีปลายปี + สรุปเดือน",m2&&m2.body.includes("ภาษีปี 2569")&&m2.body.includes("สรุปเดือน พ.ย."),JSON.stringify(m2));
    ok("แจ้งเตือน: วันที่ตามเวลาไทย",N.bkkDate(Date.parse("2026-12-07T18:00:00Z"))==="2026-12-08");
    const html=fs.readFileSync(path.join(ROOT,"index.html"),"utf8");
    ok("แจ้งเตือน: กุญแจสาธารณะในแอปตรงกับผู้ส่ง",html.includes(N.VAPID_PUB));
    ok("มี sw.js สำหรับรับแจ้งเตือน",fs.readFileSync(path.join(ROOT,"sw.js"),"utf8").includes("showNotification")); }

  await b.close(); srv.close();
  console.log(`${fails?"✗":"✓"} ผ่าน ${passes} · ไม่ผ่าน ${fails}`);
  process.exit(fails?1:0);
});
