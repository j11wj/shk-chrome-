const $=id=>document.getElementById(id),rtlText=t=>String(t).replace(/\d+(?:[-:/.,]\d+)*/g,v=>'\u2066'+v+'\u2069'),note=trackEvent;
const states=['حاضر','غائب','إجازة','منقول','للمراجعة'],header=['تاريخ الدوام','القسم','الباج','الحالة','الدخول','الخروج','تاريخ الخروج','ملاحظات إضافية'];
const digits=s=>s.replace(/[٠-٩]/g,x=>'٠١٢٣٤٥٦٧٨٩'.indexOf(x));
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
 const h=lines.shift(),groups=new Map();
 ensure(header.slice(0,6).every(k=>h.includes(k)),'استخدم عناوين القالب المرفق');
 for(let line of lines){
 ensure(line.length===h.length,'عدد أعمدة غير صحيح');
 let [date,dept,id,state,a,b,out,n]=header.map(k=>line[h.indexOf(k)]||'');
 date=digits(date);id=digits(id);
 // Blank department/date are allowed so exported drafts can be re-imported; plan() still blocks them.
 ensure(!date||(/^\d{4}-\d\d-\d\d$/.test(date)&&!isNaN(Date.parse(date))&&new Date(date).toISOString().startsWith(date)),'راجع القسم والتاريخ YYYY-MM-DD');
 state=({'مجاز':'إجازة','اجازة':'إجازة','نقل':'منقول'})[state]||state;
 ensure(states.includes(state),'حالة غير معروفة للباج '+id);
 [a,b]=[a,b].map(t=>digits(t).replace(/^(\d):/,'0$1:').replace(/^(\d\d:\d\d):00$/,'$1'));
 ensure([a,b].every(t=>!t||/^([01]\d|2[0-3]):[0-5]\d$/.test(t)),'استخدم توقيت 24 ساعة للباج '+id);
 let key=JSON.stringify([date,dept]);
 if(!groups.has(key))groups.set(key,{date,dept,rows:[]});
 groups.get(key).rows.push([id,state,a,b,n]);
 }
 return [...groups.values()]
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
 const groups=await ingest(files);
 if(!groups.length)return;
 for(let g of groups){
 if(g.date&&(!$('from').value||g.date<$('from').value))$('from').value=g.date;
 if(!$('to').value||g.date>$('to').value)$('to').value=g.date;
 panel(g,true);$('panels').lastElementChild.fileCard=attached.get(g.file);sourceInfo(g)
 }
 finishFiles(files,true);note('تمت إضافة '+groups.length+' جداول. راجع تواريخ الأقسام.')
 }catch(err){note(err.message,true);scanStatus(err.message)}finally{finishFiles(files,false);enableRemoval(files);lock.forEach(e=>e.disabled=false);refresh();syncCards()}
};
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
$('report').onclick=()=>{if($('from').value&&$('to').value>=$('from').value)window.open('https://accounts.shkreports.com/hr/attendance-daily/?startDate='+$('from').value+'&endDate='+$('to').value+'&fingerprintStatus=all&deptType=ppp&limit='+$('capacity').value+'&page=1','_blank','noopener')};
$('stop').onclick=()=>{cancelled=true;if(tabId)chrome.tabs.remove(tabId).catch(()=>{});note('طلب إيقاف. راجع آخر دفعة.')};
for(let action of ['run','test','export'])$(action).onclick=async()=>{

 try{
 if(action==='export'){
 const records=collect(true);
 ensure(records.length,'اختر قسماً يحتوي على سجلات');
 let csv=[header,...records].map(row=>row.map(x=>'"'+x.replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
 let link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));link.download='SHK-departments.csv';link.click();
 try{plan(collect(),$('from').value,$('to').value,Number($('capacity').value))}catch(e){note('صُدّر الملف وفيه سجلات غير مكتملة. '+e.message,true)}
 return
 }
 const records=collect();plan(records,$('from').value,$('to').value,Number($('capacity').value));
 if(action==='test'){refresh();await checkSystem(records);return}
 ensure($('ready').checked,'أكد المراجعة أولاً');
 ensure(comparison&&comparison.key===signature(records),'أعد الفحص قبل الحفظ');
 const pending=differences(records);
 ensure(pending.length,'لا يوجد اختلاف مؤكد للحفظ');
 const filtered=plan(pending,$('from').value,$('to').value,Number($('capacity').value));
 if(await ask(filtered)){
  ensure(comparison&&comparison.key===signature(collect()),'تغيّرت البيانات. أعد الفحص');
  resetCheck();resetFilter();await execute(filtered)
 }
 }catch(e){note(e.message,true)}
};
async function execute(jobs){
 let done=0;$('progress').max=jobs.length;$('progress').value=0;
 const controls=[...document.querySelectorAll('input,button,select')].filter(e=>!e.disabled&&!e.closest('#trackCard,#trackDialog'));
 controls.forEach(e=>e.disabled=true);$('stop').disabled=false;cancelled=false;

 let home;try{
 home=await chrome.tabs.getCurrent();
 for(let {date,dept,args,ids} of jobs){
 $('progressText').textContent='الدفعة '+(done+1)+' من '+jobs.length+' · '+dept;
 const url='https://accounts.shkreports.com/hr/attendance-daily/?'+new URLSearchParams({startDate:date,endDate:date,fingerprintStatus:'all',deptType:'ppp',limit:$('capacity').value,page:1});
 if(cancelled)break;
 note('الدفعة '+(done+1)+' · '+dept+' · '+date+' · '+args.join(' ')+' · '+ids.length+' سجل');
 for(const mode of ['commit','audit']){
 if(cancelled)break;
 const tab=await chrome.tabs.create({url:url+'&search='+encodeURIComponent(ids.join(',')),active:true});tabId=tab.id;
 let loaded=false;
 for(let i=0;i<120&&!cancelled;i++){
 await new Promise(r=>setTimeout(r,250));let t=await chrome.tabs.get(tabId);
 if(t.status==='complete'&&t.url?.startsWith('https://accounts.shkreports.com/hr/attendance-daily')){loaded=true;break}
 }
 if(cancelled)break;
 if(!loaded)throw Error('تحقق من تسجيل الدخول وفتح التقرير');
 let [out]=await chrome.scripting.executeScript({target:{tabId},func:operate,args:[ids,date,date,date,...args,mode]});
 if(!out?.result?.ok)throw Error(out?.result?.error||'لم يصل تأكيد من الصفحة');
 if(mode==='audit')$('progress').value=++done;
 note(out.result.ok);await chrome.tabs.remove(tabId);tabId=null;
 }
 }
 if(!cancelled)note('اكتمل التحقق من الدفعات المحددة');
 }catch(e){if(home)await chrome.tabs.update(home.id,{active:true}).catch(()=>{});note('توقف التنفيذ. '+e.message+'\nراجع آخر دفعة والدفعات السابقة في التقرير قبل إعادة التنفيذ.')}
 finally{$('progressText').textContent=(done===jobs.length?'اكتمل التحقق':'توقف التنفيذ')+' · '+done+' من '+jobs.length;tabId=null;controls.forEach(e=>e.disabled=false);$('ready').checked=false;$('stop').disabled=true;refresh()}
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
