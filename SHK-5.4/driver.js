async function operate(ids,date,start,end,status,entry,exit,memo,mode){
 let phase='فتح التقرير',detail='';
 function stage(s){phase=s;detail='';globalThis.chrome?.runtime?.sendMessage({stage:s})?.catch(()=>{})}
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const norm=s=>String(s).replace(/[\u0660-\u0669\u06f0-\u06f9]/g,d=>d.charCodeAt(0)&15).replace(/[\u200e\u200f\u061c]/g,'').replace(/\s+/g,' ').trim();
 const txt=e=>norm(e.innerText||e.textContent||'');
 const all=(sel,root=document)=>[...root.querySelectorAll(sel)].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');
 const one=a=>a.length===1?a[0]:null;
 const check=(v,m)=>{if(!v)throw Error(m);return v};
 async function wait(fn,msg,seconds=12){for(const end=Date.now()+seconds*1000;Date.now()<end;){let v=fn();if(v)return v;await sleep(160)}throw Error(msg)}
 const button=(re,root=document)=>one(all('button,[role=button],label',root).filter(e=>re.test(txt(e))));
 const press=async(re,root)=>{let el=await wait(()=>button(re,root),'تعذر تحديد الزر '+re.source);check(!el.disabled,'الزر معطل');el.click();await sleep(250)};
 function fill(e,v){
 check(e&&!e.disabled&&!e.readOnly,'تعذر تحرير الحقل');
 Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,v);
 for(let type of ['input','change'])e.dispatchEvent(new Event(type,{bubbles:true}));e.blur()
 }
 function scope(){
 let u=new URL(location.href);
 check(u.origin==='https://accounts.shkreports.com'&&/^\/hr\/attendance-daily\/?$/.test(u.pathname)&&u.searchParams.get('startDate')===start&&u.searchParams.get('endDate')===end&&start===date&&end===date&&ids.length>0&&ids.length<=200&&u.searchParams.get('search')===ids.join(','),'تغير نطاق التقرير')
 }
 function tick(e){
 const svg=e.querySelector?.('svg');
 if(!svg)return false;
 const names=svg.getAttribute('class')||'';
 return /square-check|check-square|checkbox-checked|check-box(?!-outline)/i.test(names)||
 !!svg.querySelector('rect ~ polyline,rect ~ path,polyline ~ rect,path ~ rect')
 }
 const checked=e=>!!e&&(e.checked||e.getAttribute('aria-checked')==='true'||e.getAttribute('aria-pressed')==='true'||e.dataset.state==='checked'||tick(e));
 const list='tbody[data-testid="virtuoso-item-list"]';
 const rowSelector='tr[data-item-index]';
 const read=()=>{
  const body=one(all(list));
  if(!body)return [];
  return all(rowSelector,body).map(r=>{
   const c=all('td',r),badge=norm(c[1]?.querySelector('span.font-mono')?.textContent||'').match(/^#\s*(\d+)$/);
   return {state:c[4]&&txt(c[4]),shift:c[3]&&txt(c[3]),id:badge?.[1],day:c[2]&&txt(c[2]),i:Number(r.dataset.itemIndex),b:c[0]&&one(all('button',c[0]))}
  })
 };
 const target=r=>r.day===date&&ids.includes(r.id);
 async function walk(mode){
  scope();
  const sc=check(one(all(list))?.closest('[data-testid="virtuoso-scroller"]'),'تعذر إيجاد منطقة تمرير جدول الحضور');
  const seen=new Map(),index=new Map(),bad=new Map();
  sc.scrollTop=0;await sleep(350);let idle=0;
  for(let turn=0;turn<300;turn++){
   scope();
   let rows=await wait(()=>read().length&&read(),'لا توجد صفوف');
   for(let row of rows){
    let {id,day,i,b}=row;
    check(id&&day&&Number.isInteger(i)&&b,'صف غير مكتمل');
    check(!index.has(i)||index.get(i)===id+day,'تغير ترتيب النتائج');
    index.set(i,id+day);
    check(day===date,'يوجد تاريخ آخر في نتائج البحث')
    check(target(row),'ظهر باج خارج الدفعة');
    if(seen.has(id)){if(seen.get(id)!==i)throw Object.assign(Error('باج مكرر في نفس التاريخ '+id),{missing:[id]});continue}
    let live=()=>read().find(x=>x.i===i&&x.id===id&&x.day===date)?.b;
    let current=check(live(),'تغير الصف أثناء القراءة');
    if(mode==='verify')check(checked(current),'لم يستمر تحديد الموظف');
    else check(!checked(current),'تحديد سابق غير متوقع');
    if(mode==='audit'){
     const variants={'إجازة':['إجازة','اجازة','مجاز','في إجازة'],'منقول':['منقول','نقل']};
     if(!(variants[status]||[status]).includes(row.state))bad.set(id,'الحالة في التقرير '+(row.state||'فارغة')+' والمطلوب '+status);
     if(entry){
      const times=[...row.shift.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(ص|م|AM|PM)?/gi)].map(m=>{
       let h=Number(m[1]);if(m[3])h=h%12+(/م|PM/i.test(m[3])?12:0);
       return String(h).padStart(2,'0')+':'+(m[2]||'00')
      });
      if(!bad.has(id)&&times.join(',')!==entry+','+exit)bad.set(id,'الوردية في التقرير '+(row.shift||'فارغة')+' والمطلوب '+entry+' - '+exit)
     }
    }
    seen.set(id,i);detail='المطابق '+seen.size+' من '+ids.length
   }
   if(sc.scrollTop+sc.clientHeight>=sc.scrollHeight-2){
    if(seen.size===ids.length)return bad;
    if(++idle>12)break;
    {const at=sc.scrollTop;sc.scrollTop=at-60;await sleep(120);sc.scrollTop=at;await sleep(280)}continue
   }
   sc.scrollTop+=Math.max(60,Math.floor(sc.clientHeight*.6));await sleep(300)
  }
  if(mode==='audit'&&seen.size){for(const id of ids)if(!seen.has(id))bad.set(id,'لم يظهر في التقرير بعد الحفظ');return bad}
  throw Object.assign(Error('لم تكتمل مطابقة الجدول لهذا اليوم'),{missing:mode==='read'?ids.filter(id=>!seen.has(id)):[]})
 }
 const selected=e=>!!e&&(e.checked||e.getAttribute('aria-pressed')==='true'||e.dataset.state==='checked'||e.getAttribute('aria-selected')==='true'||e.dataset.state==='on'||e.classList.contains('active'));
 const style=e=>{let c=getComputedStyle(e);return [c.backgroundColor,c.color,c.borderColor].join('|')};
 const choices=[];
 async function choose(re,root){
 let e=check(button(re,root),'تعذر تحديد الخيار '+re.source),before=style(e);
 if(!selected(e))await press(re,root);
 await sleep(300);
 choices.push(()=>{let v=button(re,root);return v&&(selected(v)||style(v)!==before)})
 }
 let sent=false;
 try{
 check(['audit','commit'].includes(mode),'وضع غير صالح');
 stage(mode==='audit'?'قراءة التقرير بعد الحفظ':'مطابقة نتائج البحث المباشر');scope();
 try{await wait(()=>read().some(target),'لم تظهر نتائج اليوم والباجات المطلوبة')}catch(e){if(!read().length)e.missing=ids;throw e}
 await sleep(500);
 if(mode==='audit'){const bad=await walk('audit');return {bad:[...bad],ok:'تطابقت الحالة'+(entry?' والوردية':'')+' في التقرير بعد إعادة فتحه'+(memo?'، راجع نص الملاحظة يدوياً':'')}}
 await walk('read');
 stage('تحديد الكل مرة واحدة');
 const table=one(all(list))?.closest('table');
 const header=table&&one(all('thead th:first-child button[title^="تحديد الكل"]',table));
 check(header&&!header.disabled&&!checked(header),'تعذر التحقق من زر تحديد الكل');
 const cap=norm(header.title||'').match(/حد أقصى\s*(\d+)/);
 if(cap&&ids.length>Number(cap[1]))throw Object.assign(Error('الموقع يحدد '+cap[1]+' كحد أقصى للتحديد'),{cap:Number(cap[1])});
 scope();header.click();await sleep(450);
 stage('إعادة فحص جميع التحديدات');await walk('verify');
 const valid=()=>{let rows=read();return rows.some(target)&&rows.every(r=>r.day===date?target(r)&&checked(r.b):!checked(r.b))};
  stage('فتح التعديل الجماعي');await press(/^تعديل جماعي$/);
 const saveRe=/^حفظ وتطبيق على/;
 let save=await wait(()=>button(saveRe),'لم يظهر زر الحفظ'),root=save.parentElement;
 while(root&&(!button(/^حاضر$/,root)||!button(/^ساعات يدوية$/,root)))root=root.parentElement;
 check(root&&root!==document.body,'تعذر تحديد نافذة التعديل');
 stage('اختيار حالة الحضور');await choose(new RegExp('^'+status+'$'),root);
 function time(label){
 return one(all('input[type=time]',root).filter(e=>{let p=e.parentElement;while(p&&p!==root&&all('input[type=time]',p).length===1){if(txt(p).includes(label))return true;p=p.parentElement}return false}))
 }
 if(entry){
 stage('تعيين الساعات لهذا اليوم فقط');await choose(/^ساعات يدوية$/,root);await choose(/^لهذا اليوم فقط$/,root);
 fill(time('الدخول'),entry);await sleep(300);fill(time('الخروج'),exit);await sleep(400)
 }else check(!all('input[type=time]',root).length,'ظهر تعديل غير متوقع للأوقات');
 const notes=()=>one(all('textarea,input[placeholder*="ملاحظ"]',root));
 if(memo){check(notes(),'لا يوجد حقل ملاحظات واضح. لم يتم الحفظ');fill(notes(),memo);await sleep(300)}
 stage('التأكد من الحقول وعدد المحددين');scope();save=button(saveRe,root);
 check(valid()&&save&&!save.disabled&&save.getAttribute('aria-disabled')!=='true'&&txt(save).match(/\d+/g)?.join(',')===String(ids.length),'راجع عدد المحددين وزر الحفظ');
 check(choices.every(fn=>fn()),'تعذر تأكيد تفعيل خيارات التعديل');
 if(entry)check(time('الدخول')?.value===entry&&time('الخروج')?.value===exit&&!selected(button(/تحديث ثابت/,root)),'تحقق من الوقت ونطاق اليوم');
 if(memo)check(notes()?.value===memo,'تعذر تأكيد الملاحظة');
 check(mode==='commit','الحفظ غير مسموح');
 const success=()=>all('[role=alert],[role=status],.toast,.Toastify__toast,[data-sonner-toast],.swal2-popup,.alert-success,.ant-message-success').some(e=>/بنجاح|تم (الحفظ|التعديل|التحديث|التطبيق)|successfully/i.test(txt(e))&&!/فشل|خطأ|تعذر|لم يتم|error|failed/i.test(txt(e)));
 check(!success(),'توجد رسالة نجاح سابقة');stage('انتظار تأكيد الموقع بعد الحفظ');sent=true;save.click();
 await wait(()=>success()||!button(saveRe),'لم يتأكد إرسال الدفعة',90);
 await wait(()=>!button(saveRe),'لم تغلق نافذة التعديل',90);
 return {ok:'أُرسل الحفظ، جارٍ التحقق من التقرير'}
 }catch(e){return {sent,cap:sent?0:e.cap||0,missing:sent||phase!=='مطابقة نتائج البحث المباشر'?[]:e.missing||[],error:phase+' — '+detail+' — '+(mode==='audit'?'تعذر تأكيد النتيجة، لا تكرر الحفظ قبل المراجعة. ':sent?'تم إرسال الحفظ. تحقق من النتيجة يدوياً. ':'لم يُرسل حفظ هذه الدفعة. ')+e.message}}
}
