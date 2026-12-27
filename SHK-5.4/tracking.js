function trackEvent(message,alert=false){
 const list=$('tEvents'),line=document.createElement('div'),text=document.createElement('span'),time=document.createElement('time');
 const stamp=new Date();
 time.dateTime=stamp.toISOString();time.textContent=stamp.toTimeString().slice(0,8);time.dir='ltr';
 line.className='tLine';
 const warn=alert||/توقف|إيقاف|تعذر|لم تتم|لم تكتمل|غير صحيح|خطأ|فشل|راجع آخر|مكرر|معلّق [1-9]/.test(message);
 line.dataset.level=warn?'warn':/اكتمل|تطابق|تمت|نجاح|أُرسل/.test(message)?'ok':'info';
 const mark=document.createElement('i');mark.setAttribute('aria-hidden','true');
 text.textContent=rtlText(message);line.append(mark,text,time);
 const follow=list.scrollHeight-list.scrollTop-list.clientHeight<32;
 list.append(line);refreshEvents();
 if(follow)list.scrollTop=list.scrollHeight
}
function refreshEvents(){
 const list=$('tEvents'),alerts=$('tFilter').getAttribute('aria-pressed')==='true';
 let n=0;
 for(const el of list.children){el.hidden=alerts&&el.dataset.level!=='warn';if(!el.hidden)n++}
 $('tNumber').textContent=n;
 $('tEmpty').hidden=!!n;list.hidden=!n;
 $('tHint').textContent=alerts?'لا توجد تنبيهات':'لا توجد عمليات بعد';
 $('tHelp').textContent=alerts?'يمكنك العودة لعرض جميع الأحداث.':'ستظهر هنا خطوات الفحص والحفظ مع وقت كل خطوة.'
}
function trackingState(text,busy,value,max){
 const error=/توقف|لم تكتمل/.test(text),finished=/^اكتمل/.test(text);
 const mode=busy?'live':error?'paused':finished?'done':'idle';
 const total=mode==='idle'?0:max,done=Math.min(total,value);
 return {mode,total,done,left:total-done,percent:total?Math.floor(done*100/total):0}
}
function initTracking(){
 const card=$('trackCard'),box=$('trackDialog'),meter=$('progress'),status=$('progressText'),stop=$('stop');
 function sync(){
  const busy=!stop.disabled,txt=status.textContent;
  const {mode,total,done,left,percent}=trackingState(txt,busy,meter.value,meter.max);
  box.dataset.mode=card.dataset.mode=mode;
  $('activityBadge').textContent={idle:'في الانتظار',live:percent+'% · جارٍ التنفيذ',paused:'متوقف',done:'مكتمل'}[mode];
  $('tBadge').textContent={idle:'في الانتظار',live:'قيد التنفيذ',paused:'متوقف',done:'مكتمل'}[mode];
  $('tMode').textContent=mode==='idle'?'حالة التنفيذ':/قراءة النظام|المقارنة/.test(txt)?'فحص ومقارنة':'الحفظ والتحقق';
  $('trackStatus').textContent=txt;
  $('trackPercent').textContent=percent+'%';
  $('tDial').setAttribute('aria-valuenow',percent);
  $('tArc').style.strokeDashoffset=100-percent;
  $('tAll').textContent=total;$('tFinished').textContent=done;$('tLeft').textContent=left;
  $('tNote').textContent=busy?'يمكنك إغلاق النافذة ومتابعة العمل دون إيقاف العملية.':mode==='paused'?'راجع آخر رسالة قبل إعادة المحاولة.':'يعرض السجل أحداث الجلسة الحالية.';
  $('trackStop').hidden=!busy;
  card.classList.toggle('running',busy)
 }
 const watcher=new MutationObserver(sync);
 for(const el of [meter,status,stop])watcher.observe(el,{attributes:true,childList:true,subtree:true,characterData:true});
 $('tFilter').onclick=()=>{const b=$('tFilter');b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));refreshEvents()};
 card.onclick=()=>{sync();refreshEvents();box.showModal();$('tEvents').scrollTop=$('tEvents').scrollHeight};
 $('trackClose').onclick=$('trackDone').onclick=()=>box.close();
 $('trackStop').onclick=()=>{if(!stop.disabled)stop.click()};
 box.onclose=()=>card.focus({preventScroll:true});
 sync();refreshEvents()
}
document.addEventListener("DOMContentLoaded",initTracking);
