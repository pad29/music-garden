// ---------- Boot: the load-time sequence, the LAST game script ----------
// Everything the game does once at load, in order, after every other script has declared what it needs. First
// it asks the load gate (js/load-gate.js) whether all of them arrived and ran: if one did not, the game must
// not start — and above all must not save — around the missing piece. The throw ends this script here.
if(!gameScriptsLoaded()) throw new Error("Tune Garden: a game script failed to load, so the garden is not starting (the error above names it).");
// restore saved progress (Phase A: local; later synced to the account). ?reset wipes it for testing — but a
// link is something a stranger can send a child, so it ASKS first, naming what goes and what stays, and
// either answer then takes `reset` out of the address bar, so a reload neither asks nor wipes again
// (TUN-84). Saved melodies live under their own key and are never touched. Synchronous on purpose: the
// wipe has to land before the saved settings below are read.
const RESET_ASK="🌱 Start your garden over?\n\n"+
  "This link wants to erase your garden on this device: your name, every package you've played, the "+
  "instruments and friends you've found, your settings, and your quest drafts and history.\n\n"+
  "Your saved melodies stay.\n\nOK starts over. Cancel keeps your garden.";
function resetFromUrl(){
  if(!/[?&]reset\b/i.test(location.search)) return false;
  const yes=confirm(RESET_ASK);
  if(yes){ Store.set("progress",null); progress={ v:1, name:"", current:"intro", packages:{}, settings:{}, updatedAt:0 };
    Store.set("questRuns",null); QUEST_RUNS=Object.create(null); QUEST_HISTORY=Object.create(null); }   // a reset wipes quest drafts and history too
  try{ const rest=location.search.slice(1).split("&").filter(p=>p && !/^reset\b/i.test(p));
    history.replaceState(history.state, "", location.pathname+(rest.length?"?"+rest.join("&"):"")+location.hash); }
  catch(e){}   // no history API (an old browser, the test harness): the question still guarded the wipe
  return yes; }
resetFromUrl();
ensureInstruments();   // derive the unlocked-instrument set for saves that predate the gradual reveal
if(progress.settings && progress.settings.voice) setVoice(progress.settings.voice);
// This device's own tempo and mix (TUN-159, D18) — never a cloud garden's, which a load checks and refuses instead.
// The dial takes the stored tempo as it always has (it rounds to its step and keeps to its range); one whose conversion
// throws leaves it where it is. The stored tempo then becomes the number the dial plays, so a later upload sends what
// the player hears: 96.5 plays, and is saved, as 97. The game's own controls only ever save that number.
if(progress.settings && progress.settings.tempo){ try{ tempoEl.value=progress.settings.tempo; }catch(e){} }
if(ownSetting("tempo") && progress.settings.tempo!==+tempoEl.value) progress.settings.tempo=+tempoEl.value;
// Each gain the device saved that the mixer can use — a number from 0 to 2, kept exactly (0 is a mute) — is applied;
// any other becomes the default 1, here and in the save, so neither the mixer nor the audio meets it. A stored mix that
// isn't a record is dropped, and only the three gains are kept: the server takes nothing else.
if(ownSetting("mix")){ const m=progress.settings.mix;
  if(m && typeof m==="object" && !Array.isArray(m)){ const kept={};
    for(const k of ["voice","band","drums"]) if(Object.prototype.hasOwnProperty.call(m,k)){ const v=m[k]; kept[k]= typeof v==="number" && v>=0 && v<=2 ? v : 1; }
    progress.settings.mix=kept; mix=Object.assign(mix, kept); }
  else delete progress.settings.mix; }
function ownSetting(k){ const s=progress.settings; return !!s && typeof s==="object" && Object.prototype.hasOwnProperty.call(s,k); }
clickMode=clickModeFrom(progress.settings);   // a stored unknown value is "off", as on a cloud pull (TUN-12)
speakOn = !(progress.settings && progress.settings.speak===false); renderSpeak();   // read-aloud ON by default (unless turned off)
loadQuestCatalog(BUILTIN_QUEST_CATALOG_JSON, "official");   // all-or-nothing: a bad definition publishes an EMPTY registry
hydrateQuestRuns();  // drafts live at their own Store key; a malformed run is dropped, never guessed at
recoverQuestOfferings();   // a crash mid-offering finishes here: the artifact is written before the run completes
toolboxOwner=null;   // per-scope now; the renderLevel below loads the resumed package's own tools
restoreLastPackage();

renderBag(); buildDrums(); renderLevel(); updateTitle();   // renderLevel syncs the region companion

// open a shared creation if the URL carries one — land in the editable Studio.
// #s=<packed>  = an inline (small) song;  #song=<id> = a cloud-stored song fetched via the /songs API.
(function(){
  // `*`, not `+`: a bare #s= or #song= is a broken link, and the player is told so rather than left guessing.
  const inline=(location.hash||"").match(/(?:^#|&)s=([^&]*)/);
  if(inline){ const s=decodeSong(inline[1]);   // null: empty, too long to read (SHARE_IN_MAX), or not a v3 song
    if(!s){ toast(SONG_LINK_FAILED); return; }
    const cut=openStudioWith(s, true);   // shared: no instrument discovery card (TUN-109)
    setStatus("🎵 A melody from a friend — press <b>▶ Play</b> to listen, then remix it!"+(cut?SONG_CUT_NOTE:"")); toast("🎵 A melody from a friend!"); return; }
  const cloud=(location.hash||"").match(/(?:^#|&)song=([^&]*)/);
  if(cloud){ let id=""; try{ id=decodeURIComponent(cloud[1]); }catch(e){}   // #song=% must not throw the boot away
    if(!id){ toast(SONG_LINK_FAILED); return; }
    openSharedStudio(); const tok=songLoadToken;   // no instrument discovery card (TUN-109)
    const here=()=>tok===songLoadToken && isStudioScope();   // still in that Studio visit
    cloudSongGet(id).then(res=>{
      // The player can walk into a package while this request is still in flight, and renderLevel bumps
      // the token on every entry. Landing a stranger's song — and now its BARS — in the level they chose
      // to open is worse than dropping it, so drop it. Re-opening the Studio over them would be worse yet.
      // Asked again when either line below has waited behind a raised toast (TUN-156).
      if(!here()) return;
      if(res&&res.song){ if(res.song.meta) res.song.meta.cloudId=res.id; const cut=applySong(res.song); journalClear();   // the async load must not be the first undoable "edit"
        setStatus("🎵 A song from a friend — press <b>▶ Play</b> to listen, then remix it!"+(cut?SONG_CUT_NOTE:"")); toast("🎵 A song from a friend!", false, here); }
      // Only the API's own "no such song" (null) may say deleted; anything else is a cloud that didn't answer (TUN-87).
      else toast(res===null ? "⚠️ That song link didn't work — it may have been deleted." : CLOUD_RESTING.songLink, false, here); }); }
})();

// ---------- dev-only jump (enable by adding ?dev or #dev to the URL) ----------
if(/(?:[?&]|#)dev/i.test(location.search+location.hash)){
  document.getElementById("devbar").style.display="";
  // package selector jumps to any package's first level (ignores lock state — dev only). Its list is every
  // key of PACKAGES, so it holds the hidden `studio` node too, which is not a package: open it the way the
  // map's ▶ Open Studio does (TUN-69).
  document.getElementById("devpkg").onchange=e=>{ const id=e.target.value; if(id===scopeCatalogId()) return;
    if(id==="studio") openStudio(); else openPkg(id,0); };
  document.getElementById("devjump").onchange=e=>{ levelIdx=+e.target.value; renderLevel(); };
  // Quest testing needs a profile that has EARNED the prerequisites, which is otherwise several
  // packages of real play. Dev-only, behind the same ?dev flag as the jump above, and it writes the
  // ordinary progress record rather than a special case — so what it produces is a profile the game
  // could have reached on its own.
  document.getElementById("devquestunlock").onclick=()=>{
    const need=new Set();
    for(const id of Object.keys(QUEST_DEFINITIONS))
      for(const p of QUEST_DEFINITIONS[id].prerequisites.earnedByPackageIds) need.add(p);
    const named=[];
    for(const id of need){ const pk=PACKAGES[id]; if(!pk) continue;
      const n=pk.levels.length;
      progress.packages[id]=Object.assign(pkgProg(id), { level:0, maxLevel:n-1, done:n, completed:true });
      named.push(pk.name); }
    progress.updatedAt=Date.now(); Store.set("progress", progress);
    renderWorld(); if(homeoverlay.style.display!=="none"){ renderPkgs(); renderQuestHome(); }
    toast(named.length ? "🗝️ Completed: "+named.join(", ") : "No quests need unlocking");
  };
  document.getElementById("devquestclear").onclick=()=>{
    const saved=saveQuestRuns(Object.create(null), Object.create(null));
    if(saved===false){ toast("⚠️ Could not clear quest runs"); return; }   // nothing cleared: the player stays in the quest
    // Never strand the scope on a run about to vanish — and only once it is vanishing: leaving before the write
    // left a failed clear's quest picture over a package scope (TUN-151, GPT's PR review). renderLevel below clears it.
    if(isQuestScope()) restoreLastPackage();
    QUEST_RUNS=saved; QUEST_HISTORY=Object.create(null);
    renderLevel();
    if(homeoverlay.style.display!=="none") renderQuestHome();
    toast("🧹 Quest runs cleared — every quest is unplayed again");
  };
  // relock every instrument but keep all progress — entering each region replays its discovery
  // card, so the gradual reveal is testable without wiping a real save (?reset stays the big hammer)
  document.getElementById("devrelock").onclick=()=>{ progress.instruments=["musicbox"];
    setVoice("musicbox"); refreshVoices(); commitProgress();
    toast("🔒 Instruments relocked — enter a region to rediscover its voice"); };
  populateDevJump();                                  // populate both dropdowns (refreshes on package change)
}

// ---------- Landing / welcome screen ----------
const landingoverlay=document.getElementById("landingoverlay");
const landingMain=document.getElementById("landingmain"), landingAuth=document.getElementById("landingauth");
// The landing is modal (TUN-139), as the garden card is (setCardModal): while it is up, the page behind it is
// inert — ☰ can't be reached by Tab, so no Jukebox opens above it and no song opens the Studio under it. The
// toast stays live; only what this made inert is given back.
let _landingInerted=[];
function setLandingModal(on){
  for(const el of _landingInerted) el.inert=false; _landingInerted=[];
  if(on) for(const el of Array.from(document.body.children||[])) if(el!==landingoverlay && el!==toastEl && !el.inert && el.tagName!=="SCRIPT"){ el.inert=true; _landingInerted.push(el); } }
function showLanding(){ landingMain.style.display=""; landingAuth.style.display="none"; document.getElementById("landingwait").style.display="none";
  document.getElementById("landingSignin").style.display = cognitoReady() ? "" : "none";   // hide sign-in if cloud unavailable
  landingoverlay.style.display="flex"; setLandingModal(true); }
function hideLanding(){ landingoverlay.style.display="none"; setLandingModal(false); }
// Signed in to an account with no garden in the cloud yet (TUN-122), on a device with no garden of its own to show: the
// landing says so, since Home, where the choice is, is closed. Playing on starts as ▶ Start playing does.
const landingWait=document.getElementById("landingwait"), landingPlay=document.getElementById("landingPlay");
let _waitAcct={ name:null, sub:null };   // whose wait it shows: its Sign out signs out nobody else
function showLandingWait(){ _waitAcct={ name:_syncUser, sub:_syncSub }; showLanding(); landingMain.style.display="none"; landingWait.style.display="";
  document.getElementById("landingWaitMsg").textContent=FIRST_GARDEN.waiting; landingPlay.focus(); }
landingPlay.onclick=()=>{ hideLanding(); playWaiting(); };
// Another tab may have signed someone else in meanwhile: then this tab's sync ends, and they stay signed in.
document.getElementById("landingSignout").onclick=()=>{ if(accountIs(_waitAcct.name,_waitAcct.sub)) doSignOut(); else { dropSync(); renderAuth(); }
  showLanding(); };
document.getElementById("landingStart").onclick=()=>{ hideLanding(); showCompPicker(); };
document.getElementById("landingSignin").onclick=()=>{ landingMain.style.display="none"; landingAuth.style.display="";
  document.getElementById("landingUser").focus(); };
// The same two boxes as Home's form (TUN-93): a garden name and four secret words, forgiven as signInPair says.
const landingUser=document.getElementById("landingUser"), landingPass=document.getElementById("landingPass");
const landingShow=document.getElementById("landingShow"), landingBackBtn=document.getElementById("landingBack");
setUpSignInBoxes(landingUser, landingPass, landingShow);
document.getElementById("landingLost").appendChild(lostCardLink());
let landingBusy=false;
// Back is off while a sign-in is out; leaving empties and hides the passphrase box for whoever comes next.
landingBackBtn.onclick=()=>{ if(landingBusy) return; clearPassBox(landingPass, landingShow);
  document.getElementById("landingMsg").textContent=""; landingAuth.style.display="none"; landingMain.style.display=""; };
async function doLandingSignIn(){ if(landingBusy) return;
  const msg=document.getElementById("landingMsg");
  landingBusy=true; landingBackBtn.disabled=true; msg.textContent="Signing in…";
  let r; try{ r=await signInWith(landingUser.value, landingPass.value); }   // pulls cloud progress → applyProgress resumes the game
  finally{ landingBusy=false; landingBackBtn.disabled=false; }
  if(!r.ok){ msg.textContent=r.msg; return; }
  clearPassBox(landingPass, landingShow); msg.textContent=""; renderPkgs();
  if(r.waiting) showLandingWait(); else hideLanding(); }
document.getElementById("landingDo").onclick=doLandingSignIn;
document.getElementById("landingPass").addEventListener("keydown",e=>{ if(e.key==="Enter") doLandingSignIn(); });

// A stored session, resumed at page load. When its account has no garden in the cloud yet (TUN-122), this device's plays:
// a device with no friend yet gets the landing's words, then its picker; any other gets a line, and its level's story.
// A player who has already gone somewhere (Home, a level) is left there.
async function resumeSession(){ const r=await onSignedIn(false); if(!r.waiting) return;
  if(!progress.companion && !narrateReady && !homeUp()){ showLandingWait(); return; }
  if(!homeUp()) toast(FIRST_GARDEN.waitingToast);
  if(!narrateReady) playWaiting(); }
// First-load gate: shared link → straight to the studio; signed-in session → resume; else fresh visitor → landing.
(function(){ if(/[#&](?:s|song)=/.test(location.hash)) return;
  if(cognitoReady() && userPool && userPool.getCurrentUser()){ resumeSession(); return; }   // resume an existing session (narration starts after the cloud load)
  if(!progress.companion){ showLanding(); return; }                                            // brand-new / signed-out visitor → wait on the landing screen (no narration yet)
  enterPlay();                                                                                 // returning local player lands straight on a level → narrate it now
})();
