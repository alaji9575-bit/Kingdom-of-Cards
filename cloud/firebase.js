/* Kingdom of Cards — Firebase Authentication + private player data. */
(function(root){
 "use strict";
 const config=root.KINGDOM_FIREBASE_CONFIG||{};
 const configured=!!(config.apiKey&&config.projectId&&config.databaseURL&&!String(config.apiKey).includes("ضع_"));
 let app=null,auth=null,db=null,currentUser=null,profile=null;
 const listeners=[];
 function notify(){listeners.forEach(fn=>{try{fn({user:currentUser,profile,configured})}catch(e){console.error(e)}})}
 function ensure(){if(!configured)throw new Error("لم تُضف إعدادات Firebase بعد. راجع ملف firebase-config.js.");if(!auth){app=root.firebase.apps.length?root.firebase.app():root.firebase.initializeApp(config);auth=root.firebase.auth();db=root.firebase.database();auth.setPersistence(root.firebase.auth.Auth.Persistence.LOCAL)}return {auth,db}}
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
  const {auth,db}=ensure();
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
  const {auth}=ensure();
  const result=await auth.signInWithEmailAndPassword(String(email||"").trim().toLowerCase(),password);
  currentUser=result.user;await loadProfile();notify();return currentUser;
 }
 async function logout(){ensure();await auth.signOut();currentUser=null;profile=null;notify()}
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
  const snap=await db.ref("userData/"+currentUser.uid+"/deck").once("value");
  const value=snap.val();return Array.isArray(value)?value:[];
 }
 function onChange(fn){listeners.push(fn);if(configured){try{ensure();auth.onAuthStateChanged(async user=>{currentUser=user;if(user){try{await loadProfile()}catch(e){console.error(e)}}else profile=null;notify()})}catch(e){console.warn(e)}}else notify();return ()=>{const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1)}}
 root.KingdomCloud={configured,onChange,register,login,logout,saveDeck,loadDeck,getError:cleanError};
})(window);
