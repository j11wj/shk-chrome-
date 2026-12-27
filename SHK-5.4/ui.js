const metrics=[
 ['إجمالي السجلات','#365dba','#eaf1ff','M5 4h14v16H5z M9 9h6M9 13h6M9 17h3'],
 ['حاضر','#007966','#dcf7ee','M4 12l5 5L20 6'],
 ['إجازة','#7454b6','#f2ecff','M4 5h16v15H4zM8 3v4m8-4v4M4 10h16m-11 5h6'],
 ['غائب','#b93c50','#ffeaee','M6 6l12 12M6 18L18 6'],
 ['تحتاج مراجعة','#a65b0f','#fff1db','M12 3L2 21h20Z M12 10v4m0 3v.5']
];
$('cards').innerHTML=metrics.map(([label,fg,bg,path])=>'<button type=button aria-haspopup=dialog class=metric style="--fg:'+fg+';--bg:'+bg+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg><span><small>'+label+'</small><b>0</b></span></button>').join('');
$('cards').querySelectorAll('button').forEach((button,i)=>{
 button.title='عرض '+metrics[i][0]+' في الأقسام المحددة';
 button.onclick=()=>viewRecords(['','حاضر','إجازة','غائب','issues'][i])
});
const panels=()=>[...$('panels').children];
function update(){
 let counts=[0,0,0,0,0],seen=new Map(),issues=new Set(),total=0,transfer=0;
 for(const p of panels()){
 let [use,name,date]=p.querySelectorAll('input');
 const rows=[...p.querySelectorAll('tbody tr')];
 for(const r of rows){
 const [id,status,a,b]=r.querySelectorAll('input,select'),badge=digits(id.value.trim()),key=date.value+'/'+badge;
 showHours(r,status.value,a.value,b.value);status.style.color=['#007665','#a32a3d','#7549ae','#365dba','#995213'][status.selectedIndex];
 r.classList.remove('bad');r.title='';
 if(!use.checked)continue;
 counts[0]++;let i=['حاضر','إجازة','غائب'].indexOf(status.value);if(i>=0)counts[i+1]++;if(status.value==='منقول')transfer++;
 const flag=(r,m)=>{issues.add(r);r.classList.add('bad');r.title=m};
 if(!name.value.trim()||!date.value||date.value<$('from').value||date.value>$('to').value)flag(r,'راجع اسم القسم أو نطاق التاريخ');
 if(!/^\d+$/.test(badge)||status.value==='للمراجعة')flag(r,'راجع الباج والحالة');
 if(status.value==='حاضر'?(!a.value||!b.value||a.value===b.value):(a.value||b.value))flag(r,'راجع أوقات الدخول والخروج');
 if(badge&&seen.has(key)){flag(r,'باج مكرر');flag(seen.get(key),'باج مكرر')}
 seen.set(key,r)
 }
 if(use.checked)total++;
 }
 counts[4]=issues.size;
 $('cards').querySelectorAll('b').forEach((e,i)=>{
 if(e.textContent===String(counts[i]))return;
 e.textContent=counts[i];
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)e.animate([{transform:'translateY(3px)',opacity:.45},{transform:'none',opacity:1}],220)
 });
 $('stats').textContent=total+' أقسام محددة · '+counts[0]+' سجل'+(transfer?' · منقول '+transfer:'');
 let error='';
 let batches=0,held=0,snapshot;try{snapshot=collect();const ok=completeRecords(snapshot);held=snapshot.length-ok.length;batches=plan(ok,$('from').value,$('to').value,Number($('capacity').value)).length}catch(e){error=e.message}
 $('health').textContent=error||'جاهز للفحص · عدد الدفعات قبل المقارنة '+batches+(held?' · ناقص '+held+' سيبقى معلّقاً':'');
 $('health').style.color=error?'#995213':'#007665';
 $('ready').disabled=!!error;$('run').disabled=!!error||!$('ready').checked;
 syncCheck(snapshot);filterRows(false);updateCard(total,counts[0],issues.size)
}
function filterRows(expand=true){
 const term=digits($('find').value.trim()).toLowerCase(),status=$('filter').value;let shown=0;
 for(const p of panels()){
 const enabled=p.querySelector('input').checked,name=p.querySelector('input[type=text]').value.toLowerCase();let n=0;
 const rows=p.querySelectorAll('tbody tr');
 for(const r of rows){
 const matches=!term||digits(r.querySelector('td:nth-child(6) input').value.toLowerCase()).includes(term)||digits(name).includes(term)||digits(r.querySelector('input').value).includes(term);
 r.hidden=(selectedView&&!enabled)||!(matches&&(!status||status===r.dataset.match||(status==='issues'?r.classList.contains('bad')||r.querySelector('select').value==='للمراجعة':r.querySelector('select').value===status)));
 if(!r.hidden)n++
 }
 p.hidden=!!(selectedView||term||status)&&!n;
 if(expand&&(selectedView||term||status)&&n)p.querySelector('details').open=true;
 p.querySelector('summary').textContent='السجلات · '+n+' من '+rows.length;shown+=n
 }
 $('clearView').hidden=!(selectedView||term||status);
 $('shown').textContent=(selectedView?'ضمن المحدد · ':'المعروض ')+shown;
 $('fold').textContent=panels().some(p=>p.querySelector('details').open)?'طي الكل':'توسيع الكل';
 $('empty').hidden=panels().some(p=>!p.hidden);
 $('empty').textContent=panels().length?'لا توجد نتائج مطابقة':'ابدأ برفع ملف حضور أو بإضافة قسم يدوياً'
}
function resetFilter(){selectedView=false;$('find').value='';$('filter').value='';filterRows()}
$('find').oninput=$('filter').oninput=()=>filterRows();
$('ready').onchange=()=>{$('run').disabled=!$('ready').checked};
for(let key of ['all','none'])$(key).onclick=()=>{for(let p of panels())p.querySelector('input').checked=key==='all';refresh()};
$('fold').onclick=()=>{let open=panels().some(p=>p.querySelector('details').open);for(let p of panels())p.querySelector('details').open=!open;$('fold').textContent=open?'توسيع الكل':'طي الكل'};
$('drop').onclick=e=>{
 if(!e.target.closest('a,.fileTag')&&!$('files').disabled)$('files').click()
};
document.ondragover=e=>e.preventDefault();document.ondrop=e=>e.preventDefault();
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('drag')};
$('drop').ondragleave=()=>$('drop').classList.remove('drag');
$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');if(!$('files').disabled&&e.dataTransfer.files.length)$('files').onchange({target:{files:e.dataTransfer.files}})};
refresh()
