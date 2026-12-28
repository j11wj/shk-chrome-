// People marked present in the selected sheets who have no punch in the system report. Read-only.
const noPunchHeads=['ت','الاسم','رقم الباج','الوقت','القسم','تاريخ الدوام','الدخول','الخروج','الحالة في النظام','ملاحظات'];
let noPunch=null;
// Number of punches in "first in / last out", or null when the cell is not understood.
function punchCount(text){
 const t=digits(text||'').replace(/(work|العمل)[\s\S]*$/i,'');
 const times=t.match(/\d{1,2}:\d{2}/g)?.length||0,blanks=t.match(/[-–—]+\s*:\s*[-–—]+/g)?.length||0;
 return times+blanks===2?times:null
}
// Morning is an entry from 04:00 to 11:59. Without an entry time the department's shift letter decides.
function dayPart(start,dept){
 if(start)return start>='04:00'&&start<'12:00'?'صباحي':'مسائي';
 const s=deptShift(dept);return s?(s==='ص'?'صباحي':'مسائي'):'غير محدد'
}
function buildNoPunch(records,results){
 const list=[],out={list,unread:0,single:0};
 for(const [date,dept,id,,a,b,,memo] of records){
  const hits=(results.get(date+'/'+id)||[]).filter(x=>x.id===id),n=hits.length===1?punchCount(hits[0].punch):null;
  if(n===null){out.unread++;continue}
  if(n===1)out.single++;
  if(!n)list.push([hits[0].name,id,dayPart(a,dept),dept,date,a,b,hits[0].state,memo])
 }
 const order=['صباحي','مسائي','غير محدد'];
 list.sort((x,y)=>order.indexOf(x[2])-order.indexOf(y[2])||x[4].localeCompare(y[4])||x[3].localeCompare(y[3],'ar')||x[1]-y[1]);
 list.forEach((r,i)=>r.unshift(i+1));
 return out
}
function showNoPunch(message){
 const n=noPunch?.list.length||0;
 $('noPunchView').hidden=$('noPunchExport').hidden=!n;
 if(message!==undefined){$('noPunchInfo').textContent=message;return}
 const part=p=>noPunch.list.filter(r=>r[3]===p).length,other=part('غير محدد');
 $('noPunchInfo').textContent='بلا بصمة '+n+' · صباحي '+part('صباحي')+' · مسائي '+part('مسائي')+(other?' · غير محدد '+other:'')+(noPunch.single?' · ببصمة واحدة '+noPunch.single+' (خارج القائمة)':'')+(noPunch.unread?' · تعذرت قراءة '+noPunch.unread:'')
}
// The list belongs to the exact records it was read for.
function syncNoPunch(records){
 if(noPunch&&(!records||signature(records)!==noPunch.key)){noPunch=null;showNoPunch('تغيّرت السجلات. استخرج القائمة من جديد.')}
}
async function findNoPunch(){
 noPunch=null;showNoPunch('');
 let end='لم تكتمل القراءة';
 try{
  const all=collect(),seen=new Set();
  // Incomplete records count too: "present without a badge" often has no exit time.
  const present=all.filter(r=>{const k=r[0]+'/'+r[2];return r[3]==='حاضر'&&r[0]&&/^\d+$/.test(r[2])&&!seen.has(k)&&seen.add(k)});
  ensure(present.length,'لا يوجد حاضرون في الأقسام المحددة');
  showNoPunch('جارٍ قراءة '+present.length+' سجل');
  const results=await readSystem(present);
  if(!results){showNoPunch('أُوقفت القراءة بطلبك.');return}
  noPunch={...buildNoPunch(present,results),key:signature(all)};
  ensure(noPunch.unread<present.length,'لم يُعثر على عمود الدخول والخروج في التقرير أو لم تظهر السجلات');
  end='اكتملت قراءة البصمات';showNoPunch();note($('noPunchInfo').textContent)
 }catch(e){noPunch=null;showNoPunch('تعذر الاستخراج · '+e.message);note('تعذر استخراج الحضور بلا بصمة. '+e.message,true)}
 finally{$('progressText').textContent=end;refresh()}
}
function crc32(data){
 let c=-1;
 for(const x of data){c^=x;for(let k=0;k<8;k++)c=c>>>1^(c&1?0xEDB88320:0)}
 return ~c>>>0
}
// Uncompressed ZIP, enough for a small workbook.
function zipFiles(files){
 const enc=new TextEncoder(),parts=[],dir=[];let at=0,size=0;
 const head=(sig,n)=>{const v=new DataView(new ArrayBuffer(n));v.setUint32(0,sig,true);return v};
 for(const [path,text] of files){
  const name=enc.encode(path),data=enc.encode(text),crc=crc32(data);
  const common=(v,o)=>{v.setUint16(o,20,true);v.setUint16(o+2,0x800,true);v.setUint16(o+8,0x21,true);v.setUint32(o+10,crc,true);v.setUint32(o+14,data.length,true);v.setUint32(o+18,data.length,true);v.setUint16(o+22,name.length,true)};
  const local=head(0x04034b50,30),entry=head(0x02014b50,46);
  common(local,4);entry.setUint16(4,20,true);common(entry,6);entry.setUint32(42,at,true);
  parts.push(local,name,data);dir.push(entry,name);at+=30+name.length+data.length;size+=46+name.length
 }
 const end=head(0x06054b50,22);
 end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,size,true);end.setUint32(16,at,true);
 return new Blob([...parts,...dir,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
function writeXlsx(rows,widths,title){
 const ns='http://schemas.openxmlformats.org/',main=ns+'spreadsheetml/2006/main',rel=ns+'officeDocument/2006/relationships',top='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const safe=v=>String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
 const cell=(v,r,c)=>{const ref=String.fromCharCode(65+c)+(r+1),s=r?'':' s="1"';return typeof v==='number'?'<c r="'+ref+'"'+s+'><v>'+v+'</v></c>':'<c r="'+ref+'"'+s+' t="inlineStr"><is><t xml:space="preserve">'+safe(v)+'</t></is></c>'};
 const sheet=top+'<worksheet xmlns="'+main+'"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((v,c)=>cell(v,r,c)).join('')+'</row>').join('')+'</sheetData><autoFilter ref="A1:'+String.fromCharCode(64+widths.length)+rows.length+'"/></worksheet>';
 const type='application/vnd.openxmlformats-officedocument.spreadsheetml.';
 return zipFiles([
  ['[Content_Types].xml',top+'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="'+type+'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="'+type+'worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="'+type+'styles+xml"/></Types>'],
  ['_rels/.rels',top+'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
  ['xl/workbook.xml',top+'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets><sheet name="'+safe(title)+'" sheetId="1" r:id="rId1"/></sheets></workbook>'],
  ['xl/_rels/workbook.xml.rels',top+'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'],
  ['xl/styles.xml',top+'<styleSheet xmlns="'+main+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>'],
  ['xl/worksheets/sheet1.xml',sheet]
 ])
}
function saveBlob(blob,name){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
const noPunchFile=()=>writeXlsx([noPunchHeads,...noPunch.list.map(r=>r.map((v,i)=>i===2&&/^[1-9]\d{0,14}$/.test(v)?Number(v):v))],[6,34,12,12,38,14,10,10,16,32],'حضور بلا بصمة');
$('noPunchFind').onclick=findNoPunch;
$('noPunchExport').onclick=()=>{
 if(!noPunch)return;
 const days=[...new Set(noPunch.list.map(r=>r[5]))].sort();
 saveBlob(noPunchFile(),'حضور-بلا-بصمة-'+days[0]+(days.length>1?'-إلى-'+days.at(-1):'')+'.xlsx')
};
$('noPunchView').onclick=()=>{
 if(!noPunch)return;
 const fill=(body,rows,tag)=>body.replaceChildren(...rows.map(r=>{const tr=document.createElement('tr');tr.append(...r.map(v=>{const c=document.createElement(tag);c.textContent=v;return c}));return tr}));
 const box=$('noPunchDialog');fill(box.querySelector('thead'),[noPunchHeads],'th');fill(box.querySelector('tbody'),noPunch.list,'td');box.showModal()
};
$('noPunchClose').onclick=()=>$('noPunchDialog').close();
