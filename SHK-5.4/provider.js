const services=[
 {name:'ChatGPT',home:'https://chatgpt.com/',model:'gpt-4.1-mini',key:''},
 {name:'Claude',home:'https://claude.ai/new',model:'claude-sonnet-4-6',key:''},
 {name:'Gemini',home:'https://gemini.google.com/app',model:'gemini-2.5-flash',key:''}
];
let channel=0,vendor=0,pendingRequest=null;
const icon=d=>'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
const bubbles=icon('M4 3h16v14H9l-5 4z M8 8h8M8 12h5'),codeIcon=icon('M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16');
for(const [id,d] of Object.entries({add:'M12 4v16M4 12h16',export:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',report:'M10 4H4v16h16v-6M12 12l9-9m-7 0h7v7'}))$(id).insertAdjacentHTML('afterbegin',icon(d));
$('viaWeb').insertAdjacentHTML('afterbegin',bubbles);
$('viaApi').insertAdjacentHTML('afterbegin',codeIcon);
services.forEach((s,i)=>{
 const b=document.createElement('button');b.textContent=s.name;
 b.onclick=()=>{vendor=i;renderProvider()};$('vendors').append(b)
});
function renderProvider(){
 const s=services[vendor];
 $('keyToggle').innerHTML=(channel?codeIcon:bubbles)+'<bdi>'+s.name+'</bdi> · '+(channel?'API':'الدردشة')+icon('M6 9l6 6 6-6');
 [...$('vendors').children].forEach((b,i)=>b.setAttribute('aria-pressed',i===vendor));
 ['viaWeb','viaApi'].forEach((id,i)=>$(id).setAttribute('aria-pressed',i===channel));
 $('credentials').hidden=!channel;$('visit').hidden=!!channel;
 $('modelName').value=s.model;$('secret').value=s.key;
 $('visit').href=s.home;$('visit').textContent='فتح محادثة '+s.name
}
function openProviders(){
 const r=$('keyToggle').getBoundingClientRect(),p=$('providers');
 p.showPopover();p.style.left=Math.max(8,Math.min(innerWidth-p.offsetWidth-8,r.left))+'px';
 p.style.top=Math.min(innerHeight-120,r.bottom+7)+'px';p.style.maxHeight=(innerHeight-parseFloat(p.style.top)-8)+'px'
}
$('keyToggle').setAttribute('aria-controls','providers');
$('providers').ontoggle=()=>$('keyToggle').setAttribute('aria-expanded',$('providers').matches(':popover-open'));
$('keyToggle').onclick=openProviders;
$('viaWeb').onclick=()=>{channel=0;renderProvider()};
$('viaApi').onclick=()=>{channel=1;renderProvider()};
$('applyMode').onclick=()=>$('providers').hidePopover();
$('providers').oninput=e=>e.stopPropagation();
$('modelName').oninput=e=>services[vendor].model=e.target.value.trim();
$('secret').oninput=e=>services[vendor].key=e.target.value.trim();
$('erase').onclick=()=>{services[vendor].key='';renderProvider();$('secret').focus()};
window.addEventListener('pagehide',()=>{services.forEach(s=>s.key='');$('secret').value=''});
renderProvider();
async function extractApi(input,id,prompt){
 const {model,key,name}=services[vendor],which=vendor;
 ensure(/^[a-zA-Z0-9._:-]+$/.test(model),'تحقق من اسم النموذج');
 const src=input.file_data||input.image_url,mimeType=src.slice(5,src.indexOf(';')),data=src.split(',')[1];
 let url,body,headers={'Content-Type':'application/json'};
 if(which===0){
 url='https://api.openai.com/v1/responses';headers.Authorization='Bearer '+key;
 body={model,store:false,input:[{role:'user',content:[{type:'input_text',text:prompt},input]}]}
 }else if(which===1){
 url='https://api.anthropic.com/v1/messages';
 Object.assign(headers,{'x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'});
 body={model,max_tokens:12000,messages:[{role:'user',content:[{type:input.file_data?'document':'image',source:{type:'base64',media_type:mimeType,data}},{type:'text',text:prompt}]}]}
 }else{
 url='https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent';
 headers['x-goog-api-key']=key;
 body={contents:[{parts:[{inlineData:{mimeType,data}},{text:prompt}]}]}
 }
 ensure(!stopScan,'توقف الاستخراج');
 pendingRequest=new AbortController();const timer=setTimeout(()=>pendingRequest?.abort(),240000);
 try{
 const res=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),credentials:'omit',redirect:'error',signal:pendingRequest.signal});
 ensure(res.ok,name+' · HTTP '+res.status+' · '+([401,403].includes(res.status)?'تحقق من المفتاح والصلاحيات':res.status===429?'راجع الحصة المتاحة':'راجع النموذج وحجم الملف'));
 const json=await res.json();
 const parts=which===0?json.output?.flatMap(x=>x.content||[]):which===1?json.content:json.candidates?.[0]?.content?.parts;
 const raw=parts?.filter(x=>!x.thought).map(x=>x.text||'').join('');
 ensure(raw,'لم تصل بيانات من '+name);
 try{return checkReply(raw,id)}catch{throw Error('لم يطابق الرد تنسيق الكشف المطلوب')}
 }finally{clearTimeout(timer);pendingRequest=null}
}
