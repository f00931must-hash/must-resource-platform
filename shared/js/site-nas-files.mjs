const API='https://must-nas-storage-access-test.f00931-must.workers.dev/site-files/v1/',CHUNK=128*1024,MAX=20*1024*1024;
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
function encode(bytes){let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out);}
export function createSiteNasFiles({system,getUser,progress=()=>{},fetcher=fetch,configUrl=new URL('./nas-upload-config.json',import.meta.url)}){
 const enabled=fetcher(configUrl,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(2500)}).then(async r=>r.ok?await r.json():null).then(c=>c?.enabled===true&&c.release==='site-nas1').catch(()=>false);
 async function rpc(op,input){const user=getUser();if(!user)throw Error('請先登入後台');const r=await fetcher(API+op,{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),body:JSON.stringify({system,...input})});let data;try{data=await r.json()}catch{throw Error('NAS 上傳服務回應不正確')}if(!r.ok||data.ok!==true)throw Object.assign(Error(data.error||'NAS 上傳服務暫時無法使用'),{code:data.error});return data;}
 return {enabled:()=>enabled,status:()=>rpc('status',{}),async upload(file,{title='',date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(new Date())}={}){
 if(file.size<1||file.size>MAX)throw Error('附件請選擇 20 MB 以內的非空白檔案');progress('正在準備附件：'+file.name);const bytes=new Uint8Array(await file.arrayBuffer()),hash=await sha(bytes);
 const start=await rpc('start',{name:file.name,type:file.type||'',size:file.size,sha256:hash,requestId:crypto.randomUUID(),title:String(title).slice(0,200),date});if(!/^[a-f0-9-]{36}$/.test(start.uploadId||'')||start.chunkSize!==CHUNK||!Number.isSafeInteger(start.received)||start.received<0||start.received>file.size)throw Error('NAS 上傳回應不符');
 try{for(let offset=start.received;offset<bytes.length;offset+=CHUNK){const result=await rpc('chunk',{uploadId:start.uploadId,offset,data:encode(bytes.subarray(offset,offset+CHUNK))});if(result.uploadId!==start.uploadId||result.received!==Math.min(offset+CHUNK,bytes.length))throw Error('NAS 上傳進度不一致');progress('附件上傳中：'+Math.round(result.received/bytes.length*100)+'%');}
 progress('正在核對附件…');const result=await rpc('finish',{uploadId:start.uploadId}),f=result.file;
 if(!f||f.name!==file.name||f.size!==file.size||f.sha256!==hash||f.path!=='nas-public/'+system+'/'+start.uploadId||f.url!=='https://must-nas-storage-access-test.f00931-must.workers.dev/site-files/file?system='+system+'&asset='+start.uploadId)throw Error('NAS 附件核對失敗');progress('附件已上傳並核對，請記得儲存'+(system==='announcement'?'公告':'活動')+'。');return f;
 }catch(e){try{await rpc('abort',{uploadId:start.uploadId})}catch{}progress('附件上傳未完成：'+e.message);throw e;}
 }};
}
export function installSiteNasFiles({system,getUser,document:doc=document,fetcher=fetch}){
 const anchor=doc.getElementById(system==='announcement'?'filePreview':'attachmentsBox');const status=doc.createElement('p');status.id='nasUploadStatus';status.setAttribute('role','status');status.setAttribute('aria-live','polite');const button=doc.createElement('button');button.type='button';button.className='ghost-btn';button.textContent='檢查 NAS 上傳連線';const panel=doc.createElement('div');panel.className='nas-upload-check';panel.append(button,status);anchor?.insertAdjacentElement('afterend',panel);
 const client=createSiteNasFiles({system,getUser,fetcher,progress:message=>{status.textContent=message}});
 button.onclick=async()=>{button.disabled=true;status.textContent='正在檢查附件儲存連線…';try{const r=await client.status();if(r.ready!==true||r.chunkSize!==CHUNK||r.maxSize!==MAX)throw Error('NAS 服務版本不符');status.textContent='NAS 上傳連線正常，已有 '+r.count+' 份新附件。'+(await client.enabled()?'新上傳會存到 NAS。':'正式上傳尚未切換。');}catch(e){status.textContent='NAS 上傳連線尚未就緒：'+e.message;}finally{button.disabled=false}};
 return client;
}
