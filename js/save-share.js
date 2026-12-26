// ---------- Save & Share (client-side, P2P links — no backend) ----------
const saveBtn=document.getElementById("save"), shareBtn=document.getElementById("share"), melodiesBtn=document.getElementById("melodies");
// --- Song format v3 (see SAVE-SHARE.md): notes store ABSOLUTE MIDI PITCH, not palette-relative row index. ---
// A forward-compatible container (tracks[]/note.len/per-voice) is shipped now but only sparsely filled by today's
// engine (one melody track + one drums track, len always 1). No back-compat with the v2 prototype (clean break).
function currentSong(){
  // serialize from the DOC (true pitch, honest len) — ordered exactly like the old grid sweep
  // (row-major: top row first, then column) so existing links/saves stay byte-identical
  const notes=melTrack().notes
    .filter(n=>{ const c=noteCol(n); return c>=0&&c<COLS; })
    .map(n=>({p:n.pitch,c:noteCol(n),len:Math.max(1,Math.round(n.durationTicks/TICKS_PER_COL)),_r:projRow(n.pitch)}))
    .sort((a,b)=>a._r-b._r||a.c-b.c||b.p-a.p);
  notes.forEach(n=>delete n._r);
  const hits=drumTrack().notes
    .filter(n=>{ const c=noteCol(n); return n.pitch>=0&&n.pitch<DRUMS.length&&c>=0&&c<COLS; })
    .map(n=>({lane:n.pitch,c:noteCol(n)}))
    .sort((a,b)=>a.lane-b.lane||a.c-b.c);
  const now=Date.now();
  const m=meterAt(), time={ cols:COLS, tempo:+tempoEl.value, groove:grooveIdx };
  // meter/origin appear ONLY when the song has them, so every song written before this slice — every save,
  // every share link, every Jukebox entry — still serialises byte-identically.
  if(m){ time.meter=m.preset; time.origin=Math.round(m.originTick/TICKS_PER_COL); }
  return { v:3,
    meta:{ title:null, created:now, updated:now, author:null },   // author filled when cloud storage lands (P3)
    palette:paletteId,
    time,
    tracks:[ { kind:"melody", voice:instrEl.value, notes },
             { kind:"drums",  hits } ] };
}
// A song is UNTRUSTED input wherever it came from: a #s= link never touches the server, and a save or a
// cloud row is only as good as whatever wrote it. So this is the one gate, for every path — links, cloud
// songs, My Melodies, the rescued sprout, quest drafts — and it CLAMPS rather than refuses, as validMeter
// does: the playable start of a too-long song survives, and one number we cannot trust does not cost the
// whole song. Columns go to [16, MAX_COLS]; notes to whole MIDI pitches at whole in-range columns, one per
// (pitch, column), held 1..MAX_VINE like 🌿 Grow allows, and no more of them than the song's own field has
// seeds — 100,000 notes in a link would otherwise be 100,000 stems in renderVines (TUN-84).
const wholeIn=(x,lo,hi)=>Number.isInteger(x)&&x>=lo&&x<hi;
// A song's number becomes a number only if it is one, or a string. Number() on an object runs the
// object's own toString/valueOf, and a link's {"toString":0} makes that THROW, part-way through a load;
// an array a few thousand deep overflows the stack the same way (TUN-84 review). Anything else is NaN,
// which every caller already treats as "not given".
const num=x=>typeof x==="number" ? x : typeof x==="string" ? Number(x) : NaN;
function songCols(c){ const n=Math.round(num(c)); return Number.isFinite(n) ? Math.min(MAX_COLS, Math.max(16, n)) : 16; }
// Returns true when it had to leave part of the song behind, so the caller can tell the player.
function applySong(s){
  if(!s||typeof s!=="object"||s.v!==3) return false;        // clean break: only v3 loads; stale links fail gracefully
  // Read and normalise EVERYTHING first, touching nothing: a song that cannot be read must leave the game as
  // it was, never half-loaded (a palette set, COLS changed, then a throw). Below the tx nothing can throw.
  const pal=paletteDef(s.palette);                          // the song's authoring palette; unknown → pentatonic
  const tracks=Array.isArray(s.tracks)?s.tracks:[], t=(s.time&&typeof s.time==="object")?s.time:{};
  const mel=tracks.find(x=>x&&x.kind==="melody")||{notes:[]};
  const dr =tracks.find(x=>x&&x.kind==="drums") ||{hits:[]};
  const cols=songCols(t.cols), cap=pal.MIDI.length*cols, hitCap=DRUMS.length*cols;
  // Read at most as many raw entries as could ever load. A song the Studio wrote has no repeats and no
  // junk, so this costs it nothing; a link stuffed with a million repeats stops here, not at its end.
  const rawNotes=Array.isArray(mel.notes)?mel.notes:[], rawHits=Array.isArray(dr.hits)?dr.hits:[];
  let cut=num(t.cols)>MAX_COLS || rawNotes.length>cap || rawHits.length>hitCap;
  const seen=new Set(), notes=[], hits=[];
  for(let i=0, end=Math.min(rawNotes.length,cap); i<end; i++){ const n=rawNotes[i];
    if(!n||!wholeIn(n.p,0,128)||!wholeIn(n.c,0,cols)||seen.has(n.p+":"+n.c)) continue;
    const len=Math.round(num(n.len));
    seen.add(n.p+":"+n.c); notes.push({p:n.p, c:n.c, len:Number.isFinite(len)?Math.min(MAX_VINE,Math.max(1,len)):1}); }
  seen.clear();
  for(let i=0, end=Math.min(rawHits.length,hitCap); i<end; i++){ const h=rawHits[i];
    if(!h||!wholeIn(h.lane,0,DRUMS.length)||!wholeIn(h.c,0,cols)||seen.has(h.lane+":"+h.c)) continue;
    seen.add(h.lane+":"+h.c); hits.push({lane:h.lane, c:h.c}); }
  const groove=(typeof t.groove==="number"&&GROOVES[t.groove]) ? t.groove : null;
  // Only a real number moves the slider, clamped to its own range; anything else leaves the tempo as
  // it was (a range input would quietly turn "abc" into its midpoint).
  const tn=Math.round(num(t.tempo));
  const tempo=(t.tempo && Number.isFinite(tn)) ? Math.min(+tempoEl.max||180, Math.max(+tempoEl.min||40, tn)) : null;
  // Meter is the FIRST field that is legitimately ABSENT, so it must not copy the conditional pattern
  // above: loading an unmetered song has to actively CLEAR a meter, not merely decline to set one, or a
  // stale meter (and its bars) survives over the freshly loaded song.
  const meter=validMeter(t.meter, t.origin);
  const voice=typeof mel.voice==="string" ? mel.voice : "";   // an object here would throw on the <select>
  // Now change the game.
  setPalette(pal.id);                                       // sets MIDI/NAMES/ROWS for the song's authoring palette
  COLS=cols;
  tx("load-song",()=>{                                      // rebuild the DOC from the song; projection derives the grids
    melTrack().notes=notes
      .map(n=>({id:newNoteId(),pitch:n.p,startTick:n.c*TICKS_PER_COL,durationTicks:n.len*TICKS_PER_COL,velocity:1}));
    drumTrack().notes=hits
      .map(h=>({id:newNoteId(),pitch:h.lane,startTick:h.c*TICKS_PER_COL,durationTicks:TICKS_PER_COL,velocity:1}));
    // tempo/groove are song state — set INSIDE the tx so redo restores them too
    if(groove!==null){ grooveIdx=groove; grooveEl.value=groove; }
    if(tempo!==null) tempoEl.value=tempo;
    doc.meterMap = meter;
    // The groove was assigned above, before the meter existed; normalise now that it does. Note this must
    // NOT call applyGrooveTempo() — the song carries its own tempo and a fallback must not overwrite it.
    // Songs saved between the meter slice and the dances legitimately pair a 3/4 meter with one of the old
    // grooves, because currentSong has always written grooveIdx whether or not Jam could use it; those
    // MIGRATE to the dance groove here rather than being treated as corrupt.
    normalizeGroove();
    reproject(); });
  clearLoopRange(); _tintKey=null; syncMeterUI();
  rebuildField();   // build the pitch grid + drum lane together at the new COLS (a song may have widened it) — always aligned
  if(voice) setVoice(voice);
  updateGarden();
  return cut;
}
// The sentence a loading path adds when applySong left part of a song behind.
// What the player is told when a link opens nothing: empty, too long to read, not a v3 song, or a cloud id
// whose %-escapes do not decode.
const SONG_LINK_FAILED="⚠️ That song link didn't work — it doesn't hold a song the garden can open.";
const SONG_CUT_NOTE=" 🌱 It was longer than a garden can grow, so only its beginning came along.";
// --- Packed wire form for #s= links: short positional arrays → base64url. Keeps simple songs linkable; big/complex
// songs exceed SHARE_MAX and must be saved (cloud links arrive in P3). The in-memory object is always the v3 above. ---
const SHARE_MAX=1800;   // encoded-char ceiling for a shareable link
// The ceiling for a link we READ. The game never writes one past SHARE_MAX; four times that leaves room for
// a link from a later version, and still decodes in an instant whatever it holds. Without it a link of
// megabytes would be decoded, parsed and expanded into objects before applySong's gate saw a single note
// (TUN-84 review). A longer link opens nothing, and the player is told so.
const SHARE_IN_MAX=4*SHARE_MAX;
// A share link is UNTRUSTED input. An unknown preset, a negative or fractional origin, or an origin at or
// past a bar's own length all normalise to UNMETERED rather than throwing inside barTicks(METERS[id]) —
// §17 says absence must read as unmetered, and a link we cannot trust is a link with no meter.
function validMeter(preset, originCols){
  const P=meterDef(preset); if(!P) return [];
  const bc=barTicks(P)/TICKS_PER_COL;
  // A MISSING origin means "no pickup" and is the ordinary case; a PRESENT but UNUSABLE one (NaN,
  // Infinity, "abc", negative, or as long as the bar itself) is corruption, and a corrupt origin puts
  // bar 1 in the wrong place, which is worse than no bars at all. `+x||0` would have quietly turned NaN
  // into a valid downbeat. Anything that does coerce to a whole in-range column is ACCEPTED, "2" and 1.5
  // included — they name a real pickup, and rejecting a link over its JSON number type helps nobody.
  const o = (originCols===undefined||originCols===null||originCols==="") ? 0 : Math.round(num(originCols));
  if(!Number.isFinite(o) || o<0 || o>=bc) return [];   // an origin as long as the bar is not a pickup, it is a mislabelled bar
  return [{tick:0, preset, originTick:o*TICKS_PER_COL}]; }
function packSong(s){
  const mel=(s.tracks||[]).find(t=>t.kind==="melody")||{notes:[]};
  const dr =(s.tracks||[]).find(t=>t.kind==="drums") ||{hits:[]};
  const notes=(mel.notes||[]).map(n=> n.len===1?[n.p,n.c]:[n.p,n.c,n.len]);   // drop len when default (1)
  const hits =(dr.hits||[]).map(h=>[h.lane,h.c]);
  const a=[3, s.palette, s.time.cols, s.time.tempo, s.time.groove, mel.voice||"", notes, hits];
  // Slot 8, PUSHED and never assigned. a[8]=undefined serialises as null, which lengthens EVERY existing
  // link by five characters against SHARE_MAX and breaks byte-identity. Appended, never inserted (§17).
  if(s.time.meter) a.push([s.time.meter, s.time.origin||0]);
  return a;
}
// Only the v3 wire form unpacks: [] or [2] is not a song, and must fail as one rather than open an empty Studio
// announced as a friend's melody (TUN-84 review).
function unpackSong(a){ if(!Array.isArray(a)||a[0]!==3) return null;
  const [,palette,cols,tempo,groove,voice,notes,hits,meter]=a; const now=Date.now();
  const time={cols,tempo,groove};
  // absent = unmetered, so every old link stays bar-less. The origin goes on AS IT CAME: validMeter tells a missing
  // one (no pickup) from an unusable one (no meter at all), and `||0` here would turn "abc" into a downbeat.
  if(Array.isArray(meter) && meter[0]){ time.meter=meter[0]; time.origin=meter[1]; }
  return { v:3, meta:{title:null,created:now,updated:now,author:null}, palette, time,
    tracks:[ {kind:"melody",voice,notes:(notes||[]).map(n=>({p:n[0],c:n[1],len:n[2]||1}))},
             {kind:"drums", hits:(hits||[]).map(h=>({lane:h[0],c:h[1]}))} ] }; }
const b64url  =str=>btoa(unescape(encodeURIComponent(str))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64url=b64=>decodeURIComponent(escape(atob(b64.replace(/-/g,"+").replace(/_/g,"/"))));
const encodeSong=s=>b64url(JSON.stringify(packSong(s)));
const decodeSong=str=>{ if(typeof str!=="string"||str.length>SHARE_IN_MAX) return null; try{ return unpackSong(JSON.parse(unb64url(str))); }catch(e){ return null; } };
function copyLink(url){ if(navigator.clipboard&&navigator.clipboard.writeText)
    navigator.clipboard.writeText(url).then(()=>toast("🔗 Link copied — paste it to a friend!"),()=>prompt("Copy this link:",url));
  else prompt("Copy this link:",url); }
const baseUrl  = () => location.href.split("#")[0].split("?")[0];   // drop ?dev / #dev from shared links
const inlineLink= enc => baseUrl()+"#s="+enc;
const cloudLink = id  => baseUrl()+"#song="+encodeURIComponent(id);
// What a share says when the cloud answers but will not keep the song (cloudSongCreate, TUN-111).
const SHARE_REFUSED={
  "too big":"🌱 This song is too big to share, even from the cloud — try a shorter one.",
  full:"☁️ Your cloud is full — delete a song under ☁️ In the cloud in the 🎵 Jukebox to make room.",
};
// Share a song: small songs get an instant inline #s= link (no account). Big songs need the cloud (sign-in).
// A song already pushed to the cloud (meta.cloudId) reuses its stable link.
async function shareSong(s){
  if(s.meta && s.meta.cloudId){ copyLink(cloudLink(s.meta.cloudId)); return; }
  const enc=encodeSong(s);
  if(enc.length<=SHARE_MAX){ copyLink(inlineLink(enc)); return; }
  // A sign-in lookup that throws is the cloud not reached, as a failed token lookup is in cloudSongCreate
  // (TUN-145); only a lookup that finds no one asks the player to sign in. signedIn() itself is unchanged.
  // The line comes first: marking the cloud resting redraws Home's panel, which reads the account again and may
  // throw too. cloudResting is set before that redraw, which clears the panel and its flags before it reads.
  let who; try{ who=signedIn(); }catch(e){ toast(CLOUD_RESTING.share, true); try{ cloudCall()(false); }catch(e2){} return; }
  // Both lines may wait behind a raised toast (TUN-138): each is shown then only if it is still true — no sign-in
  // has finished meanwhile, and the upload hasn't settled (whatever the clipboard does after).
  if(!who){ toast("🌱 This song's too big for a link — sign in (🏡 Home) to share it from the cloud.", false, ()=>!signedIn()); return; }
  let saving=true; toast("☁️ Saving to the cloud…", false, ()=>saving);
  let res; try{ res=await cloudSongCreate(s, s.meta&&s.meta.title, "unlisted"); } finally{ saving=false; }
  if(res&&res.id){ if(s.meta) s.meta.cloudId=res.id; copyLink(cloudLink(res.id)); }
  // else busy, or switched off at the month's budget (TUN-87): the same calm line. Raised: a Jukebox row shares
  // with the Jukebox still open, and this line is the one the player must read (TUN-111).
  else toast(SHARE_REFUSED[res] || CLOUD_RESTING.share, true);
}
shareBtn.onclick=()=>shareSong(currentSong());
function getSaves(){ return Store.get("saves",[]).filter(x=>x&&x.v===3); }   // clean break: ignore any v2 saves
function setSaves(a){ return Store.set("saves",a); }   // the return matters: a quest offering must not complete on a failed artifact write
saveBtn.onclick=()=>{ const n=(prompt("Name your melody:","My melody")||"").trim(); if(!n) return;
  const s=currentSong(); s.meta.title=n;
  const a=getSaves(); a.unshift(s); setSaves(a); toast("💾 Saved to My Melodies!"); };
const overlay=document.getElementById("moverlay"), mlist=document.getElementById("mlist");
function mkBtn(t,fn){ const b=document.createElement("button"); b.className="secondary"; b.textContent=t; b.onclick=fn; return b; }
// null: refused while a sign-in is out (TUN-135). The list stays open and nothing on screen changes.
function loadSong(s){ if(studioWaitsForSignIn()) return null; overlay.style.display="none"; const cut=openStudioWith(s);
  setStatus("Loaded into the Studio — press <b>▶ Play</b>!"+(cut?SONG_CUT_NOTE:"")); return cut; }
// A title is the player's (or a stranger's) text: it reaches setStatus's markup only escaped (TUN-84).
function playSong(s){ const cut=loadSong(s); if(cut===null) return; start();                          // jukebox: land in the Studio AND start looping it right away
  if(s.meta&&s.meta.title) setStatus("🎵 Now playing: <b>"+escapeHtml(s.meta.title)+"</b> — tinker freely, or press ■ to stop."+(cut?SONG_CUT_NOTE:"")); }
function mhint(text,top){ const e=document.createElement("div"); e.className="hint"; if(top) e.style.marginTop="10px"; e.textContent=text; return e; }
// --- Jukebox built-ins: the famous examples that are complete enough to "collect" as songs. (The thin teaching
// excerpts — Amazing Grace, Mountain King, Joy, Ode to Joy, Moldau — stay capstone-only until promoted to full
// versions; Blooms & the Four-Chord progression are constructs, not songs.) Each is just a v3 song. ---
const JUKEBOX_FAMOUS=["mary","swinglow","taps","amazinggrace","joy","odetojoy","bigben","shave","moldau","goinhome","igotrhythm","bachprelude","chopsticks","pachelbel","bodiddley","charleston"];
function famousPalette(id){ const pid=famousOwner(id); return pid ? (PACKAGES[pid].palette||"pentatonic") : "diatonic"; }
function famousToSong(id){ const f=FAMOUS[id]; if(!f) return null; const v=f.jukebox||f;   // the JUKEBOX gets the fuller version (e.g. all 4 verses) when an entry provides one; the capstone reward keeps the short teaching excerpt (top-level mel/chords)
  const notes=[]; (v.mel||[]).forEach(([p,c,len])=>notes.push({p,c,len:Math.max(1,Math.min(len||1,MAX_VINE))}));   // a saved famous tune keeps its holds
  (v.chords||[]).forEach(([ms,c,len])=>ms.forEach(p=>notes.push({p,c,len:Math.max(1,Math.min(len||1,MAX_VINE))})));   // chords = stacked notes in one column, held as long as the score says
  const hits=(v.drums||[]).map(([lane,c])=>({lane,c})); const now=Date.now();
  // Meter is hand-entered from the score on the block the Jukebox plays, and written ONLY when present, in the
  // same key order currentSong uses — so an unmetered entry serialises exactly as it always has. The capstone
  // path (placeFamous) never reads it: §17 keeps rewards bar-less.
  const time={cols:Math.max(16,v.cols||16),tempo:FAMOUS_TEMPO[id]||108,groove:0};
  if(v.meter){ time.meter=v.meter; time.origin=v.origin||0; }
  return { v:3, meta:{title:f.title,created:now,updated:now,author:"Tune Garden",famous:id},
    palette:famousPalette(id), time,
    tracks:[{kind:"melody",voice:"musicbox",notes},{kind:"drums",hits}] }; }
// A cloud row's Load or Delete that failed says the cloud is resting, at once as before. Held behind a raised toast
// (TUN-138), that claim about the cloud now may be stale when it shows, whatever another call has found meanwhile:
// it becomes the plain fact that this action failed, and nothing at all once the same action on the same song has
// since succeeded — since the click, not since the answer, so a retry that wins while the first is still out retires
// it too (GPT, round 5). cloudRowWins counts each "load:<id>" / "delete:<id>" success; cloudRowStart, called as the
// click starts, returns how to say that this attempt failed.
const cloudRowWins=new Map();
function cloudRowWon(key){ cloudRowWins.set(key,(cloudRowWins.get(key)||0)+1); }
function cloudRowStart(key){ const n=cloudRowWins.get(key)||0;
  return fact=>toast(CLOUD_RESTING.song, false, ()=>(cloudRowWins.get(key)||0)===n && fact); }
async function openMelodies(){ const a=getSaves(); mlist.innerHTML="";
  // --- Famous Songs (built-in) ---
  mlist.appendChild(mhint("🌟 Famous Songs"));
  JUKEBOX_FAMOUS.forEach(id=>{ const f=FAMOUS[id]; if(!f) return;
    const row=document.createElement("div"); row.className="mrow";
    const nm=document.createElement("span"); nm.className="mname"; nm.textContent=f.title; row.appendChild(nm);
    row.appendChild(mkBtn("▶ Play",()=>playSong(famousToSong(id)))); mlist.appendChild(row); });
  // --- On this device (localStorage) ---
  mlist.appendChild(mhint("🎵 My Melodies — on this device", true));
  // R19 recovery: the rolling autosave surfaces here as a "rescued sprout" — quiet, always reachable, never a modal
  const rescue=Store.get("autosave",null);
  if(rescue && rescue.song && rescue.song.v===3){
    const mins=Math.max(1,Math.round((Date.now()-(rescue.when||0))/60000));
    const when=mins<60?mins+" min ago":mins<60*24?Math.round(mins/60)+" h ago":Math.round(mins/1440)+" days ago";
    const row=document.createElement("div"); row.className="mrow";
    const nm=document.createElement("span"); nm.className="mname"; nm.textContent="🌱 Rescued sprout — auto-saved "+when; row.appendChild(nm);
    row.appendChild(mkBtn("▶ Load",()=>loadSong(rescue.song)));
    mlist.appendChild(row);
  }
  if(!a.length) mlist.appendChild(mhint("No saved melodies yet — make something, then press 💾 Save!"));
  a.forEach((it,i)=>{ const row=document.createElement("div"); row.className="mrow";
    const nm=document.createElement("span"); nm.className="mname"; nm.textContent=(it.meta&&it.meta.title)||"Untitled"; row.appendChild(nm);
    row.appendChild(mkBtn("▶ Load",()=>loadSong(it)));
    row.appendChild(mkBtn("🔗",async()=>{ await shareSong(it); setSaves(a); }));   // persist a cloudId if shareSong minted one
    row.appendChild(mkBtn("🗑",()=>{ const arr=getSaves(); arr.splice(i,1); setSaves(arr); openMelodies(); }));
    mlist.appendChild(row); });
  overlay.style.display="flex";
  // --- In the cloud (cross-device) — signed-in only ---
  if(signedIn()){
    mlist.appendChild(mhint("☁️ In the cloud", true));
    const loading=mhint("Loading…"); mlist.appendChild(loading);
    const cloud=await cloudSongList(); loading.remove();   // null: could not be listed, which is not "none" (TUN-87)
    if(cloud===null){ mlist.appendChild(mhint(CLOUD_RESTING.list)); return; }
    if(!cloud.length) mlist.appendChild(mhint("Nothing here yet — share a big song to store it in the cloud."));
    cloud.forEach(it=>{ const row=document.createElement("div"); row.className="mrow";
      const nm=document.createElement("span"); nm.className="mname"; nm.textContent=(it.title||"Untitled")+" ☁️"; row.appendChild(nm);
      // Refused at the click too: a fetch begun mid-sign-in could land after it, with no fresh click (TUN-135 review).
      row.appendChild(mkBtn("▶ Load",async()=>{ if(studioWaitsForSignIn()) return; const failed=cloudRowStart("load:"+it.id);
        const res=await cloudSongGet(it.id);   // null: no such song; false: the cloud is resting
        if(res&&res.song){ cloudRowWon("load:"+it.id); if(res.song.meta) res.song.meta.cloudId=it.id; loadSong(res.song); }
        else if(res===null) toast("⚠️ Couldn't load that song.");
        else failed("☁️ That song didn't load from the cloud."); }));
      row.appendChild(mkBtn("🔗",()=>copyLink(cloudLink(it.id))));
      row.appendChild(mkBtn("🗑",async()=>{ const failed=cloudRowStart("delete:"+it.id);
        if(await cloudSongDelete(it.id)){ cloudRowWon("delete:"+it.id); openMelodies(); }
        else failed("☁️ Couldn't confirm that song was deleted from the cloud."); }));   // a lost answer may hide a delete that worked
      mlist.appendChild(row); });
  }
}
melodiesBtn.onclick=openMelodies;
document.getElementById("mclose").onclick=()=>overlay.style.display="none";
overlay.onclick=e=>{ if(e.target===overlay) overlay.style.display="none"; };

// ---------- Mixer: one 🎚️ icon → Melody / Band / Drums sliders (live, persisted in settings) ----------
const mixoverlay=document.getElementById("mixoverlay");
const mixVoice=document.getElementById("mixVoice"), mixBand=document.getElementById("mixBand"), mixDrums=document.getElementById("mixDrums");
// A gain above 0 and below 1% still sounds: its label says "<1%", so it can't pass for a mute (TUN-165). Label only.
function mixLabel(k,s){ return mix[k]>0 && mix[k]<0.01 ? "<1%" : s.value+"%"; }
function mixLabels(){ document.getElementById("mixVoiceV").textContent=mixLabel("voice",mixVoice);
  document.getElementById("mixBandV").textContent=mixLabel("band",mixBand);
  document.getElementById("mixDrumsV").textContent=mixLabel("drums",mixDrums); }
function syncMixSliders(){ mixVoice.value=Math.round(mix.voice*100); mixBand.value=Math.round(mix.band*100);
  mixDrums.value=Math.round(mix.drums*100); mixLabels(); }
document.getElementById("mixer").onclick=()=>{ syncMixSliders(); mixoverlay.style.display="flex"; };
// Only the moved slider's gain changes (TUN-159, D18): a saved gain between the sliders' whole percents (0.004, which
// the label shows as <1%) plays and is kept as it is until the player moves that slider, or presses Reset.
function onMixSlide(k,s){ mix[k]=+s.value/100;
  initAudio(); applyMix(); mixLabels(); saveUserSettings(); }
[["voice",mixVoice],["band",mixBand],["drums",mixDrums]].forEach(([k,s])=>s.addEventListener("input",()=>onMixSlide(k,s)));
document.getElementById("mixReset").onclick=()=>{ mix={voice:1,band:1,drums:1}; syncMixSliders(); applyMix(); saveUserSettings(); };
document.getElementById("mixClose").onclick=()=>mixoverlay.style.display="none";
mixoverlay.onclick=e=>{ if(e.target===mixoverlay) mixoverlay.style.display="none"; };

