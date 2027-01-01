export async function restoreStoredAuth({auth,setPersistence,browserLocalPersistence,button,status=()=>{}}){
 if(button){button.disabled=true;button.textContent='正在恢復登入…';}status('正在恢復登入狀態…');
 try{await auth.authStateReady()}catch{status('登入狀態暫時無法還原，請按登入重試。');if(button){button.disabled=false;button.textContent='老師使用 Google 登入';}return;}
 try{await setPersistence(auth,browserLocalPersistence)}catch{/* Keep the current authenticated session if browser storage is unavailable. */}
}
export function adminSignInController({auth,open,signIn,button,status=()=>{}}){
 let pending=null,pendingUid=null,version=0,popup=false;
 const reset=()=>{if(button){button.disabled=false;button.textContent=auth.currentUser?'重新確認後台權限':'老師使用 Google 登入';}};
 function restore(user){
  const uid=user?.uid||null;if(pending&&pendingUid===uid)return pending;
  const ticket=++version;pendingUid=uid;if(button){button.disabled=true;button.textContent=user?'正在確認權限…':'正在確認登入…';}
  const run=Promise.resolve().then(()=>open(user)).catch(error=>{if(ticket===version)status('後台登入檢查未完成（'+String(error.code||'connection_error')+'），請按登入重新確認。');}).finally(()=>{if(ticket===version){pending=null;pendingUid=null;reset();}});
  pending=run;return run;
 }
 async function login(event){event?.preventDefault();if(popup)return;popup=true;if(button){button.disabled=true;button.textContent='正在確認登入…';}
  try{await auth.authStateReady();if(auth.currentUser){await restore(auth.currentUser);return;}
   status('正在開啟 Google 登入視窗…');const before=version;await signIn();await auth.authStateReady();
   if(version!==before){if(pending)await pending;return;}if(auth.currentUser)await restore(auth.currentUser);
  }catch(error){
   if(auth.currentUser){await restore(auth.currentUser);return;}
   if(['auth/popup-closed-by-user','auth/cancelled-popup-request'].includes(error.code))status('已取消登入，需要時再按「老師使用 Google 登入」。');
   else if(error.code==='auth/popup-blocked')status('瀏覽器擋住登入視窗，請允許彈出視窗後再試。');
   else status('Google 登入未完成（'+String(error.code||'connection_error')+'），請再試一次。');
  }finally{popup=false;if(!pending)reset();}
 }
 return {restore,login};
}
