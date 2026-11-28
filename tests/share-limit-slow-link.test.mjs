// TUN-8: two gaps the meter slice's test pass left (REVIEW-LOG.md, 2026-08-28 — meter slice 1: design review):
// a METERED song at the share-link limit, where slot 8's bytes count against SHARE_MAX (EDITOR-DESIGN §17,
// SAVE-SHARE.md § the v3 format), and a #song= cloud answer slow enough that the player has walked into a level
// before it arrives (`songLoadToken`, js/boot.js). Both drive the real paths: the 🔗 Share button, a game booted
// on the link it copied, and a game booted on #song= whose cloud answer the test holds open.
// The cloud is stubbed per test through loadGame's `setup`, as tests/cloud-resting.test.mjs does: the harness
// itself has no fetch, on purpose (AGENTS.md's file:// rule). Proof audit: node tests/share-limit-slow-link-mutations.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./harness.mjs";

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const ticks = () => new Promise(r => setTimeout(r, 20));
const b64url = str => Buffer.from(str, "utf8").toString("base64url");
// What the song's link holds, spelled out here rather than taken from packSong, so the fixture below is found
// by the format SAVE-SHARE.md documents: eight positional slots, then [meter, origin] as slot 8 when metered.
const wire = s => {
  const mel = s.tracks.find(t => t.kind === "melody"), dr = s.tracks.find(t => t.kind === "drums");
  const a = [3, s.palette, s.time.cols, s.time.tempo, s.time.groove, mel.voice,
    mel.notes.map(n => (n.len === 1 ? [n.p, n.c] : [n.p, n.c, n.len])), dr.hits.map(h => [h.lane, h.c])];
  if (s.time.meter) a.push([s.time.meter, s.time.origin]);
  return b64url(JSON.stringify(a));
};
const signedIn = () => ({ getCurrentUser: () => ({ getUsername: () => "ann",
  getSession: cb => cb(null, { isValid: () => true, getIdToken: () => ({ payload: { "cognito:username": "ann" }, getJwtToken: () => "t" }) }) }) });
const bare = s => JSON.stringify({ palette: s.palette, time: s.time, tracks: s.tracks });   // a song without its timestamps

// ---------- a metered song at SHARE_MAX ----------

/** A 3/4 song with a two-column pickup: `n` notes on every other column, the first `holds` held two columns.
 *  Each note is 8 bytes of the link's JSON and each hold 2 more; `late` moves a drum hit from column 6 to 18, one
 *  byte, so the search can land on either parity. */
function metered(g, n, holds, late, tempo) {
  const P = g.PALETTES.pentatonic.MIDI, notes = [];
  for (let k = 0; k < n; k++) notes.push({ p: P[k % P.length], c: 2 * Math.floor(k / P.length), len: k < holds ? 2 : 1 });
  // currentSong's order — top row first, then column — so the Studio hands the song back unchanged
  notes.sort((a, b) => P.indexOf(a.p) - P.indexOf(b.p) || a.c - b.c);
  return { v: 3, meta: { title: null, created: 1, updated: 1, author: null }, palette: "pentatonic",
    time: { cols: 72, tempo, groove: g.GROOVES.findIndex(x => (x.meter || []).includes("3/4")), meter: "3/4", origin: 2 },
    tracks: [{ kind: "melody", voice: "", notes }, { kind: "drums", hits: [{ lane: 0, c: 0 }, { lane: 2, c: late ? 18 : 6 }] }] };
}
/** The song whose link is exactly SHARE_MAX characters at tempo 99. At tempo 100 — one byte more — it is 1,802:
 *  base64url turns 3 bytes into 4 characters and never ends on a lone fourth, so no link is 1,801 long. */
function atTheLimit(g) {
  for (let n = 100; n < 250; n++) for (let holds = 0; holds < 5; holds++) for (const late of [false, true])
    if (wire(metered(g, n, holds, late, 99)).length === g.SHARE_MAX) return { n, holds, late };
  throw new Error("fixture: no song lands exactly on SHARE_MAX");
}

// Faults caught (tests/share-limit-slow-link-mutations.mjs): packSong dropping slot 8 — the link at the limit is
// shorter than the documented format and reopens unmetered, and the song past it gets a link; `<` for `<=` at
// SHARE_MAX — the song exactly at the limit is sent to sign in; unpackSong ignoring slot 8 — the friend's Studio
// opens bar-less.
test("TUN-8: a metered song exactly at SHARE_MAX shares as a link that reopens with its meter and pickup; one byte more takes the too-big path", async () => {
  const toasts = [], copied = [], posts = [];
  const shareBtn = {};   // the real 🔗 Share button keeps the handler the game gives it (a stub would drop it)
  const g = loadGame({ fresh: true, elements: { share: shareBtn }, setup: w => {
    w.fetch = async (url, opts = {}) => {   // the cloud songs API's POST, and nothing else
      if (!/\/songs$/.test(String(url)) || opts.method !== "POST") throw new Error("unexpected fetch: " + url);
      posts.push(JSON.parse(opts.body)); return reply(200, { id: "cloud-1" }); };
  } });
  g.toast = t => toasts.push(String(t));
  g.copyLink = url => copied.push(url);
  const { n, holds, late } = atTheLimit(g);
  /** Opens the song in the Studio, as the player built it, and presses 🔗 Share. */
  const share = async song => {
    assert.equal(g.openStudioWith(song), false, "fixture: the Studio takes the whole song");
    assert.equal(bare(g.currentSong()), bare(song), "fixture: the Studio holds the song as built");
    toasts.length = 0; copied.length = 0; posts.length = 0;
    await shareBtn.onclick();
  };

  // Exactly at the limit: a link, with the meter's slot in it.
  const fits = metered(g, n, holds, late, 99);
  assert.equal(g.encodeSong(fits), wire(fits), "the link holds the documented nine slots, slot 8 last");
  assert.equal(g.encodeSong(fits).length, g.SHARE_MAX, "fixture: exactly at the limit");
  await share(fits);
  assert.equal(copied.length, 1, "the player gets a link");
  assert.equal(copied[0], g.inlineLink(wire(fits)), "an inline #s= link holding the whole metered song");
  assert.deepEqual(posts, [], "nothing goes to the cloud");
  assert.doesNotMatch(toasts.join(" | "), /too big/);

  // The friend opens that link in a fresh game: the Studio has the meter, the pickup and every note.
  const friend = loadGame({ fresh: true, setup: w => {
    w.location = { ...w.location, hash: copied[0].slice(copied[0].indexOf("#")), search: "", pathname: "/index.html" };
    w.history = { state: null, replaceState() {} };
  } });
  assert.equal(friend.isStudioScope(), true, "the link opens the Studio");
  const got = friend.currentSong();
  assert.equal(got.time.meter, "3/4", "the meter came along");
  assert.equal(got.time.origin, 2, "and the pickup");
  assert.deepEqual(friend.meterAt().originTick, 2 * friend.TICKS_PER_COL, "bar 1 starts after the pickup in the Studio itself");
  assert.equal(bare(got), bare(fits), "the whole song, nothing changed");

  // One byte more — the same song at tempo 100 — is past the limit, and only because it is metered.
  const over = metered(g, n, holds, late, 100);
  assert.equal(g.encodeSong(over), wire(over));
  assert.equal(g.encodeSong(over).length, g.SHARE_MAX + 2, "fixture: the first length past the limit");
  const twin = structuredClone(over); delete twin.time.meter; delete twin.time.origin;
  assert.ok(wire(twin).length < g.SHARE_MAX, "fixture: without slot 8 the same notes would fit a link");
  await share(over);   // signed out
  assert.deepEqual(copied, [], "no link");
  assert.deepEqual(toasts, ["🌱 This song's too big for a link — sign in (🏡 Home) to share it from the cloud."]);
  assert.deepEqual(posts, [], "nothing is sent while signed out");

  g.userPool = signedIn();
  await share(metered(g, n, holds, late, 100));
  assert.equal(posts.length, 1, "signed in, the song goes to the cloud");
  assert.equal(posts[0].song.time.meter, "3/4", "with its meter");
  assert.equal(posts[0].song.time.origin, 2, "and its pickup");
  assert.deepEqual(copied, [g.cloudLink("cloud-1")], "and the player gets its #song= link");
});

// ---------- a slow #song= answer ----------

/** Boots the game on a #song= link whose cloud answer waits until the test sends it. */
async function slowLink() {
  const undoBtn = {}, toasts = [], statuses = [], clears = [];
  let send = null; const asked = [];
  const g = loadGame({ fresh: true, elements: { undoBtn }, setup: w => {
    w.location = { ...w.location, hash: "#song=slow1", search: "", pathname: "/index.html" };
    w.history = { state: null, replaceState() {} };
    w.fetch = url => {   // GET /songs/<id> only, answered when the test says
      if (!/\/songs\/[^/]+$/.test(String(url))) throw new Error("unexpected fetch: " + url);
      asked.push(String(url)); return new Promise(r => { send = r; }); };
  } });
  g.toast = t => toasts.push(String(t));
  g.setStatus = m => statuses.push(String(m));
  const clear = g.journalClear; g.journalClear = () => { clears.push(1); clear(); };
  await ticks();
  assert.equal(g.isStudioScope(), true, "fixture: the link opened the Studio at once");
  assert.equal(asked.length, 1, "fixture: the song is being fetched");
  // A friend's 6/8 song, so a landing would bring bars and notes neither the level nor the Studio has.
  const song = { v: 3, meta: { title: "Jig", created: 1, updated: 1, author: null }, palette: "pentatonic",
    time: { cols: 24, tempo: 120, groove: 0, meter: "6/8", origin: 0 },
    tracks: [{ kind: "melody", voice: "", notes: [{ p: 81, c: 0, len: 1 }, { p: 79, c: 3, len: 1 }, { p: 76, c: 6, len: 2 }] },
      { kind: "drums", hits: [{ lane: 0, c: 0 }] }] };
  return { g, undoBtn, toasts, statuses, clears,
    answer: async () => { send(reply(200, { id: "slow1", song })); await ticks(); },
    edit: () => { g.modelSetCell(g.ROWS - 1, 1, !g.grid[g.ROWS - 1][1]);
      assert.equal(undoBtn.disabled, false, "fixture: an edit the player can undo"); } };
}
function untouched(b, before, what) {
  assert.equal(bare(b.g.currentSong()), before, what + ": what is on screen is unchanged");
  assert.equal(b.g.currentSong().time.meter, undefined, what + ": no bars arrive");
  assert.deepEqual(b.clears, [], what + ": its undo history is never cleared");
  assert.equal(b.undoBtn.disabled, false, what + ": ↶ Undo still has the player's edit");
  assert.ok(!b.statuses.concat(b.toasts).some(m => /from a friend/.test(m)), what + ": nothing says a song arrived");
}

// Faults caught (tests/share-limit-slow-link-mutations.mjs): the token check removed — the Studio the player walked
// back to is overwritten; both checks removed — the song lands in the level; renderLevel no longer bumping the
// token — the Studio the player walked back to is overwritten. The last order is the control: without it, a
// fixture whose answer never landed anywhere would pass the first two.
test("TUN-8: a slow #song= answer never lands in a level the player walked into, nor in a Studio they walked back to", async () => {
  // The player walks into the first package while the song is in flight, and edits the level.
  const a = await slowLink();
  a.g.openPkg("intro", 0); a.edit();
  assert.equal(a.g.isPackageScope(), true, "fixture: in the level");
  const inLevel = bare(a.g.currentSong()); a.clears.length = 0;   // entering the level started its own history
  await a.answer();
  assert.equal(a.g.isPackageScope(), true, "the player stays in the level");
  assert.equal(a.g.activeScope.packageId, "intro");
  untouched(a, inLevel, "a level");

  // The player walks into a level and back into the Studio, and starts a song of their own there. The Studio
  // is the scope again; only the token tells this Studio from the one the link opened.
  const b = await slowLink();
  b.g.openPkg("intro", 0); b.g.openStudio(); b.edit();
  assert.equal(b.g.isStudioScope(), true, "fixture: back in the Studio");
  const ownSong = bare(b.g.currentSong()); b.clears.length = 0;
  await b.answer();
  assert.equal(b.g.isStudioScope(), true);
  untouched(b, ownSong, "the Studio walked back to");

  // Control: the player waits in the Studio the link opened, and the song lands there, bars and all.
  const c = await slowLink();
  await c.answer();
  assert.equal(c.g.isStudioScope(), true);
  const got = c.g.currentSong();
  assert.equal(got.time.meter, "6/8", "the friend's song arrives with its meter");
  assert.deepEqual(Array.from(got.tracks[0].notes, x => x.p + "@" + x.c).sort(), ["76@6", "79@3", "81@0"]);
  assert.equal(c.clears.length, 1, "and undo starts from it");
  assert.match(c.statuses.at(-1), /A song from a friend/);
});
