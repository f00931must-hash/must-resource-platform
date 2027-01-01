import {restoreStoredAuth,adminSignInController} from "../../shared/js/admin-session.mjs?v=20270101-auth1";
import {installSiteNasFiles} from "../../shared/js/site-nas-files.mjs?v=20270101-upload2";
import {nasPublicUrl} from "../../shared/js/nas-public-files.mjs?v=20270101-nas1";
import { db, auth } from "../../shared/js/firebase-app.js";
import { allowedAdmins, uploadServiceConfig } from "../../shared/js/firebase-config.js";
import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut as firebaseSignOut , signInWithCustomToken, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { collection, addDoc, updateDoc, deleteDoc, doc, getDoc, setDoc, query, orderBy, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

console.log("MUST Resource Platform Admin v5.1 loaded");
const $ = id => document.getElementById(id);
const provider = new GoogleAuthProvider();
function announcementLoginStatus(message){let el=$("loginStatus");if(!el){el=document.createElement('p');el.id='loginStatus';el.setAttribute('role','status');el.setAttribute('aria-live','polite');$("loginBtn")?.before(el);}el.textContent=message;}
await restoreStoredAuth({auth,setPersistence,browserLocalPersistence,button:$("loginBtn"),status:announcementLoginStatus});


// Optional helper sign-in bridge; the original Google path remains available.
let helperSession={logout:()=>firebaseSignOut(auth),beforeGoogleLogin:async()=>{}};
const signOut=selectedAuth=>selectedAuth===auth?helperSession.logout():firebaseSignOut(selectedAuth);
try{
  const module=await Promise.race([import("https://f00931must-hash.github.io/must-resource-center/helper-accounts/child-session.mjs?v=20261231-nas1"),new Promise((_,reject)=>setTimeout(()=>reject(new Error("optional-helper-bridge-timeout")),3000))]);
  helperSession=await module.prepareHelperSession({auth,system:"announcement",signInWithCustomToken,signOut:firebaseSignOut,setPersistence,browserLocalPersistence});
}catch{/* Optional bridge failure does not interrupt existing Google login. */}
async function helperGooglePopup(...args){await helperSession.beforeGoogleLogin();return signInWithPopup(...args)}

let announcements = [], adminKeyword = "", uploadedImages = [], uploadedFiles = [], staffUsers = [], currentUser = null, currentRole = "guest";
const nasFiles=installSiteNasFiles({system:"announcement",getUser:()=>currentUser});
const builtInSuperAdmins = (allowedAdmins || []).map(normalizeEmail);

function normalizeEmail(email){ return String(email || "").trim().toLowerCase(); }
function roleLabel(role){ return role==="superAdmin" ? "👑 超級管理員" : role==="teacher" ? "👨‍🏫 老師" : role==="assistant" ? "📝 助理" : "未授權"; }
function isSuperAdmin(){ return currentRole === "superAdmin"; }
function canManagePosts(){ return currentRole === "superAdmin" || currentRole === "teacher"; }
function canAssistantDraft(){ return currentRole === "assistant"; }
function on(id, ev, fn){ const el=$(id); if(el) el.addEventListener(ev, fn); }

let announcementLoginAttempt=0;
async function openAnnouncementAdmin(user){
 const attempt=++announcementLoginAttempt;$("loginView")?.classList.remove("hidden");$("appView")?.classList.add("hidden");
 if(unsubscribe){unsubscribe();unsubscribe=null;}
 currentUser=user||null;currentRole="guest";
 if(!user){announcementLoginStatus("老師請使用 Google 登入；小幫手請由入口使用帳號密碼登入。");return;}
 const isCurrent=()=>attempt===announcementLoginAttempt&&auth.currentUser?.uid===user.uid;
 announcementLoginStatus("正在確認公告後台權限…");let timer;
 try{
  await Promise.race([loadStaffUsers(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error('Login timeout'),{code:'login/timeout'})),20000);})]);
  if(!isCurrent())return;currentRole=getRoleByEmail(user.email);
  if(currentRole==="guest"){announcementLoginStatus("這個帳號尚未取得公告後台權限，請回入口確認並同步權限。");return;}
  $("loginView")?.classList.add("hidden");$("appView")?.classList.remove("hidden");
  const rec=findStaffByEmail(user.email);$("userInfo").innerHTML=`👤 ${esc(rec?.name||user.displayName||user.email)} <span class="role-badge">${roleLabel(currentRole)}</span>`;
  announcementLoginStatus("");applyRoleUi();resetForm();listenPosts();
 }catch(error){if(isCurrent())announcementLoginStatus("公告後台權限檢查未完成（"+String(error.code||'connection_error')+"），請按「重新確認後台權限」重試。");}
 finally{clearTimeout(timer);}
}
const loginController=adminSignInController({auth,open:openAnnouncementAdmin,signIn:()=>helperGooglePopup(auth,provider),button:$("loginBtn"),status:announcementLoginStatus});
on("loginBtn","click",loginController.login);
on("logoutBtn","click",()=>signOut(auth));
onAuthStateChanged(auth,user=>{void loginController.restore(user);},error=>announcementLoginStatus("登入狀態讀取未完成（"+String(error.code||'connection_error')+"），請重新整理。"));

async function loadStaffUsers(){
  const ref=doc(db,"settings","admins");
  const snap=await getDoc(ref);
  staffUsers=snap.exists() ? (snap.data().users || []) : [];
  for(const email of builtInSuperAdmins){
    if(!staffUsers.some(u=>normalizeEmail(u.email)===email)){
      staffUsers.push({name:"最高管理員", email, role:"superAdmin", builtIn:true});
    }
  }
  // 權限由 Portal 同步，不在公告平台自動覆寫名單。
  renderStaffList();
}
async function saveStaffUsers(showAlert=true){
  const normalized=[], seen=new Set();
  for(const u of staffUsers){
    const email=normalizeEmail(u.email);
    if(!email || seen.has(email)) continue;
    seen.add(email);
    normalized.push({name:u.name||email, email, role:builtInSuperAdmins.includes(email)?"superAdmin":(u.role||"teacher"), builtIn:builtInSuperAdmins.includes(email)});
  }
  staffUsers=normalized;
  await setDoc(doc(db,"settings","admins"),{
    users:staffUsers,
    superAdmins:staffUsers.filter(u=>u.role==="superAdmin").map(u=>normalizeEmail(u.email)),
    teachers:staffUsers.filter(u=>u.role==="teacher").map(u=>normalizeEmail(u.email)),
    assistants:staffUsers.filter(u=>u.role==="assistant").map(u=>normalizeEmail(u.email)),
    updatedAt:serverTimestamp()
  },{merge:true});
  renderStaffList();
  if(showAlert) alert("管理員名單已更新。");
}
function findStaffByEmail(email){ const t=normalizeEmail(email); return staffUsers.find(u=>normalizeEmail(u.email)===t); }
function getRoleByEmail(email){ const t=normalizeEmail(email); if(builtInSuperAdmins.includes(t)) return "superAdmin"; return findStaffByEmail(t)?.role || "guest"; }
function applyRoleUi(){
  $("roleManager")?.classList.toggle("hidden",!isSuperAdmin());
  $("roleManagerLocked")?.classList.toggle("hidden",isSuperAdmin());
  if(canAssistantDraft()){
    $("published").checked=false; $("published").disabled=true; $("pinned").checked=false; $("pinned").disabled=true; $("assistantHint")?.classList.remove("hidden");
  }else{
    $("published").disabled=false; $("pinned").disabled=false; $("assistantHint")?.classList.add("hidden");
  }
}
function renderStaffList(){
  const el=$("staffList"); if(!el) return;
  if(!staffUsers.length){ el.innerHTML='<div class="empty">尚未建立管理員名單</div>'; return; }
  el.innerHTML=staffUsers.map(u=>{
    const email=normalizeEmail(u.email), built=builtInSuperAdmins.includes(email);
    return `<div class="staff-card"><div class="staff-main"><div class="staff-name">${esc(u.name||email)} <span class="role-badge">${roleLabel(u.role)}</span>${built?'<span class="role-badge">內建</span>':""}</div><div class="staff-email">${esc(email)}</div></div><div class="tool-row"><button type="button" class="ghost-btn" data-edit-staff="${esc(email)}">帶入修改</button>${built?"":`<button type="button" class="ghost-btn" data-remove-staff="${esc(email)}">移除</button>`}</div></div>`;
  }).join("");
}
on("addStaffBtn","click",async()=>{
  if(!isSuperAdmin()) return alert("只有超級管理員可以新增老師。");
  const name=$("staffName").value.trim(), email=normalizeEmail($("staffEmail").value), role=$("staffRole").value;
  if(!email || !email.includes("@")) return alert("請輸入正確 Email。");
  const existing=staffUsers.find(u=>normalizeEmail(u.email)===email);
  if(existing){ existing.name=name||existing.name||email; existing.role=builtInSuperAdmins.includes(email)?"superAdmin":role; }
  else staffUsers.push({name:name||email,email,role});
  $("staffName").value=""; $("staffEmail").value=""; $("staffRole").value="teacher";
  await saveStaffUsers(true);
});

document.addEventListener("click",async e=>{
  const nav=e.target.closest(".nav-item"); if(nav) return showView(nav.dataset.view);
  const editStaff=e.target.closest("[data-edit-staff]"); if(editStaff){ const u=findStaffByEmail(editStaff.dataset.editStaff); if(u){ $("staffName").value=u.name||""; $("staffEmail").value=normalizeEmail(u.email); $("staffRole").value=u.role||"teacher"; } return; }
  const removeStaff=e.target.closest("[data-remove-staff]"); if(removeStaff){ if(!isSuperAdmin()) return alert("只有超級管理員可以移除老師。"); const email=normalizeEmail(removeStaff.dataset.removeStaff); if(builtInSuperAdmins.includes(email)) return alert("內建最高管理員不可移除。"); if(!confirm("確定移除這位人員？\n"+email)) return; staffUsers=staffUsers.filter(u=>normalizeEmail(u.email)!==email); await saveStaffUsers(true); return; }
  const editBtn=e.target.closest("[data-edit]"); if(editBtn) return editPost(editBtn.dataset.edit);
  const delBtn=e.target.closest("[data-delete]"); if(delBtn){ if(!canManagePosts()) return alert("你的權限不能刪除公告。"); if(confirm("確定刪除這筆內容？")) await deleteDoc(doc(db,"announcements",delBtn.dataset.delete)); return; }
  const lineBtn=e.target.closest("[data-line]"); if(lineBtn) return copyLineText(lineBtn.dataset.line);
  const imgBtn=e.target.closest("[data-img]"); if(imgBtn){ uploadedImages.splice(Number(imgBtn.dataset.img),1); renderPreviews(); return; }
  const fileBtn=e.target.closest("[data-file]"); if(fileBtn){ uploadedFiles.splice(Number(fileBtn.dataset.file),1); renderPreviews(); return; }
  const delFile=e.target.closest("[data-delete-file]"); if(delFile){ const [postId,idx]=delFile.dataset.deleteFile.split("|"); return deleteAttachment(postId,idx); }
  const delAll=e.target.closest("[data-delete-all-files]"); if(delAll){ return deleteAllAttachments(delAll.dataset.deleteAllFiles); }
});

let unsubscribe=null;
function listenPosts(){
  if(unsubscribe) return;
  unsubscribe=onSnapshot(query(collection(db,"announcements"),orderBy("date","desc")),snap=>{
    announcements=snap.docs.map(d=>({id:d.id,...d.data()}));
    updateStats(); renderList(); renderRecent(); renderLibrary();
  },err=>{ console.error(err); alert("讀取公告失敗：\n"+err.message); });
}
function showView(view){
  if(!["dashboard", "posts", "library"].includes(view)) return;
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
  document.querySelectorAll(".view").forEach(v=>v.classList.add("hidden"));
  $("view-"+view)?.classList.remove("hidden");
  $("pageTitle").textContent={dashboard:"儀表板",posts:"公告管理",library:"附件中心"}[view]||"管理平台";
}


setupDrop("imageDrop","imageInput","image"); setupDrop("fileDrop","fileInput","file");
function setupDrop(zoneId,inputId,type){
  const zone=$(zoneId), input=$(inputId); if(!zone||!input) return;
  zone.addEventListener("click",()=>input.click());
  zone.addEventListener("dragover",e=>{e.preventDefault();zone.classList.add("dragover");});
  zone.addEventListener("dragleave",()=>zone.classList.remove("dragover"));
  zone.addEventListener("drop",e=>{e.preventDefault();zone.classList.remove("dragover");handleFiles([...e.dataTransfer.files],type);});
  input.addEventListener("change",()=>handleFiles([...input.files],type));
}
async function uploadServiceRequest(path, options={}){
  if(!currentUser) throw new Error("請先登入後台。");
  const token=await currentUser.getIdToken(true);
  const response=await fetch(`${uploadServiceConfig.baseUrl.replace(/\/$/,"")}${path}`,{
    ...options,
    headers:{Authorization:`Bearer ${token}`,...(options.headers||{})}
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok || data.ok===false) throw new Error(data.error||`上傳服務錯誤（${response.status}）`);
  return data;
}
async function handleFiles(files,type){
  if(!files.length) return;
  for(const file of files){
    try{
      const form=new FormData();
      form.append("file",file);
      form.append("system",uploadServiceConfig.system||"announcement");
      form.append("category",type==="image"?"images":"attachments");
      form.append("referenceId",$("editId")?.value||"new-post");
      const result=await nasFiles.enabled()?{file:await nasFiles.upload(file,{title:$("title").value,date:$("date").value||undefined})}:await uploadServiceRequest("/upload",{method:"POST",body:form});
      const item={
        name:file.name,
        url:result.file.url,
        path:result.file.path,
        sha:result.file.sha,
        size:result.file.size,
        type:result.file.mimeType,
        uploadedBy:result.file.uploadedBy,
        uploadedAt:result.file.uploadedAt
      };
      if(type==="image") uploadedImages.push(item); else uploadedFiles.push(item);
    }catch(e){
      console.error(e);
      alert("上傳失敗："+file.name+"\n"+e.message);
    }
  }
  renderPreviews();
}
function renderPreviews(){
  $("imagePreview").innerHTML=uploadedImages.map((x,i)=>`<div class="preview-item"><img src="${normalizePreviewUrl(x.url)}"><div>${esc(x.name)}</div><button type="button" class="remove-mini" data-img="${i}">移除</button></div>`).join("");
  $("filePreview").innerHTML=uploadedFiles.map((x,i)=>`<div class="preview-item"><strong>📎 ${esc(x.name)}</strong><br><small>${Math.round((x.size||0)/1024)} KB</small><button type="button" class="remove-mini" data-file="${i}">移除</button></div>`).join("");
}
on("resetBtn","click",resetForm); on("previewBtn","click",showPreviewFromForm); on("lineBtn","click",copyLineTextFromForm);
on("closePreviewBtn","click",()=>$("previewModal").classList.add("hidden"));
on("adminSearch","input",e=>{ adminKeyword=e.target.value.trim(); renderList(); });

function formatBytes(bytes){
  const n = Number(bytes || 0);
  if(n >= 1024*1024*1024) return (n/1024/1024/1024).toFixed(2)+" GB";
  if(n >= 1024*1024) return (n/1024/1024).toFixed(1)+" MB";
  if(n >= 1024) return (n/1024).toFixed(1)+" KB";
  return n+" B";
}
async function deleteGithubFileIfPossible(file){
  const path=file?.path || "";
  if(path.startsWith("nas-public/"))return {nas:true,legacy:false};
  if(!path || !path.startsWith("uploads/")) return {legacy:true};
  await uploadServiceRequest("/delete",{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({path,sha:file.sha||""})
  });
  return {legacy:false};
}
async function deleteAttachment(postId, fileIndex){
  const post = announcements.find(p=>p.id===postId);
  if(!post) return alert("找不到公告。");
  const files = [...(post.files || [])];
  const file = files[Number(fileIndex)];
  if(!file) return alert("找不到附件。");
  if(!confirm(file.path?.startsWith("nas-public/")?`確定從公告移除此附件？\n\n${file.name}\n\n公告文字與 NAS 原檔會保留。`:`確定刪除附件？\n\n${file.name}\n\n公告文字會保留，附件會永久刪除。`)) return;
  try{
    const deletion=await deleteGithubFileIfPossible(file);
    files.splice(Number(fileIndex),1);
    await updateDoc(doc(db,"announcements",postId), {files, updatedAt:serverTimestamp()});
    alert(deletion.nas?"附件連結已從公告移除，NAS 原檔保留。":deletion.legacy?"附件已從公告移除。這是舊版檔案，原 Repository 內的實體檔案未自動刪除。":"附件已刪除，公告已保留。");
  }catch(e){
    console.error(e);
    alert("刪除失敗：\n"+e.message);
  }
}
async function deleteAllAttachments(postId){
  const post = announcements.find(p=>p.id===postId);
  if(!post) return alert("找不到公告。");
  const files = [...(post.files || [])];
  if(!files.length) return alert("這篇公告沒有附件。");
  if(!confirm(`確定刪除這篇公告的全部附件？\n\n${post.title}\n\n共 ${files.length} 個附件。\n公告文字會保留。`)) return;
  try{
    for(const file of files){
      await deleteGithubFileIfPossible(file);
    }
    await updateDoc(doc(db,"announcements",postId), {files:[], updatedAt:serverTimestamp()});
    alert(files.some(f=>f.path?.startsWith("nas-public/"))?"附件連結已全部從公告移除，NAS 原檔與公告文字保留。":"這篇公告的附件已全部刪除，公告已保留。");
  }catch(e){
    console.error(e);
    alert("刪除失敗：\n"+e.message);
  }
}

function updateStats(){
  $("statTotal").textContent=announcements.length;
  $("statPublished").textContent=announcements.filter(a=>a.published!==false).length;
  $("statDraft").textContent=announcements.filter(a=>a.published===false).length;
  $("statFiles").textContent=announcements.reduce((sum,a)=>sum+(a.files?.length||0),0);
}
$("postForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(canAssistantDraft()){ $("published").checked=false; $("pinned").checked=false; }
  const title=$("title").value.trim(), content=$("content").value.trim(), date=$("date").value;
  if(!title||!content||!date) return alert("標題、日期、內容必填");
  const urlImages=$("imageUrlInput").value.split("\n").map(x=>x.trim()).filter(Boolean).map(url=>({url,name:url.split("/").pop()}));
  const urlFiles=$("fileUrlInput").value.split("\n").map(x=>x.trim()).filter(Boolean).map(line=>{const [name,url]=line.split("|").map(x=>x.trim()); return {name:name||url,url:url||name};});
  const data={title,content,date,deadline:$("deadline").value||"",category:$("category").value,published:$("published").checked,pinned:$("pinned").checked,images:[...uploadedImages,...urlImages],files:[...uploadedFiles,...urlFiles],authorEmail:currentUser?.email||"",authorName:findStaffByEmail(currentUser?.email)?.name||currentUser?.displayName||currentUser?.email||"",updatedAt:serverTimestamp()};
  try{ const id=$("editId").value; if(id) await updateDoc(doc(db,"announcements",id),data); else{data.createdAt=serverTimestamp(); await addDoc(collection(db,"announcements"),data);} alert("已儲存"); resetForm(); }
  catch(e){ console.error(e); alert("儲存失敗：\n"+e.message); }
});
function renderList(){ const data=announcements.filter(a=>!adminKeyword||(a.title||"").includes(adminKeyword)||(a.content||"").includes(adminKeyword)); $("postList").innerHTML=data.length?data.map(cardHtml).join(""):'<div class="empty">目前沒有內容</div>'; }
function renderRecent(){ $("recentList").innerHTML=announcements.slice(0,5).map(cardHtml).join("")||'<div class="empty">目前沒有內容</div>'; }
function cardHtml(a){
  const deleteButton=canManagePosts()?`<button class="ghost-btn" data-delete="${a.id}">刪除</button>`:"";
  return `<article class="admin-card"><div><div class="admin-card-title">${a.pinned?"📌 ":""}${a.published===false?"【草稿】":"【發布】"}【${esc(a.category)}】${esc(a.title)}</div><div class="admin-card-meta">${esc(a.date)}｜圖片 ${(a.images||[]).length}｜附件 ${(a.files||[]).length}${a.deadline?`｜截止 ${esc(a.deadline)}`:""}${a.authorName?`｜發布者 ${esc(a.authorName)}`:""}</div></div><div class="admin-actions"><button class="ghost-btn" data-line="${a.id}">LINE</button><button class="ghost-btn" data-edit="${a.id}">修改</button>${deleteButton}</div></article>`;
}
function renderLibrary(){
  const groups=announcements.filter(a=>(a.files||[]).length);
  if(!groups.length){ $("libraryList").innerHTML='<div class="empty">目前沒有附件</div>'; return; }
  $("libraryList").innerHTML=groups.map(a=>`<div class="library-group"><h3>${esc(a.title)}</h3><div class="library-meta">分類：${esc(a.category)}｜日期：${esc(a.date)}｜附件 ${(a.files||[]).length} 個</div><div class="library-actions"><button class="ghost-btn" data-delete-all-files="${a.id}">刪除本公告全部附件</button></div>${(a.files||[]).map((f,i)=>`<div class="library-file"><span>📎</span><span>${esc(f.name)}<small>${formatBytes(f.size||0)}｜${esc(f.url)}</small></span><button class="ghost-btn" data-delete-file="${a.id}|${i}">刪除</button></div>`).join("")}</div>`).join("");
}
function normalizeLibraryUrl(url){ url=nasPublicUrl(url); if(!url) return "#"; if(url.startsWith("http")||url.startsWith("../")) return url; return "../"+url.replace(/^\//,""); }
function editPost(id){
  const a=announcements.find(x=>x.id===id); if(!a) return;
  showView("posts"); $("editId").value=id; $("formTitle").textContent="修改內容"; $("title").value=a.title||""; $("content").value=a.content||""; $("date").value=a.date||""; $("deadline").value=a.deadline||""; $("category").value=a.category||"公告"; $("published").checked=canAssistantDraft()?false:a.published!==false; $("pinned").checked=canAssistantDraft()?false:!!a.pinned; uploadedImages=a.images||[]; uploadedFiles=a.files||[]; $("imageUrlInput").value=""; $("fileUrlInput").value=""; renderPreviews(); applyRoleUi(); scrollTo({top:0,behavior:"smooth"});
}
function resetForm(){ $("editId").value=""; $("formTitle").textContent="新增內容"; $("title").value=""; $("content").value=""; $("category").value="公告"; $("published").checked=!canAssistantDraft(); $("pinned").checked=false; $("date").valueAsDate=new Date(); $("deadline").value=""; $("imageUrlInput").value=""; $("fileUrlInput").value=""; uploadedImages=[]; uploadedFiles=[]; renderPreviews(); applyRoleUi(); }
function currentFormData(){
  const urlImages=$("imageUrlInput").value.split("\n").map(x=>x.trim()).filter(Boolean).map(url=>({url,name:url.split("/").pop()}));
  const urlFiles=$("fileUrlInput").value.split("\n").map(x=>x.trim()).filter(Boolean).map(line=>{const [name,url]=line.split("|").map(x=>x.trim()); return {name:name||url,url:url||name};});
  return {title:$("title").value.trim()||"",category:$("category").value,date:$("date").value,deadline:$("deadline").value,content:$("content").value.trim(),images:[...uploadedImages,...urlImages],files:[...uploadedFiles,...urlFiles]};
}
function normalizePreviewUrl(url){ url=nasPublicUrl(url); if(!url) return ""; if(url.startsWith("http")||url.startsWith("../")) return url; return "../"+url.replace(/^\//,""); }
function showPreviewFromForm(){
  const a=currentFormData(); const imgs=(a.images||[]).map(img=>`<img class="preview-cover" src="${normalizePreviewUrl(img.url)}">`).join(""); const files=(a.files||[]).map(f=>`<div class="field">📎 ${esc(f.name)}</div>`).join("");
  $("previewContent").innerHTML=`<span class="badge">${esc(a.category)}</span><h2>${esc(a.title||"(未輸入標題)")}</h2><p>📅 ${esc(a.date||"未設定")} ${a.deadline?`　⏰ 截止：${esc(a.deadline)}`:""}</p>${imgs}<div class="preview-content">${esc(a.content||"")}</div>${files?`<h3>附件下載</h3>${files}`:""}`;
  $("previewModal").classList.remove("hidden");
}
function makeLineText(a){ const files=(a.files||[]).map(f=>`📎 ${f.name}`).join("\n"); return `📢【${a.title}】\n\n${a.content||""}\n\n📅 發布日期：${a.date||""}${a.deadline?`\n⏰ 截止日期：${a.deadline}`:""}${files?`\n\n${files}`:""}`.trim(); }
async function copyLineText(id){ const a=announcements.find(x=>x.id===id); if(!a) return; await navigator.clipboard.writeText(makeLineText(a)); alert("已複製 LINE 版本文字"); }
async function copyLineTextFromForm(){ const a=currentFormData(); await navigator.clipboard.writeText(makeLineText(a)); alert("已複製 LINE 版本文字"); }
function esc(str){ return String(str).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m])); }




