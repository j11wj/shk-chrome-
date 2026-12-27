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
  if(list()?.closest('[data-testid="virtuoso-scroller"]')!==sc)throw Error('تحدّث الجدول خلال المقارنة');
  for(const tr of list().querySelectorAll('tr[data-item-index]')){
   const cells=tr.querySelectorAll('td'),index=tr.dataset.itemIndex;
   const id=norm(cells[1]?.querySelector('span.font-mono')?.textContent).match(/^#\s*(\d+)$/)?.[1];
   if(!id||!wanted.has(id)||norm(cells[2]?.innerText)!==date)throw Error('نتيجة خارج الباجات أو التاريخ المطلوب');
   const row={id,state:norm(cells[4]?.innerText),shift:norm(cells[3]?.innerText)};
   if(found.has(index)&&JSON.stringify(found.get(index))!==JSON.stringify(row))throw Error('تغيّرت النتائج أثناء القراءة');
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
function readHours(label){
 const times=[];
 const re=/(\d{1,2})(?::(\d{2}))?\s*(صباحاً|مساءً|صباحا|مساء|ص|م|am|pm)?/gi;
 for(const [,h,m,s] of label.matchAll(re)){
  let hour=Number(h);
  if(Number(m||0)>59||hour>23||(!s&&!m&&hour<=12))return null;
  if(s){
   if(hour<1||hour>12)return null;
   hour=hour%12+(/^(م|pm)/i.test(s)?12:0)
  }
  times.push(String(hour).padStart(2,'0')+':'+(m||'00'))
 }
 return times.length===2&&times[0]!==times[1]?times:null
}
function compareOne(record,rows){
 const [,,id,want,start,end,,memo]=record;
 const hits=rows.filter(x=>x.id===id);
 const hold=message=>({kind:'hold',message});
 if(hits.length!==1)return hold(hits.length?'مكرر في النظام':'لم يظهر في التقرير');
 const {state,shift}=hits[0];
 const actual=({'إجازة':'إجازة','اجازة':'إجازة','مجاز':'إجازة','في إجازة':'إجازة','منقول':'منقول','نقل':'منقول','حاضر':'حاضر','غائب':'غائب'})[state];
 if(!actual||typeof actual!=='string')return hold('حالة غير مؤكدة · '+state);
 const differences=[];
 if(actual!==want)differences.push('الحالة الحالية '+actual);
 if(want==='حاضر'){
  const t=readHours(shift);
  if(!t&&actual===want)return hold('تعذرت قراءة الوردية · '+shift);
  if(t&&(start!==t[0]||end!==t[1]))differences.push('الوردية الحالية '+t.join(' – '));
 }
 if(differences.length)return {kind:'diff',message:differences.join(' · ')+(memo?' · ستُحفظ الملاحظة':'')};
 // The report does not show notes, so a match is excluded and labelled that its note is not saved.
 return {kind:'same',message:'مطابق · مستبعد'+(memo?' · الملاحظة لن تُحفظ':'')}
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
let comparison=null;
const signature=records=>JSON.stringify([$('from').value,$('to').value,records]);
const differences=records=>records.filter((_,i)=>comparison.results[i].kind==='diff');
function resetCheck(){
 comparison=null;$('ready').checked=false;
 $('checkSummary').textContent='افحص السجلات المحددة قبل الحفظ.';
 for(const row of document.querySelectorAll('tr[data-match]')){delete row.dataset.match;row.querySelector('.matchLabel')?.remove()}
}
function syncCheck(records){
 if(comparison&&(!records||signature(records)!==comparison.key)){resetCheck();if(['same','diff','hold'].includes($('filter').value))$('filter').value='';}
 const ok=comparison&&comparison.results.some(x=>x.kind==='diff');
 if(!ok){$('ready').disabled=true;$('run').disabled=true}
}
function paintCheck(records,results){
 comparison={key:signature(records),results};
 const labels={diff:'مختلف',same:'مطابق',hold:'معلّق'};
 let i=0;
 for(const p of panels())if(p.querySelector('input').checked){
  for(const row of p.querySelectorAll('tbody tr')){
   const {kind,message}=results[i++];row.dataset.match=kind;
   const tag=document.createElement('small');tag.className='matchLabel';tag.textContent=kind==='same'?message:labels[kind]+' · '+rtlText(message);
   row.cells[1].append(tag)
  }
 }
 const count=k=>results.filter(x=>x.kind===k).length;
 $('checkSummary').replaceChildren();
 for(const [key,title] of [['same','مطابق'],['diff','للتعديل'],['hold','معلّق']]){
  const btn=document.createElement('button');
  btn.type='button';btn.dataset.kind=key;btn.textContent=title+' '+count(key);
  btn.disabled=!count(key);btn.onclick=()=>viewRecords(key);
  $('checkSummary').append(btn,document.createTextNode(' '))
 }
 if(!count('diff'))note(count('hold')?'لا توجد اختلافات مؤكدة. راجع المعلّق.':'جميع السجلات مطابقة. لا حاجة للحفظ.')
}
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
  ensure(loaded,'تحقق من تسجيل الدخول إلى نظام الحضور');
  const result=await readReport(date,ids);
  ensure(result?.rows,result?.error||'تعذرت قراءة النظام');
  return result.rows
 }finally{await chrome.tabs.remove(tabId).catch(()=>{});tabId=null;await chrome.tabs.update(home.id,{active:true}).catch(()=>{})}
}
async function checkSystem(records){
 resetCheck();cancelled=false;
 const home=await chrome.tabs.getCurrent();
 const limit=Number($('capacity').value),bad=problems(records,$('from').value,$('to').value),batches=queries(records.filter((_,i)=>!bad[i]),limit);
 const results=new Map(),controls=[...document.querySelectorAll('button,input,select')].filter(e=>!e.disabled&&!e.closest('#trackCard,#trackDialog'));
 controls.forEach(e=>e.disabled=true);$('stop').disabled=false;
 $('progress').max=batches.length;$('progress').value=0;
 try{
 for(const [i,{date,ids}] of batches.entries()){
  if(cancelled)break;
  $('progressText').textContent='قراءة النظام · '+(i+1)+' من '+batches.length;
  note('فحص الدفعة '+(i+1)+' من '+batches.length+' · '+date+' · '+ids.length+' سجل');
  let rows=await fetchReport(date,ids,limit,home);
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
 if(cancelled)return;
 const checked=records.map((r,i)=>bad[i]?{kind:'hold',message:'ناقص في الملف · '+bad[i]}:compareOne(r,results.get(r[0]+'/'+r[2])));
 paintCheck(records,checked);
 const diff=differences(records);
 note($('checkSummary').textContent);
 if(diff.length)note('دفعات الحفظ بعد المقارنة '+plan(diff,$('from').value,$('to').value,limit).length);
 }catch(e){if(!cancelled)throw e}finally{
 controls.forEach(e=>e.disabled=false);$('stop').disabled=true;
 $('progressText').textContent=comparison?'اكتملت المقارنة دون حفظ':'لم تكتمل المقارنة · لم يتم الحفظ';
 refresh()
 }
}
