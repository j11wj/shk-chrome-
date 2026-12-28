const $=id=>document.getElementById(id),rtlText=t=>String(t).replace(/\d+(?:[-:/.,]\d+)*/g,v=>'\u2066'+v+'\u2069'),note=trackEvent;
const states=['حاضر','غائب','إجازة','منقول','للمراجعة'],header=['تاريخ الدوام','القسم','الباج','الحالة','الدخول','الخروج','تاريخ الخروج','ملاحظات إضافية'];
// Arabic-Indic and Persian digits share their low four bits with 0-9. Invisible direction marks are dropped.
const digits=s=>String(s).replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g,'').replace(/[\u0660-\u0669\u06f0-\u06f9]/g,x=>x.charCodeAt(0)&15);
function ensure(v,msg){if(!v)throw Error(msg)}
function parse(text){
 const sep=[',',';','\t'].find(x=>text.split('\n')[0].includes(x));
 ensure(sep,'استخدم قالب CSV بترميز UTF-8');
 let lines=[],row=[],field='',q=false;
 text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')+'\n';
 for(let i=0;i<text.length;i++){
 let c=text[i];
 if(c==='"'){if(q&&text[i+1]==='"'){field+='"';i++}else q=!q}
 else if(!q&&(c===sep||c==='\n')){row.push(field.trim());field='';if(c==='\n'){if(row.some(Boolean))lines.push(row);row=[]}}
 else field+=c
 }
 ensure(!q&&lines.length>1,'ملف فارغ أو اقتباس غير مغلق');
 return fromTable(lines)
}
function refresh(){$('ready').checked=false;update()}
function panel({date='',dept='',rows=[[]]},defer=false){
 let p=document.createElement('article');
 p.innerHTML='<div class=dept><input type=checkbox checked aria-label="تحديد القسم"><input type=text placeholder="اسم القسم" aria-label="اسم القسم"> <label>يوم الدوام <input type=date aria-label="يوم الدوام"></label> <button>إزالة القسم</button></div><details dir=rtl open><summary></summary><div><table dir=rtl><thead><tr><th>الباج</th><th>الحالة</th><th>الدخول</th><th>الخروج</th><th>المدة</th><th>الملاحظات</th><th>إجراء</th></tr></thead><tbody></tbody></table></div><button>إضافة موظف</button></details>';
 const [,name,d]=p.querySelectorAll('input'),body=p.querySelector('tbody'),[del,add]=p.querySelectorAll('button');
 name.value=dept;d.value=date;
 function count(){p.querySelector('summary').textContent='مراجعة '+body.rows.length+' سجل';refresh()}
 function insert([id='',state='للمراجعة',a='',b='',n='']){
 let r=body.insertRow();r.innerHTML='<td><input type=text inputmode=numeric dir=ltr></td><td><select dir=rtl>'+states.map(x=>'<option>'+x+'</option>').join('')+'</select></td><td><input type=time></td><td><input type=time></td><td class=duration></td><td><input type=text placeholder="ملاحظة إضافية"></td><td><button>حذف</button></td>';
 let fields=r.querySelectorAll('input,select');[id,state,a,b,n].forEach((v,i)=>fields[i].value=v);
 fields.forEach((v,i)=>v.setAttribute('aria-label',['الباج','الحالة','الدخول','الخروج','الملاحظات'][i]));
 r.querySelector('button').onclick=async()=>{if(!await askRemoval('السجل',fields[0].value?'باج '+fields[0].value:'سجل بلا باج',1))return;r.remove();count();add.focus({preventScroll:true})};
 }
 rows.forEach(insert);add.onclick=()=>{resetFilter();insert([]);count();body.lastElementChild.querySelector('input').focus()};del.onclick=async()=>{if(await askRemoval('القسم',name.value||'قسم بلا اسم',body.rows.length)){p.remove();syncCards();refresh()}};
 $('panels').append(p);if(!defer)count()
}
document.oninput=e=>{if(!['ready','find','filter','files'].includes(e.target.id))refresh()};
$('add').onclick=()=>{openRecords();resetFilter();panel({date:$('from').value});$('panels').lastChild.querySelector('input[type=text]').focus()};
async function importBatch(files){
 refresh();resetFilter();
 const lock=[...document.querySelectorAll('button,input,select')].filter(e=>!e.disabled&&!e.closest('#trackCard,#trackDialog'));
 lock.forEach(e=>e.disabled=true);

 try{
 scanStatus('');
 const {groups,errors}=await ingest(files);
 for(const e of errors)note('تعذر استيراد '+e,true);
 if(errors.length)scanStatus('لم تُستورد: '+errors.join(' — '));
 if(!groups.length)return;
 for(let g of groups){
 if(g.date&&(!$('from').value||g.date<$('from').value))$('from').value=g.date;
 if(g.date&&(!$('to').value||g.date>$('to').value))$('to').value=g.date;
 panel(g,true);$('panels').lastElementChild.fileCard=attached.get(g.file);sourceInfo(g)
 }
 finishFiles(files,true);note('تمت إضافة '+groups.length+' جداول. راجع تواريخ الأقسام.');
 const filled=groups.reduce((n,g)=>n+(g.filled||0),0);
 if(filled)note('مُلئ وقت الدخول حسب المناوبة في '+filled+' سجل لأنه غير مكتوب في الملف.');
 for(const g of groups)if(!g.source)for(const [i,msg] of g.issues)note('الباج '+(g.rows[i][0]||'الفارغ')+' يحتاج مراجعة. '+msg,true)
 }catch(err){note(err.message,true);scanStatus(err.message)}finally{finishFiles(files,false);enableRemoval(files);lock.forEach(e=>e.disabled=false);refresh();syncCards()}
};
// One message per record, '' when it is complete. Incomplete records are held and do not block the others.
function problems(records,start,end){
 ensure(start&&end&&start<=end,'حدد نطاق التقرير');
 const seen=new Map(),key=r=>r[0]+'/'+r[2];
 for(const r of records)seen.set(key(r),(seen.get(key(r))||0)+1);
 return records.map(r=>{
  const [date,dept,id,state,a,b]=r;
  if(!dept||!(date>=start&&date<=end))return 'راجع اسم القسم والتاريخ';
  if(!/^\d+$/.test(id)||!states.slice(0,4).includes(state))return 'راجع الباج والحالة';
  if(seen.get(key(r))>1)return 'الباج مكرر في الملف لنفس اليوم';
  return (state==='حاضر'?(a&&b&&a!==b):(!a&&!b))?'':'راجع ساعات الدخول والخروج'
 })
}
function completeRecords(records){
 ensure(records.length,'اختر قسماً يحتوي على سجلات');
 const bad=problems(records,$('from').value,$('to').value),list=records.filter((_,i)=>!bad[i]);
 ensure(list.length,'لا يوجد سجل مكتمل. '+(bad.find(Boolean)||''));
 return list
}
function plan(records,start,end,limit=200){
 ensure([50,100,200].includes(limit),'سعة غير صالحة');
 ensure(start&&end&&start<=end,'حدد نطاق التقرير');
 ensure(records.length,'اختر قسماً يحتوي على سجلات');
 const seen=new Map(),groups=new Map();
 for(let [date,dept,id,state,a,b,out,memo] of records){
 ensure(dept&&date>=start&&date<=end,'راجع اسم القسم والتاريخ '+dept+' '+date);
 ensure(/^\d+$/.test(id)&&states.slice(0,4).includes(state),'راجع الباج والحالة في '+dept+' '+id);
 let key=date+'/'+id;
 ensure(!seen.has(key),'الباج '+id+' مكرر يوم '+date+' في '+seen.get(key)+' و'+dept);
 seen.set(key,dept);
 ensure(state==='حاضر'?(a&&b&&a!==b):(!a&&!b),'راجع ساعات الباج '+id+' في '+dept);
 key=JSON.stringify([date,dept,state,a,b,memo]);
 if(!groups.has(key))groups.set(key,[]);
 groups.get(key).push(id)
 }
 let jobs=[];
 for(let [key,ids] of groups){
 let [date,dept,...args]=JSON.parse(key);
 for(let i=0;i<ids.length;i+=limit)jobs.push({date,dept,args,ids:ids.slice(i,i+limit)})
 }
 return jobs
}
function collect(skipEmpty=false){
 let records=[];
 for(let p of document.querySelectorAll('article')){
 let [use,name,d]=p.querySelectorAll('input');if(!use.checked)continue;
 if(skipEmpty&&!p.querySelector('tbody tr'))continue;
 ensure(p.querySelector('tbody tr'),'قسم فارغ '+name.value);
 for(let r of p.querySelectorAll('tbody tr')){
 let [id,state,a,b,n]=[...r.querySelectorAll('input,select')].map(x=>x.value.trim());
 records.push([d.value,name.value.trim(),digits(id),state,a,b,a&&b&&d.value?new Date(d.valueAsNumber+(a>b?86400000:0)).toISOString().slice(0,10):'',n])
 }
 }
 return records
}
let tabId,cancelled=false;
window.addEventListener('beforeunload',e=>{if($('panels').childElementCount||$('attachments').childElementCount)e.preventDefault()});
globalThis.chrome?.runtime?.onMessage?.addListener((msg,sender)=>{if(sender.tab?.id===tabId&&msg.stage)note(msg.stage)});
$('report').onclick=()=>{if($('from').value&&$('to').value>=$('from').value)window.open('https://accounts.shkreports.com/hr/attendance-daily/?startDate='+$('from').value+'&endDate='+$('to').value+'&fingerprintStatus=all&deptType=ppp&limit=200&page=1','_blank','noopener')};
$('stop').onclick=()=>{cancelled=true;if(tabId)chrome.tabs.remove(tabId).catch(()=>{});note('طلب إيقاف. راجع آخر دفعة.')};
for(let action of ['run','export'])$(action).onclick=async()=>{

 try{
 if(action==='export'){
 const records=collect(true);
 ensure(records.length,'اختر قسماً يحتوي على سجلات');
 let csv=[header,...records].map(row=>row.map(x=>'"'+x.replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
 let link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));link.download='SHK-departments.csv';link.click();
 try{plan(collect(),$('from').value,$('to').value,Number($('capacity').value))}catch(e){note('صُدّر الملف وفيه سجلات غير مكتملة. '+e.message,true)}
 return
 }
 const records=collect(),jobs=plan(completeRecords(records),$('from').value,$('to').value,Number($('capacity').value));
 ensure($('ready').checked,'أكد المراجعة أولاً');
 if(await ask(jobs)){
  ensure(signature(collect())===signature(records),'تغيّرت البيانات. راجعها قبل الحفظ');
  resetFilter();await execute(jobs)
 }
 }catch(e){note(e.message,true)}
};
// Two lists kept until the page closes, so several saves end up in one file each:
// badges not found in the system, and records whose save failed or was not confirmed.
const absent=new Map(),failures=new Map(),lists=[
 {map:absent,button:'absentExport',label:'تصدير الباجات غير الموجودة',sheet:'باجات غير موجودة',file:'باجات-غير-موجودة-'},
 {map:failures,button:'failExport',label:'تصدير أخطاء الحفظ',sheet:'أخطاء الحفظ',file:'أخطاء-الحفظ-'}
];
function showLists(){for(const {map,button,label} of lists){$(button).hidden=!map.size;$(button).textContent=label+' ('+map.size+')'}}
function exportList({map,sheet,file}){
 const list=[...map.values()].sort((x,y)=>x[2].localeCompare(y[2])||x[1].localeCompare(y[1],'ar')||x[0]-y[0]);
 const rows=list.map((r,i)=>[i+1,/^[1-9]\d{0,14}$/.test(r[0])?Number(r[0]):r[0],...r.slice(1)]),days=[...new Set(list.map(r=>r[2]))];
 saveBlob(writeXlsx([['ت','رقم الباج','القسم','تاريخ الدوام','الحالة','الدخول','الخروج','ملاحظات','السبب'],...rows],[6,12,38,14,12,10,10,32,60],sheet),file+days[0]+(days.length>1?'-إلى-'+days.at(-1):'')+'.xlsx')
}
for(const l of lists)$(l.button).onclick=()=>exportList(l);
// Opens one batch in a tab and runs the driver there. Returns null when stopped by the user.
async function runBatch({date,args,ids},mode){
 const url='https://accounts.shkreports.com/hr/attendance-daily/?'+new URLSearchParams({startDate:date,endDate:date,fingerprintStatus:'all',deptType:'ppp',limit:200,page:1});
 try{
  const tab=await chrome.tabs.create({url:url+'&search='+encodeURIComponent(ids.join(',')),active:true});tabId=tab.id;
  let loaded=false;
  for(let i=0;i<120&&!cancelled;i++){
   await new Promise(r=>setTimeout(r,250));const t=await chrome.tabs.get(tabId);
   if(t.status==='complete'&&t.url?.startsWith('https://accounts.shkreports.com/hr/attendance-daily')){loaded=true;break}
  }
  if(cancelled)return null;
  if(!loaded)return {error:'لم يُفتح التقرير. تحقق من تسجيل الدخول والاتصال',offline:true};
  const [out]=await chrome.scripting.executeScript({target:{tabId},func:operate,args:[ids,date,date,date,...args,mode]});
  // No answer after the driver started means the save may have been sent.
  return cancelled?null:out?.result||{error:'لم يصل تأكيد من الصفحة',sent:true}
 }catch(e){return cancelled?null:{error:e.message,sent:true}}
 finally{if(tabId)await chrome.tabs.remove(tabId).catch(()=>{});tabId=null}
}
// A failed batch never stops the rest. Unsent batches are tried once more at the end in groups of 10; what still fails is listed.
async function execute(list){
 const jobs=[...list],before=new Set([...absent.keys(),...failures.keys()]);let done=0,saved=0,cap=20,offline=0,stopped='';
 $('progress').max=jobs.length;$('progress').value=0;
 const controls=[...document.querySelectorAll('input,button,select')].filter(e=>!e.disabled&&!e.closest('#trackCard,#trackDialog'));
 controls.forEach(e=>e.disabled=true);$('stop').disabled=false;cancelled=false;
 const put=(map,{date,dept,args},ids,why)=>{for(const id of ids)map.set(date+'/'+id,[id,dept,date,...args,why])};
 const drop=(map,date,ids)=>{for(const id of ids)map.delete(date+'/'+id)};
 let home;try{
 home=await chrome.tabs.getCurrent();
 for(const job of jobs){
  if(cancelled)break;
  const {date,dept,args,ids,again,retry}=job,name='الدفعة '+(done+1);
  $('progressText').textContent=name+' من '+jobs.length+' · '+dept;
  note(name+' · '+dept+' · '+date+' · '+args.join(' ')+' · '+ids.length+' سجل');
  let out=await runBatch(job,'commit');
  if(!out)break;
  if(!out.ok&&out.missing?.length){
   const {missing}=out,rest=ids.filter(id=>!missing.includes(id));
   drop(failures,date,missing);
   if(again){
    put(absent,job,missing,/مكرر/.test(out.error)?'مكرر في تقرير النظام':'غير موجود في تقرير النظام');
    note('لم يُحفظ لأنه غير موجود أو مكرر في تقرير '+date+' · '+dept+' · '+missing.join('، '),true)
   }else{
    put(absent,job,missing,'لم يظهر في البحث الأول، وتوقف التنفيذ قبل إعادة البحث');
    note('لم يظهر '+missing.length+' باج في التقرير. سيُحفظ الباقي ثم يُعاد البحث عنها.');
    for(let k=0;k<missing.length;k+=cap)jobs.push({date,dept,args,ids:missing.slice(k,k+cap),again:true})
   }
   if(rest.length)jobs.splice(done+1,0,{...job,ids:rest})
  }else if(!out.ok&&out.cap>0&&out.cap<ids.length){
   // The site allows fewer selected rows. Nothing was sent, so split this and all later batches.
   const most=out.cap,left=[job,...jobs.splice(done+1)];cap=Math.min(cap,most);
   for(const j of left)for(let k=0;k<j.ids.length;k+=most)jobs.push({...j,ids:j.ids.slice(k,k+most)});
   note('الموقع يسمح بتحديد '+most+' كحد أقصى. قُسّمت الدفعات الباقية تلقائياً.')
  }else if(!out.ok&&!out.sent){
   note('خطأ في '+name+' · '+out.error,true);
   put(failures,job,ids,'لم يُحفظ · '+out.error);drop(absent,date,ids);
   if(!retry)for(let k=0;k<ids.length;k+=10)jobs.push({...job,ids:ids.slice(k,k+10),retry:true});
   offline=out.offline?offline+1:0;
   if(offline>=3){stopped='تعذر فتح التقرير ثلاث مرات متتالية. تحقق من تسجيل الدخول والاتصال';break}
  }else{
   // Sent, or possibly sent: the report decides, and only the records that do not match are listed.
   offline=0;drop(absent,date,ids);
   if(out.ok)note(out.ok);else note('خطأ في '+name+' · '+out.error,true);
   const doubt=out.ok?'':out.error+' · ';
   put(failures,job,ids,'لم يتأكد الحفظ، راجعه في النظام · '+doubt+'توقف التنفيذ قبل التحقق');
   out=await runBatch(job,'audit');
   if(out&&!out.ok&&!out.bad?.length)out=await runBatch(job,'audit');
   if(!out)break;
   const bad=new Map(out.bad||[]);
   if(!out.ok&&!bad.size)for(const id of ids)bad.set(id,out.error);
   for(const id of ids)if(bad.has(id))put(failures,job,[id],'لم يتأكد الحفظ، راجعه في النظام · '+doubt+bad.get(id));else{drop(failures,date,[id]);saved++}
   if(bad.size)note('لم يتأكد حفظ '+bad.size+' من '+ids.length+' في '+name+' · '+[...bad.keys()].join('، '),true);else note(out.ok)
  }
  $('progress').max=jobs.length;$('progress').value=++done
 }
 if(stopped)for(const job of jobs.slice(done))if(!job.again)put(failures,job,job.ids,'لم يُنفذ · '+stopped);
 if(cancelled)note('أُوقفت العملية بطلبك. راجع آخر دفعة في التقرير.');
 else if(stopped)note('توقف التنفيذ. '+stopped,true);
 else note('اكتمل التنفيذ · تأكد حفظ '+saved+' سجل',!!(absent.size||failures.size))
 }catch(e){stopped=e.message;note('توقف التنفيذ. '+e.message,true)}
 finally{
  if(home)await chrome.tabs.update(home.id,{active:true}).catch(()=>{});
  $('progressText').textContent=(cancelled||stopped?'توقف التنفيذ':'اكتمل التنفيذ')+' · '+done+' من '+jobs.length+' · تأكد حفظ '+saved+' سجل'+(absent.size?' · باجات غير موجودة '+absent.size:'')+(failures.size?' · أخطاء '+failures.size:'');
  tabId=null;controls.forEach(e=>e.disabled=false);$('ready').checked=false;$('stop').disabled=true;refresh();showLists();
  for(const l of lists)if([...l.map.keys()].some(k=>!before.has(k)))try{exportList(l);note('نُزّل ملف '+l.sheet+'. عددها '+l.map.size)}catch(e){note('تعذر تنزيل ملف '+l.sheet+'. '+e.message,true)}
 }
}

function askRemoval(kind,label,count){
 const box=$('removeBox');
 if(box.open)return Promise.resolve(false);
 $('removeTitle').textContent='إزالة '+kind+' من المراجعة؟';
 $('removeName').textContent=label;
 $('removeCount').textContent='عدد السجلات المتأثرة '+count;
 box.returnValue='';
 $('keepItem').onclick=$('dismissRemoval').onclick=()=>box.close('cancel');
 $('removeItem').onclick=()=>box.close('remove');
 return new Promise(resolve=>{
  box.addEventListener('close',()=>resolve(box.returnValue==='remove'),{once:true});
  box.showModal();
  $('keepItem').focus()
 })
}
