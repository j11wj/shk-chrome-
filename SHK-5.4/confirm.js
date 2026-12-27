function summarizeJobs(jobs){
 const counts=new Map(),dates=new Set(),departments=new Set();
 let total=0,night=0;
 for(const {dept,date,args:[state,start,end],ids} of jobs){
  counts.set(state,(counts.get(state)||0)+ids.length);
  if(start&&end&&end<start)night+=ids.length;
  dates.add(date);departments.add(dept);total+=ids.length
 }
 return {total,night,dates:[...dates].sort(),departments:[...departments],counts}
}
function ask(jobs){
 const box=$('confirmBox'),body=$('batchRows'),legend=$('legend'),stats=$('totals');
 box.returnValue='cancel';body.replaceChildren();legend.replaceChildren();stats.replaceChildren();
 const {total,night,dates,departments,counts}=summarizeJobs(jobs);
 const colors={'حاضر':'#008575','غائب':'#ce475d','إجازة':'#8260cb','منقول':'#3473bf'};
 function el(root,tag,value='',cls=''){
  const e=document.createElement(tag);e.textContent=value;e.className=cls;root.append(e);return e
 }
 $('scopeLabel').textContent=(departments.length===1?departments[0]:'الأقسام المحددة')+'  ·  '+(dates.length===1?dates[0]:dates[0]+'  —  '+dates.at(-1));
 $('total').textContent=total;
 let subtotal=0;const stops=[];
 for(const state of Object.keys(colors)){
  const n=counts.get(state)||0;if(!n&&state==='منقول')continue;
  const line=el(legend,'div');el(line,'i').style.background=colors[state];
  el(line,'span',state);el(line,'b',n);el(line,'small',Number((n*100/total).toFixed(1))+'%');
  if(n){const begin=subtotal;subtotal+=n;stops.push(colors[state]+' '+begin*100/total+'% '+subtotal*100/total+'%')}
 }
 $('ring').style.background='conic-gradient('+stops.join(',')+')';
 for(const [label,n] of [['الأقسام',departments.length],['دفعات الحفظ',jobs.length],['خروج في اليوم التالي',night]]){
  const row=el(stats,'div');el(row,'span',label);el(row,'b',n)
 }
 jobs.forEach(({dept,date,args:[state,a,b,memo],ids},i)=>{
  const tr=el(body,'tr','','batch'),btn=el(el(tr,'td'),'button',String(i+1).padStart(2,'0'));
  btn.type='button';btn.setAttribute('aria-label','تفاصيل الدفعة '+(i+1));btn.setAttribute('aria-expanded','false');
  const name=el(tr,'td');el(name,'b',dept);el(name,'small',date).dir='ltr';
  const chip=el(el(tr,'td'),'span',state,'chip');chip.style.color=colors[state];chip.style.background=colors[state]+'15';
  el(el(tr,'td'),'bdi',a||'—').dir='ltr';
  const end=el(tr,'td');el(end,'bdi',b||'—').dir='ltr';
  if(a&&b&&b<a)el(end,'small','اليوم التالي','overnight');
  const number=el(tr,'td');el(number,'b',ids.length);const bar=el(number,'div','','proportion');el(bar,'i').style.cssText='width:'+ids.length*100/total+'%;background:'+colors[state];
  const expanded=el(body,'tr','','expanded');expanded.hidden=true;expanded.id='breakdown-'+i;
  btn.setAttribute('aria-controls',expanded.id);
  const detail=el(expanded,'td');detail.colSpan=6;
  el(detail,'b','أرقام الباجات');el(detail,'div',ids.join('   ·   ')).dir='ltr';
  if(memo)el(detail,'p','الملاحظات — '+memo);
  tr.onclick=()=>{expanded.hidden=!expanded.hidden;btn.setAttribute('aria-expanded',String(!expanded.hidden))}
 });
 $('commitButton').textContent='تأكيد الحفظ ('+total+')';
 $('exitBox').onclick=()=>box.close('cancel');
 return new Promise(resolve=>{
  box.onclose=()=>resolve(box.returnValue==='ok');
  box.showModal();box.querySelector('.cb').scrollTop=0;body.parentElement.scrollTop=0
 })
}
