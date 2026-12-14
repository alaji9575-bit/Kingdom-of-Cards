/* Kingdom of Cards — Firebase Authentication + private player data. */
(function(root){
 "use strict";
 const config=root.KINGDOM_FIREBASE_CONFIG||{};
 const configured=!!(config.apiKey&&config.authDomain&&config.projectId&&config.databaseURL&&config.appId&&!String(config.apiKey).includes("ضع_"));
 let app=null,auth=null,db=null,persistenceReady=Promise.resolve(),currentUser=null,profile=null,currentRoom=null,roomListeners=null;\n const roomCallbacks=[];
 const listeners=[];
 function notify(){listeners.forEach(fn=>{try{fn({user:currentUser,profile,configured})}catch(e){console.error(e)}})}
 function ensure(){if(!configured)throw new Error("لم تُضف إعدادات Firebase بعد. راجع ملف firebase-config.js.");if(!auth){app=root.firebase.apps.length?root.firebase.app():root.firebase.initializeApp(config);auth=root.firebase.auth();db=root.firebase.database();persistenceReady=auth.setPersistence(root.firebase.auth.Auth.Persistence.LOCAL)}return {auth,db,persistenceReady}}
 function cleanError(error){
  const map={
   "auth/email-already-in-use":"هذا البريد مسجل بالفعل.",
   "auth/invalid-email":"صيغة البريد الإلكتروني غير صحيحة.",
   "auth/weak-password":"كلمة المرور ضعيفة؛ استخدم ٦ أحرف على الأقل.",
   "auth/user-not-found":"لا يوجد حساب بهذا البريد.",
   "auth/wrong-password":"كلمة المرور غير صحيحة.",
   "auth/invalid-credential":"البريد أو كلمة المرور غير صحيحة.",
   "auth/too-many-requests":"محاولات كثيرة. انتظر قليلاً ثم حاول مجدداً.",
   "auth/network-request-failed":"تعذر الاتصال. تحقق من الإنترنت."
  };
  return map[error.code]||error.message||"حدث خطأ غير متوقع.";
 }
 async function register({displayName,email,password}){
  const {auth,db,persistenceReady}=ensure();await persistenceReady;
  displayName=String(displayName||"").trim();email=String(email||"").trim().toLowerCase();
  if(displayName.length<2||displayName.length>20)throw new Error("اسم اللاعب يجب أن يكون بين حرفين و٢٠ حرفاً.");
  const credential=await auth.createUserWithEmailAndPassword(email,password);
  await credential.user.updateProfile({displayName});
  const now=Date.now();
  await db.ref("userProfiles/"+credential.user.uid).set({displayName,email,createdAt:now,level:1,xp:0,wins:0,coins:0});
  await db.ref("userDecks/"+credential.user.uid).set([]);
  profile={displayName,email,createdAt:now,level:1,xp:0,wins:0,coins:0};
  currentUser=credential.user;notify();return currentUser;
 }
 async function login({email,password}){
  const {auth,persistenceReady}=ensure();await persistenceReady;
  const result=await auth.signInWithEmailAndPassword(String(email||"").trim().toLowerCase(),password);
  currentUser=result.user;await loadProfile();notify();return currentUser;
 }
 async function logout(){const {auth,persistenceReady}=ensure();await persistenceReady;if(currentRoom)await leaveRoom();await auth.signOut();currentUser=null;profile=null;notify()}
 async function loadProfile(){
  if(!currentUser||!db)return null;
  const snap=await db.ref("userProfiles/"+currentUser.uid).once("value");
  profile=snap.val()||{displayName:currentUser.displayName||"لاعب",email:currentUser.email,level:1,xp:0,wins:0,coins:0};
  return profile;
 }
 async function saveDeck(ids){
  if(!currentUser)return false;
  const valid=[...new Set((ids||[]).filter(x=>typeof x==="string"))].slice(0,5);
  await db.ref("userDecks/"+currentUser.uid).set(valid);
  return true;
 }
 async function loadDeck(){
  if(!currentUser)return null;
  const snap=await db.ref("userDecks/"+currentUser.uid).once("value");
  const value=snap.val();return Array.isArray(value)?value:[];
 }
 async function watchRoom(code){
  if(roomListeners){roomListeners.meta.off();roomListeners.members.off();roomListeners=null}
  const metaRef=db.ref("rooms/"+code+"/meta"),membersRef=db.ref("rooms/"+code+"/members");
  const publish=async()=>{
   const results=await Promise.all([metaRef.once("value"),membersRef.once("value")]);
   const meta=results[0].val(),members=results[1].val()||{};
   currentRoom=meta?{code,meta,members}:null;
   roomCallbacks.forEach(fn=>{try{fn(currentRoom)}catch(e){console.error(e)}});
  };
  const handler=()=>publish();
  metaRef.on("value",handler);membersRef.on("value",handler);
  roomListeners={meta:metaRef,members:membersRef};await publish();
 }
 function makeRoomCode(){const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";let out="";for(let i=0;i<6;i++)out+=chars[Math.floor(Math.random()*chars.length)];return out}
 async function createRoom(displayName){
  const {db}=ensure();if(!currentUser)throw new Error("سجّل الدخول أولاً.");if(currentRoom)await leaveRoom();
  const name=String(displayName||currentUser.displayName||"لاعب").trim().slice(0,20);
  for(let attempt=0;attempt<5;attempt++){
   const code=makeRoomCode(),rootRef=db.ref("rooms/"+code),metaRef=rootRef.child("meta");
   const exists=await metaRef.once("value");if(exists.exists())continue;
   const now=Date.now();
   await metaRef.set({hostUid:currentUser.uid,hostName:name,status:"waiting",createdAt:now});
   try{await rootRef.child("members/"+currentUser.uid).set({displayName:name,joinedAt:now});await watchRoom(code);return currentRoom}
   catch(error){await metaRef.update({status:"closed"});throw error}
  }
  throw new Error("تعذر إنشاء رمز غرفة فريد. حاول مجدداً.");
 }
 async function joinRoom(rawCode,displayName){
  const {db}=ensure();if(!currentUser)throw new Error("سجّل الدخول أولاً.");
  const code=String(rawCode||"").toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6);
  if(code.length!==6)throw new Error("رمز الغرفة يتكون من ٦ أحرف أو أرقام.");
  const rootRef=db.ref("rooms/"+code),metaSnap=await rootRef.child("meta").once("value"),membersSnap=await rootRef.child("members").once("value");
  const meta=metaSnap.val(),members=membersSnap.val()||{};
  if(!meta||meta.status!=="waiting")throw new Error("الغرفة غير موجودة أو لم تعد تستقبل لاعبين.");
  if(members[currentUser.uid]){await watchRoom(code);return currentRoom}
  if(currentRoom)await leaveRoom();
  if(Object.keys(members).length>=2)throw new Error("الغرفة مكتملة بالفعل.");
  const name=String(displayName||currentUser.displayName||"لاعب").trim().slice(0,20);
  await rootRef.child("members/"+currentUser.uid).set({displayName:name,joinedAt:Date.now()});
  await watchRoom(code);return currentRoom;
 }
 async function leaveRoom(){
  if(!currentUser||!currentRoom)return;
  const room=currentRoom,rootRef=db.ref("rooms/"+room.code);
  if(room.meta.hostUid===currentUser.uid)await rootRef.child("meta/status").set("closed");
  await rootRef.child("members/"+currentUser.uid).remove();
  if(roomListeners){roomListeners.meta.off();roomListeners.members.off();roomListeners=null}
  currentRoom=null;roomCallbacks.forEach(fn=>fn(null));
 }
 function onRoomChange(fn){roomCallbacks.push(fn);if(currentRoom)fn(currentRoom);return ()=>{const i=roomCallbacks.indexOf(fn);if(i>=0)roomCallbacks.splice(i,1)}}

 function onChange(fn){listeners.push(fn);if(configured){try{ensure();auth.onAuthStateChanged(async user=>{currentUser=user;if(user){try{await loadProfile()}catch(e){console.error(e)}}else profile=null;notify()})}catch(e){console.warn(e)}}else notify();return ()=>{const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1)}}
 root.KingdomCloud={configured,onChange,register,login,logout,saveDeck,loadDeck,createRoom,joinRoom,leaveRoom,onRoomChange,getError:cleanError};
})(window);
