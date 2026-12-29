"use strict";
const urls = ["https://blockstream.info/api/blocks", "https://mempool.space/api/blocks"];
const names = ["Blockstream", "mempool.space"];
const el = id => document.getElementById(id);
const set = (id, value) => { el(id).textContent = value; };
const fmt = n => n.toLocaleString("en-US");
const utc = ms => new Date(ms).toISOString().slice(0,19).replace("T"," ")+" UTC";
const keys = ["height","id","timestamp","tx_count"];
const same = (a,b) => keys.every(k => a[k] === b[k]);

function normalize(data) {
  if (!Array.isArray(data) || data.length < 10) throw Error("Short window");
  const rows = data.slice(0,10);
  if (rows.some((r,i) => !r || typeof r.id !== "string" || !/^[0-9a-f]{64}$/.test(r.id) ||
      ["height","timestamp","tx_count"].some(k => !Number.isSafeInteger(r[k]) || r[k] <= 0) ||
      r.height !== rows[0].height-i) || new Set(rows.map(r=>r.id)).size !== 10)
    throw Error("Invalid or nonconsecutive records");
  return rows.map(r => Object.fromEntries(keys.map(k=>[k,r[k]])));
}

async function read(url) {
  const ctrl = new AbortController(), started = performance.now();
  const timer = setTimeout(()=>ctrl.abort(),10000);
  const elapsed = () => Math.round(performance.now()-started);
  try {
    const res = await fetch(url,{signal:ctrl.signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
    if (!res.ok) return {error:"HTTP "+res.status,ms:elapsed()};
    const raw = await res.text();
    if (raw.length > 262144) return {error:"Response too large",ms:elapsed()};
    return {blocks:normalize(JSON.parse(raw)),ms:elapsed()};
  } catch(e) {
    const error = ctrl.signal.aborted ? "Timed out" : e instanceof TypeError ? "Network or browser error" :
                  e instanceof SyntaxError ? "Invalid response" : e.message;
    return {error,ms:elapsed()};
  } finally {clearTimeout(timer);}
}

function compare(results,now) {
  const maps = results.map(r => new Map((r.blocks||[]).map(b=>[b.height,b])));
  const tips = results.filter(r=>r.blocks).map(r=>r.blocks[0]);
  const heights = [...new Set(maps.flatMap(m=>[...m.keys()]))].sort((a,b)=>b-a);
  const rows = heights.map(h=>{
    const [a,b] = maps.map(m=>m.get(h));
    return [h,a?.tx_count,b?.tx_count,!a || !b ? "One source" : same(a,b) ? "Matched" : "Conflict"];
  });
  const shared = rows.filter(row=>row[3]!=="One source").length;
  const conflicts = rows.filter(row=>row[3]==="Conflict").length;
  const reasons = [];
  if (!tips.length) reasons.push("Neither provider returned a usable window. Check connectivity or inspect the Python run.");
  if (tips.length === 1) reasons.push("Only one provider returned a usable window. Wait for a second source.");
  if (conflicts) reasons.push("At least one shared block has conflicting fields. Download the JSON to compare records.");
  if (tips.length===2 && !shared) reasons.push("The windows do not overlap.");
  if (tips.length===2 && tips[0].height!==tips[1].height) reasons.push("The tips differ. Recheck after the next refresh.");
  if (tips.some(t=>now-t.timestamp>3600)) reasons.push("A tip timestamp is over an hour old. This can also reflect a long block interval.");
  if (tips.some(t=>t.timestamp-now>600)) reasons.push("A tip timestamp is over ten minutes ahead. Check the clock.");
  const status = !tips.length ? "unavailable" : reasons.length ? "review" : "aligned";
  return {status,reasons,rows,shared,conflicts};
}

let report, paused=false, busy=false, due=0, lastGood="", failures=0;
function render(results,ms) {
  const {status,reasons,rows,shared,conflicts}=compare(results,Math.floor(ms/1000));
  report = {checked_utc:utc(ms),status,reasons,shared,conflicts,
    sources:Object.fromEntries(results.map((r,i)=>[names[i],r]))};
  el("screen").dataset.state=status;
  set("state",status==="aligned"?"Feeds aligned":status==="review"?"Review needed":"Unavailable");
  set("last","Checked "+utc(ms));
  set("decision",status==="aligned"?"Both APIs agree on all ten blocks.":status==="review"?"Hold the update for review.":"No current comparison.");
  set("reason",reasons.join(" ")||"Both providers report the same block IDs, timestamps and transaction counts at every height in this window.");
  if (status==="aligned") lastGood=utc(ms);
  set("prior",status!=="aligned" && lastGood?"Last aligned "+lastGood:"");
  results.forEach((r,i)=>{
    const tip=r.blocks?.[0];
    set("ms"+i,r.ms+" ms");
    set("tip"+i,tip?"#"+fmt(tip.height):"Unavailable");
    set("detail"+i,tip?fmt(tip.tx_count)+" tx  ·  "+(tip.timestamp<8640000000000?utc(1000*tip.timestamp):"Invalid time"):r.error);
  });
  set("caption",rows.length ? shared+" shared heights · "+conflicts+" conflicts. Counts come from block summaries. Scroll across to compare both feeds." : "No rows to display. Failed requests are included in the JSON report.");
  el("heights").replaceChildren(...rows.map(row=>{
    const tr=document.createElement("tr");
    row.forEach(v=>{const td=tr.insertCell();td.textContent=v==null?"—":typeof v==="number"?fmt(v):v;});
    tr.lastChild.className=row[3]==="Matched"?"matched":"warn";
    return tr;
  }));
  el("export").disabled=false;
}
async function refresh() {
  if (busy || document.hidden) return;
  busy=true;
  el("refresh").disabled=true;
  set("refresh","Checking…");
  set("clock","Requesting both sources…");
  try {
    const results=await Promise.all(urls.map(read));
    failures=results.some(r=>r.error)?Math.min(failures+1,3):0;
    render(results,Date.now());
  } finally {
    due=Date.now()+60000*2**failures;
    busy=false;
    el("refresh").disabled=false;
    set("refresh","Check now");
    tick();
  }
}
function tick(){
  if (busy || document.hidden) return;
  if (!paused && Date.now()>=due) {refresh(); return;}
  set("clock",paused?"Automatic checks paused":(failures?"Retry in ":"Next check in ")+Math.ceil((due-Date.now())/1000)+"s");
}
function init(){
  el("refresh").onclick=refresh;
  el("pause").onclick=()=>{
    paused=!paused;
    el("pause").setAttribute("aria-pressed",String(paused));
    set("pause",paused?"Resume":"Pause"); tick();
  };
  el("export").onclick=()=>{
    if(!report) return;
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
    link.download="bitcoin-feeds-"+report.checked_utc.slice(0,19).replace(/\D/g,"")+".json";
    link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  document.addEventListener("visibilitychange",tick);
  setInterval(tick,1000);
  tick();
}
if (typeof document!=="undefined") init();
if (typeof module!=="undefined") module.exports={compare,normalize};
