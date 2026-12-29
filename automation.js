"use strict";
// Results captured by business-automation-lab/demo.py from the bundled fixtures.
const evidence={"csv":[{"inserted":2,"duplicates":1,"rejected":[{"line":5,"reason":"invalid date"},{"line":6,"reason":"conflict in batch"},{"line":7,"reason":"conflict in batch"},{"line":8,"reason":"invalid amount_cents"}],"stored":2,"cents":7500},{"inserted":0,"duplicates":3,"rejected":[{"line":5,"reason":"invalid date"},{"line":6,"reason":"conflict in batch"},{"line":7,"reason":"conflict in batch"},{"line":8,"reason":"invalid amount_cents"}],"stored":2,"cents":7500}],"orders":{"reads":[["start",200],["page-2",429],["page-2",200],["page-3",200]],"resume":"page-2","waits":[3],"pages":[{"cursor":"start","added":2,"repeats":0},{"cursor":"page-2","added":1,"repeats":1},{"cursor":"page-3","added":1,"repeats":0}],"orders":4,"cents":8200,"additional_pages":0},"stock":{"updates":[[1,9,"Baseline"],[2,4,"Low stock"],[2,4,"Replay"],[3,2,"Quiet"],[4,11,"Restocked"]],"messages":[{"chat_id":"demo","text":"Low stock | P-17 | 4 units"},{"chat_id":"demo","text":"Restocked | P-17 | 11 units"}],"outcomes":["Review","Confirmed","Idle"]}};
const sample=[["A-01","2026-12-27","7500"],["A-02","2026-12-28","0"],["A-01","2026-12-27","7500"],["A-03","2026-02-30","9800"],["A-04","2026-12-28","1000"],["A-04","2026-12-28","1100"],["A-05","2026-12-28","-100"]];
const byId=id=>document.getElementById(id);
const put=(id,s)=>{byId(id).textContent=s;};
const usd=n=>(n<0?"−":"")+"$"+(Math.abs(n)/100).toFixed(2);
let step=0, current;
const cases={
  csv:{
    context:"01 / CSV to PostgreSQL", question:"Yesterday’s file arrived again.",
    gist:"The feed includes conflicting amounts and a duplicate. A rerun should preserve every accepted amount.",
    scope:"Which column is immutable? Should corrections go to a review queue or replace stored values? Here an event ID is permanent and changes require review.",
    file:"import_daily.py",header:["Line","ID","Date","Amount","Decision"],
    states:["First import","Same file again"],actions:["Run the file again →","Back to first run"],
    draw(i){
      const r=evidence.csv[i];
      const lines=sample.map(([key,date,amount],n)=>{
        const reject=r.rejected.find(x=>x.line===n+2);
        const repeat=i||sample.slice(0,n).some(row=>row[0]===key);
        return [n+2,key,date,usd(+amount),reject?reject.reason.replace("amount_cents","amount"):repeat?"Duplicate":"Inserted"];
      });
      return {stats:[["New rows",r.inserted],["Duplicates",r.duplicates],["Rejected",r.rejected.length],["Stored total",usd(r.cents)]],lines,
      note:i?"The replay adds no rows. Both stored records still total $75.00. Four rejected rows remain visible.":"The zero amount is valid. Both conflicting versions of A-04 are held out for review."};
    }
  },
  orders:{
    context:"02 / Simulated vendor API",question:"An order sync stops mid-run.",
    gist:"A worker stops after page one. During recovery the vendor returns HTTP 429 and repeats one order across pages.",
    scope:"Can the same order ID change price? How long are cursors valid? This replay assumes a stable snapshot and a unique, immutable ID.",
    file:"operations.py",header:["Request","Cursor","HTTP","Result","Next action"],
    states:["Worker stopped","Rate limit","Sync complete"],actions:["Resume sync →","Retry page two →","Restart demo"],
    draw(i){
      const r=evidence.orders,count=[1,2,4][i];
      const actions=["Resume at page-2","Wait "+r.waits[0]+" seconds","Read page-3","Finish"];
      const rows=r.reads.slice(0,count).map(([cursor,status],n)=>{
        const p=r.pages.find(x=>x.cursor===cursor);
        return [n+1,cursor,status,status===429?"No write":p.added+" added"+(p.repeats?", 1 repeat":""),actions[n]];
      });
      return {stats:[["Requests",count],["Orders saved",i===2?r.orders:2],["Repeats",i===2?1:0],["Stored total",usd(i===2?r.cents:4000)]],lines:rows,
      note:["Page one and its checkpoint committed together. The next run reads "+r.resume+".","The rate limit leaves the checkpoint untouched. This replay simulates the wait.","Order B appeared on two pages. The second copy added nothing. Restarting a completed sync reads zero more pages."][i]};
    }
  },
  stock:{
    context:"03 / Simulated Telegram alerts",question:"A stock warning times out.",
    gist:"Alert when P-17 drops to five units or fewer and again when it recovers. Repeated low readings should stay quiet.",
    scope:"Which stock threshold matters? Who checks uncertain sends? This single-worker example waits for human review when delivery cannot be confirmed.",
    file:"operations.py",header:["Event","SKU","Units","Rule","Notification"],
    states:["Read stock updates","Attempt delivery","Check the queue again"],actions:["Simulate delivery →","Run worker again →","Back to updates"],
    draw(i){
      const r=evidence.stock;
      const rows=r.updates.map(([stamp,units,rule])=>{
        const j=rule==="Low stock"?0:rule==="Restocked"?1:-1;
        return [stamp,"P-17",units,rule,j<0?"—":i?r.outcomes[j]:"Queued"];
      });
      return {stats:[["Observations",r.updates.length],["Notices",r.messages.length],["Confirmed",i?1:0],["For review",i?1:0]],lines:rows,
      note:["A repeated observation and a second low reading generate no new notifications.","The first attempt timed out. It may have arrived, so the worker holds it for review. The recovery received a simulated acknowledgement.","The next worker run returns "+r.outcomes[2]+". The uncertain delivery stays on hold. No message is sent twice."][i]};
    }
  }
};
function cells(values,tag){
  const row=document.createElement("tr");
  values.forEach(v=>{const x=document.createElement(tag);x.textContent=v;row.append(x);});
  return row;
}
function draw(){
  const c=cases[current], data=c.draw(step);
  for(const key of ["context","question","gist","scope"]) put(key,c[key]);
  put("advance",c.actions[step]); put("stage",c.states[step]); put("finding",data.note);
  byId("code").href="https://github.com/PanDevWeb3/business-automation-lab/blob/main/"+c.file;
  byId("reset").disabled=step===0;
  byId("stats").replaceChildren(...data.stats.map(([label,value])=>{
    const box=document.createElement("div"), a=document.createElement("small"), b=document.createElement("strong");
    a.textContent=label;b.textContent=value;box.append(a,b);return box;
  }));
  byId("head").replaceChildren(cells(c.header,"th"));
  byId("lines").replaceChildren(...data.lines.map(row=>cells(row,"td")));
}
function chooseCase(){
  current=Object.hasOwn(cases,location.hash.slice(1))?location.hash.slice(1):"csv";step=0;
  document.querySelectorAll(".tabsOps a").forEach(a=>a.setAttribute("aria-current",a.hash==="#"+current?"page":"false"));
  draw();
}
window.addEventListener("hashchange",chooseCase);
byId("advance").onclick=()=>{step=(step+1)%cases[current].states.length;draw();};
byId("reset").onclick=()=>{step=0;draw();};
byId("download").onclick=()=>{
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify({case:current,synthetic:true,results:evidence[current]},null,2)],{type:"application/json"}));
  a.download=current+"-replay.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
chooseCase();
