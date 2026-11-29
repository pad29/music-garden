// Optional proof audit for TUN-8: node tests/share-limit-slow-link-mutations.mjs
// Re-runs each test in tests/share-limit-slow-link.test.mjs against an in-memory fault, through the quest audit's
// hook (tests/helpers/questsetup-mutation-hook.mjs), and requires an assertion failure — not a crash. Never changes
// index.html, a script file or the harness on disk.
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gameScripts, applyPatches, countAcross, checkSyntax } from "./helpers/game-scripts.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const { scripts } = gameScripts();
const SHARE = "TUN-8: a metered song at 1,799 and 1,800 encoded characters shares as a link that reopens with its meter and pickup; at 1,802 it takes the too-big path";
const SLOW = "TUN-8: a slow #song= answer never lands in a level the player walked into, nor in a Studio they walked back to";
const faults = [
  // packSong drops slot 8: every link is unmetered, and the song past the limit fits again
  [SHARE, "if(s.time.meter) a.push([s.time.meter, s.time.origin||0]);", "/* slot 8 dropped */"],
  // packSong keeps the meter but loses the pickup
  [SHARE, "a.push([s.time.meter, s.time.origin||0]);", "a.push([s.time.meter, 0]);"],
  // the limit made exclusive: a song exactly at SHARE_MAX is sent to sign in
  [SHARE, "if(enc.length<=SHARE_MAX){", "if(enc.length<SHARE_MAX){"],
  // unpackSong ignores slot 8: the friend's Studio opens bar-less
  [SHARE, "if(Array.isArray(meter) && meter[0]){ time.meter=meter[0]; time.origin=meter[1]; }", "/* slot 8 ignored */"],
  // GPT's PR review, round 1: faults the first version of the test let through
  // slot 8 dropped only when the melody has a voice — which every song the Studio makes has
  [SHARE, "if(s.time.meter) a.push([s.time.meter, s.time.origin||0]);", "if(s.time.meter && !mel.voice) a.push([s.time.meter, s.time.origin||0]);"],
  // the limit made an equality: only a link of exactly SHARE_MAX is a link
  [SHARE, "if(enc.length<=SHARE_MAX){", "if(enc.length===SHARE_MAX){"],
  // a different limit: the song at 1,799 is sent to sign in
  [SHARE, "const SHARE_MAX=1800;", "const SHARE_MAX=1796;"],
  // the cloud link's fragment broken: the player copies a link that opens nothing
  [SHARE, 'const cloudLink = id  => baseUrl()+"#song="+encodeURIComponent(id);', 'const cloudLink = id  => baseUrl()+"#wrong="+encodeURIComponent(id);'],
  // GPT's PR review, round 2
  // a signed-in player's fitting song goes to the cloud
  [SHARE, "if(enc.length<=SHARE_MAX){", "if(!signedIn() && enc.length<=SHARE_MAX){"],
  // the upload without the player's token, or without its music
  [SHARE, '{method:"POST",headers:{Authorization:"Bearer "+t,', '{method:"POST",headers:{'],
  [SHARE, 'body:JSON.stringify({song,title,visibility:visibility||"unlisted"})', 'body:JSON.stringify({song:{...song,tracks:[]},title,visibility:visibility||"unlisted"})'],
  // the game's encoding keeps one padding character: 1,803 where the format says 1,802
  [SHARE, 'replace(/=+$/,"")', 'replace(/=$/,"")'],
  // the token check removed: only the scope check is left, and the Studio walked back to is the Studio
  [SLOW, "if(tok!==songLoadToken || !isStudioScope()) return;", "if(!isStudioScope()) return;"],
  // both checks removed: the song lands in the level
  [SLOW, "if(tok!==songLoadToken || !isStudioScope()) return;", "/* no guard */"],
  // renderLevel no longer bumps the token: walking away and back leaves it as the link took it
  [SLOW, "songLoadToken++;", "/* no bump */"],
  // the token read before the Studio opens: the link's own Studio entry cancels it, so no song ever lands
  [SLOW, "openSharedStudio(); const tok=songLoadToken;", "const tok=songLoadToken; openSharedStudio();"],
  // GPT's PR review, round 1: a discarded answer that still interrupts the player
  [SLOW, "if(tok!==songLoadToken || !isStudioScope()) return;", "if(tok!==songLoadToken || !isStudioScope()){ toast(CLOUD_RESTING.songLink); return; }"],
  // …and the song asked for at the wrong place, with the wrong method
  [SLOW, 'const r=await fetch(AUTH.apiUrl+"/songs/"+encodeURIComponent(id),{headers});', 'const r=await fetch("./songs/unrelated",{method:"POST",headers});'],
  // GPT's PR review, round 2: a guard that only spares an edited level
  [SLOW, "if(tok!==songLoadToken || !isStudioScope()) return;", "if(journal.length) return;"],
  // …a guard skipped when the answer is a failure: the late 503 toasts in the level
  [SLOW, "if(tok!==songLoadToken || !isStudioScope()) return;", "if(res && (tok!==songLoadToken || !isStudioScope())) return;"],
  // …and a second request once the song has landed
  [SLOW, 'journalClear();   // the async load', 'journalClear(); cloudSongGet(id);   // the async load'],
  // GPT's PR review, round 3: a guard that spares only an edited Studio
  [SLOW, "if(tok!==songLoadToken || !isStudioScope()) return;", "if(!isStudioScope() || journal.length) return;"],
  // …and part of the late song applied before the guard: its palette, or its voice
  [SLOW, "cloudSongGet(id).then(res=>{", "cloudSongGet(id).then(res=>{ if(res&&res.song) setPalette(res.song.palette);"],
  [SLOW, "cloudSongGet(id).then(res=>{", "cloudSongGet(id).then(res=>{ if(res&&res.song&&res.song.tracks[0].voice) setVoice(res.song.tracks[0].voice);"],
  // GPT's PR review, round 4: the late song's groove applied before the guard
  [SLOW, "cloudSongGet(id).then(res=>{", "cloudSongGet(id).then(res=>{ if(res&&res.song) grooveIdx=res.song.time.groove;"],
  // …and an upload the API would reject: the song without its version
  [SHARE, 'body:JSON.stringify({song,title,visibility:visibility||"unlisted"})', 'body:JSON.stringify({song:{palette:song.palette,time:song.time,tracks:song.tracks},title,visibility:visibility||"unlisted"})'],
];
function run(name, patches = []) {
  let candidate = scripts;
  for (const [from, to] of patches) {
    assert.strictEqual(countAcross(candidate, from), 1, "unique mutation anchor: " + from);
    candidate = applyPatches(candidate, [[from, to]]);
  }
  checkSyntax(candidate);
  const pattern = "^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$";
  const result = spawnSync(process.execPath, ["--import", "./tests/helpers/questsetup-mutation-hook.mjs",
    "--test", "--test-reporter=tap", "--test-name-pattern=" + pattern,
    "tests/share-limit-slow-link.test.mjs"], {
    cwd: root, encoding: "utf8", timeout: 60000,   // the slow test boots six games
    env: { ...process.env, QUEST_SETUP_MUTATIONS: JSON.stringify(patches) },
  });
  assert.ifError(result.error);
  assert.strictEqual(result.signal, null);
  return result;
}
const tap = name => name.replace(/#/g, "\\#");   // TAP escapes a # in a test name
const green = new Set();
for (const [name, from, to] of faults) {
  if (!green.has(name)) {
    const base = run(name);
    assert.strictEqual(base.status, 0, base.stdout + base.stderr);
    assert.ok(base.stdout.includes("ok 1 - " + tap(name)), "the exact baseline test must run: " + name);
    green.add(name);
  }
  const bad = run(name, [[from, to]]);
  assert.notStrictEqual(bad.status, 0, "surviving fault: " + from + " → " + to);
  assert.ok(bad.stdout.includes("not ok 1 - " + tap(name)), bad.stdout + bad.stderr);
  assert.ok(bad.stdout.includes("ERR_ASSERTION"), "a crash is not a behavioral assertion: " + bad.stdout + bad.stderr);
  console.log("Caught: " + from + " → " + to);
}
console.log(`Caught ${faults.length} faults across ${green.size} green tests. No source files mutated.`);
