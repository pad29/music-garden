// TUN-8: two gaps the meter slice's test pass left (REVIEW-LOG.md, 2026-08-28 — meter slice 1: design review):
// a METERED song at the share-link limit, where slot 8's bytes count against SHARE_MAX (EDITOR-DESIGN §17,
// SAVE-SHARE.md § the v3 format), and a #song= cloud answer slow enough that the player has walked into a level
// before it arrives (`songLoadToken`, js/boot.js). Both drive the real paths: the 🔗 Share button and the
// clipboard it writes to, a game booted on the link it copied, and a game booted on #song= whose cloud answer the
// test holds open. The cloud is stubbed per test through loadGame's `setup`, as tests/cloud-resting.test.mjs
// does, and answers the cloud API's one expected request only: the harness itself has no fetch, on purpose
// (AGENTS.md's file:// rule). Proof audit: node tests/share-limit-slow-link-mutations.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadGame } from "./harness.mjs";

const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const ticks = () => new Promise(r => setTimeout(r, 20));
const b64url = str => Buffer.from(str, "utf8").toString("base64url");
const ref = loadGame();   // the cached game: constants only (AUTH, INSTR_INFO, PALETTES, GROOVES) — never booted with a link
const API = ref.AUTH.apiUrl;
const GAME = "https://tune-garden.test/index.html";   // where the player's game is served: the links point back here
// What the song's link holds, spelled out here rather than taken from packSong, so each fixture is pinned to the
// format SAVE-SHARE.md documents: eight positional slots, then [meter, origin] as slot 8 when metered.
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
// #instr as a select that keeps its value, one option per voice: the harness's own stub reads back "" after every
// write, which would leave slot 5 empty and the links eight bytes shorter than any the Studio really makes.
const instrSelect = () => ({ value: "", options: Object.keys(ref.INSTR_INFO).map(value => ({ value, hidden: false })) });
/** The window at GAME: its address, and a clipboard that records what the game copies. */
function atGame(w, hash, copied) {
  w.location = { ...w.location, href: GAME + hash, hash, search: "", pathname: "/index.html", protocol: "https:" };
  w.history = { state: null, replaceState() {} };
  w.navigator = { ...w.navigator, clipboard: { writeText: async text => { copied.push(String(text)); } } };
}

// ---------- a metered song at SHARE_MAX ----------

/** A 3/4 guitar song with a two-column pickup: 167 notes on every other column, the first two held two columns.
 *  Measured: 1,799 encoded characters; `late` moves a drum hit from column 6 to 18 (one JSON byte) for 1,800, and
 *  tempo 100 (one byte more than 99) then makes 1,802. The voice counts too: these are guitar songs. */
function metered(late, tempo) {
  const P = ref.PALETTES.pentatonic.MIDI, notes = [];
  for (let k = 0; k < 167; k++) notes.push({ p: P[k % P.length], c: 2 * Math.floor(k / P.length), len: k < 2 ? 2 : 1 });
  // currentSong's order — top row first, then column — so the Studio hands the song back unchanged
  notes.sort((a, b) => P.indexOf(a.p) - P.indexOf(b.p) || a.c - b.c);
  return { v: 3, meta: { title: null, created: 1, updated: 1, author: null }, palette: "pentatonic",
    time: { cols: 72, tempo, groove: ref.GROOVES.findIndex(x => (x.meter || []).includes("3/4")), meter: "3/4", origin: 2 },
    tracks: [{ kind: "melody", voice: "guitar", notes }, { kind: "drums", hits: [{ lane: 0, c: 0 }, { lane: 2, c: late ? 18 : 6 }] }] };
}

// Faults caught (tests/share-limit-slow-link-mutations.mjs): packSong dropping slot 8 or its origin — the friend's
// Studio opens bar-less or without its pickup, and the song past the limit gets a link; `<` or `===` for `<=` at
// SHARE_MAX, or a different SHARE_MAX — one of the three songs takes the wrong path; unpackSong ignoring slot 8 —
// the friend's Studio opens bar-less; a wrong #song= fragment — the cloud link the player copies goes nowhere; a
// signed-in player's fitting song sent to the cloud; an upload without the player's token or without its music;
// the game's own encoding one character longer than the documented format (GPT's PR review, round 2).
test("TUN-8: a metered song at 1,799 and 1,800 encoded characters shares as a link that reopens with its meter and pickup; at 1,802 it takes the too-big path", async () => {
  const toasts = [], copied = [], requests = [];
  const shareBtn = {};   // the real 🔗 Share button keeps the handler the game gives it (a stub would drop it)
  const g = loadGame({ fresh: true, elements: { share: shareBtn, instr: instrSelect() }, setup: w => {
    atGame(w, "", copied);
    w.fetch = async (url, opts = {}) => {   // the cloud API's POST /songs, recorded; anything else is a bug
      requests.push({ url: String(url), method: opts.method || "GET", auth: (opts.headers || {}).Authorization,
        body: opts.body ? JSON.parse(opts.body) : null });
      if (String(url) !== API + "/songs" || opts.method !== "POST") throw new Error("unexpected fetch: " + url);
      return reply(200, { id: "cloud-1" }); };
  } });
  g.toast = t => toasts.push(String(t));
  assert.match(API, /^https:\/\//, "the cloud is an https API, never a local fetch");
  /** Opens the song in the Studio, as the player built it, and presses 🔗 Share. */
  const share = async song => {
    assert.equal(g.openStudioWith(song), false, "fixture: the Studio takes the whole song");
    assert.equal(bare(g.currentSong()), bare(song), "fixture: the Studio holds the song as built, in its guitar voice");
    toasts.length = 0; copied.length = 0; requests.length = 0;
    await shareBtn.onclick(); await ticks();
  };

  // At 1,799 and at exactly 1,800 encoded characters: a #s= link, and the friend who opens it gets the song.
  for (const [song, length] of [[metered(false, 99), 1799], [metered(true, 99), 1800]]) {
    await share(song);
    assert.equal(copied.length, 1, `${length}: the player gets a link`);
    assert.ok(copied[0].startsWith(GAME + "#s="), `${length}: an inline #s= link back to the game`);
    assert.deepEqual(requests, [], `${length}: nothing goes to the cloud`);
    assert.deepEqual(toasts, ["🔗 Link copied — paste it to a friend!"], `${length}: and is told it was copied`);
    // The friend opens that link in a fresh game: the Studio has the meter, the pickup, the voice and every note.
    const friend = loadGame({ fresh: true, elements: { instr: instrSelect() },
      setup: w => atGame(w, copied[0].slice(GAME.length), []) });
    assert.equal(friend.isStudioScope(), true, `${length}: the link opens the Studio`);
    const got = friend.currentSong();
    assert.equal(got.time.meter, "3/4", `${length}: the meter came along`);
    assert.equal(got.time.origin, 2, `${length}: and the pickup`);
    assert.equal(friend.meterAt().originTick, 2 * friend.TICKS_PER_COL, `${length}: bar 1 starts after the pickup in the Studio itself`);
    assert.equal(got.tracks[0].voice, "guitar", `${length}: in the song's own voice`);
    assert.equal(bare(got), bare(song), `${length}: the whole song, nothing changed`);
    // Last, the exact payload: the documented nine slots, slot 8 last, at this length.
    assert.equal(copied[0], GAME + "#s=" + wire(song), `${length}: the link holds the documented format`);
    assert.equal(wire(song).length, length, `fixture: ${length} encoded characters`);
  }

  // At 1,802 — the first encoded length past the limit: base64url never ends a payload on a lone character, so
  // none is 1,801 — and only because it is metered: its unmetered twin would fit.
  const over = () => metered(true, 100);
  assert.equal(wire(over()).length, 1802, "fixture: the first encoded length past the limit");
  const twin = over(); delete twin.time.meter; delete twin.time.origin;
  assert.ok(wire(twin).length < 1800, "fixture: without slot 8 the same notes would fit a link");
  await share(over());   // signed out
  assert.deepEqual(copied, [], "no link");
  assert.deepEqual(toasts, ["🌱 This song's too big for a link — sign in (🏡 Home) to share it from the cloud."]);
  assert.deepEqual(requests, [], "nothing is sent while signed out");

  g.userPool = signedIn();
  // Signed in, a song that fits is still an inline link: the account changes nothing below the limit.
  await share(metered(true, 99));
  assert.deepEqual([copied, requests], [[GAME + "#s=" + wire(metered(true, 99))], []], "signed in, 1,800: the same #s= link, no upload");

  await share(over());
  assert.deepEqual(requests.map(r => [r.url, r.method]), [[API + "/songs", "POST"]], "signed in, the song goes to the cloud");
  assert.equal(requests[0].auth, "Bearer t", "as the signed-in player");
  assert.equal(requests[0].body.song.time.meter, "3/4", "with its meter");
  assert.equal(requests[0].body.song.time.origin, 2, "and its pickup");
  assert.equal(bare(requests[0].body.song), bare(over()), "and the whole song, every note");
  assert.equal(requests[0].body.song.v, 3, "as a v3 song the API accepts");
  assert.deepEqual(copied, [GAME + "#song=cloud-1"], "and the player gets its #song= link, back to the game");
  assert.deepEqual(toasts, ["☁️ Saving to the cloud…", "🔗 Link copied — paste it to a friend!"]);
  // Last, as for the links above: the game's own encoding of the song past the limit is the documented one.
  assert.equal(g.encodeSong(over()), wire(over()), "the game measures the same 1,802 characters");
  assert.equal(g.SHARE_MAX, 1800, "the limit this test is about (last, so a moved limit fails on what the player gets)");
});

// ---------- a slow #song= answer ----------

/** Boots the game on a #song= link whose cloud answer waits until the test sends it. */
async function slowLink() {
  const undoBtn = {}, toasts = [], statuses = [], clears = [], asked = [];
  let send = null;
  const g = loadGame({ fresh: true, elements: { undoBtn, instr: instrSelect() }, setup: w => {
    atGame(w, "#song=slow1", []);
    w.fetch = (url, opts = {}) => {   // the cloud API's GET /songs/slow1, recorded, answered when the test says
      asked.push([String(url), opts.method || "GET"]);
      if (String(url) !== API + "/songs/slow1" || (opts.method || "GET") !== "GET") throw new Error("unexpected fetch: " + url);
      return new Promise(r => { send = r; }); };
  } });
  g.toast = t => toasts.push(String(t));
  g.setStatus = m => statuses.push(String(m));
  const clear = g.journalClear; g.journalClear = () => { clears.push(1); clear(); };
  await ticks();
  assert.equal(g.isStudioScope(), true, "fixture: the link opened the Studio at once");
  assert.deepEqual(asked, [[API + "/songs/slow1", "GET"]], "fixture: the song is being fetched, once, from the cloud API");
  // A friend's 6/8 kalimba song on the diatonic palette, so any part of it landing — bars, notes, the voice,
  // or the palette, which clears the field as it switches — changes what is on screen (GPT's round 3).
  const song = { v: 3, meta: { title: "Jig", created: 1, updated: 1, author: null }, palette: "diatonic",
    time: { cols: 24, tempo: 120, groove: ref.GROOVES.findIndex(x => (x.meter || []).includes("6/8")), meter: "6/8", origin: 0 },
    tracks: [{ kind: "melody", voice: "kalimba", notes: [{ p: 81, c: 0, len: 1 }, { p: 79, c: 3, len: 1 }, { p: 76, c: 6, len: 2 }] },
      { kind: "drums", hits: [{ lane: 0, c: 0 }] }] };
  return { g, undoBtn, toasts, statuses, clears, asked,
    answer: async (status = 200) => { send(status === 200 ? reply(200, { id: "slow1", song }) : reply(status, { message: "Service Unavailable" }));
      await ticks(); },
    edit: () => { g.modelSetCell(g.ROWS - 1, 1, !g.grid[g.ROWS - 1][1]);
      assert.equal(undoBtn.disabled, false, "fixture: an edit the player can undo"); } };
}
/** What is on screen, and what the player has been told, just before the answer arrives. */
function before(b) { b.clears.length = 0;   // entering a level starts its own history; only the answer's clear counts
  return { song: bare(b.g.currentSong()), statuses: b.statuses.length, toasts: b.toasts.length, undo: b.undoBtn.disabled }; }
function untouched(b, was, what) {
  assert.equal(bare(b.g.currentSong()), was.song, what + ": what is on screen is unchanged");
  assert.equal(b.g.currentSong().time.meter, undefined, what + ": no bars arrive");
  assert.deepEqual(b.clears, [], what + ": its undo history is never cleared");
  assert.equal(b.undoBtn.disabled, was.undo, what + (was.undo ? ": ↶ Undo stays empty" : ": ↶ Undo still has the player's edit"));
  assert.deepEqual(b.statuses.slice(was.statuses), [], what + ": the status line says nothing new");
  assert.deepEqual(b.toasts.slice(was.toasts), [], what + ": and no message interrupts the player");
  assert.equal(b.asked.length, 1, what + ": the one request, never repeated");
}

// Faults caught (tests/share-limit-slow-link-mutations.mjs): the token check removed — the Studio the player walked
// back to is overwritten; both checks removed — the song lands in the level; renderLevel no longer bumping the
// token — the Studio the player walked back to is overwritten; the token read before the link's own Studio entry
// — the control's song never lands; a guard that only spares an edited level, a guard skipped for a failed
// answer, a second request after the song lands (GPT's PR review, round 2); a guard that spares only an edited
// Studio, and the song's palette or voice applied before the guard (round 3). The last order is the control:
// without it, a fixture whose answer never landed anywhere would pass the others.
test("TUN-8: a slow #song= answer never lands in a level the player walked into, nor in a Studio they walked back to", async () => {
  // The player walks into the first package while the song is in flight, and edits the level. (Its palette and
  // voice are in the snapshot `untouched` compares: the late song's diatonic kalimba would change both.)
  const a = await slowLink();
  a.g.openPkg("intro", 0); a.edit();
  assert.equal(a.g.isPackageScope(), true, "fixture: in the level");
  const inLevel = before(a);
  await a.answer();
  assert.equal(a.g.isPackageScope(), true, "the player stays in the level");
  assert.equal(a.g.activeScope.packageId, "intro");
  untouched(a, inLevel, "a level");

  // The ticket's own order, with nothing else: the player walks into the level and only looks, then the answer.
  const clean = await slowLink();
  clean.g.openPkg("intro", 0);
  const looking = before(clean);
  assert.equal(looking.undo, true, "fixture: a fresh level, nothing to undo");
  await clean.answer();
  assert.equal(clean.g.isPackageScope(), true);
  untouched(clean, looking, "a level the player only looked at");

  // The cloud fails late instead: the player in the level is not told about a song they walked away from.
  const failed = await slowLink();
  failed.g.openPkg("intro", 0); failed.edit();
  const waiting = before(failed);
  await failed.answer(503);
  untouched(failed, waiting, "a late failure in a level");

  // The player walks into a level and back into the Studio, and starts a song of their own there. The Studio
  // is the scope again; only the token tells this Studio from the one the link opened.
  const b = await slowLink();
  b.g.openPkg("intro", 0); b.g.openStudio(); b.edit();
  assert.equal(b.g.isStudioScope(), true, "fixture: back in the Studio");
  const ownSong = before(b);
  await b.answer();
  assert.equal(b.g.isStudioScope(), true);
  untouched(b, ownSong, "the Studio walked back to");

  // The same walk, and back in the Studio the player only looks: a fresh Studio, nothing to undo.
  const back = await slowLink();
  back.g.openPkg("intro", 0); back.g.openStudio();
  assert.equal(back.g.isStudioScope(), true, "fixture: back in the Studio");
  const fresh = before(back);
  assert.equal(fresh.undo, true, "fixture: nothing to undo");
  await back.answer();
  untouched(back, fresh, "a fresh Studio walked back to");

  // Control: the player waits in the Studio the link opened, and the song lands there, bars and all.
  const c = await slowLink();
  await c.answer();
  assert.equal(c.g.isStudioScope(), true);
  const got = c.g.currentSong();
  assert.equal(got.time.meter, "6/8", "the friend's song arrives with its meter");
  assert.deepEqual(Array.from(got.tracks[0].notes, x => x.p + "@" + x.c).sort(), ["76@6", "79@3", "81@0"]);
  assert.equal(c.clears.length, 1, "and undo starts from it");
  assert.match(c.statuses.at(-1), /A song from a friend/);
  assert.equal(c.asked.length, 1, "from the one request, never repeated");
});
