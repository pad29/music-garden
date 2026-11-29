#!/usr/bin/env bash
# One GPT job at a time across every session on this machine (CLAUDE.md § Cost).
#
#   gpt-lock.sh acquire   take the lock now      exit 0 = yours; 75 = busy (holder printed); 1 = error
#   gpt-lock.sh wait      acquire, re-trying each minute for up to 90 minutes (run it in the background)
#   gpt-lock.sh release   give it back           exit 0 = released; 1 = not yours, or an error
#   gpt-lock.sh status    who holds it, and how to clear it by hand
#
# The lock is one file, $GPT_LOCK_DIR (default ~/.music-garden-gpt-lock — the variable keeps the name it
# had when the lock was a directory), holding one line, the claim: "<session> <UTC time>". Every step
# that decides anything is one call in the small Node program below, judged by its error code; no
# coreutils command decides (TUN-123: Ubuntu 26.04's uutils mkdir once let two sessions both "make"
# the old lock directory).
#   - Each acquire attempt and each release first creates the session's guard, <lock>.cmd.<session>,
#     with O_EXCL, and only the command that created it removes it: a second command of the same
#     session at the same moment changes nothing.
#   - acquire writes the claim into its guard, then hard-links the guard to the lock's path — one step
#     that makes the path with the whole claim in it, or fails (EEXIST) if anything is there. So of any
#     number of sessions acquiring at once exactly one gets it, and acquire never removes anything at
#     the lock's path.
#   - release checks the claim is its own, then unlinks the lock — one step: the claim is gone, or
#     nothing changed. Release never writes a claim.
#   - A lock the old script made (a directory, its claim in <dir>/owner) is read the same way, and its
#     holder releases it by renaming it into a fresh private directory, then deleting that.
# A session runs its own lock commands one at a time: acquire, its GPT job, release — and it never
# acquires while an earlier release of its own may still be running (the lock cannot tell a stale
# release from a current one). While held, the session's AO name carries a [GPT] prefix, so the owner
# sees who is using GPT.
#
# A lock is never broken automatically (owner, 2026-11-11, PR #88 decision 9): every automatic break GPT
# reviewed could, in some interleaving, remove a live holder's lock. A lock whose holder has died stays
# until someone clears it by hand — `status`, and a busy `acquire` or `wait`, print the command. Clear
# it only once the holder is gone from `ao session ls` and `ao review ls <holder>` shows none of its
# review runs still going: a run can outlive the session that asked for it. The command releases the
# lock as its holder (`AO_SESSION_ID=<holder> … release`), so if the lock has changed hands since it was
# printed, it refuses. It is the only command the script ever prints: a lock no session can release as
# its holder — one whose claim names no one, or names an ID this script refuses — gets its path and what
# to check before deleting it by hand, once no lock command or GPT job is running; never a command.
set -u
umask 022
lock="${GPT_LOCK_DIR:-$HOME/.music-garden-gpt-lock}"
given="$lock"
self="$0"
path_error() { echo "error: $1" >&2; exit 1; }
# The path as given, before any conversion (cygpath folds a .. away), with \ read as / too.
g="${given//\\//}"
case "/$g/" in */./*|*/../*) path_error "GPT_LOCK_DIR \"$given\" has a . or .. part: not a lock path" ;; esac
# Every conversion is checked: a path that silently became empty would become the current directory.
if command -v cygpath >/dev/null 2>&1; then                         # Git Bash: C:\x → /c/x
  lock=$(cygpath -u -- "$lock") && [ -n "$lock" ] || path_error "could not convert the lock path \"$given\""
  self=$(cygpath -u -- "$self") && [ -n "$self" ] || path_error "could not convert this script's path \"$0\""
fi
# Absolute, so a hand-clear line printed here names this lock and this script wherever it is pasted.
case "$lock" in /*) ;; *) lock="$PWD/$lock" ;; esac
while [ "${lock%/}" != "$lock" ] && [ "${lock%/}" != "" ]; do lock=${lock%/}; done   # lock/ is lock
native="$lock"
if command -v cygpath >/dev/null 2>&1; then                         # and back, for Node
  native=$(cygpath -w -- "$lock") && [ -n "$native" ] || path_error "could not convert the lock path \"$lock\""
fi
# A root is never a lock path, so nothing here ever reads one as a lock or prints a command removing it:
# `/` itself (Git Bash's is its install directory), any path with a . or .. part, and whatever the
# host's own path rules call a root — C:\, \\server\share, / — checked by Node before any lock I/O.
case "$lock/" in //|*/./*|*/../*) path_error "GPT_LOCK_DIR \"$given\" is a root, or has a . or .. part: not a lock path" ;; esac
node -e 'const p = require("path"), r = p.resolve(process.argv[1]); process.exit(p.dirname(r) === r ? 3 : 0)' "$native"
case $? in
  0) ;;
  3) path_error "GPT_LOCK_DIR \"$given\" is a root, or has a . or .. part: not a lock path" ;;
  *) path_error "could not run node to check the lock path" ;;
esac
case "$self" in */*) ;; *) self="./$self" ;; esac
self="$(CDPATH='' cd -- "${self%/*}" 2>/dev/null && pwd)/${self##*/}"
me="${AO_SESSION_ID:-}"
# AO's session IDs are lower case: so no two sessions' guards are one file on a case-blind filesystem
# (Windows), and no ID is read as an option.
case "$me" in
  "") echo "error: AO_SESSION_ID is not set" >&2; exit 1 ;;
  [!a-z0-9]*|*[!a-z0-9._-]*) echo "error: AO_SESSION_ID \"$me\" is not a session ID" >&2; exit 1 ;;
esac
guard="$lock.cmd.$me"
# A path as a shell word the owner can paste: single-quoted, so no $ or backtick in it expands.
shq() { local q="'\\''"; printf "'%s'" "${1//\'/$q}"; }

# The Node program: `read`, `acquire` or `release`, printing one result line —
#   read     claim <line> <holder> | incomplete | free | changed | error <step> <code>
#   acquire  acquired | mine | guarded | error <step> <code> | what read prints, for a lock already there
#   release  released | leftover <path> | guarded | error <step> <code> | notmine + what read prints
# (fields tab-separated), then "guardleft <code>" if the command could not remove its own guard.
# A claim counts only whole: the first line "<session> <UTC time>", ending in its newline.
lockop_js='
const fs = require("fs"), path = require("path");
const [op, lock, me] = process.argv.slice(1);
const guard = lock + ".cmd." + me;
const claimRe = /^([A-Za-z0-9._-]+) \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
let guardLeft = "";
// One look at the lock; null when it changed type between its two reads (a legacy directory).
function readOnce() {
  let s, dir = false;
  try { s = fs.readFileSync(lock, "utf8"); }
  catch (e) {
    if (e.code === "ENOENT") return { kind: "free" };
    if (e.code !== "EISDIR") return { kind: "error", step: "read", code: e.code };
    dir = true;
    try { s = fs.readFileSync(path.join(lock, "owner"), "utf8"); }
    catch (e2) {
      if (e2.code === "ENOTDIR") return null;
      if (e2.code !== "ENOENT") return { kind: "error", step: "read", code: e2.code };
      let st;
      try { st = fs.statSync(lock); }
      catch (e3) { return e3.code === "ENOENT" ? { kind: "free" } : { kind: "error", step: "read", code: e3.code }; }
      return st.isDirectory() ? { kind: "incomplete" } : null;
    }
  }
  const nl = s.indexOf("\n"), m = nl >= 0 && claimRe.exec(s.slice(0, nl));
  return m ? { kind: "claim", line: s.slice(0, nl), holder: m[1], dir } : { kind: "incomplete" };
}
function read() {
  for (let i = 0; i < 3; i++) { const r = readOnce(); if (r) return r; }
  return { kind: "changed" };
}
// Runs fn with the guard made (O_EXCL) and open; removes it after, whatever fn did: this command
// made it, so it is the one to remove it.
function guarded(fn) {
  const g = { fd: null };
  try { g.fd = fs.openSync(guard, "wx"); }
  catch (e) { return e.code === "EEXIST" ? { kind: "guarded" } : { kind: "error", step: "guard", code: e.code }; }
  try { return fn(g); }
  finally {
    if (g.fd !== null) try { fs.closeSync(g.fd); } catch (e) {}
    try { fs.unlinkSync(guard); } catch (e) { guardLeft = e.code; }
  }
}
function acquire(g) {
  const buf = Buffer.from(me + " " + new Date().toISOString().replace(/\.\d+Z$/, "Z") + "\n");
  try { for (let off = 0; off < buf.length;) off += fs.writeSync(g.fd, buf, off); }
  catch (e) { return { kind: "error", step: "write", code: e.code }; }
  try { fs.closeSync(g.fd); g.fd = null; } catch (e) { return { kind: "error", step: "write", code: e.code }; }
  try { fs.linkSync(guard, lock); return { kind: "acquired" }; }
  catch (e) { if (e.code !== "EEXIST") return { kind: "error", step: "create", code: e.code }; }
  const r = read();
  return r.kind === "claim" && r.holder === me ? { kind: "mine" } : r;
}
function release() {
  const r = read();
  if (r.kind === "error") return r;
  if (r.kind !== "claim" || r.holder !== me) return { kind: "notmine", of: r };
  if (!r.dir) {
    try { fs.unlinkSync(lock); } catch (e) { return { kind: "error", step: "release", code: e.code }; }
    return { kind: "released" };
  }
  let t;
  try { t = fs.mkdtempSync(lock + ".released-"); } catch (e) { return { kind: "error", step: "release", code: e.code }; }
  try { fs.renameSync(lock, path.join(t, "lock")); }
  catch (e) {
    const r = { kind: "error", step: "release", code: e.code };
    try { fs.rmdirSync(t); } catch (e2) { r.left = t; }
    return r;
  }
  try { fs.rmSync(t, { recursive: true, force: true }); } catch (e) { return { kind: "leftover", path: t }; }
  return { kind: "released" };
}
const fields = r => r.kind === "claim" ? ["claim", r.line, r.holder]
  : r.kind === "error" ? ["error", r.step + " " + r.code].concat(r.left ? [r.left] : [])
  : r.kind === "leftover" ? ["leftover", r.path]
  : r.kind === "notmine" ? ["notmine"].concat(fields(r.of)) : [r.kind];
const r = op === "read" ? read() : guarded(op === "acquire" ? acquire : release);
process.stdout.write(fields(r).join("\t") + "\n" + (guardLeft ? "guardleft\t" + guardLeft + "\n" : ""));
'
# lockop read|acquire|release: sets res and detail (the rest of the result line), and guardleft.
lockop() {
  # its result is on stdout alone; anything Node says on stderr passes through to the caller
  local r first rc=0
  r=$(node -e "$lockop_js" "$1" "$native" "$me") || rc=$?
  first=${r%%$'\n'*}
  res=${first%%$'\t'*}; detail=""; [ "$first" = "$res" ] || detail=${first#*$'\t'}
  guardleft=""; case "$r" in *$'\n'guardleft$'\t'*) guardleft=${r##*guardleft$'\t'} ;; esac
  case "$rc:$res" in
    0:claim|0:incomplete|0:free|0:changed|0:acquired|0:mine|0:guarded|0:released|0:leftover|0:notmine|0:error) ;;
    *) res=error detail="run node (exit $rc${first:+: $first})" ;;
  esac
}

# After the result: a guard this command could not remove stops this session's next lock commands.
warn_guardleft() {   # warn_guardleft <what this command did>
  [ -z "$guardleft" ] || echo "warning: $1, but could not delete this command's guard ($guardleft); this session's next lock commands stop until that file is deleted by hand: $(shq "$guard")" >&2
}

# How to clear a stuck lock by hand, for status and busy messages. The only command ever printed is a
# release as the named holder: it removes only a claim that is still that holder's own, never a successor's
# that took the lock after this message was printed. A lock no session can release by name — no complete
# claim, or a claim by an ID this script refuses — gets no command at all: its path, and what to check.
how_to_clear() {
  local h="$1"
  case "$h" in
    ""|[!a-z0-9]*|*[!a-z0-9._-]*)
      echo "  stuck? no session can release this lock by name${h:+ (it names $h, which no session can release as)}."
      echo "  Once no session is running a gpt-lock command or a GPT job, check by hand that this path is a GPT lock"
      echo "  — a one-line claim file, or an old-format directory holding only an owner file — and delete it:"
      echo "  path: $(shq "$lock")" ;;
    *) echo "  stuck? once $h is gone from \`ao session ls\` and \`ao review ls $h\` shows no run still going, clear it:"
       echo "  GPT_LOCK_DIR=$(shq "$lock") AO_SESSION_ID=$h bash $(shq "$self") release" ;;
  esac
}

# held <prefix> <res> <detail>: the busy or status lines for a lock read found, both from that one read.
held() {
  case "$2" in
    claim) local line=${3%%$'\t'*}; echo "$1 $line"; how_to_clear "${3##*$'\t'}" ;;
    *) echo "$1 a session still writing its claim"; how_to_clear "" ;;
  esac
}

lock_error() {   # lock_error "<step> <code>[<TAB><empty private directory left behind>]"
  local what=${1%%$'\t'*} left=""
  [ "$what" = "$1" ] || left=${1#*$'\t'}
  local step=${what%% *} code=${what#* }
  case "$step" in
    run) echo "error: could not $what" >&2 ;;
    guard) echo "error: could not make this command's guard $guard: $code" >&2 ;;
    release) echo "error: could not release $lock ($code); it is still held by $me" >&2 ;;
    *) echo "error: could not $step $lock: $code" >&2 ;;
  esac
  [ -z "$left" ] || echo "warning: could not delete $left, which holds nothing" >&2
}
guarded_error() {
  echo "error: another gpt-lock command of $me is running; if none is, delete its guard file by hand: $(shq "$guard")" >&2
}

# displayName <id>: the session's AO name, or nothing if ao can't say.
display_name() {
  ao session ls --project music-garden --all --json 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{
    try{const s=(JSON.parse(d).data||[]).find(x=>x.id===process.argv[1]);console.log(s&&s.displayName||"")}catch(e){}})' "$1"
}

try_acquire() {
  local name rc
  lockop acquire
  case "$res" in
    acquired)
      name=$(display_name "$me")
      name=${name#"[GPT] "}
      ao session rename "$me" "[GPT] ${name:-$me}" >/dev/null 2>&1
      echo "acquired"; rc=0 ;;
    mine) echo "acquired (already yours)"; rc=0 ;;
    claim|incomplete) held "busy: held by" "$res" "$detail"; rc=75 ;;
    free|changed) echo "busy: the lock changed hands as it was read; try again"; rc=75 ;;
    guarded) guarded_error; return 1 ;;
    *) lock_error "$detail"; rc=1 ;;
  esac
  warn_guardleft "$( [ $rc -eq 0 ] && echo "the lock is yours" || echo "the lock was not taken" )"
  # busy, but this session's own guard is stuck: not worth waiting for — its next try could not start
  [ -n "$guardleft" ] && [ $rc -eq 75 ] && rc=1
  return $rc
}

case "${1:-}" in
  acquire) try_acquire ;;
  wait)
    tries="${GPT_LOCK_TRIES:-90}"
    for _ in $(seq "$tries"); do
      out=$(try_acquire 2>&1); rc=$?
      [ $rc -ne 75 ] && { echo "$out"; exit $rc; }
      sleep "${GPT_LOCK_SLEEP:-60}"
    done
    echo "$out"; echo "gave up after $tries tries"; exit 75 ;;
  release)
    lockop release
    case "$res" in
      released|leftover)
        echo "released"
        [ "$res" = leftover ] && echo "warning: could not delete $detail, which no longer holds anything"
        warn_guardleft "released"
        name=$(display_name "$me")
        [ -n "$name" ] && ao session rename "$me" "${name#"[GPT] "}" >/dev/null 2>&1
        exit 0 ;;
      notmine)
        case "$detail" in
          claim*) echo "not yours: held by ${detail##*$'\t'}" ;;
          incomplete) echo "not yours: held by a session still writing its claim" ;;
          changed) echo "not yours: the lock changed hands as it was read; try again" ;;
          *) echo "not yours: held by nobody" ;;
        esac
        warn_guardleft "nothing released"; exit 1 ;;
      guarded) guarded_error; exit 1 ;;
      *) lock_error "$detail"; warn_guardleft "nothing released"; exit 1 ;;
    esac ;;
  status)
    lockop read
    case "$res" in
      claim|incomplete) held "held by" "$res" "$detail" ;;
      free) echo "free" ;;
      changed) echo "the lock changed hands as it was read; run status again" ;;
      *) lock_error "$detail"; exit 1 ;;
    esac ;;
  *) echo "usage: gpt-lock.sh acquire|wait|release|status" >&2; exit 1 ;;
esac
