// helpers/bash.mjs (TUN-170): the workflow-script tests must run the bash a session runs, in bash mode,
// whichever of Git for Windows' two copies of it is started.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bash, execBash, runBash, shebang, twinOf, usesTwin } from "./helpers/bash.mjs";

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

test("bash helper: sh.exe stands in for bash.exe only when it is there and is the same program", t => {
  const dir = scratch(t);
  assert.equal(twinOf(dir), null, "neither");
  writeFileSync(join(dir, "bash.exe"), "one");
  assert.equal(twinOf(dir), null, "no sh.exe");
  writeFileSync(join(dir, "sh.exe"), "two");
  assert.equal(twinOf(dir), null, "another program");
  writeFileSync(join(dir, "sh.exe"), "one");
  assert.equal(twinOf(dir), join(dir, "sh.exe"));
});

test("bash helper: GIT_BASH picks the bash to run, as it is", {
  skip: skip || (!usesTwin && "only where Git for Windows' sh.exe is in use"),
}, () => {
  const own = join(bash, "..", "..", "..", "bin", "bash.exe");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e",
    `const m = await import(${JSON.stringify(new URL("./helpers/bash.mjs", import.meta.url).href)});
     console.log(JSON.stringify([m.bash, m.usesTwin, m.shebang]));`],
  { encoding: "utf8", env: { ...process.env, GIT_BASH: own } });
  assert.deepEqual(JSON.parse(r.stdout), [own, false, "#!/usr/bin/env bash"], r.stderr);
});
