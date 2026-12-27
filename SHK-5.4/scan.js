const scanStatus=t=>{$('scanStatus').textContent=t};
function convertPage(page){
 if(page.summary&&!page.rows.length)return null;
 ensure(page.rows.length,'لا توجد سجلات مقروءة');
 const date=/^\d{4}-\d\d-\d\d$/.test(page.date)&&!isNaN(Date.parse(page.date))&&new Date(page.date).toISOString().startsWith(page.date)?page.date:'';
 const issues=[],clock=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
 const rows=page.rows.map((v,i)=>{
 let id=digits(v.badge.trim()),right=v.side==='right',state=right?'حاضر':v.status==='فارغ'?'إجازة':v.status;
 let a=right?digits(v.start||({'ص':'07:00','ع':'15:00','م':'19:00'}[page.shift]||'')):'',b=right?digits(v.end):'';
 let reason=v.issue||(!/^\d+$/.test(id)?'الباج':right?(v.status!=='حاضر'||!clock(a)||!clock(b)||a===b?'الحالة أو الوقت':''):(!['إجازة','غائب','منقول'].includes(state)||v.start||v.end?'الحالة أو الوقت':''));
 if(reason){state='للمراجعة';issues.push([i,'تسلسل '+v.serial+' · '+reason])}
 return [id,state,clock(a)?a:'',clock(b)?b:'',v.note]
 });
 return {date,dept:page.department.trim(),rows,issues}
}
let stopScan=false;
$('cancelScan').onclick=()=>{stopScan=true;pendingRequest?.abort();scanStatus('توقف انتظار الرد. قد تستمر معالجة ما أُرسل في الدردشة.')};
async function ingest(files){
 const scans=files.filter(f=>!/\.(csv|tsv)$/i.test(f.name));
 ensure(scans.every(f=>/\.(pdf|png|webp|jpe?g)$/i.test(f.name)&&f.size<=30*1024**2),'اختر صوراً أو PDF حتى 30 ميغابايت للملف');
 const groups=[];
 for(let f of files.filter(x=>!scans.includes(x))){fileStep(f,'reading','جارٍ القراءة');groups.push(...parse(await f.text()).map(g=>({...g,file:f})));fileStep(f,'parsed','جارٍ الإدراج')}
 if(!scans.length)return groups;
 ensure(globalThis.chrome?.runtime?.id,'افتح الإضافة من أيقونة Chrome لاستخدام الاستخراج');
 const service=services[vendor];
 if(channel&&(!service.key||!service.model)){setTimeout(openProviders,0);throw Error('أدخل مفتاح الخدمة واسم النموذج ثم اضغط إرسال مجدداً')}
 if(!await approveUpload(service,scans.length,channel))return [];
 const cancel=$('cancelScan');cancel.hidden=false;cancel.disabled=false;stopScan=false;
 let errors=[],processed=0;
 try{
 for(const f of scans){
 if(stopScan)break;
 
 try{
 fileStep(f,'reading','جارٍ التجهيز');
 const card=attached.get(f);let pagesRead=card.resume||0;const before=groups.length;
 const doc=await prepare(f);
 for(let i=pagesRead;i<doc.count&&!stopScan;i++){
 const source=f.name+' · صفحة '+(i+1)+' من '+doc.count;
 fileStep(f,'reading','صفحة '+(i+1)+' من '+doc.count);scanStatus('جارٍ استخراج '+source);
 try{
 const page=await readSheet(await doc.page(i),stage=>{
 if(!stopScan)scanStatus(stage+' · '+source)
 }),g=convertPage(page);
 if(g)groups.push({...g,file:f,source,pageNumber:i+1,refs:page.rows,warning:page.warning});
 else note(source+' · استُبعدت صفحة ملخص');
 pagesRead++;card.resume=pagesRead;card.complete=pagesRead===doc.count;processed++;
 }catch(e){errors.push(source+' · '+e.message);stopScan=true}
 }
 if(pagesRead===doc.count&&groups.length>before)fileStep(f,'parsed','جارٍ الإدراج');
 else fileStep(f,'issue',pagesRead===doc.count?'ملخص دون سجلات':pagesRead?'قراءة جزئية '+pagesRead+' من '+doc.count:'لم تكتمل القراءة');
 }catch(e){errors.push(f.name+' · '+e.message);stopScan=true}
 
 }
 }finally{cancel.hidden=true;cancel.disabled=true}
 scanStatus((stopScan?'توقف الاستخراج. راجع الصفحات المتبقية. ':'اكتمل الاستخراج. ')+'صفحات مقروءة '+processed+' · طابق الأعداد والباجات مع الأصل قبل التحديد. '+errors.join(' '));
 return groups
}
function sourceInfo(g){
 if(!g.source)return;
 const p=$('panels').lastElementChild,tag=document.createElement('small');
 tag.textContent=g.source+' · '+g.rows.length+' سجل · راجع ثم حدّد القسم '+g.warning;
 p.prepend(tag);p.querySelector('input').checked=false;
 const trs=p.querySelectorAll('tbody tr');
 bindSources(g,trs);
 for(const [i,msg] of g.issues){
 const label=document.createElement('small');label.textContent=msg;
 trs[i].lastElementChild.prepend(label)
 }
}
function approveUpload(service,count,mode){
 const dialog=document.createElement('dialog');
 dialog.id='sendReview';dialog.dir='rtl';
 dialog.setAttribute('aria-labelledby','sendHeading');
 dialog.setAttribute('aria-describedby','sendNote');
 dialog.innerHTML='<div class="sendHead">'+icon('M12 16V3m-5 5 5-5 5 5M4 14v7h16v-7')+'<h2 id="sendHeading">تأكيد إرسال الملفات</h2></div><dl><dt>الخدمة</dt><dd><bdi></bdi></dd><dt>طريقة الإرسال</dt><dd></dd><dt>عدد الملفات</dt><dd></dd></dl><p id="sendNote"></p><form method="dialog"><button value="back" autofocus>إلغاء</button><button value="send" class="primary">'+icon('M21 3 3 10l8 3 3 8 7-18zM11 13 21 3')+'تأكيد الإرسال</button></form>';
 const fields=dialog.querySelectorAll('dd');
 fields[0].firstElementChild.textContent=service.name;
 fields[1].textContent=mode?'واجهة البرمجة (API)':'الدردشة';
 fields[2].textContent=count;
 dialog.querySelector('p').textContent='ستُرسل كشوف تتضمن بيانات الموظفين إلى الخدمة المختارة. '+(mode?'سيُستخدم النموذج ⁦'+service.model+'⁩ وقد تُحتسب رسوم.':'تأكد من الحساب المفتوح. ستُفتح محادثة في الخلفية لكل صفحة وقد تبقى في سجل الحساب.')+' ستراجع السجلات قبل حفظها في نظام الحضور.';
 document.body.append(dialog);
 return new Promise(resolve=>{
  dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='send')};
  dialog.showModal()
 })
}
