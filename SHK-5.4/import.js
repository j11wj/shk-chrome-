// Local import of CSV, Excel and JSON. No network and no AI service.
const scanStatus=t=>{$('scanStatus').textContent=t};
const importable=/\.(csv|tsv|xlsx|json)$/i;
const cellText=v=>v===null||v===undefined?'':String(v).replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069\ufeff]/g,'').replace(/\s+/g,' ').trim();
const aliases={'تاريخ الدوام':['التاريخ','date','workdate'],'القسم':['اسم القسم','department','dept'],'الباج':['رقم الباج','badge','badgeid','id'],'الحالة':['status','state'],'الدخول':['وقت الدخول','start','entry','in'],'الخروج':['وقت الخروج','end','exit','out'],'تاريخ الخروج':['enddate','exitdate'],'ملاحظات إضافية':['ملاحظات','الملاحظات','ملاحظة','note','notes']};
const headerNames=new Map(Object.entries(aliases).flatMap(([k,list])=>[k,...list].map(x=>[x,k])));
const headerKey=v=>{const t=cellText(v).toLowerCase();return headerNames.get(t)||headerNames.get(t.replace(/[ _-]/g,''))||t};
const stateNames={'مجاز':'إجازة','اجازة':'إجازة','اجازه':'إجازة','إجازه':'إجازة','في إجازة':'إجازة','نقل':'منقول','غياب':'غائب'};
const stateOf=v=>{const t=cellText(v);return stateNames[t]||t};
const isoDate=(y,m,d)=>{
 const t=y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
 return !isNaN(Date.parse(t))&&new Date(t).toISOString().startsWith(t)?t:null
};
// Returns '' for blank and null for a value that cannot be read with certainty.
function cleanDate(v,shift=0){
 if(typeof v==='number'){
  const day=Math.floor(v+shift);
  return day>=36526&&day<=73050?new Date((day-25569)*86400000).toISOString().slice(0,10):null
 }
 const t=digits(cellText(v));if(!t)return '';
 const m=t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]00:00(?::00(?:\.0+)?)?Z?)?$/);
 return m?isoDate(m[1],m[2],m[3]):null
}
function cleanTime(v){
 if(typeof v==='number'){
  if(v<0||(v>=1&&Number.isInteger(v)))return null;
  const n=Math.round(v%1*1440)%1440;
  return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
 }
 const t=digits(cellText(v));if(!t)return '';
 const m=t.match(/^(\d{1,2}):(\d{2})(?::00)?\s*(صباحاً|صباحا|ص|مساءً|مساء|م|am|pm)?$/i);
 if(!m||Number(m[2])>59)return null;
 let h=Number(m[1]);
 if(m[3]){if(h<1||h>12)return null;h=h%12+(/^(م|pm)/i.test(m[3])?12:0)}
 return h>23?null:String(h).padStart(2,'0')+':'+m[2]
}
const cleanBadge=v=>digits(cellText(v)).replace(/^#\s*/,'');
const shiftStart={'ص':'07:00','ع':'15:00','م':'19:00'};
// The shift letter in a department name such as "3538 - ص-المجزر".
const deptShift=name=>digits(name).match(/^\s*(?:\d+\s*[-–]\s*)?([صعم])\s*[-–]/)?.[1]||'';
function fromTable(table,{strict=true,shift=0}={}){
 const at=table.slice(0,15).findIndex(r=>{const h=r.map(headerKey);return header.slice(0,6).every(k=>h.includes(k))});
 ensure(at>=0,'استخدم عناوين القالب المرفق');
 const h=table[at].map(headerKey),groups=new Map();
 for(const line of table.slice(at+1)){
  if(!line.some(v=>cellText(v)))continue;
  ensure(!strict||line.length===h.length,'عدد أعمدة غير صحيح');
  const cell=k=>line[h.indexOf(k)]??'';
  const id=cleanBadge(cell('الباج')),dept=cellText(cell('القسم')),named=stateOf(cell('الحالة'))||'للمراجعة';
  const date=cleanDate(cell('تاريخ الدوام'),shift),a=cleanTime(cell('الدخول')),b=cleanTime(cell('الخروج'));
  // Blank values are allowed so drafts can be completed; problems() keeps them out of comparison and saving.
  ensure(date!==null,'التاريخ غير واضح للباج '+id+'. استخدم YYYY-MM-DD');
  // One unreadable cell sends its own record to review and never rejects the file. The original text stays visible.
  const unread=[states.includes(named)?'':'الحالة في الملف: '+named,a===null?'الدخول في الملف: '+cellText(cell('الدخول')):'',b===null?'الخروج في الملف: '+cellText(cell('الخروج')):''].filter(Boolean).join(' · ');
  const state=unread?'للمراجعة':named;
  const key=JSON.stringify([date,dept]);
  if(!groups.has(key))groups.set(key,{date,dept,rows:[],issues:[],filled:0});
  // Owner's rule: a missing entry time is taken from the shift.
  const g=groups.get(key),start=a||(state==='حاضر'&&shiftStart[deptShift(dept)])||'';
  if(start&&!a)g.filled++;
  if(unread)g.issues.push([g.rows.length,unread]);
  g.rows.push([id,state,start,b||'',cellText(cell('ملاحظات إضافية'))])
 }
 return [...groups.values()]
}
function convertPage(page){
 if(page.summary&&!page.rows.length)return null;
 ensure(page.rows.length,'لا توجد سجلات مقروءة');
 const issues=[],clock=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
 const rows=page.rows.map((v,i)=>{
 let id=v.badge,right=v.side==='right',state=right?'حاضر':v.status==='فارغ'?'إجازة':v.status;
 let a=right?(v.start||(shiftStart[page.shift]||'')):'',b=right?v.end:'';
 let reason=v.issue||(!/^\d+$/.test(id)?'الباج':right?(v.status!=='حاضر'||!clock(a)||!clock(b)||a===b?'الحالة أو الوقت':''):(!['إجازة','غائب','منقول'].includes(state)||v.start||v.end?'الحالة أو الوقت':''));
 if(reason){state='للمراجعة';issues.push([i,'تسلسل '+v.serial+' · '+reason])}
 return [id,state,clock(a)?a:'',clock(b)?b:'',v.note]
 });
 return {date:page.date,dept:page.department,rows,issues}
}
// A sheet transcription: {department,date,shift,rows:[{side:'right'|'left',badge,status,...}]}
function cleanSheet(o){
 const time=v=>cleanTime(v)??cellText(v),shift=cellText(o.shift);
 return {department:cellText(o.department),date:cleanDate(o.date)||'',shift,summary:o.summary===true,warning:cellText(o.warning),
  rows:o.rows.map((r,i)=>{
   ensure(r&&['right','left'].includes(r.side),'حدد side بقيمة right أو left في التسلسل '+(i+1));
   const status=r.status===undefined?'مراجعة':r.side==='left'&&!cellText(r.status)?'فارغ':stateOf(r.status);
   return {serial:cleanBadge(r.serial)||String(i+1),badge:cleanBadge(r.badge),side:r.side,status,start:time(r.start),end:time(r.end),note:cellText(r.note),issue:cellText(r.issue)}
  })}
}
function parseJson(text){
 let data;
 try{data=JSON.parse(text.replace(/^\uFEFF/,'').trim().replace(/^```(?:json)?\s*|\s*```$/g,''))}catch{throw Error('ملف JSON غير صالح أو ناقص')}
 const groups=[],flat=[],names=header,isObject=x=>x&&typeof x==='object'&&!Array.isArray(x);
 function record(o,parent){
  const row=new Map([...Object.entries(parent),...Object.entries(o)].map(([k,v])=>[headerKey(k),v]));
  ensure(row.has('الباج'),'كل سجل في JSON يحتاج حقل الباج');
  flat.push(names.map(k=>{const v=row.get(k);ensure(v===null||typeof v!=='object','قيمة غير صالحة في الحقل '+k);return v??''}))
 }
 function visit(node,parent){
  if(Array.isArray(node)){node.forEach(x=>visit(x,parent));return}
  ensure(isObject(node),'بنية JSON غير معروفة. استخدم القالب');
  const {pages,sheets,departments,records,rows=records,...own}=node,nested=pages||sheets||departments;
  if(nested){ensure(Array.isArray(nested),'بنية JSON غير معروفة. استخدم القالب');visit(nested,{...parent,...own});return}
  if(rows===undefined){record(node,parent);return}
  ensure(Array.isArray(rows)&&rows.every(isObject),'قائمة السجلات في JSON غير صالحة');
  const merged={...parent,...own};
  if(node.summary===true||rows.some(r=>'side' in r)){
   const page=cleanSheet({...merged,rows}),g=convertPage(page);
   if(g)groups.push({...g,warning:page.warning,sheet:true})
  }else rows.forEach(r=>record(r,merged))
 }
 visit(data,{});
 if(flat.length)groups.push(...fromTable([names,...flat]));
 return groups
}
async function readFile(f){
 ensure(f.size<=30*1024**2,'الملف أكبر من 30 ميغابايت');
 if(/\.xlsx$/i.test(f.name)){
  const known=[];
  for(const {name,rows,shift} of await readXlsx(await f.arrayBuffer())){
   if(!rows.slice(0,15).some(r=>{const h=r.map(headerKey);return header.slice(0,6).every(k=>h.includes(k))}))continue;
   try{known.push(...fromTable(rows,{strict:false,shift}))}catch(e){throw Error('ورقة '+name+' · '+e.message)}
  }
  ensure(known.length,'لا توجد ورقة فيها عناوين القالب وسجلات');
  return known
 }
 const text=await f.text(),groups=/\.json$/i.test(f.name)?parseJson(text):parse(text);
 ensure(groups.length,'لا توجد سجلات في الملف');
 return groups
}
async function ingest(files){
 const groups=[],errors=[];
 for(const f of files){
  fileStep(f,'reading','جارٍ القراءة');
  try{
   const list=await readFile(f);
   list.forEach((g,i)=>groups.push({...g,file:f,source:g.sheet?f.name+(list.length>1?' · جدول '+(i+1):''):''}));
   fileStep(f,'parsed','جارٍ الإدراج')
  }catch(e){fileStep(f,'issue','لم يُستورد');attached.get(f).title=f.name+' · '+e.message;errors.push(f.name+' · '+e.message)}
 }
 return {groups,errors}
}
function sourceInfo(g){
 const p=$('panels').lastElementChild;
 if(g.source){
  const tag=document.createElement('small');
  tag.textContent=g.source+' · '+g.rows.length+' سجل · راجع ثم حدّد القسم '+g.warning;
  p.prepend(tag);p.querySelector('input').checked=false
 }
 const trs=p.querySelectorAll('tbody tr');
 for(const [i,msg] of g.issues){
 const label=document.createElement('small');label.textContent=msg;
 trs[i].lastElementChild.prepend(label)
 }
}
