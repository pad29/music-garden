// ---------- Cloud accounts & sync (AWS Cognito + progress API) ----------
const AUTH={ region:"us-east-1", userPoolId:"us-east-1_Ikzq1qoTI", clientId:"44vulb0g89acopnl86svibaitf",
  apiUrl:"https://xush1pnxc7.execute-api.us-east-1.amazonaws.com" };
const cognitoReady=()=> typeof AmazonCognitoIdentity!=="undefined";
let userPool = cognitoReady() ? new AmazonCognitoIdentity.CognitoUserPool({ UserPoolId:AUTH.userPoolId, ClientId:AUTH.clientId }) : null;
let cloudOn=false;
// Whether this device may write the cloud copy (TUN-106). "off": not signed in. "loading": signed in, the
// pull is in flight. "ready": the cloud copy was read (or the account is brand new). "unreachable": the pull
// failed. A push replaces the whole cloud copy, so only "ready" may send one — never a copy the game never read.
// Two more since TUN-122, and neither may send. "waiting": the cloud answered null, so the account has no garden yet,
// and the real one may still be on another device; the player may choose this device's (cloudChoice). "found": this
// device was sending the account's first garden, and another one is in the cloud already; the player may open that one.
let cloudSync="off";
// The account's first garden, while this run is to send it and none is known to have arrived (TUN-122); null otherwise. One
// attempt at a time (firstSave): it reads the cloud, decides and sends, and every later save waits for what it decides.
// { asked: the row whose button was pressed ("waiting"), or null for a sign-up; sent: this run has sent one, whatever came
// of it; out: the attempt's promise, while one is out; again: a save came meanwhile; confirmed: the garden, as text, last
// known to be in the cloud }.
let _first=null;
let _askFailed=false;   // the row's button was pressed, and the cloud couldn't be asked: what the row may say (never cloudResting's to decide)
// What this tab has sent, by account, in whatever run. copies: the last gardens, as text: one that comes back is ours, its
// answer lost. _sends: those whose answer is still out: a first save waits for them, so an old one never lands on a newer.
let _sent={ sub:null, copies:[] };
const _sends=new Set();
const LATE={ late:true }, FIRST_WAIT=20000;   // how long a first save, or a pressed button, waits for one stage of its work
const soon=p=>{ let t; return Promise.race([p, new Promise(r=>{ t=setTimeout(()=>r(LATE),FIRST_WAIT); })]).finally(()=>clearTimeout(t)); };
// A garden as the server stores it, whatever its key order (a list stays a list, a record a record): without the name and
// the retired top-level toolbox.
function gardenText(p){ const sorted=x=> Array.isArray(x) ? x.map(sorted) : x && typeof x==="object" ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])) : x;
  const c=cloudCopy(p); delete c.toolbox; return JSON.stringify(sorted(c)); }
let _cloudRun=0;   // bumped by every sign-in and sign-out: a load or push begun in an earlier run must not act when it returns
// Whether the cloud is answering (TUN-87): the last cloud call to finish, in start order, failed. It changes only
// what the panel and messages SAY — never cloudSync, so it grants no write and never turns "unreachable" into
// "ready". The game cannot tell a cloud switched off at the month's budget from a busy one (backend/README.md
// § The cost switch), so both are "the cloud is resting".
let cloudResting=false, _callSeq=0, _seenSeq=0;
// The held line's one rule (TUN-167): the signed-in row shows it exactly when this tab may write the cloud copy and the garden's tempo, as
// it is now, is one the cloud can't take back (tempoHeld, D18). renderAuth works that out each time it draws, so no upload
// or sign-in lookup still out can keep it up. This flag says only what the panel, as last drawn, shows: a panel on screen
// is redrawn when that stops being true. It is not an outage, so cloudResting is left alone.
let _tempoHeld=false;
const TEMPO_HELD=" — your garden is kept on this device for now: its tempo can't go up to the cloud as it is. Move the Tempo slider, and the game tries again.";
// Call at the START of a cloud call; call what it returns with true/false when the call ends. A result applies
// only in the run it began in and only if no later-started call has already reported, so a slow old success
// cannot hide a newer failure, nor an old failure a newer success. The panel is redrawn only while it shows the
// signed-in row: never over a sign-in form the player may be typing into.
let _authShowsSignedIn=false, _authSaysSaved=false;   // the panel shows the signed-in row; …and "saved to cloud" in it
let _authForm=null;   // the sign-in form the panel shows, if it shows one (TUN-128): only its own sign-in may redraw over it
let _authFormBusy=null;   // …and the form whose sign-in is out, while it is
// A sign-in form waiting for its answer holds the panel: reopening Home leaves it, its words and its message alone.
const signInFormBusy=()=> !!_authForm && _authForm===_authFormBusy;
function cloudCall(){ const run=_cloudRun, seq=++_callSeq;
  return ok=>{ if(run!==_cloudRun || seq<=_seenSeq) return; _seenSeq=seq;
    if(cloudResting===!ok) return; cloudResting=!ok; if(_authShowsSignedIn) renderAuth(); }; }
const CLOUD_RESTING={
  load:" — ☁️ the cloud is resting just now. Your cloud garden is safe there, and what you play now is kept on this device. When the cloud wakes, reloading brings your cloud garden back in its place.",
  save:" — ☁️ the cloud is resting just now. What you play is kept on this device, and goes up with your next save after it wakes, while this page stays open. Opening the game again after it wakes brings your cloud garden back in its place.",
  first:" — ☁️ the cloud is resting just now, and your garden may not be in the cloud yet. What you play is kept on this device, and the game tries again with your next save after it wakes, while this page stays open. If you close the page first, open the game here again: if your garden still isn't in the cloud, press “Use this device's garden” on the 🗺️ World map.",
  songLink:"☁️ The cloud is resting just now, so this song can't open yet. Try the link again later.",
  share:"☁️ The cloud is resting just now — try sharing this song again later.",
  song:"☁️ The cloud is resting just now — try again later.",
  list:"☁️ The cloud is resting just now — your cloud songs are safe there. Try again in a moment.",
  signUp:"🌱 The garden isn't taking new accounts just now. Keep playing as a guest — your garden is saved on this device — and try again another day.",
};
// An account whose garden isn't in the cloud, or has one this device didn't expect (TUN-122).
const FIRST_GARDEN={
  waiting:"🌱 Your garden isn't in the cloud yet. If it's on another device, open the game there and press “Use this device's garden” on the 🗺️ World map. What you play here stays on this device. When your garden is in the cloud, opening the game here again brings it, in place of this one.",
  // The same wait after a press that couldn't ask the cloud: what it holds now is not known.
  unsure:"☁️ We couldn't check the cloud when you pressed the button, so nothing was sent, and we don't know if your garden is there now. What you play here stays on this device. If your garden is on another device, don't press the button here. Otherwise, try again later.",
  waitingToast:"🌱 Your garden isn't in the cloud yet. Open the 🗺️ World map to see what to do.",
  use:"Use this device's garden",
  useAsk:"Make the garden on this device your account's garden?\n\nIf your real garden is on another device, this one will take its place there too.\n\nOK uses this one. Cancel keeps waiting.",
  found:"🌱 There is already a garden in the cloud for this account, and this device's garden didn't replace it. The garden on this device is still here. You can keep playing it here for now; opening the game again brings the cloud garden, in place of this one.",
  foundToast:"🌱 There is already a garden in the cloud for this account. Open the 🗺️ World map to choose.",
  open:"Open the cloud garden",
  openAsk:"Open the cloud garden?\n\nIt takes the place of the garden on this device.\n\nOK opens it. Cancel keeps this one.",
  notYet:" — your garden may not be in the cloud yet: the game tries again with your next save.",
  busy:"☁️ One moment…",
  notOpened:" ☁️ It couldn't be opened just now: try again later.",
};
// What a load may apply: an object with a packages object, whose fields the restore can use (TUN-159). Anything else
// but an explicit null is a failed load — refused, never repaired, so the cloud copy stays exactly as it is.
const loadableShape=p=> !!p && typeof p==="object" && !Array.isArray(p) && !!p.packages && typeof p.packages==="object" && !Array.isArray(p.packages);
const loadableProgress=p=> loadableShape(p) && !restoreProblem(p);
// The first field of a pulled garden the restore can't use, or "" (TUN-159). Old rows come back as they were stored,
// and one of these would throw partway through applyProgress, or half-restore, after the row is stored. Null counts as
// absent, as the readers treat it (a null settings, like a missing one, leaves this device's settings: TUN-129).
// Not checked, because each restores: a missing or non-list instruments (ensureInstruments rebuilds it), a damaged
// tool (loadScopeToolbox drops it), speak and click (an odd value falls back to its default: TUN-12), unknown keys and
// ids, and a level past a package's end (setPlayScope clamps it, as for a local save).
// No value is converted to a string here: an object whose conversion throws is refused before any lookup reads it.
function restoreProblem(p){
  const own=(o,k)=> Object.prototype.hasOwnProperty.call(o,k);
  const rec=x=> !!x && typeof x==="object" && !Array.isArray(x);
  const level=x=> Number.isInteger(x) && x>=0 && x<=200;   // the server's LEVEL_MAX (backend/src/validate.mjs)
  const gainOk=x=> typeof x==="number" && x>=0 && x<=2;   // any number the server accepts: the mixer keeps it exactly (D18)
  const tempoOk=x=>{ const t=typeof x==="string" && /^[0-9]{2,3}$/.test(x) ? +x : x; return Number.isInteger(t) && t>=40 && t<=180; };
  // A catalog id is a string; one the catalog only inherits ("constructor", "__proto__") passes a lookup and has none
  // of an entry's fields. An id the catalog doesn't know at all still falls back, as it always has.
  const badId=(cat,k)=> k!=null && (typeof k!=="string" || (cat[k]!==undefined && !own(cat,k)));
  // An own "__proto__" member can't be restored as plain data: refused before anything is copied from the row.
  if(own(p,"__proto__")) return "__proto__";
  for(const id of Object.keys(p.packages)){ const pp=p.packages[id]; if(pp==null) continue;
    if(!rec(pp)) return "packages."+id;   // pkgProg would hand it out, and a save's fields would be lost
    for(const k of ["level","maxLevel","done"]) if(pp[k]!=null && !level(pp[k])) return "packages."+id+"."+k;
    if(pp.completed!=null && typeof pp.completed!=="boolean") return "packages."+id+".completed";
    // A tool loadScopeToolbox keeps reaches pairSpan, which spreads its pitches into Math.max: never an unbounded list.
    if(Array.isArray(pp.toolbox) && pp.toolbox.some(t=> isToolShape(t) && t.midis.length>128)) return "packages."+id+".toolbox"; }
  if(badId(PACKAGES,p.current)) return "current";
  // A companion that isn't a record still counts as chosen (boot skips the picker), and no friend ever appears.
  if(p.companion!=null && !rec(p.companion)) return "companion";
  // …and one with no name of its own ({}, {type:null}, a blank one) is the same: a starter chosen that never shows. The
  // game only ever saved { type } with a name from COMPANIONS (pickCompanion); a retired name still loads.
  if(rec(p.companion) && (typeof p.companion.type!=="string" || p.companion.type.trim()==="" || badId(COMPANIONS,p.companion.type))) return "companion.type";
  // Lists of names: their readers look a name up (includes) or add one (push). An unknown name is kept as it is.
  const names=x=> Array.isArray(x) && x.every(n=> typeof n==="string");
  for(const k of ["metRegions","colors"]) if(p[k]!=null && !names(p[k])) return k;
  // A list skips ensureInstruments' migration, so it must be one the picker can read: names, nothing else.
  if(Array.isArray(p.instruments) && !names(p.instruments)) return "instruments";
  // A settings that isn't a record would skip every check below and still be read (null, like none, is TUN-129's).
  if(p.settings!=null && !rec(p.settings)) return "settings";
  const s=rec(p.settings) ? p.settings : null;
  // Each setting the restore applies as it is must be one the game's own controls could have saved (saveUserSettings);
  // anything else would be misapplied, then saved over the cloud copy by the next settings save. Read-aloud and the
  // click are not checked: an odd value already falls back to its default, as TUN-12 settled.
  if(s){ // the voice select converts what it is given: a string, never an object (an unknown name is a retired voice)
    if(s.voice!=null && typeof s.voice!=="string") return "settings.voice";
    // The tempo is the slider's: a whole number of BPM from 40 to 180 (index.html's #tempo), or older saves' string of
    // one. Anything else would play one tempo while the garden says another, or leave this device's playing.
    if(s.tempo!=null && !tempoOk(s.tempo)) return "settings.tempo";
    // The mixer: a record of gains, each a number from 0 to 2, as the server accepts it. A gain between the sliders'
    // whole percents plays and is kept as it is: the mixer changes only the slider the player moves (onMixSlide, D18).
    // A gain is copied over its default as it is (applyMix), so even a null one would silence its bus.
    if(s.mix!=null && !rec(s.mix)) return "settings.mix";
    if(rec(s.mix)) for(const k of ["voice","band","drums"]) if(own(s.mix,k) && !gainOk(s.mix[k])) return "settings.mix."+k; }
  return ""; }
// An account is a garden name and a passphrase, nothing else (TUN-93): no attributes, no validation data. The
// library's signUp takes them by position: (username, password, attributes, validationData, callback).
function cogSignUp(username,password){ return new Promise((res,rej)=>{
  userPool.signUp(username,password,[],null,(err,r)=>err?rej(err):res(r)); }); }
function cogSignIn(username,password){ return new Promise((res,rej)=>{
  const u=new AmazonCognitoIdentity.CognitoUser({Username:username,Pool:userPool});
  const d=new AmazonCognitoIdentity.AuthenticationDetails({Username:username,Password:password});
  u.authenticateUser(d,{ onSuccess:s=>res(s), onFailure:e=>rej(e) }); }); }
const storedUser=()=> userPool&&userPool.getCurrentUser();
function endSync(){ dropSync(); cloudResting=false; renderAuth(); }
function doSignOut(){ const u=storedUser(); if(u) u.signOut(); endSync(); }
// Signs out this account and no other (TUN-122): the user checked is the one signed out, not looked up again. (The library's
// signOut also clears the shared "last user" entry, whoever it names by then; nothing here can come between the two.)
function signOutOnly(name,sub){ const u=storedUser(); if(isAccount(cachedAccount(u),name,sub)) u.signOut(); endSync(); }
// Whose garden this is (TUN-93). The session lives in storage the browser's tabs share, so another tab can sign
// someone else in at any time — and once an account is deleted, its name can come back as a different account.
// So a sync run belongs to one account by name AND by `sub` (Cognito's permanent id, which keys the cloud rows):
// its read and every write check both on the very token they send, and an observed change ends the run's right
// to write — the next sign-in reads the cloud copy before it saves.
const currentUserName=()=>{ const u=userPool&&userPool.getCurrentUser(); return u ? String(u.getUsername()).toLowerCase() : null; };
// Who the shared storage says is signed in right now, read without the network (TUN-128): the stored user's name,
// and the name and sub in its cached ID token, expired or not; null when nobody is. A decision made after an await
// asks this — never getSession, which may refresh, and so describe a moment that has already passed.
function cachedAccount(u=storedUser()){ if(!u) return null;
  let p={}; try{ const jwt=u.storage && u.storage.getItem("CognitoIdentityServiceProvider."+AUTH.clientId+"."+u.getUsername()+".idToken");
    if(jwt) p=new AmazonCognitoIdentity.CognitoIdToken({ IdToken:jwt }).payload||{}; }catch(e){}
  return { name:String(u.getUsername()).toLowerCase(), tokenName:String(p["cognito:username"]||"").toLowerCase(), sub:p.sub||null }; }
// Is the shared session still this account, by name and by sub?
const isAccount=(c,name,sub)=> !!(c && name && sub && c.name===name && c.tokenName===name && c.sub===sub);
function accountIs(name,sub){ return isAccount(cachedAccount(),name,sub); }
// The account a sign-in authenticated (TUN-128): its ID token's name and sub, or null when either is missing.
function sessionAccount(s){ let p={}; try{ p=s.getIdToken().payload||{}; }catch(e){}
  const name=String(p["cognito:username"]||"").toLowerCase(), sub=p.sub;
  return name && sub ? { name, sub:String(sub) } : null; }
// { token, sub }; { mismatch:true } when the stored user or the token's own claims are not `name` / `sub`;
// { gone:true } when nobody is signed in — none was stored, or a refresh the service refused signed the browser out
// (the library clears it); {} when someone is but the session can't be refreshed now (offline: the cloud is
// resting, the account is not lost). Without name or sub, that part is not checked (the song calls).
// A lookup that throws, in the library or in its callback, is one that can't refresh: this always answers (TUN-122).
function freshId(name,sub){ return new Promise(res=>{
  // Can't refresh. Offline only while the cache still names this very account (an expired token names it as well as
  // a fresh one); nobody at all is gone; anything else — another sub, a token naming someone else or no one — is
  // not this account. A cache that can't be read either says nothing against the account.
  const cant=()=>{ let c; try{ c=cachedAccount(); }catch(e){ return res({}); }
    res(!c ? { gone:true } : !name || (c.name===name && c.tokenName===name && (!sub || c.sub===sub)) ? {} : { mismatch:true }); };
  try{ const u=storedUser(); if(!u) return res({ gone:true });
    if(name && String(u.getUsername()).toLowerCase()!==name) return res({ mismatch:true });
    u.getSession((err,sess)=>{ try{ if(err||!sess||!sess.isValid()) return cant();
      const id=sess.getIdToken(), p=(id&&id.payload)||{};
      if(name && String(p["cognito:username"]||"").toLowerCase()!==name) return res({ mismatch:true });
      if(sub && p.sub!==sub) return res({ mismatch:true });
      res({ token:id.getJwtToken(), sub:p.sub||null }); }catch(e){ cant(); } }); }catch(e){ cant(); } }); }
function freshToken(name,sub){ return freshId(name,sub).then(r=>r.token||null); }
let _syncUser=null, _syncSub=null;   // the account this tab's sync belongs to; null when it belongs to none
const lostId=id=> !!(id.gone||id.mismatch);
// The account changed under this run, or left: no more writes, and the panel stops saying it syncs, until a sign-in
// reads again. It ends the run too, so every call of it still out does nothing when it returns (TUN-128).
function dropSync(){ _cloudRun++; _first=null; _askFailed=false; cloudSync="off"; cloudOn=false; _syncUser=_syncSub=null; clearTimeout(_pushT); }
function loseSync(){ dropSync(); if(_authShowsSignedIn) renderAuth(); }
// { ok:true, progress } — progress is null when nothing is saved yet; { ok:false } when it could not be read
// (no token, 429, 5xx, a network error, a body that is not JSON). Never confuse the two: see onSignedIn, which also
// treats a 200 that is neither null nor loadable progress as a failed load. acct: the run's { run, name, sub }.
// { lost:true } when the account left or changed — at the lookup, or by the time the answer came (TUN-128): then
// nothing is reported, not even to the panel. { stale:true }: a newer run. After every await: the run, then the account.
async function cloudPull(acct){ const done=cloudCall(); const id=await freshId(acct.name,acct.sub);
  if(acct.run!==_cloudRun) return { stale:true };
  // Not this run's account — the token, or the offline answer, may still be its own while the cache now names another:
  // nothing is sent, and no outage is reported.
  if(lostId(id) || !accountIs(acct.name,acct.sub)) return { lost:true };
  const t=id.token; if(!t){ done(false); return { ok:false }; }   // signed in, but offline: the cloud is resting
  let r=null, ok=false, progress;
  try{ r=await fetch(AUTH.apiUrl+"/progress",{headers:{Authorization:"Bearer "+t}}); }catch(e){}
  if(acct.run!==_cloudRun) return { stale:true };
  if(!accountIs(acct.name,acct.sub)) return { lost:true };   // when the answer starts…
  if(r && r.ok){ try{ progress=await r.json(); ok=true; }catch(e){}
    if(acct.run!==_cloudRun) return { stale:true };
    if(!accountIs(acct.name,acct.sub)) return { lost:true }; }   // …and once its body is in
  done(ok); return ok ? { ok:true, progress } : { ok:false }; }
// The player's name stays on this device (TUN-93): what goes up is progress without it, and what comes down
// keeps this device's name — a copy saved before TUN-93 may still hold one, and it is never applied.
function cloudCopy(p){ const c=Object.assign({},p); delete c.name; return c; }
function keepLocalName(cloud){ const c=cloudCopy(cloud); c.name=progress.name||""; return c; }
// The run's account is taken once, at the start; after each await the run is checked first, then the account, and
// only then is anything reported — so a save never credits, or revokes, whoever came after it (TUN-128).
// true: a garden this save covers is in the cloud. "held": its tempo kept it here (D18). false: anything else.
async function cloudPush(){ if(cloudSync!=="ready") return false;   // never over a cloud copy we haven't read
  return _first ? firstSave() : sendProgress(); }
// One PUT of this garden: true when the cloud says it has it. What it sent, and that its answer is out, is remembered
// before it goes (_sent, _sends), so nothing later has to guess.
function putProgress(sub,token,copy,text){
  if(_sent.sub!==sub) _sent={ sub, copies:[] };
  _sent.copies=_sent.copies.filter(t=>t!==text).concat(text).slice(-20);
  const send={ sub }; _sends.add(send);
  return send.done=(async()=>{ try{ return (await fetch(AUTH.apiUrl+"/progress",{method:"PUT",headers:{Authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(copy)})).ok; }
    catch(e){ return false; } finally{ _sends.delete(send); } })(); }
// The garden is checked as it is about to go: a tempo that isn't the dial's whole number would be refused by every load
// (or, as a string or null, by the server), so nothing is sent (D18). The cloud is not resting: this tab keeps writing,
// and the panel says the tempo holds the garden on this device until the slider sets one. Asked before the offline
// answer, so a corrected tempo is never blamed for an outage, nor a held one.
// Once it passes, a panel drawn before the tempo was put right says so now, before any answer — a failed or stalled save
// is cloudResting's to say, as TUN-87 has it, never hidden behind the held line. That redraw checks the account too, and
// ends the run when it finds it gone or replaced (TUN-128): then `still` says no, and nothing is sent.
function tempoHolds(){ if(tempoHeld(progress)){ if(!_tempoHeld && _authShowsSignedIn) renderAuth(); return true; }
  if(_tempoHeld){ _tempoHeld=false; if(_authShowsSignedIn) renderAuth(); } return false; }
// An ordinary save. `into`, from a first save whose newer play this is: takes the garden confirmed.
async function sendProgress(into){ const acct={ run:_cloudRun, name:_syncUser, sub:_syncSub }; const done=cloudCall(); const id=await freshId(acct.name,acct.sub);
  const still=()=> acct.run===_cloudRun && cloudSync==="ready";
  if(!still()) return false;   // signed out, or someone else signed in, in this tab
  // Another account in this one's place, or nobody — the token, or the offline answer, may still be this run's while
  // the cache names another: nothing is sent, no outage is reported, and this run may not write again.
  if(lostId(id) || !accountIs(acct.name,acct.sub)){ loseSync(); return false; }
  if(tempoHolds()) return "held";
  if(!still()) return false;
  if(!id.token){ done(false); return false; }   // signed in, but offline: the cloud is resting
  const copy=cloudCopy(progress), text=gardenText(copy), ok=await putProgress(acct.sub,id.token,copy,text);
  if(acct.run!==_cloudRun) return false;
  if(!accountIs(acct.name,acct.sub)){ loseSync(); return false; }   // whatever it did, it is not this account's to report now
  if(ok && into) into.confirmed=text;
  done(ok); return ok; }
// ---- The account's first save, one attempt at a time (TUN-122) ----
// A save that comes while an attempt is out joins it, once it has seen the account is still this run's (TUN-128).
function firstSave(){ const f=_first;
  if(!f.out) return f.out=firstRun(f,{ run:_cloudRun, name:_syncUser, sub:_syncSub });
  if(!accountIs(_syncUser,_syncSub)){ loseSync(); return false; }
  f.again=true; return f.out; }
// The attempts, and the one place that decides what follows from how each ended.
async function firstRun(f,acct){
  for(;;){ f.again=false; const how=await firstAttempt(f,acct);
    if(acct.run!==_cloudRun || _first!==f) return false;
    if(how==="lost"){ loseSync(); return false; }
    if(how==="arrived" || how==="ours"){ _first=f.out=null;   // settled, before anything follows
      if(_authShowsSignedIn) renderAuth();   // the panel, if it is up, stops saying the garden may be missing
      if(acct.run!==_cloudRun) return false;
      // Nothing newer: a save still queued would send the same garden again. Newer, and sent by us: its own queued save takes
      // it up, unless that has come already. Newer than the copy just found there: it goes up now, as part of this save.
      if(gardenText(progress)===f.confirmed){ clearTimeout(_pushT); return true; }
      if(how==="arrived" && !f.again) return true;
      clearTimeout(_pushT); const ok=await soon(sendProgress(f)); return ok===LATE ? false : ok; }
    if(how==="found" || how==="unreachable"){ _first=null; cloudSync=how; clearTimeout(_pushT);
      if(_authShowsSignedIn) renderAuth();
      if(cloudSync==="found" && !authBusy && !homeUp() && !_gardenCard) toast(FIRST_GARDEN.foundToast);
      return false; }
    // The press sent nothing: no permission outlives it, and a save that joined it is no second press.
    if(how==="unsettled" && f.asked && !f.sent){ _first=null; cloudSync=f.asked; _askFailed=true; clearTimeout(_pushT); return false; }
    if(f.again) continue;   // newer play came meanwhile: one more try, which reads again
    f.out=null; return how==="held" ? "held" : false; } }
// How one attempt ended. "arrived": sent, and the cloud says so. "ours": this garden, or one this tab sent, was there
// already. "found": another garden is. "unreachable": something the game can't restore is (TUN-106, TUN-159). "held": the
// tempo (D18). "lost": the account. "unsettled": the cloud couldn't be asked, or a send wasn't confirmed (f.sent says which).
async function firstAttempt(f,acct){ const mine=()=> acct.run===_cloudRun && _first===f && cloudSync==="ready";
  const rest=()=>{ if(mine()) cloudCall()(false); return "unsettled"; };   // the newest call: a late answer to an older one says nothing
  let by=null; const late=new Promise(r=>{ by=setTimeout(()=>r(LATE),FIRST_WAIT); }), soonest=p=>Promise.race([p,late]);
  try{
    const out=[..._sends].filter(x=>x.sub===acct.sub).map(x=>x.done);
    if(out.length && await soonest(Promise.all(out))===LATE) return rest();
    if(!mine()) return "unsettled";
    const id=await soonest(freshId(acct.name,acct.sub));
    if(!mine()) return "unsettled";
    if(lostId(id) || !accountIs(acct.name,acct.sub)) return "lost";
    if(tempoHolds()) return "held";
    if(!mine()) return "unsettled";
    if(!id.token) return rest();
    const pull=await soonest(cloudPull(acct));
    if(!mine()) return "unsettled";
    if(pull.lost || !accountIs(acct.name,acct.sub)) return "lost";
    if(pull===LATE) return rest();
    if(!pull.ok) return "unsettled";   // cloudPull has said the cloud is resting
    if(pull.progress!==null){ if(!loadableProgress(pull.progress)) return "unreachable";
      const there=gardenText(pull.progress);
      if(there!==gardenText(progress) && !(_sent.sub===acct.sub && _sent.copies.includes(there))) return "found";
      f.confirmed=there; return "ours"; }
    if(tempoHolds()) return "held";   // it may have changed while the read was out
    if(!mine()) return "unsettled";
    const done=cloudCall(), copy=cloudCopy(progress), text=gardenText(copy); f.sent=true;
    const ok=await soonest(putProgress(acct.sub,id.token,copy,text));
    if(!mine()) return "unsettled";
    if(!accountIs(acct.name,acct.sub)) return "lost";
    if(ok===LATE) return rest();
    if(ok) f.confirmed=text;
    done(ok); return ok ? "arrived" : "unsettled"; }
  catch(e){ console.warn("Tune Garden: the first save couldn't be tried", e); return rest(); }
  finally{ clearTimeout(by); } }
// A garden whose own tempo the cloud can't take back: present (null included) and not a whole number from 40 to 180, the
// dial's. Every load refuses a fraction; the server refuses a string or null. Only a load of an old garden can put one
// here now — boot aligns this device's own (boot.js) — and moving the Tempo slider replaces it (saveUserSettings).
const tempoHeld=c=>{ const s=c && c.settings; if(!s || typeof s!=="object" || !Object.prototype.hasOwnProperty.call(s,"tempo")) return false;
  return !(Number.isInteger(s.tempo) && s.tempo>=40 && s.tempo<=180); };
let _pushT; function scheduleCloud(){ if(!cloudOn||cloudSync!=="ready") return; clearTimeout(_pushT); _pushT=setTimeout(()=>cloudPush(),900);
  // Newer progress is pending: "saved to cloud" no longer holds (TUN-87). Nor does the held line once this save's tempo is
  // usable: a panel on screen drops it now (the keyboard reaches the slider behind Home); opening Home redraws anyway.
  if(_authShowsSignedIn && (_authSaysSaved || (_tempoHeld && homeUp() && !tempoHeld(progress)))) renderAuth(); }
// ---- Cloud songs (SAVE-SHARE.md P3): store/share creations in DynamoDB via the /songs API ----
const signedIn = () => !!(userPool && userPool.getCurrentUser());
// The stored song ({ id, … }); "too big" when the API refuses it for its size (413), "full" when the account
// already holds its most songs (409) — the cloud answered both, so neither says it is resting (TUN-111); null
// when the cloud could not be asked or answered anything else.
async function cloudSongCreate(song,title,visibility){ const done=cloudCall();
  try{ const t=await freshToken(); if(!t){ done(false); return null; }   // inside the try: a lookup that throws is the cloud not reached
    const r=await fetch(AUTH.apiUrl+"/songs",{method:"POST",headers:{Authorization:"Bearer "+t,"content-type":"application/json"},
    body:JSON.stringify({song,title,visibility:visibility||"unlisted"})});
    if(r.status===413){ done(true); return "too big"; }
    if(r.status===409){ done(true); return "full"; }
    const res=r.ok?await r.json():null;
    const ok=isObj(res) && !!res.id; done(ok); return ok ? res : null; }catch(e){ done(false); return null; } }
// The API's own "no such song": a 404 whose body is {"error":"not found"} (backend/src/songs-api.mjs). A
// switched-off API answers 404 too, with API Gateway's body, so the status alone proves nothing (TUN-87).
async function songGone(r){ if(r.status!==404) return false; try{ const b=await r.json(); return !!b && b.error==="not found"; }catch(e){ return false; } }
const isObj=x=> !!x && typeof x==="object" && !Array.isArray(x);
// The song ({ id, song, … }) when it loads; null when the cloud says there is no such song; false when the cloud
// could not be asked or answered anything else — so only null may say the song may have been deleted (TUN-87).
async function cloudSongGet(id){ const done=cloudCall(); const t=await freshToken(); const headers=t?{Authorization:"Bearer "+t}:{};   // public read; token only needed for private/mine
  try{ const r=await fetch(AUTH.apiUrl+"/songs/"+encodeURIComponent(id),{headers});
    if(await songGone(r)){ done(true); return null; }
    if(!r.ok){ done(false); return false; }
    const res=await r.json(); const ok=isObj(res) && isObj(res.song); done(ok); return ok ? res : false; }catch(e){ done(false); return false; } }
// The signed-in player's cloud songs (an array, maybe empty), or null when they could not be listed (TUN-107,
// taken into TUN-87): Melodies must not say "Nothing here yet" over songs it simply could not reach.
async function cloudSongList(){ const done=cloudCall(); const t=await freshToken(); if(!t){ done(false); return null; }
  try{ const r=await fetch(AUTH.apiUrl+"/songs",{headers:{Authorization:"Bearer "+t}}); if(!r.ok){ done(false); return null; }
    const b=await r.json(); const ok=isObj(b) && Array.isArray(b.songs); done(ok); return ok ? b.songs : null; }catch(e){ done(false); return null; } }
// true when the song is gone: deleted now, or already gone (the API's own 404).
async function cloudSongDelete(id){ const done=cloudCall(); const t=await freshToken(); if(!t){ done(false); return false; }
  try{ const r=await fetch(AUTH.apiUrl+"/songs/"+encodeURIComponent(id),{method:"DELETE",headers:{Authorization:"Bearer "+t}});
    const gone=r.ok || await songGone(r); done(gone); return gone; }catch(e){ done(false); return false; } }
function applyProgress(){   // re-apply the progress object to the running game
  dropRewards();   // the garden it replaces: nothing it earned lands in this one (TUN-158)
  ensureInstruments();   // cloud progress may predate the gradual reveal — derive/refresh the unlocked set
  // An explicitly empty voice is one older games could save (a song's voice with no option emptied the select): it is
  // the music box, as setVoice falls back, never this device's voice left playing (TUN-159).
  // The loaded garden's own tempo ends a famous tune's loan from before the load (TUN-164, folded in by D19): the next
  // settings save then keeps the garden's tempo, never the borrowed one's owner's.
  if(progress.settings){ if(typeof progress.settings.voice==="string") setVoice(progress.settings.voice); if(progress.settings.tempo){ tempoEl.value=progress.settings.tempo; tempoOnLoan=null; }
    // A mixer left open shows the loaded gains, so moving one slider never saves the old two (TUN-159). Only when a
    // saved mix is applied: otherwise the mix is this device's, and the mixer already shows it.
    // …and the audio takes the loaded gains only then too: a garden with no mix of its own keeps this device's, already
    // applied (re-applying it could only meet a gain this device can't use, after the cloud garden is stored).
    if(progress.settings.mix){ mix=Object.assign({voice:1,band:1,drums:1}, progress.settings.mix); syncMixSliders(); applyMix(); }
    speakOn=progress.settings.speak!==false; renderSpeak(); }   // read-aloud ON by default (unless turned off)
  // A profile saved before the count-in has no click: that means the default, "off", as on a fresh page —
  // never the live mode a previous profile left behind (TUN-12). renderLevel's syncMeterUI shows it in #click.
  clickMode=clickModeFrom(progress.settings);
  toolbox.length=0; toolboxOwner=null;   // force a per-scope toolbox reload on the renderLevel below
  restoreLastPackage();
  renderBag(); renderLevel(); updateTitle();     // renderLevel now syncs the region companion
  renderQuestHome();   // …and Home may still be open behind the pull: the card reads package completion
  if(homeUp()) renderPkgs(); }   // …and so does its map: a box left open would offer the old garden's Continue (TUN-158). The account panel is not its to draw
// uploadLocal=true on sign-UP (push guest progress up), and when the player chose this device's garden (cloudChoice);
// false on sign-IN/reload (pull cloud down). A load that finds nothing saved yet (null) sends nothing (TUN-122): every
// device that finds it waits, the one that made the account too, because no device can prove its garden is the real one.
// opts.asked: the player pressed that row's button, drawn in this state ("waiting" or "found"). If the cloud couldn't be
// read, the row goes back to that state, button and all.
// A failed load (TUN-106) pushes nothing — not now, not on a later save — and the player plays on this device's
// progress; the next onSignedIn (the next page load or sign-in) tries the load again. Each call is a new run
// (_cloudRun): when an await returns into a run that sign-out or another sign-in has replaced, it does nothing.
// onlyFor / onlySub: the account a sign-in authenticated (TUN-128: Home's and the landing's, from cogSignIn's own
// session; the garden card's, by its name and id) — the run is that account's, whoever the shared storage names
// meanwhile, and does nothing for any other. Without them (boot's resume), the stored account's.
// opts.form: a sign-in form waits for the outcome — Home's form element, or true for the landing's. The panel is not
// redrawn to "loading", so the form stays up, with its words, until the outcome is known; and no redraw here ever
// replaces a sign-in form that another sign-in put up (_authForm).
// Returns { signedIn, saved }, with waiting:true or found:true when the run ended in that state. signedIn: this run had a
// usable session for its account and was not replaced (a failed load or save is still a sign-in; the panel says the cloud is resting). saved: the CURRENT progress is in
// the cloud — loaded from it, or pushed with no newer save since (the same test as "saved to cloud").
// The run still looking up, loading or saving (TUN-128) — a form's sign-in, boot's resume or the card's upload; 0 when
// none is. A sign-in that begins ends it there and then, so nothing it loads afterwards lands under the new sign-in.
let _syncRunOut=0;
async function onSignedIn(uploadLocal,onlyFor,onlySub,opts={}){
  const out=signedInRun(uploadLocal,onlyFor,onlySub,opts), run=_cloudRun;   // the run starts before its first await
  _syncRunOut=run;
  try{ return await out; }
  catch(e){ // A pressed button whose work broke off before it sent or loaded anything: its row is back, to press again (TUN-122).
    if(!opts.asked || run!==_cloudRun || (cloudSync==="ready" && !(_first && !_first.sent))) throw e;
    console.warn("Tune Garden: the first garden's choice failed", e);
    _syncUser=onlyFor; _syncSub=onlySub; cloudOn=true; _first=null; cloudSync=opts.asked; _askFailed=true; clearTimeout(_pushT);
    return { signedIn:true, saved:false, [opts.asked]:true }; }
  finally{ if(_syncRunOut===run) _syncRunOut=0; } }
async function signedInRun(uploadLocal,onlyFor,onlySub,opts){ const NO={ signedIn:false, saved:false };
  // A new run, before anything is checked: whatever this tab synced before stops here — its queued save dropped,
  // its right to write gone — so a sign-in that turns out not to work never leaves an older writer behind.
  const run=++_cloudRun; cloudSync="off"; cloudOn=false; _syncUser=_syncSub=null; cloudResting=false; _tempoHeld=false; _first=null; _askFailed=false; clearTimeout(_pushT);
  const mayDraw=()=> !_authForm || _authForm===opts.form;
  // Not signed in: a sign-in form that asked stays as it is, its words in it, to say so and try again.
  const notIn=()=>{ if(_authShowsSignedIn && mayDraw()) renderAuth(); return NO; };
  // The run's account: the one the sign-in authenticated, or — boot's resume — the one the cache names, by name and sub.
  let who=onlyFor, sub=onlySub;
  if(!who){ const c=cachedAccount(); if(!c || !c.sub || c.tokenName!==c.name) return notIn(); who=c.name; sub=c.sub; }
  const wait=opts.asked || uploadLocal ? soon : p=>p;   // a pressed button, or the card, isn't held up for ever
  const id=await wait(freshId(who,sub)); if(run!==_cloudRun) return NO;
  // Offline, the account not lost: its row and button are left to try again (TUN-122). finish() checks the account once more.
  const offline=opts.asked && !id.token && !lostId(id);
  if(!offline && (!id.token || !id.sub || !accountIs(who,id.sub))) return notIn();
  if(!offline) sub=id.sub;
  _syncUser=who; _syncSub=sub; cloudOn=true;
  const owns=()=> run===_cloudRun && accountIs(who,sub);   // checked where a result is used, not only where it came
  // The outcome: drawn only while this run still holds the tab and its account. If the redraw itself finds the account
  // lost (renderAuth ends the run), there was no sign-in, and the form that asked is put back as it was, words and all.
  const finish=(status,result)=>{ if(!owns()){ loseSync(); return NO; }
    if(!mayDraw()) return result;
    const form=_authForm; renderAuth(status);
    if(run===_cloudRun) return result;
    if(form){ authbox.innerHTML=""; authbox.appendChild(form); _authForm=form; }
    return NO; };
  const backTo=state=>{ cloudSync=state; clearTimeout(_pushT); return finish(undefined,{ signedIn:true, saved:false, [state]:true }); };
  if(offline){ _askFailed=true; return backTo(opts.asked); }
  if(!uploadLocal){ cloudSync="loading"; if(!opts.form && mayDraw()) renderAuth();
    const pull=await wait(cloudPull({ run, name:who, sub })); if(run!==_cloudRun) return NO;
    // The account left or changed, before the GET, while it was out, or since: its answer is not applied, stored, shown
    // or read aloud, and this run may not write (TUN-128) — all decided before TUN-112's block below.
    if(pull.lost || !owns()){ loseSync(); return NO; }
    if(!pull.ok && opts.asked){ _askFailed=true; return backTo(opts.asked); }
    const cloud=pull.ok ? pull.progress : undefined;
    if(cloud!==null && !loadableProgress(cloud)){ cloudSync="unreachable";   // only an explicit null means "nothing saved yet"
      if(pull.ok) console.warn("Tune Garden: the cloud garden can't be restored, so it is left as it is", loadableShape(cloud) ? restoreProblem(cloud) : "its shape");
      return finish(undefined,{ signedIn:true, saved:false }); }
    if(cloud===null) return backTo("waiting");
    cloudSync="ready";
    // the loaded level is where play resumes: its render reads the story, once, and waits for an instrument card that
    // is up (TUN-112: a further enterPlay() read it a second time, under the first, and over the card). Not while the
    // buddy picker is up: then picking a buddy (enterPlay) reads it — or, when the loaded save already has one and its
    // render closed the picker, play resumes here and enterPlay reads it now. The name is this device's (TUN-93).
    progress=keepLocalName(cloud); Store.set("progress",progress);
    const pickerUp=()=>compoverlay.style.display==="flex";
    narrateReady=!pickerUp(); applyProgress(); if(!narrateReady && !pickerUp()) enterPlay();
    return finish("loaded from cloud",{ signedIn:true, saved:true }); }
  // A new account, or the player's choice: this device's progress becomes the cloud copy, once the cloud is seen to have none.
  cloudSync="ready"; const first=_first={ asked:opts.asked||null, sent:false, out:null, again:false, confirmed:null };
  const ok=await cloudPush();
  if(run!==_cloudRun) return NO;   // replaced, or the push found another account, or nobody, in this one's place (loseSync)
  if(!owns()){ loseSync(); return NO; }
  if(cloudSync==="found" || cloudSync==="waiting") return backTo(cloudSync);
  // "saved to cloud" only when the garden confirmed is the one here now: play since then is not in the cloud yet (TUN-87).
  // A failure needs no word here: cloudResting already says so, calmly.
  const saved=ok===true && first.confirmed===gardenText(progress);
  return finish(saved ? "saved to cloud" : undefined, ok==="held" ? { signedIn:true, saved:false, held:true } : { signedIn:true, saved }); }
const authbox=document.getElementById("authbox");
function renderAuth(status){ if(!authbox) return; authbox.innerHTML=""; _authShowsSignedIn=false; _authSaysSaved=false; _tempoHeld=false; _authForm=null;
  if(!cognitoReady()){ const d=document.createElement("div"); d.className="hint";
    d.textContent="Cloud sign-in unavailable right now — your progress is still saved on this device."; authbox.appendChild(d); return; }
  // This tab's sync is shown only while the shared session still names its account (TUN-128). One found gone or
  // replaced here ends, as a save would find it: the row never names another account, and nothing stays writable.
  if(cloudOn && !accountIs(_syncUser,_syncSub)) dropSync();
  if(cloudOn){ _authShowsSignedIn=true; _authSaysSaved=status==="saved to cloud"; _tempoHeld=cloudSync==="ready" && tempoHeld(progress); const row=document.createElement("div"); row.className="authrow";
    row.appendChild(document.createTextNode("☁️ Signed in as ")); const b=document.createElement("b"); b.textContent=gardenDisplayName(_syncUser);
    const out=mkBtn("Sign out",doSignOut);
    if(cloudSync==="waiting" || cloudSync==="found"){ row.appendChild(b); for(const el of [row, cloudChoice(cloudSync,out), out]) authbox.appendChild(el); return; }
    row.appendChild(b); row.appendChild(document.createTextNode(
      cloudSync==="ready" ? (_tempoHeld ? TEMPO_HELD : cloudResting ? (_first ? CLOUD_RESTING.first : CLOUD_RESTING.save)
        : _first ? FIRST_GARDEN.notYet : " — progress syncs across your devices.")
      : cloudSync==="unreachable" ? CLOUD_RESTING.load
      : " — loading your progress…"));
    if(status){ const s=document.createElement("span"); s.className="hint"; s.textContent=" — "+status; row.appendChild(s); }
    authbox.appendChild(row); authbox.appendChild(out); return; }
  const hint=document.createElement("div"); hint.className="hint";
  hint.textContent="Playing as a guest (saved on this device). Make an account to sync across devices."; authbox.appendChild(hint);
  const row=document.createElement("div"); row.className="pkgactions";
  row.append(mkBtn("Create account",showGardenRoller), mkBtn("Sign in",showSignInForm));
  authbox.appendChild(row); }
// The signed-in row's words and one button when the account waits for its first garden, or another garden got there first
// (TUN-122). The button acts only for the run and account it was drawn for, asks before anything is replaced, and holds
// Home while it works, as a sign-in does (authBusy) — so a garden it opens can't land in what the player opened next.
function cloudChoice(state,out){ const run=_cloudRun, name=_syncUser, sub=_syncSub, use=state==="waiting";
  const box=document.createElement("div"); box.className="cloudchoice";
  const words=document.createElement("div"); words.className="hint"; words.textContent=!_askFailed ? FIRST_GARDEN[state] : use ? FIRST_GARDEN.unsure : FIRST_GARDEN.found+FIRST_GARDEN.notOpened;
  const msg=document.createElement("div"); msg.className="authmsg hint"; msg.setAttribute("role","status");
  const mine=()=> run===_cloudRun && cloudSync===state && accountIs(name,sub);
  const go=mkBtn(use ? FIRST_GARDEN.use : FIRST_GARDEN.open, async()=>{ if(authBusy) return;
    if(!mine()){ renderAuth(); return; }   // another tab changed the account: the redraw ends this tab's sync
    if(!confirm(use ? FIRST_GARDEN.useAsk : FIRST_GARDEN.openAsk)) return;   // …and if it changed meanwhile, the run below finds out before it sends or loads
    initAudio(); actx.resume();   // the click is the gesture an opened garden's level plays on (as signInWith)
    authBusy++; go.disabled=out.disabled=true; msg.textContent=FIRST_GARDEN.busy;
    _authForm=_authFormBusy=box; _authShowsSignedIn=false;   // reopening Home leaves this up until the outcome is known
    try{ await (use ? onSignedIn(true,name,sub,{ form:box, asked:state }) : onSignedIn(false,name,sub,{ form:box, asked:state })); }
    catch(e){ console.warn("Tune Garden: the first garden's choice failed", e); }
    finally{ authBusy--; if(_authFormBusy===box) _authFormBusy=null;
      if(_authForm===box) renderAuth(); }   // no outcome was drawn: the account was lost on the way
    renderPkgs(); const first=homeUp() && authbox.querySelector && authbox.querySelector("button"); if(first) first.focus(); });
  box.append(words,msg,go); return box; }
// What a child is told when signing in, or making a garden, goes wrong (TUN-93): never Cognito's own words, which
// are not written for a child. The code goes to the console for whoever is helping.
const AUTH_SAYS={
  noMatch:"🌱 That garden name and those secret words don't match. Check your card: capitals and spaces don't matter.",
  tooMany:"🌱 Too many tries. Wait a few minutes, then try again.",
  offline:"☁️ Can't reach the garden just now. Your garden is still saved on this device.",
  other:"🌱 Something went wrong just now. Your garden is still saved on this device: try again in a moment.",
  empty:"Type your garden name and the four secret words from your card.",
  replaced:"🌱 A newer sign-in took over. To open this garden instead, press Sign in again.",
};
const LOST_CARD="Without the card, that account can't be opened. On the device where you played, your garden may still be there: "+
  "open the game there and make a new account, and your progress goes up to the cloud again. Songs saved to the old account stay with it.";
const authCode=e=> String((e&&(e.code||e.name))||"");
// The library marks only some network failures NetworkError; others arrive as the browser's own fetch error.
const authOffline=e=> authCode(e)==="NetworkError" ||
  (!(e&&e.code) && /network|failed to fetch|load failed/i.test(String((e&&e.message)||"")));
// Cognito could not run the sign-up trigger: the cost switch has stopped it (TUN-87), or it failed, or it refused
// the sign-up. Cognito wraps a trigger's failure in its own words, never fit for a child, and the account was not
// made. The trigger's refusal past the day's limit (TUN-88) carries the token "daily-signup-limit" — Cognito's
// text is "PreSignUp failed with error daily-signup-limit." — and gets a message of its own; every other one says
// the garden isn't taking new accounts just now.
const SIGNUP_TRIGGER_CODES=["UnexpectedLambdaException","UserLambdaValidationException","InvalidLambdaResponseException"];
const signUpTriggerFailed=e=> !!e && (SIGNUP_TRIGGER_CODES.includes(e.code) || SIGNUP_TRIGGER_CODES.includes(e.name) || /PreSignUp/i.test(String(e.message||"")));
const signUpFullToday=e=> signUpTriggerFailed(e) && /\bdaily-signup-limit\b/.test(String(e.message||""));
const SIGNUP_FULL_TODAY="🌱 So many new gardeners joined today that the garden is full! Keep playing as a guest — your garden is saved on this device — and make your account tomorrow.";
// mode "up": making an account; "in": signing in.
function friendlyAuthError(e,mode){ const code=authCode(e);
  if(mode==="up" && signUpFullToday(e)) return SIGNUP_FULL_TODAY;
  if(mode==="up" && signUpTriggerFailed(e)) return CLOUD_RESTING.signUp;
  if(authOffline(e)) return AUTH_SAYS.offline;
  if(/^(LimitExceededException|TooManyRequestsException|TooManyFailedAttemptsException)$/.test(code) ||
     /attempts exceeded/i.test(String((e&&e.message)||""))) return AUTH_SAYS.tooMany;
  if(code==="NotAuthorizedException" || code==="UserNotFoundException") return AUTH_SAYS.noMatch;
  console.warn("Tune Garden: the sign-in service answered", code||"with no code");
  return AUTH_SAYS.other; }
// Signing in, from Home's form or the landing screen's: { ok:true } once signed in and the cloud copy is loaded
// (waiting:true when there is none yet, TUN-122),
// or { ok:false, msg } with words for a child. The boxes are forgiven as signInPair says. form: Home's form element
// (the landing passes none). The run is bound to the account cogSignIn authenticated (TUN-128), never to whoever
// the storage every tab shares names by the time sync starts.
// authBusy: how many sign-ins are out. While any is, its form can't be dismissed and Home can't be left (Close,
// the backdrop, a package, the Studio, a quest), so a sign-in the child thinks they left can never land in what
// they opened next. A count, so an older sign-in finishing can't unlock Home while a newer one is still out.
let authBusy=0;
// Sign-ins begun, in order (TUN-128): one that a newer one has followed never claims the tab, whichever finishes first.
let _signInSeq=0;
async function signInWith(nameText,passText,form){
  const { username, password }=signInPair(nameText,passText);
  if(!username || !password) return { ok:false, msg:AUTH_SAYS.empty };
  // The Sign in click (or Enter) is the player's gesture, and the account's level plays its opening once (TUN-125).
  // Start the clock NOW, before the first await: a slow sign-in can outlast the click's activation, and a browser
  // that needs a recent one (WebKit) would then keep the clock frozen and the opening would be dropped.
  initAudio(); actx.resume();
  authBusy++; const mine=++_signInSeq;
  if(_syncRunOut && _syncRunOut===_cloudRun) dropSync();   // an older sign-in, or boot's resume, still out: this one replaces it now
  const replaced=()=> mine!==_signInSeq;   // a newer sign-in began meanwhile: it decides the tab's account
  try{
    let acct; try{ acct=sessionAccount(await cogSignIn(username,password)); }
    catch(e){ return { ok:false, msg:replaced() ? AUTH_SAYS.replaced : friendlyAuthError(e,"in") }; }
    if(replaced()) return { ok:false, msg:AUTH_SAYS.replaced };
    // Not signed in: the session named no account, or it was gone or replaced before it could be used, so the form
    // stays. A failed progress load or save is still a sign-in (the panel says the cloud is resting), and the form goes.
    if(!acct) return { ok:false, msg:AUTH_SAYS.other };
    const r=await onSignedIn(false,acct.name,acct.sub,{ form:form||true });
    if(replaced()) return { ok:false, msg:AUTH_SAYS.replaced };   // whatever this sign-in's sync did, the newer one decides
    if(!r.signedIn) return { ok:false, msg:AUTH_SAYS.other };
    return { ok:true, waiting:!!r.waiting }; }
  catch(e){ console.warn("Tune Garden: signing in failed", e); return { ok:false, msg:replaced() ? AUTH_SAYS.replaced : AUTH_SAYS.other }; }
  finally{ authBusy--; } }
// Play starts on this device's own garden, whose account has none in the cloud yet (TUN-122): the friend picker first for
// a device with no friend, or else its level's story, unless that has been read.
function playWaiting(){ if(!progress.companion) showCompPicker(); else if(!narrateReady) enterPlay(); }
// The passphrase box, emptied and hidden again: on every way out of a sign-in form.
function clearPassBox(pass,showBtn){ pass.value=""; pass.type="password"; if(showBtn) showBtn.textContent="👁️ Show"; }
// The two boxes' settings, shared by Home's form and the landing screen's (index.html): no length limit (a pasted
// name with spaces must not be cut before it is forgiven), no capitals or spelling help, and a browser may offer
// to remember the passphrase (a choice the owner may overrule: reviews/TUN-93-garden-name-accounts.md).
function setUpSignInBoxes(user,pass,showBtn){
  for(const el of [user,pass]){ el.setAttribute("autocapitalize","none"); el.setAttribute("autocorrect","off"); el.spellcheck=false; }
  user.type="text"; user.autocomplete="username"; user.placeholder="Garden name, like Brave-Otter-42";
  pass.type="password"; pass.autocomplete="current-password"; pass.placeholder="Your four secret words";
  showBtn.textContent="👁️ Show"; showBtn.type="button";
  showBtn.onclick=()=>{ const shown=pass.type==="text"; pass.type=shown?"password":"text"; showBtn.textContent=shown?"👁️ Show":"🙈 Hide"; }; }
function lostCardLink(){ const wrap=document.createElement("div"); wrap.className="lostcard";
  const note=document.createElement("div"); note.className="hint"; note.style.display="none"; note.textContent=LOST_CARD;
  const btn=mkBtn("Lost your card?",()=>{ note.style.display=note.style.display==="none"?"":"none"; });
  wrap.append(btn,note); return wrap; }
function showSignInForm(){ authbox.innerHTML=""; _authShowsSignedIn=false;
  const form=document.createElement("div"); form.className="authform";
  const user=document.createElement("input"), pass=document.createElement("input"), show=document.createElement("button");
  show.className="secondary"; setUpSignInBoxes(user,pass,show);
  const passRow=document.createElement("div"); passRow.className="passrow"; passRow.append(pass,show);
  const msg=document.createElement("div"); msg.className="authmsg hint";
  let busy=false;
  const go=mkBtn("Sign in",async()=>{ if(busy) return; busy=true; _authFormBusy=form; go.disabled=cancel.disabled=true; msg.textContent="Signing in…";
    let r; try{ r=await signInWith(user.value,pass.value,form); } finally{ busy=false; if(_authFormBusy===form) _authFormBusy=null; go.disabled=cancel.disabled=false; }
    if(!r.ok){ msg.textContent=r.msg; return; }
    clearPassBox(pass,show); renderPkgs();
    if(r.waiting && !narrateReady) playWaiting(); });   // it took over boot's resume, which would have started play (TUN-122)
  pass.addEventListener("keydown",e=>{ if(e.key==="Enter") go.onclick(); });
  const cancel=mkBtn("Cancel",()=>{ if(busy) return; clearPassBox(pass,show); renderAuth(); });
  const actions=document.createElement("div"); actions.className="pkgactions"; actions.append(go,cancel);
  form.append(user,passRow,msg,actions,lostCardLink()); authbox.appendChild(form); _authForm=form; user.focus(); }

