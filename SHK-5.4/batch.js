const icon=d=>'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
for(const [id,d] of Object.entries({add:'M12 4v16M4 12h16',export:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',report:'M10 4H4v16h16v-6M12 12l9-9m-7 0h7v7',purge:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'}))$(id).insertAdjacentHTML('afterbegin',icon(d));
const cardsList=()=>Array.from($('attachments').children);
function syncBatch(){
 const list=cardsList(),failed=list.filter(c=>c.dataset.state==='issue').length;
 $('batchTools').hidden=!list.length;
 $('queueCount').textContent='الملفات '+list.length+(failed?' · لم تُستورد '+failed:'')
}
$('files').onchange=async e=>{
 const files=Array.from(e.target.files);e.target.value='';
 if(!files.length||$('files').disabled)return;
 const key=f=>JSON.stringify([f.name,f.size,f.lastModified]),failed=c=>c.dataset.state==='issue';
 const known=new Set(cardsList().filter(c=>!failed(c)).map(c=>key(c.file)));
 const valid=[],skipped=[];
 for(const f of files){
  if(!importable.test(f.name))skipped.push(f.name+' · '+(/\.xls[bm]?$/i.test(f.name)?'احفظه بصيغة xlsx':'الصيغ المدعومة Excel ‏(xlsx) وJSON وCSV'));
  else if(known.has(key(f)))skipped.push(f.name+' · مضاف سابقاً');
  else{known.add(key(f));valid.push(f)}
 }
 if(valid.length){
  // A corrected copy replaces the card of its earlier failed attempt.
  for(const c of cardsList())if(failed(c)&&valid.some(f=>f.name===c.file.name))c.remove();
  showFiles(valid);await importBatch(valid)
 }
 if(skipped.length)scanStatus([$('scanStatus').textContent,...skipped].filter(Boolean).join(' — '))
};
$('purge').onclick=async()=>{
 const files=cardsList(),targets=panels().filter(p=>p.fileCard);
 const count=targets.reduce((n,p)=>n+p.querySelectorAll('tbody tr').length,0);
 if(!files.length||$('files').disabled||!await askRemoval('كل المرفقات',files.length+' ملف · تبقى الأقسام اليدوية',count))return;
 targets.forEach(p=>p.remove());$('attachments').replaceChildren();$('files').value='';
 if(!panels().length){$('from').value='';$('to').value=''}
 resetCheck();resetFilter();syncCards();refresh();$('chooseUpload').focus()
};
