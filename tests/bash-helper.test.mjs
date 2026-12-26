// helpers/bash.mjs (TUN-170): the workflow-script tests must run the bash a session runs, in bash mode,
// whichever of Git for Windows' two copies of it is started.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { bash, chooseWindowsBash, execBash, probe, runBash, shebang, twinOf, usesTwin } from "./helpers/bash.mjs";

const skip = bash ? false : "no bash found";
// The version, the mode, and BASH_ENV, which bash reads for a script and sh does not.
const report = 'shopt -oq posix && m=posix || m=bash; echo "$BASH_VERSION|$m|${FROM_BASH_ENV:-unread}"';

function scratch(t, prefix = "bash-helper-") {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

test("bash helper: from Node, from inside a script, and in a fake command, it is bash in bash mode", { skip }, t => {
  const dir = scratch(t), options = { cwd: dir, encoding: "utf8", env: { ...process.env, BASH_ENV: "./env.sh" } };
  writeFileSync(join(dir, "env.sh"), "FROM_BASH_ENV=read\n");
  writeFileSync(join(dir, "report.sh"), report + "\n");
  writeFileSync(join(dir, "fake"), shebang + "\n" + report + "\n");
  chmodSync(join(dir, "fake"), 0o755);
  const direct = runBash(["-c", report + '; echo "$BASH"'], options);
  assert.equal(direct.status, 0, direct.stderr);
  const [line, name] = direct.stdout.trim().split("\n");
  assert.match(line, /^\d+\.\d+.*\|bash\|read$/);
  assert.match(name, /\/bash$/, "$BASH names bash");
  const nested = runBash(["-c", execBash + " ./report.sh"], options);
  assert.equal(nested.stdout.trim(), line, "the same bash under a script: " + nested.stderr);
  const fake = runBash(["-c", "./fake"], options);
  assert.equal(fake.stdout.trim().split("|").slice(0, 2).join("|"), line.split("|").slice(0, 2).join("|"), "and in a fake: " + fake.stderr);
});

test("bash helper: sh.exe stands in for bash.exe only when it is there, readable and the same program", t => {
  const dir = scratch(t), sh = join(dir, "sh.exe");
  assert.equal(twinOf(dir), null, "neither");
  writeFileSync(join(dir, "bash.exe"), "one");
  assert.equal(twinOf(dir), null, "no sh.exe");
  mkdirSync(sh);
  assert.equal(twinOf(dir), null, "a read that fails is no twin, not an error");
  rmSync(sh, { recursive: true });
  writeFileSync(sh, "two");
  assert.equal(twinOf(dir), null, "another program");
  writeFileSync(sh, "one");
  assert.equal(twinOf(dir), sh);
});

// GPT's PR review, round 1 (High and Medium). The choice is made on stand-in files, so it runs everywhere.
test("bash helper: on Windows the choice falls back in order, and never to a bash outside a Git", t => {
  const dir = scratch(t), root = join(dir, "My Git"), usrBin = join(root, "usr", "bin");
  const direct = join(usrBin, "bash.exe"), twin = join(usrBin, "sh.exe"), wrapper = join(root, "bin", "bash.exe");
  let tried;
  const choose = (gitBash, broken = []) => {
    tried = [];
    return chooseWindowsBash({ gitBash, roots: [join(dir, "no Git here"), root], works: e => { tried.push(e); return !broken.includes(e); } });
  };
  const is = (got, exe, image, why) => assert.deepEqual(got, exe && { exe, usrBin, image }, why);
  is(choose(), null, null, "no Git at all");
  mkdirSync(usrBin, { recursive: true });
  writeFileSync(direct, "bash");
  is(choose(), direct, "/usr/bin/bash", "no wrapper and no sh.exe");
  writeFileSync(twin, "another sh");
  is(choose(), direct, "/usr/bin/bash", "no wrapper, sh.exe another program");
  writeFileSync(twin, "bash");
  is(choose(), twin, "/usr/bin/sh", "the twin with no wrapper");
  writeFileSync(twin, "another sh");
  mkdirSync(dirname(wrapper));
  writeFileSync(wrapper, "wrapper");
  is(choose(), wrapper, "/usr/bin/bash", "the wrapper before the direct one");
  is(choose(undefined, [wrapper]), direct, "/usr/bin/bash", "a wrapper that does not start");
  writeFileSync(twin, "bash");
  is(choose(), twin, "/usr/bin/sh", "the twin first");
  is(choose(undefined, [twin]), wrapper, "/usr/bin/bash", "a twin that does not start");
  is(choose(direct), twin, "/usr/bin/sh", "a GIT_BASH in a folder with no cmd/git.exe, as MSYS2's");
  assert.deepEqual(tried, [twin], "it is not even started");
  mkdirSync(join(root, "cmd"));
  writeFileSync(join(root, "cmd", "git.exe"), "git");
  is(choose(direct), direct, "/usr/bin/bash", "GIT_BASH before the twin");
  is(choose(wrapper), wrapper, "/usr/bin/bash", "or its wrapper");
  is(choose(relative(process.cwd(), direct)), direct, "/usr/bin/bash", "a relative GIT_BASH, made absolute");
  assert.deepEqual(tried, [direct], "before it is started");
  is(choose(twin), twin, "/usr/bin/sh", "a GIT_BASH naming the twin is no override, and the search still finds the twin");
  const other = join(root, "other", "bash.exe");
  mkdirSync(dirname(other));
  writeFileSync(other, "other");
  is(choose(other), twin, "/usr/bin/sh", "a bash.exe elsewhere in the same Git");
  assert.deepEqual(tried, [twin]);
  writeFileSync(join(usrBin, "true.exe"), "true");
  writeFileSync(twin, "another sh");
  for (const other of [twin, join(usrBin, "true.exe")]) {
    is(choose(other), wrapper, "/usr/bin/bash", "a GIT_BASH that is not a bash.exe: " + other);
    assert.deepEqual(tried, [wrapper]);
  }
  writeFileSync(twin, "bash");
  is(choose(join(dir, "gone.exe")), twin, "/usr/bin/sh", "a GIT_BASH that is not there");
  const wsl = join(dir, "System32", "bash.exe");
  mkdirSync(dirname(wsl));
  writeFileSync(wsl, "wsl");
  is(choose(wsl), twin, "/usr/bin/sh", "a GIT_BASH in no Git, as WSL's");
  is(choose(undefined, [twin, wrapper, direct]), null, null, "none that starts");
});

test("bash helper: a program that runs but is not bash is not taken for one", { skip }, t => {
  let other = "echo.exe";                               // Git's, first on PATH: prints its arguments and exits 0
  if (process.platform !== "win32") {
    other = join(scratch(t), "bash");
    writeFileSync(other, "#!/bin/sh\necho unrelated output\n");
    chmodSync(other, 0o755);
  }
  const r = spawnSync(other, ["-c", "x"], { encoding: "utf8", argv0: "bash" });
  assert.equal(r.status, 0, "it runs: " + (r.error || r.stderr));
  assert.notEqual(r.stdout.trim(), "", "and prints");
  assert.equal(probe(other), null);
  assert.ok(probe(bash), "bash is");
});

// The helper reads its environment as it loads, so each case loads it in a fresh Node.
function load(env, code) {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e",
    `const m = await import(${JSON.stringify(new URL("./helpers/bash.mjs", import.meta.url).href)}); ${code}`],
  { encoding: "utf8", env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

// A Git's bash.exe files that are there: not every Git has the bin/bash.exe wrapper.
const bashesOf = usrBin => [join(usrBin, "bash.exe"), join(usrBin, "..", "..", "bin", "bash.exe")].filter(p => existsSync(p));

test("bash helper: the GIT_BASH test asks only for the bash.exe files a Git has", t => {
  const root = scratch(t), usrBin = join(root, "usr", "bin");
  mkdirSync(usrBin, { recursive: true });
  for (const name of ["bash.exe", "sh.exe"]) writeFileSync(join(usrBin, name), "bash");
  assert.deepEqual(bashesOf(usrBin), [join(usrBin, "bash.exe")], "no wrapper");
  mkdirSync(join(root, "bin"));
  writeFileSync(join(root, "bin", "bash.exe"), "wrapper");
  assert.deepEqual(bashesOf(usrBin), [join(usrBin, "bash.exe"), join(root, "bin", "bash.exe")]);
});

test("bash helper: GIT_BASH picks the bash to run, also under a script, whatever bash comes first on PATH", {
  skip: skip || (!usesTwin && "only where Git for Windows' sh.exe is in use"),
}, t => {
  const dir = scratch(t), usrBin = dirname(bash);
  writeFileSync(join(dir, "bash"), `#!/usr/bin/sh\necho a competing bash ran\n`);
  writeFileSync(join(dir, "fake"), "#!/usr/bin/env bash\necho \"$BASH_VERSION\"\n");
  const version = runBash(["-c", 'echo "$BASH_VERSION"'], { encoding: "utf8" }).stdout.trim();
  // each by its full path, and one by a relative path, which must still start from another folder (`dir`)
  const cases = bashesOf(usrBin).map(own => [own, own]);
  cases.push([relative(process.cwd(), cases[0][0]), cases[0][0]]);
  for (const [given, own] of cases) {
    const got = load({ GIT_BASH: given, PATH: dir + delimiter + process.env.PATH }, `
      const id = 'x=$(readlink /proc/$$/exe); echo $x', run = c => m.runBash(["-c", c], { cwd: ${JSON.stringify(dir)}, encoding: "utf8" }).stdout.trim();
      console.log(JSON.stringify([m.bash, m.usesTwin, m.shebang, run(id), run(m.execBash + " -c '" + id + "'"),
        run("./fake"), run("bash -c 'echo $BASH_VERSION'")]));`);
    assert.deepEqual(got, [own, false, "#!/usr/bin/env bash", "/usr/bin/bash", "/usr/bin/bash", version, version]);
  }
});

test("bash helper: a BASH_ENV startup file is not read, so one that prints does not hide bash", { skip }, t => {
  const dir = scratch(t), noisy = join(dir, "noisy.sh"), slash = p => p.replaceAll("\\", "/"), mark = join(dir, "read");
  writeFileSync(noisy, 'echo a banner; echo read >> "$NOISY_MARK"\n');
  assert.deepEqual(load({ BASH_ENV: slash(noisy), NOISY_MARK: slash(mark) },
    'console.log(JSON.stringify([m.bash, m.runBash(["-c", "echo hello"], { encoding: "utf8" }).stdout]))'), [bash, "hello\n"]);
  assert.equal(existsSync(mark), false, "it was read, by the search for bash or after it");
});

test("bash helper: off Windows, finding bash starts it once", {
  skip: skip || (process.platform === "win32" && "Windows looks for Git's bash, not PATH's"),
}, t => {
  const dir = scratch(t), count = join(dir, "count");
  writeFileSync(join(dir, "bash"), '#!/bin/sh\necho start >> "$BASH_COUNT"\nexec "$REAL_BASH" "$@"\n');
  chmodSync(join(dir, "bash"), 0o755);
  const env = { PATH: dir + delimiter + process.env.PATH, BASH_COUNT: count, REAL_BASH: process.env.TEST_BASH };
  assert.equal(load(env, "console.log(JSON.stringify(m.bash))"), "bash");
  assert.equal(readFileSync(count, "utf8"), "start\n");
});

test("workflow tests: an inherited BASH_ENV that puts other tools first on PATH reaches neither ao nor codex", { skip }, t => {
  const dir = scratch(t, "bash helper's "), bin = join(dir, "bin"), hit = join(dir, "hit"), slash = p => p.replaceAll("\\", "/");
  mkdirSync(bin);
  for (const name of ["ao", "codex"]) {
    writeFileSync(join(bin, name), `${shebang}\necho "${name} $*" >> "$TRAP_HIT"\n`);
    chmodSync(join(bin, name), 0o755);
  }
  const posixBin = process.platform === "win32" ? runBash(["-c", 'cygpath -u "$1"', "_", bin], { encoding: "utf8" }).stdout.trim() : bin;
  writeFileSync(join(dir, "env.sh"), 'PATH="$TRAP_BIN:$PATH"\n');
  const env = { ...process.env, BASH_ENV: slash(join(dir, "env.sh")), TRAP_BIN: posixBin, TRAP_HIT: slash(hit) };
  // the trap works: a bash that does read the file finds these tools first
  assert.equal(runBash(["-c", 'PATH="/usr/bin:$PATH"; ' + execBash + " -c 'command -v codex'"], { env, encoding: "utf8" }).stdout.trim(), posixBin + "/codex");
  delete env.NODE_TEST_CONTEXT;                        // a test run inside a test run
  const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap",
    "--test-name-pattern=a session holding the lock keeps it|at the usage limit it exits 69 with one stderr line",
    fileURLToPath(new URL("./workflow-scripts.test.mjs", import.meta.url))], { env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^# pass 2$/m, r.stdout);
  assert.equal(existsSync(hit), false, "one of the other tools ran");
});
