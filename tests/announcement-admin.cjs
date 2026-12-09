// Run with jsdom 26 installed: NODE_PATH=/path/to/node_modules node tests/announcement-admin.cjs
const {JSDOM}=require('jsdom');
const fs=require('node:fs'), assert=require('node:assert/strict');
const source=fs.readFileSync('admin/js/admin.js','utf8').replace(/^import .*;\n/gm,'');
const html=fs.readFileSync('admin/index.html','utf8');
async function scenario(role){
 const dom=new JSDOM(html,{url:'https://example.com/admin/',runScripts:'outside-only'}),w=dom.window;
 const writes=[],requests=[],errors=[];const $=id=>w.document.getElementById(id);
 const post={id:'fixture',title:'測試公告',category:'活動',date:'2026-12-09',content:'測試文字',published:true,pinned:true,files:[{name:'測試.pdf',url:'https://example.com/test.pdf',size:1024}],images:[{name:'圖片',url:'https://example.com/image.png'}]};
 w.db={};w.auth={authStateReady:async()=>{}};w.allowedAdmins=[];w.uploadServiceConfig={baseUrl:'https://upload.invalid'};w.GoogleAuthProvider=function(){};
 w.signInWithPopup=async()=>{};w.signOut=async()=>{};w.onAuthStateChanged=(a,fn)=>{w.login=fn};
 w.collection=w.query=w.orderBy=w.doc=(...args)=>args;w.serverTimestamp=()=>({test:true});
 w.getDoc=async()=>({exists:()=>true,data:()=>({users:[{email:'test@example.com',name:'測試老師',role}]})});
 for(const name of ['addDoc','updateDoc','deleteDoc','setDoc'])w[name]=async(...args)=>{writes.push({name,args})};
 w.onSnapshot=(q,fn)=>{fn({docs:[{id:post.id,data:()=>JSON.parse(JSON.stringify(post))}]});return ()=>{}};
 w.fetch=async(url)=>{requests.push(url);throw Error('Unexpected network request')};
 w.alert=()=>{};w.confirm=()=>false;w.scrollTo=()=>{};w.addEventListener('error',e=>errors.push(e.error));
 w.eval(source);await w.login({email:'test@example.com',displayName:'測試老師'});
 assert.equal(writes.length,0,'opening does not write data');assert.equal(requests.length,0,'no capacity request');
 assert.equal($('statTotal').textContent,'1');assert.equal($('appView').classList.contains('hidden'),false);
 for(const id of ['templateSelect','aiModal','view-capacity','view-settings','sidebarCapacityStatus'])assert.equal($(id),null);
 assert.equal(w.document.querySelectorAll('.nav-item').length,3);
 w.document.querySelector('[data-edit]').click();assert.equal($('editId').value,'fixture');assert.equal($('title').value,post.title);assert.equal($('filePreview').textContent.includes('測試.pdf'),true);
 assert.equal($('published').disabled,role==='assistant');assert.equal($('published').checked,role!=='assistant');
 $('previewBtn').click();assert.equal($('previewModal').classList.contains('hidden'),false);assert.equal($('previewContent').textContent.includes('測試.pdf'),true);$('closePreviewBtn').click();
 $('content').value='本機修改';$('postForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.equal(writes.length,1);assert.equal(writes[0].name,'updateDoc');
 const payload=writes[0].args[1];assert.equal(payload.content,'本機修改');assert.equal(payload.files[0].url,post.files[0].url);assert.equal(payload.images[0].url,post.images[0].url);assert.equal(payload.published,role!=='assistant');
 assert.equal($('editId').value,'');assert.equal($('title').value,'');
 $('title').value='新增測試';$('content').value='新內容';$('date').value='2026-12-09';$('postForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setImmediate(r));assert.equal(writes[1].name,'addDoc');
 w.document.querySelector('[data-view="library"]').click();assert.equal($('view-library').classList.contains('hidden'),false);assert.equal($('libraryList').textContent.includes('測試.pdf'),true);
 $('adminSearch').value='無符合';$('adminSearch').dispatchEvent(new w.Event('input'));assert.equal($('postList').textContent,'目前沒有內容');
 assert.equal(errors.length,0);dom.window.close();
}
(async()=>{for(const role of ['teacher','assistant','superAdmin'])await scenario(role);console.log('PASS: teacher, assistant, super admin — login, navigation, edit/reset, preview, mocked create/save, preserved attachments, search, zero background writes/requests');})().catch(e=>{console.error(e);process.exitCode=1});
