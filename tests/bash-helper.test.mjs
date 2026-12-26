// helpers/bash.mjs (TUN-170): the workflow-script tests must run the bash a session runs, in bash mode,
// whichever of Git for Windows' two copies of it is started.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bash, chooseWindowsBash, execBash, runBash, shebang, twinOf, usesTwin } from "./helpers/bash.mjs";

const skip = bash ? false : "no bash found";
// The version, the mode, and BASH_ENV, which bash reads for a script and sh does not.
const report = 'shopt -oq posix && m=posix || m=bash; echo "$BASH_VERSION|$m|${FROM_BASH_ENV:-unread}"';

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "bash-helper-"));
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
  const choose = (gitBash, broken = []) => chooseWindowsBash({ gitBash, roots: [join(dir, "no Git here"), root], works: e => !broken.includes(e) });
  const is = (got, exe, image, why) => assert.deepEqual(got, exe && { exe, usrBin, image }, why);
  is(choose(), null, null, "no Git at all");
  mkdirSync(usrBin, { recursive: true });
  writeFileSync(direct, "bash");
  is(choose(), direct, "/usr/bin/bash", "no wrapper and no sh.exe");
  writeFileSync(twin, "another sh");
  is(choose(), direct, "/usr/bin/bash", "no wrapper, sh.exe another program");
  mkdirSync(dirname(wrapper));
  writeFileSync(wrapper, "wrapper");
  is(choose(), wrapper, "/usr/bin/bash", "the wrapper before the direct one");
  is(choose(undefined, [wrapper]), direct, "/usr/bin/bash", "a wrapper that does not start");
  writeFileSync(twin, "bash");
  is(choose(), twin, "/usr/bin/sh", "the twin first");
  is(choose(undefined, [twin]), wrapper, "/usr/bin/bash", "a twin that does not start");
  is(choose(direct), direct, "/usr/bin/bash", "GIT_BASH before the twin");
  is(choose(join(dir, "gone.exe")), twin, "/usr/bin/sh", "a GIT_BASH that is not there");
  const wsl = join(dir, "System32", "bash.exe");
  mkdirSync(dirname(wsl));
  writeFileSync(wsl, "wsl");
  is(choose(wsl), twin, "/usr/bin/sh", "a GIT_BASH in no Git, as WSL's");
  is(choose(undefined, [twin, wrapper, direct]), null, null, "none that starts");
});

// The helper reads its environment as it loads, so each case loads it in a fresh Node.
function load(env, code) {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e",
    `const m = await import(${JSON.stringify(new URL("./helpers/bash.mjs", import.meta.url).href)}); ${code}`],
  { encoding: "utf8", env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test("bash helper: GIT_BASH picks the bash to run, also under a script, whatever bash comes first on PATH", {
  skip: skip || (!usesTwin && "only where Git for Windows' sh.exe is in use"),
}, t => {
  const dir = scratch(t), usrBin = dirname(bash);
  writeFileSync(join(dir, "bash"), `#!/usr/bin/sh\necho a competing bash ran\n`);
  for (const own of [join(usrBin, "bash.exe"), join(usrBin, "..", "..", "bin", "bash.exe")]) {
    const got = load({ GIT_BASH: own, PATH: dir + delimiter + process.env.PATH }, `
      const id = 'x=$(readlink /proc/$$/exe); echo $x', run = c => m.runBash(["-c", c], { encoding: "utf8" }).stdout.trim();
      console.log(JSON.stringify([m.bash, m.usesTwin, m.shebang, run(id), run(m.execBash + " -c '" + id + "'")]));`);
    assert.deepEqual(got, [own, false, "#!/usr/bin/env bash", "/usr/bin/bash", "/usr/bin/bash"]);
  }
});

test("bash helper: a BASH_ENV startup file is not read, so one that prints does not hide bash", { skip }, t => {
  const dir = scratch(t), noisy = join(dir, "noisy.sh");
  writeFileSync(noisy, "echo a banner\n");
  assert.deepEqual(load({ BASH_ENV: noisy.replaceAll("\\", "/") },
    'console.log(JSON.stringify([m.bash, m.runBash(["-c", "echo hello"], { encoding: "utf8" }).stdout]))'), [bash, "hello\n"]);
});

test("workflow tests: an inherited BASH_ENV that puts other tools first on PATH reaches neither ao nor codex", { skip }, t => {
  const dir = scratch(t), bin = join(dir, "bin"), hit = join(dir, "hit"), slash = p => p.replaceAll("\\", "/");
  mkdirSync(bin);
  for (const name of ["ao", "codex"]) {
    writeFileSync(join(bin, name), `${shebang}\necho "${name} $*" >> '${slash(hit)}'\n`);
    chmodSync(join(bin, name), 0o755);
  }
  const posixBin = process.platform === "win32" ? runBash(["-c", 'cygpath -u "$1"', "_", bin], { encoding: "utf8" }).stdout.trim() : bin;
  writeFileSync(join(dir, "env.sh"), `PATH='${posixBin}':"$PATH"\n`);
  const env = { ...process.env, BASH_ENV: slash(join(dir, "env.sh")) };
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
