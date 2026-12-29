const el=id=>document.getElementById(id);
let symbol='BTC-USD',source='incoming',timer=null;
const clock=i=>'0'+Math.floor(i/12)+':'+String(i%12*5).padStart(2,'0');
const remedies={missing:'Request backfill',invalid:'Reject non-finite value',conflict:'Quarantine both prices',duplicate:'Keep one matching price'};
const descriptions={HEALTHY:'Clean window',WATCH:'Wait for confirmation',OPEN:'Queue incident alert',MUTED:'Suppress repeat alert',RESOLVED:'Queue recovery notice'};
const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
function draw(){
 const report=bundles[symbol][source], values=report.values, issues=report.issues;
 const plot=el('plot'),w=Math.max(280,Math.round(plot.getBoundingClientRect().width)),h=w<600?190:230;
 const prices=values.filter(v=>v!==null).map(Number),low=Math.min(...prices),hi=Math.max(...prices);
 const X=i=>64+i*(w-86)/47,Y=n=>h-35-(n-low)*(h-58)/(hi-low||1);
 let s='<defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#46b8a1" stop-opacity=".28"/><stop offset="1" stop-color="#46b8a1" stop-opacity=".01"/></linearGradient></defs>';
 for(let i=0;i<=3;i++){
   const v=low+i*(hi-low)/3, y=Y(v);
   s+='<path d="M64 '+y+' H'+(w-12)+'" stroke="#e4e9f1"/><text x="55" text-anchor="end" y="'+(y+4)+'">'+fmt(Math.round(v))+'</text>';
 }
 for(let i=0;i<48;i+=w<550?12:6)s+='<text x="'+X(i)+'" y="'+(h-7)+'" text-anchor="middle">'+clock(i)+'</text>';
 let run=[];
 function finish(){
   if(!run.length)return;
   let line=run.map(i=>X(i)+','+Y(+values[i])).join(' ');
   s+='<polygon fill="url(#fill)" points="'+X(run[0])+','+(h-30)+' '+line+' '+X(run.at(-1))+','+(h-30)+'"/><polyline points="'+line+'" stroke="#007b70" stroke-width="2.5" fill="none" stroke-linejoin="round"/>';run=[];
 }
 values.forEach((v,i)=>{if(v===null)finish();else run.push(i)});finish();
 values.forEach((v,i)=>{
   const issue=issues.find(q=>q.slot===i),x=X(i);
   if(v===null)s+='<rect x="'+(x-Math.max(2,(w-86)/108))+'" y="11" width="'+Math.max(4,(w-86)/54)+'" height="'+(h-40)+'" rx="2" fill="#ffe1d5"/><path stroke="#cf512a" stroke-dasharray="3 4" d="M'+x+' 12V'+(h-30)+'"/>';
   else s+='<circle cx="'+x+'" cy="'+Y(+v)+'" r="'+(issue?4.8:2.2)+'" fill="'+(issue?'#d39b1e':'#007b70')+'"/>';
   s+='<rect x="'+(x-(w-86)/94)+'" y="5" width="'+((w-86)/47)+'" height="'+(h-30)+'" fill="transparent"><title>'+clock(i)+' UTC · '+(v?'$'+fmt(v):'excluded')+(issue?' · '+issue.kind:'')+'</title></rect>';
 });
 plot.setAttribute('viewBox','0 0 '+w+' '+h);plot.innerHTML=s;
}
function showEvents(n,playing){
 const items=bundles[symbol].events.slice(0,n);
 el('events').innerHTML=items.map((e,i)=>'<li class="'+(playing&&i===n-1?'latest':'')+'"><time>'+e.time.slice(11,16)+'</time><b class="'+e.state.toLowerCase()+'">'+e.state+'</b><span>'+descriptions[e.state]+'</span></li>').join('');
 el('summary').textContent=items.filter(e=>['OPEN','RESOLVED'].includes(e.state)).length+' messages queued · '+n+' of 6 checks · UTC';
 el('play').textContent=playing?'Skip to end':'▶ Replay';
}
function stop(){clearInterval(timer);timer=null;showEvents(6,false)}
if(el('play'))el('play').onclick=()=>{if(timer)return stop();let n=1;showEvents(n,true);timer=setInterval(()=>{n++;if(n===6)stop();else showEvents(n,true)},800)};
function render(){
 const report=bundles[symbol][source], list=report.issues;
 const metrics=[['Rows read',report.rows],['Valid slots',report.accepted+' / 48'],['Coverage',(report.accepted/48*100).toFixed(1)+'%'],['Findings',list.length]];
 el('metrics').innerHTML=metrics.map(([k,v],i)=>'<div><small>'+k+'</small><strong class="'+(i===3?(v?'bad':'good'):'')+'">'+v+'</strong></div>').join('');
 el('status').textContent=list.length?'Review required':'All checks passed';el('status').className=list.length?'bad':'good';
 el('count').textContent=list.length+' findings';
 el('findings').innerHTML=list.length?'<table><thead><tr><th>UTC</th><th>Finding</th><th>Handling</th></tr></thead><tbody>'+list.map(q=>'<tr><td>'+clock(q.slot)+'</td><td>'+q.kind+'</td><td>'+remedies[q.kind]+'</td></tr>').join('')+'</tbody></table>':'<p class="clean">All 48 slots contain one valid observation.</p>';
 document.querySelectorAll('[data-key]').forEach(b=>b.setAttribute('aria-pressed',String([symbol,source].includes(b.dataset.key))));
 draw();stop();
}
document.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{if(b.parentElement.id==='market')symbol=b.dataset.key;else source=b.dataset.key;render()});
function saveJson(data,name){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
if(el('download'))el('download').onclick=()=>saveJson(bundles[symbol][source],symbol+'-'+source);
function stats(id, items){
 el(id).innerHTML=items.map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('');
}
let snap=0;
function showPayments(i){
 snap=i;
 document.querySelectorAll('[data-snap]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.snap===i)));
 const report=bundles.wallets[i];
 stats('counts',[['Input rows',report.input_rows],['Repeat removed',report.duplicates],['Events on hold',report.holds.length],['Invoices matched',report.matched+' / '+report.invoices.length]]);
 el('invoices').innerHTML=report.invoices.map(r=>'<tr class="'+(i&&['INV-303','INV-304'].includes(r.invoice)?'latest':'')+'"><td>'+r.invoice+'</td><td>'+r.due+'</td><td>'+r.received+'</td><td>'+r.difference+'</td><td class="'+(r.status==='Matched'?'good':'bad')+'">'+r.status+'</td></tr>').join('');
 el('change').textContent=i?'INV-303 now includes the final 15 tokens. INV-304 has a confirmed transfer of 90. INV-305 is over by 0.000001 and INV-306 still has no eligible transfer.':'INV-303 is short by 15. INV-304 has a pending transfer of 90. Choose “After updates” to check both invoices again.';
 el('holds').innerHTML=report.holds.map(r=>'<tr><td>'+r.event+'</td><td>'+(r.invoice||'—')+'</td><td>'+r.reason+'</td></tr>').join('');
}
document.querySelectorAll('[data-snap]').forEach(b=>b.onclick=()=>showPayments(+b.dataset.snap));
if(el('walletDownload'))el('walletDownload').onclick=()=>saveJson(bundles.wallets[snap],'invoices-'+(snap?'updated':'initial'));
const explanations={
 throttle:'The API asked for a three-second pause. The next attempt returned 503, so the worker waited two more seconds before the successful third attempt.',
 timeout:'The receiver may have accepted the alert. Check its log for event feed-047 before considering a resend. An automatic retry could duplicate the notification.',
 invalid:'The request failed validation. Inspect the payload against the endpoint schema before submitting a corrected request.',
 outage:'Four attempts failed over seven simulated seconds. The worker stops and leaves the job available for investigation.'
};
let at=0;
function showDelivery(n){
 const key=el('scenario').value,report=bundles.delivery[key],log=report.history;
 at=n||log.length;
 const e=log[at-1],history=log.slice(0,at);
 stats('totals',[['Event copies',report.requests],['Jobs queued',report.queued],['Attempts',at],['State',e.state]]);
 el('step').hidden=log.length===1;
 el('step').textContent=at===log.length?'Step through':'Next attempt →';
 el('flow').innerHTML=history.map(r=>'<div class="step '+(r.state==='Delivered'?'done':r.state==='Retry'?'':'hold')+'"><small>Attempt '+r.attempt+' · +'+r.time+'s</small><strong>'+(r.http?'HTTP '+r.http:'Timeout')+'</strong><p>'+(r.wait?'Retry in '+r.wait+'s':r.state)+'</p></div>').join('');
 el('decision').textContent=e.wait?(e.http===429?'The API requested a delay. ':'The service is unavailable. ')+'The next attempt is due at +'+(e.time+e.wait)+'s.':explanations[key];
}
if(el('scenario')){
el('scenario').onchange=()=>showDelivery();
el('step').onclick=()=>showDelivery(at===bundles.delivery[el('scenario').value].history.length?1:at+1);
el('logDownload').onclick=()=>saveJson(bundles.delivery[el('scenario').value],'webhook-'+el('scenario').value);
showDelivery();
}
if(el('invoices'))showPayments(0);
if(el('plot')){window.addEventListener('resize',draw);render()}
if(el('replyText')){
 const routes={'#prices':'market.html','#wallets':'payments.html','#delivery':'webhooks.html','#bitcoin':'bitcoin.html'};
 function legacy(){if(Object.hasOwn(routes,location.hash))location.replace(routes[location.hash])}
 legacy();window.addEventListener('hashchange',legacy);
 const replies={en:el('replyText').textContent,zh:'我查到了发票 INV-304 对应的 90 枚代币转账。由于还在等待网络确认，发票暂时显示未结清。请先不要重复付款。我会在数据更新后再次核对，确认匹配后告知你。',ja:'請求書 INV-304 に対応する 90 トークンの送金記録を確認しました。現在はネットワークの確定待ちのため、請求書は未払いと表示されています。再度送金する必要はありません。次回のデータ更新時に照合し、結果をお知らせします。'};
 const buttons=document.querySelectorAll('[data-language]');
 buttons.forEach(b=>b.onclick=()=>{buttons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));el('replyText').lang=b.dataset.language;el('replyText').textContent=replies[b.dataset.language]});
}
if(el('blockPlot')){
 const data=bundles.blocks,rows=data.source,svg=el('blockPlot'),probe=el('probe');
 const utc=r=>new Date(r.timestamp*1000).toISOString().slice(0,19).replace('T',' ');
 let run='broken';
 function inspect(){
   const r=rows[+probe.value-839970],gap=r.height===840000&&run==='broken';
   el('reading').textContent='Block '+fmt(r.height)+'   ·   '+(gap?'Missing in this copy · '+fmt(r.tx_count)+' transactions in the source':fmt(r.tx_count)+' transaction'+(r.tx_count===1?'':'s')+'   ·   '+utc(r)+' UTC   ·   '+fmt(r.weight)+' weight units');
   probe.setAttribute('aria-valuetext',el('reading').textContent);
   svg.querySelectorAll('rect[data-index]').forEach(rect=>{
     const h=+rect.dataset.index;
     rect.setAttribute('fill',h===+probe.value?'#ca5120':h===840000&&run==='broken'?'#f9baa7':h<840000?'#a9a7de':'#524baf');
   });
 }
 function graph(){
   const w=Math.max(260,Math.round(svg.getBoundingClientRect().width)),h=w<530?165:224,b=(w-50)/60;
   let drawing='';
   for(let n=0;n<=6000;n+=2000){
     const y=h-n/6000*(h-14);
     drawing+='<path d="M38 '+y+'H'+(w-4)+'" stroke="#dfe1ef"/><text x="28" y="'+(y+4)+'" text-anchor="end">'+(n?n/1000+'k':'0')+'</text>';
   }
   rows.forEach((r,i)=>{
      const x=38+i*b,gap=run==='broken'&&i===30,bar=gap?0:Math.max(4,(h-14)*r.tx_count/6000);
      if(gap)drawing+='<path d="M'+(x+b/2)+' 12V'+h+'" stroke="#ce4f24" stroke-width="2" stroke-dasharray="4 4"/>';
      drawing+='<rect data-index="'+r.height+'" x="'+x+'" y="'+(h-bar)+'" width="'+(b*.8)+'" height="'+bar+'" rx="'+Math.min(3,b/3)+'"><title>'+fmt(r.height)+' · '+(gap?'missing':fmt(r.tx_count))+'</title></rect>';
      if([0,30,59].includes(i))drawing+='<text x="'+x+'" y="'+(h+21)+'" text-anchor="'+(i===0?'start':i===30?'middle':'end')+'">'+fmt(r.height)+'</text>';
   });
   svg.setAttribute('viewBox','0 0 '+w+' '+(h+29));svg.innerHTML=drawing;
   inspect();
 }
 function runCheck(key){
   run=key;
   const broken=key==='broken',audit=data[key];
   document.querySelectorAll('[data-run]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.run===key)));
   stats('blockCounts',[['Rows',audit.rows],['Unique blocks',audit.accepted],['Raw transactions',fmt(broken?data.rawTotal:audit.transactions)],['Export',audit.ready?'Ready':'On hold']]);
   el('blockWhy').textContent=broken?'The copy repeats 839,999 with 2,328 transactions and skips 840,000 with 3,050. The difference is 722. Only 59 unique heights remain.':'All 60 heights are present once. The source totals 226,616 transactions. Block 839,972 is unusually small and agrees with the second source.';
   el('compare').innerHTML=[29,30,31].map(i=>{
     const fault=broken&&i===30,r=rows[fault?29:i];
     return '<tr><td>'+(i+1)+'</td><td>'+fmt(rows[i].height)+'</td><td>'+fmt(r.height)+'</td><td>'+fmt(r.tx_count)+'</td><td class="'+(fault?'bad':'good')+'">'+(fault?'Duplicate · hold':'Keep')+'</td></tr>';
   }).join('');
   graph();
 }
 probe.oninput=inspect;
 function point(n){probe.value=n;inspect()}
 el('outlier').onclick=()=>point(839972);el('boundary').onclick=()=>point(840000);
 svg.onclick=e=>{const r=svg.getBoundingClientRect();point(839970+Math.max(0,Math.min(59,Math.floor((e.clientX-r.left-38)*60/(r.width-50)))))};
 el('records').innerHTML=rows.map(r=>'<tr><td>'+fmt(r.height)+'</td><td>'+utc(r)+'</td><td>'+fmt(r.tx_count)+'</td><td>'+fmt(r.weight)+'</td></tr>').join('');
 el('blockSave').onclick=()=>saveJson({mode:run,...data[run],rawTransactions:run==='broken'?data.rawTotal:data.clean.transactions},'block-audit-'+run);
 document.querySelectorAll('[data-run]').forEach(b=>b.onclick=()=>runCheck(b.dataset.run));
 window.addEventListener('resize',graph);runCheck('broken');
}
