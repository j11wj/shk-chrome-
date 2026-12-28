// Read-only. This function is serialized by chrome.scripting.
async function inspectAttendance(date,ids){
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const norm=s=>String(s||'').replace(/[\u0660-\u0669\u06f0-\u06f9]/g,d=>d.charCodeAt(0)&15).replace(/[\u200e\u200f\u061c]/g,'').replace(/\s+/g,' ').trim();
 function scope(){
 const url=new URL(location.href),q=url.searchParams;
 if(url.origin!=='https://accounts.shkreports.com'||!/^\/hr\/attendance-daily\/?$/.test(url.pathname)||q.get('startDate')!==date||q.get('endDate')!==date||q.get('search')!==ids.join(','))throw Error('تغيّر البحث أو التاريخ أثناء الفحص')
 }
 try{
 scope();
 const list=()=>document.querySelector('tbody[data-testid="virtuoso-item-list"]');
 let sc;
 for(let n=0;n<65;n++){
  sc=list()?.closest('[data-testid="virtuoso-scroller"]');
  if(sc&&list().querySelector('tr[data-item-index]'))break;
  await sleep(200)
 }
 if(!sc||!list()?.querySelector('tr[data-item-index]'))return {rows:[]};
 const found=new Map(),wanted=new Set(ids);
 sc.scrollTop=0;await sleep(650);
 let idle=0;
 for(let n=0;n<350;n++){
  scope();
  if(list()?.closest('[data-testid="virtuoso-scroller"]')!==sc)throw Error('تحدّث الجدول خلال القراءة');
  for(const tr of list().querySelectorAll('tr[data-item-index]')){
   const cells=tr.querySelectorAll('td'),index=tr.dataset.itemIndex;
   const id=norm(cells[1]?.querySelector('span.font-mono')?.textContent).match(/^#\s*(\d+)$/)?.[1];
   if(!id||!wanted.has(id)||norm(cells[2]?.innerText)!==date)throw Error('نتيجة خارج الباجات أو التاريخ المطلوب');
   const row={id,state:norm(cells[4]?.innerText),shift:norm(cells[3]?.innerText)};
   const old=found.get(index);
   if(old&&(old.id!==id||old.state!==row.state||old.shift!==row.shift))throw Error('تغيّرت النتائج أثناء القراءة');
   // Name is the first line of the employee cell. The punch cell shows --:-- for a missing punch.
   row.name=String(cells[1].innerText||'').split('\n').map(norm).find(x=>x&&!/^#?\s*\d+$/.test(x))?.replace(/\s*#\s*\d+.*$/,'')||'';
   row.punch=norm(cells[5]?.innerText);
   found.set(index,row)
  }
  if(sc.scrollTop+sc.clientHeight>=sc.scrollHeight-2){
   const got=new Set([...found.values()].map(x=>x.id));
   // The site may still be adding rows, so wait at the bottom while badges are missing.
   if(got.size===wanted.size||idle>=10)return {rows:[...found.values()]};
   idle++;{const at=sc.scrollTop;sc.scrollTop=at-60;await sleep(120);sc.scrollTop=at;await sleep(280)}continue
  }
  idle=0;
  sc.scrollTop+=Math.max(40,Math.floor(sc.clientHeight*.62));await sleep(275)
 }
 throw Error('لم تكتمل قراءة الجدول')
 }catch(e){return {error:e.message}}
}
function queries(records,limit){
 const days=new Map(),parts=[];
 for(const [date,,id] of records){
  if(!days.has(date))days.set(date,[]);
  days.get(date).push(id)
 }
 for(const [date,ids] of days)for(let i=0;i<ids.length;i+=limit)parts.push({date,ids:ids.slice(i,i+limit)});
 return parts
}
const signature=records=>JSON.stringify([$('from').value,$('to').value,records]);
// Chrome may not draw a virtual table in a hidden tab, so an incomplete read is repeated with the tab in front.
async function readReport(date,ids){
 const read=async()=>(await chrome.scripting.executeScript({target:{tabId},func:inspectAttendance,args:[date,ids]}))[0]?.result;
 const complete=r=>r?.rows&&ids.every(id=>r.rows.some(x=>x.id===id));
 let result=await read();
 if(!complete(result)&&!cancelled){
  note('القراءة في الخلفية غير مكتملة. إعادة القراءة بعد عرض التبويب.');
  await chrome.tabs.update(tabId,{active:true});await new Promise(r=>setTimeout(r,600));
  result=await read()
 }
 return result
}
// Opens one search in a temporary tab. Returns null when stopped.
async function fetchReport(date,ids,limit,home){
 const url='https://accounts.shkreports.com/hr/attendance-daily/?'+new URLSearchParams({startDate:date,endDate:date,fingerprintStatus:'all',deptType:'ppp',limit,page:1,search:ids.join(',')});
 const tab=await chrome.tabs.create({active:false,url});tabId=tab.id;
 try{
  let loaded=false;
  for(let k=0;k<120&&!cancelled;k++){
   await new Promise(r=>setTimeout(r,250));const t=await chrome.tabs.get(tabId);
   if(t.status==='complete'&&t.url?.startsWith('https://accounts.shkreports.com/hr/attendance-daily')){loaded=true;break}
  }
  if(cancelled)return null;
  if(!loaded)throw Object.assign(Error('تحقق من تسجيل الدخول إلى نظام الحضور'),{fatal:true});
  const result=await readReport(date,ids);
  ensure(result?.rows,result?.error||'تعذرت قراءة النظام');
  return result.rows
 }finally{await chrome.tabs.remove(tabId).catch(()=>{});tabId=null;await chrome.tabs.update(home.id,{active:true}).catch(()=>{})}
}
// A failed search is repeated in smaller groups. What still cannot be read is left out of the rows.
async function readBatch(date,ids,limit,home){
 try{return await fetchReport(date,ids,limit,home)}catch(e){
  if(cancelled)return null;
  if(e.fatal)throw e;
  note('تعذرت قراءة '+ids.length+' باج · '+e.message+'. إعادة المحاولة بمجموعات أصغر.',true)
 }
 const rows=[];let last;
 for(let k=0;k<ids.length&&!cancelled;k+=50){
  const part=ids.slice(k,k+50);
  try{rows.push(...await fetchReport(date,part,limit,home)||[])}catch(e){
   if(cancelled)break;
   if(e.fatal)throw e;
   last=e;
   note('تعذرت قراءة '+part.length+' باج مرة ثانية · '+e.message,true)
  }
 }
 if(cancelled)return null;
 if(last&&!rows.length)throw last;
 return rows
}
// Read-only. Locks the page, reads every record's row and returns null when stopped by the user.
async function readSystem(records){
 cancelled=false;
 const home=await chrome.tabs.getCurrent(),limit=Number($('capacity').value),batches=queries(records,limit),results=new Map();
 const controls=[...document.querySelectorAll('button,input,select')].filter(e=>!e.disabled&&!e.closest('#trackCard,#trackDialog'));
 controls.forEach(e=>e.disabled=true);$('stop').disabled=false;
 $('progress').max=batches.length;$('progress').value=0;
 try{
 for(const [i,{date,ids}] of batches.entries()){
  if(cancelled)break;
  $('progressText').textContent='قراءة النظام · '+(i+1)+' من '+batches.length;
  note('فحص الدفعة '+(i+1)+' من '+batches.length+' · '+date+' · '+ids.length+' سجل');
  let rows=await readBatch(date,ids,limit,home);
  if(!rows)break;
  // A large search can come back short although each badge exists, so the missing ones are searched again in small groups.
  const missing=()=>ids.filter(id=>!rows.some(x=>x.id===id)),first=missing();
  if(rows.length&&first.length&&ids.length>20){
   note('لم يظهر '+first.length+' باج من '+ids.length+'. إعادة البحث عنها بمجموعات صغيرة.');
   for(let k=0;k<first.length&&!cancelled;k+=20){
    try{rows=rows.concat(await fetchReport(date,first.slice(k,k+20),limit,home)||[])}
    catch(e){if(!cancelled)note('تعذرت إعادة البحث عن بعض الباجات. '+e.message,true)}
   }
   if(cancelled)break;
   note('بعد إعادة البحث ظهر '+(first.length-missing().length)+' وبقي '+missing().length)
  }
  if(!rows.length)note('لم يظهر أي سجل ليوم '+date+' حتى بعد عرض التبويب. تأكد من فتح التقرير قبل اعتماد النتيجة.',true);
  for(const id of ids)results.set(date+'/'+id,rows);
  $('progress').value=i+1
 }
 return cancelled?null:results
 }catch(e){if(cancelled)return null;throw e}finally{
 controls.forEach(e=>e.disabled=false);$('stop').disabled=true
 }
}
