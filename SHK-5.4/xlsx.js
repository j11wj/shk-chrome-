// Minimal local .xlsx reader: ZIP + XML using browser APIs only. Nothing leaves the page.
async function unzip(buffer){
 const view=new DataView(buffer),bytes=new Uint8Array(buffer),broken='ملف Excel تالف أو محمي بكلمة مرور';
 let end=bytes.length-22;
 while(end>=0&&view.getUint32(end,true)!==0x06054b50)end--;
 ensure(end>=0,broken);
 const files=new Map();
 let at=view.getUint32(end+16,true);
 for(let n=view.getUint16(end+10,true);n>0;n--){
  ensure(at+46<=bytes.length&&view.getUint32(at,true)===0x02014b50,broken);
  const method=view.getUint16(at+10,true),packed=view.getUint32(at+20,true),size=view.getUint32(at+24,true);
  const nameLength=view.getUint16(at+28,true),local=view.getUint32(at+42,true);
  const name=new TextDecoder().decode(bytes.subarray(at+46,at+46+nameLength));
  files.set(name.replace(/^\//,'').toLowerCase(),{method,packed,size,local});
  at+=46+nameLength+view.getUint16(at+30,true)+view.getUint16(at+32,true)
 }
 return async path=>{
  const f=files.get(path.replace(/^\//,'').toLowerCase());
  if(!f)return null;
  ensure(f.size<=100*1024**2&&[0,8].includes(f.method),broken);
  const from=f.local+30+view.getUint16(f.local+26,true)+view.getUint16(f.local+28,true),data=bytes.subarray(from,from+f.packed);
  let text;
  try{text=f.method?await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text():new TextDecoder().decode(data)}catch{throw Error(broken)}
  const xml=new DOMParser().parseFromString(text,'application/xml');
  ensure(!xml.getElementsByTagName('parsererror').length,broken);
  return xml
 }
}
async function readXlsx(buffer){
 const open=await unzip(buffer),tags=(root,name)=>[...root.getElementsByTagNameNS('*',name)];
 const book=await open('xl/workbook.xml'),rels=await open('xl/_rels/workbook.xml.rels');
 ensure(book&&rels,'الملف ليس بصيغة xlsx');
 const words=await open('xl/sharedStrings.xml');
 // Skip phonetic runs (rPh); they repeat the text.
 const plain=e=>tags(e,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('');
 const shared=words?tags(words,'si').map(plain):[];
 const targets=new Map(tags(rels,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 const shift=['1','true'].includes(tags(book,'workbookPr')[0]?.getAttribute('date1904'))?1462:0;
 const sheets=[];
 for(const s of tags(book,'sheet')){
  if((s.getAttribute('state')||'visible')!=='visible')continue;
  const id=[...s.attributes].find(a=>a.localName==='id'&&a.name.includes(':'))?.value,target=targets.get(id)||'';
  const xml=await open(target.startsWith('/')?target:'xl/'+target);
  if(!xml)continue;
  const rows=[];
  for(const r of tags(xml,'row')){
   const row=[];let next=0;
   for(const c of tags(r,'c')){
    const letters=c.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
    const col=letters?[...letters].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1:next;
    next=col+1;
    const type=c.getAttribute('t'),raw=tags(c,'v')[0]?.textContent??'';
    row[col]=type==='s'?shared[Number(raw)]??'':type==='inlineStr'?plain(c):type==='str'?raw:type==='e'?'':type==='b'?raw:raw===''?'':Number(raw)
   }
   rows.push(Array.from(row,v=>v??''))
  }
  sheets.push({name:s.getAttribute('name')||'',rows,shift})
 }
 return sheets
}
