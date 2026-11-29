// TUN-123. Real Git Bash/bash commands at deterministic boundaries of the lock protocol.
// Written by GPT's test pass (gpt-6.2-astra) and kept after Claude's review — what changed, and why, is
// in reviews/TUN-123-gpt-lock-race.md § GPT test pass. Every lock call runs in a temporary sandbox.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../.claude/gpt/gpt-lock.sh", import.meta.url));
const windows = process.platform === "win32";
function findBash() {
  const git = spawnSync("git", ["--exec-path"], { encoding: "utf8" }).stdout?.trim();
  const candidates = windows
    ? [process.env.GIT_BASH, git && join(git, "../../../bin/bash.exe"), "c:/Program Files/Git/bin/bash.exe"]
    : ["bash"];
  return candidates.find(c => c && spawnSync(c, ["--version"]).status === 0);
}
const bash = findBash();
const read = p => fs.readFileSync(p, "utf8");
const write = (p, s) => fs.writeFileSync(p, s, { mode: 0o755 });
const claim = id => id + " 2026-11-28T12:00:00Z\n";

// All invocations, including probes from sleep and fs hooks, enter by this same gate.
// Fail closed if the fixture is missing, a lock path was lost, or PATH selects a real ao.
const gate = `cd -- "$FAULT_DIR" && [[ -f ./fixture && -n "$TEST_LOCK_NAME" && "$TEST_LOCK_NAME" != */* ]] || {
  printf 'fixture unavailable: dir=%s cwd=%s file=%s\\n' "$FAULT_DIR" "$PWD" "$TEST_LOCK_NAME" >&2; exit 124; }
export STATE="$PWD" FAKE_BIN="$PWD/bin" RUN_LOCK="$PWD/run.sh" LOCK_POSIX="$PWD/$TEST_LOCK_NAME"
export GPT_LOCK_DIR="$FIXTURE_LOCK" PATH="$FAKE_BIN:$PATH"
[[ -n "$GPT_LOCK_DIR" && "$(command -v ao)" == "$FAKE_BIN/ao" && "$(command -v sleep)" == "$FAKE_BIN/sleep" ]] || {
  printf 'fixture tools unavailable: bin=%s ao=%s sleep=%s\\n' "$FAKE_BIN" "$(command -v ao)" "$(command -v sleep)" >&2; exit 124; }
`;
const probes = gate + `
unset NODE_OPTIONS
set -e
probe() {
  local label=$1 id=$2 cmd=$3 rc=0
  AO_SESSION_ID="$id" "$BASH" "$RUN_LOCK" "$cmd" > "$STATE/$label.out" 2>&1 || rc=$?
  printf '%s' "$rc" > "$STATE/$label.code"
}
`;

function sandbox(t, filename = "lock") {
  const dir = fs.mkdtempSync(join(tmpdir(), "gpt-lock-extra-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const bin = join(dir, "bin"), lock = join(dir, filename);
  fs.mkdirSync(bin);
  write(join(dir, "fixture"), "");
  write(join(dir, "run.sh"), gate + 'exec "$BASH" "$LOCK_SCRIPT" "$1"\n');
  write(join(bin, "ao"), `#!/usr/bin/env bash
case "$1 $2" in
  "session ls") cat "$STATE/sessions.json" ;;
  "session rename") printf '%s|%s\\n' "$3" "$4" >> "$STATE/renames"
    node -e 'const fs = require("node:fs"), [file, id, displayName] = process.argv.slice(1);
      const sessions = JSON.parse(fs.readFileSync(file));
      const session = sessions.data.find(s => s.id === id);
      if (session) session.displayName = displayName;
      fs.writeFileSync(file, JSON.stringify(sessions));' "$STATE/sessions.json" "$3" "$4" ;;
  *) exit 2 ;;
esac
`);
  write(join(bin, "sleep"), `#!/usr/bin/env bash
` + probes + `
echo sleep >> "$STATE/sleeps"
n=$(wc -l < "$STATE/sleeps")
hook="$STATE/sleep.$((n)).sh"
if [[ -f "$hook" ]]; then source "$hook"; fi
`);
  write(join(dir, "sessions.json"), JSON.stringify({ data:
    ["a", "b", "c", "mix.ed_id-7"].map(id => ({ id, displayName: "name of " + id })) }));
  const pwd = spawnSync(bash, ["-c", "pwd -P"], { cwd: dir, encoding: "utf8" });
  assert.equal(pwd.status, 0, pwd.stderr);
  const env = { ...process.env, BASH_ENV: "", NODE_OPTIONS: "", HOME: dir,
    LOCK_SCRIPT: script, LOCK_POSIX: pwd.stdout.trimEnd() + "/" + filename, GPT_LOCK_DIR: lock, FIXTURE_LOCK: lock, TEST_LOCK_NAME: filename,
    GPT_LOCK_TRIES: "3", GPT_LOCK_SLEEP: "0", FAULT_BASH: bash, FAULT_DIR: dir };
  function run(id, cmd, options = "") {
    const r = spawnSync(bash, ["--noprofile", "--norc", "./run.sh", cmd], { cwd: dir,
      env: { ...env, AO_SESSION_ID: id, NODE_OPTIONS: options }, encoding: "utf8", timeout: 90000 });
    if (r.error) throw r.error;
    assert.notEqual(r.status, 124, "sandbox gate refused the invocation: " + r.stderr);
    return { code: r.status, out: (r.stdout + r.stderr).trimEnd() };
  }
  const log = file => fs.existsSync(join(dir, file)) ? read(join(dir, file)).trimEnd().split("\n") : [];
  const probe = label => ({ code: Number(read(join(dir, label + ".code"))), out: read(join(dir, label + ".out")).trimEnd() });
  return { dir, lock, env, run, log, probe, guard: id => lock + ".cmd." + id };
}

function check(result, code, message) {
  assert.equal(result.code, code, result.out);
  if (message instanceof RegExp) assert.match(result.out, message);
  else assert.equal(result.out, message);
}
const guarded = /^error: another gpt-lock command of a is running;/;
function extra(name, body, skip = false) {
  test("gpt-lock: " + name, { skip: !bash ? "no bash found" : skip }, body);
}

// Serialized into a sandbox-only CommonJS preload. Match by method and basename (or
// mkdtemp prefix), track fds for close/write, and call the real operation by default.
function installFaults(rules) {
  const fs = require("node:fs"), path = require("node:path"), cp = require("node:child_process");
  if (!["acquire", "release", "read"].includes(process.argv[1])) return;
  const dir = process.env.FAULT_DIR, fds = new Map(), open = fs.openSync;
  fs.openSync = function (p, ...args) {
    const fd = open.call(fs, p, ...args);
    fds.set(fd, path.basename(String(p)));
    return fd;
  };
  for (const fn of new Set(rules.map(f => f.fn))) {
    const real = fs[fn];
    fs[fn] = function (...args) {
      const key = args[0], name = typeof key === "number" ? fds.get(key) : path.basename(String(key));
      const rule = rules.find(f => !f.used && f.fn === fn && (f.prefix ? name?.startsWith(f.prefix) : name === f.name));
      if (!rule) return real.apply(fs, args);
      rule.used = true;
      fs.appendFileSync(path.join(dir, "hits"), rule.index + "\n");
      function hook(when) {
        if (!rule[when]) return;
        const r = cp.spawnSync(process.env.FAULT_BASH, ["-c", rule[when]], { cwd: dir, encoding: "utf8",
          env: { ...process.env, NODE_OPTIONS: "" }, timeout: 25000 });
        if (r.status !== 0) {
          fs.appendFileSync(path.join(dir, "hook-errors"), String(r.error || r.stderr || r.status) + "\n");
          throw new Error("sandbox hook failed");
        }
      }
      hook("before");
      if (rule.fail) throw Object.assign(new Error(rule.fail), { code: rule.fail });
      if (rule.shortWrite) args[3] = rule.shortWrite;
      const result = real.apply(fs, args);
      hook("after");
      return result;
    };
  }
}

function injected(sb, id, cmd, rules, hits = rules.map((_, i) => i)) {
  const preload = join(sb.dir, "faults.cjs");
  const config = rules.map((rule, index) => ({ ...rule, index,
    before: rule.before && probes + rule.before, after: rule.after && probes + rule.after }));
  write(preload, "(" + installFaults.toString() + ")(" + JSON.stringify(config) + ");");
  write(join(sb.dir, "hits"), "");
  const result = sb.run(id, cmd, '--require "' + preload.replaceAll("\\", "/") + '"');
  assert.deepEqual(sb.log("hook-errors"), []);
  assert.deepEqual(sb.log("hits"), hits.map(String), "filesystem hooks reached, in order: " + result.out);
  return result;
}

extra("one waiter survives two lost links followed by releases before its reads, and sleeps without its guard", t => {
  const sb = sandbox(t);
  check(sb.run("a", "acquire"), 0, "acquired");
  write(join(sb.dir, "sleep.1.sh"), "probe idle1 c release\nprobe middle b acquire\n");
  write(join(sb.dir, "sleep.2.sh"), "probe idle2 c release\n");
  const result = injected(sb, "c", "wait", [{ fn: "readFileSync", name: "lock",
    before: 'if [[ -e "$STATE/sleeps" ]]; then probe second b release; else probe first a release; fi' }], [0, 0]);
  check(result, 0, "acquired");
  for (const label of ["first", "second"]) check(sb.probe(label), 0, "released");
  for (const label of ["idle1", "idle2"]) check(sb.probe(label), 1, "not yours: held by nobody");
  check(sb.probe("middle"), 0, "acquired");
  assert.deepEqual(sb.log("sleeps"), ["sleep", "sleep"]);
  assert.deepEqual(sb.log("renames").filter(l => l.startsWith("c|")), ["c|[GPT] name of c"]);
  assert.match(read(sb.lock), /^c /);
});

extra("wait preserves the cleanup diagnostic when a busy attempt strands its own guard", t => {
  const sb = sandbox(t);
  write(sb.lock, claim("b"));
  const r = injected(sb, "a", "wait", [{ fn: "unlinkSync", name: "lock.cmd.a", fail: "EBUSY" }]);
  assert.equal(read(sb.lock), claim("b"));
  assert.ok(fs.existsSync(sb.guard("a")));
  assert.deepEqual(sb.log("renames"), []);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /the lock was not taken, but could not delete this command's guard \(EBUSY\)/,
    "wait discarded the failure from its own attempt after " + sb.log("sleeps").length + " sleep(s): " + r.out);
});

for (const [cmd, status, prefix] of [["status", 0, "held by"], ["acquire", 75, "busy: held by"]]) {
  extra(`${cmd} names the same observed holder in both lines when ownership changes after read`, t => {
    const sb = sandbox(t);
    write(sb.lock, claim("a"));
    const r = injected(sb, "c", cmd, [{ fn: "readFileSync", name: "lock", after: "probe old a release\nprobe next b acquire" }]);
    check(sb.probe("old"), 0, "released");
    check(sb.probe("next"), 0, "acquired");
    assert.equal(r.code, status, r.out);
    assert.ok(r.out.startsWith(prefix + " " + claim("a") + "  stuck? once a is gone"), r.out);
    assert.ok(r.out.includes("`ao review ls a`"), r.out);
    assert.match(read(sb.lock), /^b /);
    const bytes = read(sb.lock);
    const line = r.out.split("\n").find(l => /^  GPT_LOCK_DIR='.*' AO_SESSION_ID=a bash '.*' release$/.test(l));
    assert.ok(line, "the clear line releases as a: " + r.out);
    const cleared = spawnSync(bash, ["--noprofile", "--norc", "-c", 'export PATH="$PWD/bin:$PATH" STATE="$PWD"; ' + line.trim()],
      { cwd: sb.dir, env: { ...sb.env, AO_SESSION_ID: "" }, encoding: "utf8" });
    assert.equal(cleared.status, 1, cleared.stdout + cleared.stderr);
    assert.equal(cleared.stdout.trim(), "not yours: held by b");
    assert.equal(read(sb.lock), bytes, "b's claim survives the old line");
    check(sb.run("c", "acquire"), 75, /^busy: held by b /);
  });
}

extra("absent, empty and truncated legacy owner records confer no authority, even on a matching ID", t => {
  const sb = sandbox(t);
  fs.mkdirSync(sb.lock);
  const owner = join(sb.lock, "owner");
  for (const contents of [null, "", claim("a").trimEnd(), "a\t2026-11-28T12:00:00Z\n"]) {
    if (contents !== null) write(owner, contents);
    check(sb.run("a", "status"), 0, /^held by a session still writing its claim\n  stuck\? no session can release this lock by name\.\n/);
    check(sb.run("a", "acquire"), 75, /^busy: held by a session still writing its claim\n  stuck\? no session can release this lock by name\.\n/);
    check(sb.run("a", "release"), 1, "not yours: held by a session still writing its claim");
    assert.equal(fs.existsSync(owner) ? read(owner) : null, contents);
    assert.ok(fs.statSync(sb.lock).isDirectory());
    assert.equal(fs.existsSync(sb.guard("a")), false);
  }
  assert.deepEqual(sb.log("renames"), []);
});

extra("read errors at the public path, the legacy owner or its directory check stop every command", t => {
  const sb = sandbox(t);
  fs.mkdirSync(sb.lock);
  for (const [fn, name, code] of [["readFileSync", "lock", "EIO"], ["readFileSync", "owner", "EACCES"], ["statSync", "lock", "EPERM"]]) {
    for (const cmd of ["status", "release", "acquire", "wait"]) {
      check(injected(sb, "a", cmd, [{ fn, name, fail: code }]), 1, "error: could not read " + sb.env.LOCK_POSIX + ": " + code);
      assert.deepEqual(fs.readdirSync(sb.lock), []);
      assert.equal(fs.existsSync(sb.guard("a")), false);
    }
  }
  assert.deepEqual(sb.log("sleeps"), []);
  assert.deepEqual(sb.log("renames"), []);
});

for (const [cmd, code, message] of [
  ["status", 0, "the lock changed hands as it was read; run status again"],
  ["acquire", 75, "busy: the lock changed hands as it was read; try again"],
  ["release", 1, "not yours: the lock changed hands as it was read; try again"],
]) {
  extra(`three legacy type changes give ${cmd} its documented changed-hands result`, t => {
    const sb = sandbox(t);
    fs.mkdirSync(sb.lock);
    write(join(sb.lock, "owner"), claim("b"));
    // Return the directory-to-file errno three times. a fourth read would find b.
    const rules = Array.from({ length: 3 }, () => ({ fn: "readFileSync", name: "owner", fail: "ENOTDIR" }));
    check(injected(sb, "a", cmd, rules), code, message);
    assert.equal(read(join(sb.lock, "owner")), claim("b"));
    assert.equal(fs.existsSync(sb.guard("a")), false);
  });
}

extra("a legacy directory disappearing before its missing-owner stat reads free, or busy after a lost link", t => {
  const sb = sandbox(t);
  for (const [cmd, code, message] of [["status", 0, "free"], ["acquire", 75, "busy: the lock changed hands as it was read; try again"]]) {
    fs.mkdirSync(sb.lock);
    write(join(sb.lock, "owner"), claim("b"));
    const result = injected(sb, "a", cmd, [{ fn: "readFileSync", name: "owner", before: "probe retire b release" }]);
    check(sb.probe("retire"), 0, "released");
    check(result, code, message);
    assert.equal(fs.existsSync(sb.lock), false);
    assert.equal(fs.existsSync(sb.guard("a")), false);
  }
});

extra("failure to allocate a legacy release directory keeps the lock usable and old private siblings intact", t => {
  const sb = sandbox(t);
  fs.mkdirSync(sb.lock);
  write(join(sb.lock, "owner"), claim("a"));
  const sentinel = sb.lock + ".released-123456";
  fs.mkdirSync(sentinel);
  write(join(sentinel, "lock"), "untouched");
  const r = injected(sb, "a", "release", [{ fn: "mkdtempSync", name: "lock.released-", fail: "ENOSPC" }]);
  check(r, 1, /^error: could not release .* \(ENOSPC\); it is still held by a$/);
  assert.equal(read(join(sb.lock, "owner")), claim("a"));
  assert.equal(fs.existsSync(sb.guard("a")), false);
  check(sb.run("a", "release"), 0, "released");
  assert.equal(read(join(sentinel, "lock")), "untouched");
});

function legacyLeftover(t, filename) {
  const sb = sandbox(t, filename);
  fs.mkdirSync(sb.lock);
  write(join(sb.lock, "owner"), claim("a"));
  const r = injected(sb, "a", "release", [
    { fn: "renameSync", name: filename, after: 'probe next b acquire\ncat "$LOCK_POSIX" > "$STATE/saved"' },
    { fn: "rmSync", prefix: filename + ".released-", fail: "EBUSY" },
  ]);
  check(sb.probe("next"), 0, "acquired");
  assert.match(read(sb.lock), /^b /);
  assert.equal(read(sb.lock), read(join(sb.dir, "saved")));
  const dirs = fs.readdirSync(sb.dir).filter(f => f.startsWith(filename + ".released-"));
  assert.equal(dirs.length, 1);
  const retired = join(sb.dir, dirs[0]);
  assert.equal(read(join(retired, "lock", "owner")), claim("a"));
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.includes(retired) || r.out.includes(sb.env.LOCK_POSIX + dirs[0].slice(filename.length)),
    "cleanup warning must identify the exact private directory: " + JSON.stringify(r.out));
  check(sb.run("b", "release"), 0, "released");
}
extra("a failed legacy cleanup names its private directory and preserves a successor at a path with spaces and punctuation",
  t => legacyLeftover(t, "mix [2] & a's lock"));
extra("a legacy leftover path with a literal tab survives result decoding", t => legacyLeftover(t, "two\tfields"),
  windows && "NTFS Win32 filenames exclude control characters");

extra("permitted punctuation in the ID round-trips, and field separators in an ID are rejected before touching state", t => {
  const sb = sandbox(t, "a lock [1]"), id = "mix.ed_id-7";
  check(sb.run(id, "acquire"), 0, "acquired");
  const bytes = read(sb.lock);
  assert.ok(bytes.startsWith(id + " "));
  for (const invalid of ["", "a b", "a\tb", "a\nb", "a/b", "A", "Mix.ed", "-v", ".x"]) {
    check(sb.run(invalid, "release"), 1, /AO_SESSION_ID/);
    assert.equal(read(sb.lock), bytes);
  }
  check(sb.run("a", "release"), 1, "not yours: held by " + id);
  check(sb.run(id, "release"), 0, "released");
});

extra("the hand-clear instruction preserves a literal dollar sign in the sandbox path", t => {
  const sb = sandbox(t, "invoice $YEAR");
  write(sb.lock, "");                                     // names no one: the line removes it outright
  const status = sb.run("b", "status");
  assert.equal(status.code, 0, status.out);
  const line = status.out.split("\n").find(l => l.trimStart().startsWith("path: "));
  assert.ok(line, status.out);
  // Inspect the printed argument. Never execute the printed deletion command.
  // With exactly this spelling Bash substitutes YEAR when the operator copies it.
  assert.notEqual(line.trim(), 'path: "' + sb.env.LOCK_POSIX + '"',
    "the printed command expands $YEAR instead of preserving the filename: " + line);
  assert.equal(line.trim(), "path: '" + sb.env.LOCK_POSIX + "'");
  assert.doesNotMatch(status.out, /\brm -/, "no removal command is printed");
});

extra("a failed legacy rename reports the private directory if undoing its creation also fails", t => {
  const sb = sandbox(t);
  fs.mkdirSync(sb.lock);
  write(join(sb.lock, "owner"), claim("a"));
  const r = injected(sb, "a", "release", [
    { fn: "renameSync", name: "lock", fail: "EBUSY" },
    { fn: "rmdirSync", prefix: "lock.released-", fail: "EACCES" },
  ]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /still held by a/);
  assert.equal(read(join(sb.lock, "owner")), claim("a"));
  const left = fs.readdirSync(sb.dir).filter(n => n.startsWith("lock.released-"));
  assert.equal(left.length, 1);
  assert.deepEqual(fs.readdirSync(join(sb.dir, left[0])), []);
  check(sb.run("a", "release"), 0, "released");
  assert.ok(r.out.includes(left[0]), "release left " + left[0] + " without naming it: " + r.out);
});


extra("the guard covers open, write, close, publication and the final cleanup", t => {
  const sb = sandbox(t), guard = "lock.cmd.a";
  const stages = [
    { fn: "openSync", name: guard, after: "probe opened a acquire" },
    { fn: "writeSync", name: guard, after: "probe written a release" },
    { fn: "closeSync", name: guard, after: "probe closed a wait" },
    { fn: "linkSync", name: guard, before: "probe before a status", after: "probe linked a release\nprobe contender b acquire" },
    { fn: "unlinkSync", name: guard, before: "probe cleanup a acquire" },
  ];
  check(injected(sb, "a", "acquire", stages), 0, "acquired");
  for (const label of ["opened", "written", "closed", "linked", "cleanup"]) check(sb.probe(label), 1, guarded);
  check(sb.probe("before"), 0, "free");
  check(sb.probe("contender"), 75, /^busy: held by a /);
  assert.deepEqual(sb.log("sleeps"), []);
  assert.deepEqual(sb.log("renames"), ["a|[GPT] name of a"]);
  assert.equal(fs.existsSync(sb.guard("a")), false);
  check(sb.run("a", "release"), 0, "released");
});

extra("a release before a contender's link lets that very attempt acquire", t => {
  const sb = sandbox(t);
  check(sb.run("a", "acquire"), 0, "acquired");
  check(injected(sb, "b", "acquire", [{ fn: "linkSync", name: "lock.cmd.b", before: "probe old a release" }]), 0, "acquired");
  check(sb.probe("old"), 0, "released");
  assert.match(read(sb.lock), /^b /);
  check(sb.run("a", "release"), 1, "not yours: held by b");
});

extra("a validated release excludes a duplicate through unlink and preserves its successor on guard cleanup failure", t => {
  const sb = sandbox(t);
  check(sb.run("a", "acquire"), 0, "acquired");
  const result = injected(sb, "a", "release", [
    { fn: "unlinkSync", name: "lock", before: "probe duplicate a release\nprobe early b acquire",
      after: 'probe successor b acquire\ncat "$LOCK_POSIX" > "$STATE/saved"\nprobe late a release' },
    { fn: "unlinkSync", name: "lock.cmd.a", fail: "EBUSY" },
  ]);
  check(sb.probe("duplicate"), 1, guarded);
  check(sb.probe("early"), 75, /^busy: held by a /);
  check(sb.probe("successor"), 0, "acquired");
  check(sb.probe("late"), 1, guarded);
  check(result, 0, /^released\nwarning: released, .*\(EBUSY\).*\.cmd\.a'$/);
  assert.equal(read(sb.lock), read(join(sb.dir, "saved")));
  assert.match(read(sb.lock), /^b /);
  assert.equal(read(sb.guard("a")), "");
  check(sb.run("c", "acquire"), 75, /^busy: held by b /);
  check(sb.run("b", "release"), 0, "released");
});

extra("a short successful write finishes the exact claim before publication", t => {
  const sb = sandbox(t);
  check(injected(sb, "a", "acquire", [{ fn: "writeSync", name: "lock.cmd.a", shortWrite: 2 }]), 0, "acquired");
  assert.match(read(sb.lock), /^a \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n$/);
  check(sb.run("a", "release"), 0, "released");
});

for (const [fn, code, step] of [["closeSync", "EIO", "write"], ["linkSync", "EPERM", "create"]]) {
  extra(`a ${fn} failure after guard creation ends wait immediately and permits a same-ID retry`, t => {
    const sb = sandbox(t);
    write(sb.lock, claim("b"));
    check(injected(sb, "a", "wait", [{ fn, name: "lock.cmd.a", fail: code }]), 1,
      "error: could not " + step + " " + sb.env.LOCK_POSIX + ": " + code);
    assert.deepEqual(sb.log("sleeps"), []);
    assert.deepEqual(sb.log("renames"), []);
    assert.equal(read(sb.lock), claim("b"));
    assert.equal(fs.existsSync(sb.guard("a")), false);
    check(sb.run("b", "release"), 0, "released");
    check(sb.run("a", "acquire"), 0, "acquired");
  });
}

for (const [start, cmd, rc, outcome] of [
  ["free", "acquire", 0, "the lock is yours"], ["a", "acquire", 0, "the lock is yours"],
  ["b", "acquire", 1, "the lock was not taken"], ["b", "release", 1, "nothing released"],
]) {
  extra(`guard unlink failure with ${start} at entry reports the outcome of ${cmd} and blocks only a`, t => {
    const sb = sandbox(t);
    if (start !== "free") write(sb.lock, claim(start));
    const r = injected(sb, "a", cmd, [{ fn: "unlinkSync", name: "lock.cmd.a", fail: "EACCES" }]);
    assert.equal(r.code, rc, r.out);
    assert.ok(r.out.includes("warning: " + outcome + ", but could not delete this command's guard (EACCES)"), r.out);
    assert.ok(r.out.endsWith(sb.env.LOCK_POSIX + ".cmd.a'"), r.out);
    const publicClaim = read(sb.lock), guardBytes = read(sb.guard("a"));
    if (start === "free") assert.equal(guardBytes, publicClaim);
    else assert.equal(publicClaim, claim(start));
    check(sb.run("a", "wait"), 1, guarded);
    assert.deepEqual(sb.log("sleeps"), []);
    assert.equal(read(sb.guard("a")), guardBytes);
    check(sb.run("c", "acquire"), 75, /^busy: held by /);
    fs.unlinkSync(sb.guard("a"));
    assert.equal(read(sb.lock), publicClaim);
    check(sb.run(start === "free" ? "a" : start, "release"), 0, "released");
  });
}
