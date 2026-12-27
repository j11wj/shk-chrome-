const localFile=f=>/\.(csv|tsv)$/i.test(f.name);
const cardsList=()=>Array.from($('attachments').children);
const queued=()=>cardsList().filter(c=>!localFile(c.file)&&!c.complete);
function syncBatch(){
 const list=cardsList(),n=queued().length;
 $('batchTools').hidden=!list.length;
 $('queueCount').textContent='المرفقات '+list.length+' · بانتظار الإرسال '+n;
 $('sendFiles').disabled=!n||$('files').disabled;
 $('sendFiles').hidden=!n;
 if(!$('files').disabled)for(const c of queued())fileStep(c.file,c.resume?'issue':'waiting',c.resume?'استئناف من صفحة '+(c.resume+1):'جاهز للإرسال')
}
$('sendFiles').insertAdjacentHTML('afterbegin',icon('M21 3 3 10l8 3 3 8 7-18zM11 13 21 3'));
$('purge').insertAdjacentHTML('afterbegin',icon('M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'));
$('files').onchange=async e=>{
 const files=Array.from(e.target.files);e.target.value='';
 if(!files.length||$('files').disabled)return;
 const key=f=>JSON.stringify([f.name,f.size,f.lastModified]);
 const known=new Set(cardsList().map(c=>key(c.file)));
 const fresh=files.filter(f=>{if(known.has(key(f)))return false;known.add(key(f));return true});
 const valid=fresh.filter(f=>localFile(f)||(/\.(png|webp|jpe?g|pdf)$/i.test(f.name)&&f.size<=30*1024**2));
 if(valid.length){
 showFiles(valid);enableRemoval(valid);syncCards();scanStatus('');
 const csv=valid.filter(localFile);
 if(csv.length)await importBatch(csv)
 }
 if(files.length!==valid.length)scanStatus('تُركت الملفات المكررة أو غير المدعومة أو الأكبر من 30 ميغابايت. عددها '+(files.length-valid.length))
};
$('sendFiles').onclick=async()=>{
 if($('files').disabled)return;
 const files=queued().map(c=>c.file);
 if(!globalThis.chrome?.runtime?.id){scanStatus('هذه معاينة محلية. حمّل المجلد من chrome://extensions ثم افتح الإضافة من أيقونتها وأرفق الملفات هناك.');return}
 if(files.length)await importBatch(files)
};
$('purge').onclick=async()=>{
 const files=cardsList(),targets=panels().filter(p=>p.fileCard);
 const count=targets.reduce((n,p)=>n+p.querySelectorAll('tbody tr').length,0);
 if(!files.length||$('files').disabled||!await askRemoval('كل المرفقات',files.length+' ملف · تبقى الأقسام اليدوية',count))return;
 targets.forEach(p=>p.remove());$('attachments').replaceChildren();$('files').value='';
 if(!panels().length){$('from').value='';$('to').value=''}
 resetCheck();resetFilter();syncCards();refresh();$('chooseUpload').focus()
};
const sourceRows=()=>Array.from($('panels').querySelectorAll('tr.hasSource'));
const pickedRows=()=>sourceRows().filter(r=>r.picked);
const flaggedRows=(rows=sourceRows())=>rows.filter(r=>r.classList.contains('bad')||r.dataset.match==='hold'||r.querySelector('select').value==='للمراجعة');
function updatePicks(){
 const rows=sourceRows(),n=rows.filter(r=>r.picked).length,flags=flaggedRows(rows).length;
 $('viewPicks').hidden=!n;$('viewPicks').textContent='عرض المحدد ('+n+')';
 $('reviewFlags').hidden=!rows.length;
 $('reviewFlags').disabled=!flags;
 $('reviewFlags').textContent='صفوف المراجعة ('+flags+')'
}
function bindSources(g,trs){
 const page={file:g.file,number:g.pageNumber,title:g.source};
 trs.forEach((r,i)=>{
 const v=g.refs[i];r.classList.add('hasSource');r.ref={page,raw:v,ordinal:i};
 const pick=document.createElement('button'),show=document.createElement('button');
 pick.type=show.type='button';pick.className='pickRow';pick.setAttribute('aria-pressed','false');
 pick.setAttribute('aria-label','تحديد للعرض على الورقة فقط');pick.title='تحديد جماعي للمعاينة';
 pick.innerHTML=icon('M4 4h16v16H4zM8 12l3 3 5-6');pick.onclick=()=>{r.picked=!r.picked;pick.setAttribute('aria-pressed',String(r.picked));updatePicks()};
 show.textContent='الورقة';show.className='showRow';show.onclick=()=>showPaper([r]);
 r.lastElementChild.prepend(pick,show)
 })
}
$('viewPicks').onclick=()=>showPaper(pickedRows());
$('reviewFlags').onclick=()=>showPaper(flaggedRows());
let selection=[],at=0,renderToken=0,loadedPage=null,pdfTask=null;
function showPaper(rows){
 if(!rows.length)return;
 selection=rows;at=0;$('paperList').replaceChildren();
 rows.forEach((r,i)=>{
 const b=document.createElement('button'),v=r.ref.raw;
 b.textContent='باج '+(r.querySelector('input').value||'غير واضح')+' · '+(v.side==='right'?'يمين':'يسار')+' '+v.serial+' · ص '+r.ref.page.number;
 b.onclick=()=>focusPaper(i);$('paperList').append(b)
 });
 $('paper').showModal();focusPaper(0)
}
function rowBox(v){
 const b=v.box;
 if(!Array.isArray(b)||b.length!==4||!b.every(x=>Number.isFinite(x)&&x>=0&&x<=1000))return null;
 const [x,y,u,w]=b;
 return u>x&&w>y&&w-y<240&&u-x>30?b:null
}
async function renderSheet(page,token){
 const canvas=$('sheet'),ctx=canvas.getContext('2d');
 if(/\.pdf$/i.test(page.file.name)){
 const lib=await import('./viewer/pdf.min.mjs');
 lib.GlobalWorkerOptions.workerSrc=new URL('viewer/pdf.worker.min.mjs',location.href).href;
 const data=await page.file.arrayBuffer();if(token!==renderToken)return;
 const task=pdfTask=lib.getDocument({data,isEvalSupported:false});
 try{
 const pdf=await task.promise,p=await pdf.getPage(page.number);
 if(token!==renderToken)return;
 const base=p.getViewport({scale:1}),viewport=p.getViewport({scale:Math.min(2.5,2200/Math.max(base.width,base.height))});
 canvas.width=viewport.width;canvas.height=viewport.height;
 await p.render({canvasContext:ctx,viewport}).promise
 }finally{if(pdfTask===task){pdfTask=null;await task.destroy()}}
 }else{
 const bitmap=await createImageBitmap(page.file);
 try{
 if(token!==renderToken)return;
 const k=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
 canvas.width=bitmap.width*k;canvas.height=bitmap.height*k;ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
 }finally{bitmap.close()}
 }
}
async function focusPaper(i){
 const token=++renderToken;at=i;
 const r=selection[i],{page,raw}=r.ref;
 $('paperTitle').textContent=page.title;
 $('prevRow').disabled=i===0;$('nextRow').disabled=i===selection.length-1;
 Array.from($('paperList').children).forEach((b,j)=>b.setAttribute('aria-current',String(j===i)));
 $('paperList').children[i].scrollIntoView({block:'nearest'});
 $('marks').replaceChildren();$('paperMsg').textContent='جارٍ تجهيز الورقة…';
 if(loadedPage!==page){
 loadedPage=null;$('surface').hidden=true;
 if(pdfTask){const old=pdfTask;pdfTask=null;await old.destroy().catch(()=>{})}
 if(token!==renderToken)return;
 try{await renderSheet(page,token)}catch{if(token===renderToken)$('paperMsg').textContent='تعذّر عرض الصفحة. راجع الملف الأصلي والتسلسل.';return}
 if(token!==renderToken)return;
 loadedPage=page;$('surface').hidden=false
 }
 let active;
 selection.forEach((other,j)=>{
 if(other.ref.page!==page)return;
 const b=rowBox(other.ref.raw);if(!b)return;
 const [x,y,u,w]=b,mark=document.createElement('button');
 mark.className='rowMark';mark.title=$('paperList').children[j].textContent;mark.setAttribute('aria-label',mark.title);
 Object.assign(mark.style,{left:x/10+'%',top:y/10+'%',width:(u-x)/10+'%',height:(w-y)/10+'%'});
 mark.onclick=()=>focusPaper(j);$('marks').append(mark);
 if(j===i){active=mark;mark.classList.add('current')}
 });
 if(active)active.scrollIntoView({block:'center',inline:'nearest'});
 $('paperMsg').textContent=(i+1)+' / '+selection.length+' · '+(active?'التحديد تقريبي، طابق الباج مع الأصل':'تعذّر تحديد الموقع، راجع التسلسل '+raw.serial)+(raw.issue?' · '+raw.issue:'')
}
$('prevRow').onclick=()=>focusPaper(at-1);
$('nextRow').onclick=()=>focusPaper(at+1);
$('backPaper').onclick=()=>$('paper').close();
$('jumpRow').onclick=()=>{
 const r=selection[at];$('paper').close();resetFilter();r.closest('details').open=true;
 r.scrollIntoView({block:'center'});r.querySelector('input').focus({preventScroll:true})
};
$('paper').onclose=()=>{
 renderToken++;selection=[];loadedPage=null;
 if(pdfTask){pdfTask.destroy().catch(()=>{});pdfTask=null}
 $('sheet').width=1;$('marks').replaceChildren();$('paperList').replaceChildren()
};
updatePicks();
