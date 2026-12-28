const recordsBox=$('recordsDialog');
function openRecords(){
 if(!recordsBox.open)recordsBox.showModal();
 $('find').focus({preventScroll:true})
}
function durationLabel(state,a,b){
 if(state!=='حاضر'||!a||!b||a===b)return '—';
 const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
 const n=(mins(b)-mins(a)+1440)%1440;
 return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
}
function showHours(r,state,a,b){
 const cell=r.querySelector('.duration'),v=durationLabel(state,a,b);
 cell.textContent=v;cell.classList.toggle('night',v!=='—'&&b<a);
 cell.title=v==='—'?'':'المدة بين الدخول والخروج قبل خصم الاستراحة'
}
function updateCard(depts,n,issues){
 const all=panels().length;
 $('recordCount').textContent=all?'الجداول المحددة '+depts+' من '+all:'ارفع كشفاً أو أضف قسماً لبدء المراجعة';
 if(!globalThis.chrome?.runtime?.id){$('previewNote').hidden=false;$('noPunchFind').disabled=true;$('run').disabled=true}
}
let selectedView=false;
function viewRecords(value,selected=true){
 if($('files').disabled)return;
 selectedView=selected;
 $('find').value='';
 $('filter').value=value;
 filterRows();
 openRecords();
 $('panels').scrollTop=0;
}
$('openAll').onclick=()=>viewRecords('',false);
$('clearView').onclick=()=>{resetFilter();$('find').focus()};
recordsBox.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){
 e.preventDefault();$('find').select();$('find').focus()
 }
});
for(const id of ['exitRecords','doneRecords'])$(id).onclick=()=>recordsBox.close();
recordsBox.addEventListener('close',()=>resetFilter());
