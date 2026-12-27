const attached=new WeakMap();
function showFiles(files){
 $('drop').setAttribute('aria-busy','true');
 const list=$('attachments');
 for(const f of files){
 const card=document.createElement('span');
 card.className='fileTag';
 card.innerHTML='<i aria-hidden="true"></i><bdi dir="auto"></bdi><small></small><button class="removeFile" type="button" disabled></button>';
 card.querySelector('bdi').textContent=f.name;card.title=f.name;
 const remove=card.querySelector('button');
 remove.setAttribute('aria-label','إزالة '+f.name);
 remove.title='إزالة الملف من المراجعة';
 remove.onclick=e=>{e.stopPropagation();removeUpload(card)};
 card.file=f;list.append(card);attached.set(f,card);fileStep(f,'waiting','بانتظار القراءة')
 }
}
function fileStep(f,state,text){
 const card=attached.get(f);if(!card)return;
 card.dataset.state=state;card.querySelector('small').textContent=text
}
function finishFiles(files,ok){
 for(const f of files){
 const state=attached.get(f)?.dataset.state;
 if(state==='parsed'&&ok)fileStep(f,'done','تم الاستيراد');
 else if(['waiting','parsed','reading'].includes(state))fileStep(f,'issue',state==='reading'?'تعذّرت القراءة':'لم يُستورد')
 }
}
function enableRemoval(files){
 const live=new Set(panels().map(p=>p.fileCard));
 for(const f of files){
  const card=attached.get(f);
  if(card){card.linked=live.has(card);card.querySelector('button').disabled=false}
 }
 $('drop').setAttribute('aria-busy','false');
}
function linkedPanels(card){return panels().filter(p=>p.fileCard===card)}
function syncCards(){
 const live=new Set(panels().map(p=>p.fileCard));
 for(const card of [...$('attachments').children]){
  if(card.linked&&!live.has(card))card.remove()
 }
 const active=!!$('attachments').childElementCount;
 $('uploadHint').hidden=active;
 $('moreFiles').hidden=!active;
 $('drop').classList.toggle('hasFiles',active);
 syncBatch();if(!active)scanStatus('')
}
async function removeUpload(card){
 if($('files').disabled)return;
 const items=linkedPanels(card),n=items.reduce((sum,p)=>sum+p.querySelectorAll('tbody tr').length,0);
 if(!await askRemoval('الملف',card.title,n))return;
 for(const p of items)p.remove();
 card.remove();syncCards();scanStatus('');
 if(items.length){
  resetCheck();resetFilter();
  if(!panels().length){
   $('from').value='';$('to').value='';$('progress').value=0;
   $('progressText').textContent='بانتظار البيانات';$('tEvents').replaceChildren();refreshEvents()
  }
  refresh()
 }
 $( $('attachments').childElementCount?'moreFiles':'chooseUpload').focus({preventScroll:true})
}
