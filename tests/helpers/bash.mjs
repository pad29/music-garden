// The bash the workflow-script tests run (TUN-170). On Linux and macOS: `bash`. On Windows: Git's own
// bash, never the WSL `bash.exe` that PATH may offer first — found from `git --exec-path`
// (<git>/<mingw64 or ucrt64>/libexec/git-core), so wherever Git is installed.
//
// Git for Windows ships its bash twice, as usr/bin/bash.exe and usr/bin/sh.exe, byte for byte the same.
// On the owner's machine starting and forking the first is many times slower than the second (cause not
// found), which made these tests take 40 minutes under load. So where the two files are identical the
// tests run sh.exe under the name `bash`: bash decides by that name (argv[0]) whether to be sh, so this
// is bash in bash mode (tests/bash-helper.test.mjs).
// GIT_BASH=<path to a Git's bash.exe> runs that one instead, exactly as it is.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, delimiter, dirname, join } from "node:path";

// A startup file could put real tools ahead of the sandboxes' fakes, or print into a test's output. Every
// bash here, the probe below included, inherits this process's environment.
delete process.env.BASH_ENV;

// usr/bin/sh.exe of this Git, or null where it is missing, unreadable or not the same program as bash.exe.
export function twinOf(usrBin) {
  const sh = join(usrBin, "sh.exe");
  try { return readFileSync(sh).equals(readFileSync(join(usrBin, "bash.exe"))) ? sh : null; } catch { return null; }
}

// The first of these that works, as { exe, usrBin, image }: GIT_BASH, then for each Git its twin, its
// bin/bash.exe and its usr/bin/bash.exe. `usrBin` goes first on PATH, and `image` is what a script under it
// runs as bash — by its full path inside the same Git, so nothing on PATH can stand in for it. WSL's
// bash.exe has no usr/bin beside it, so it is never taken. works(exe) starts one.
export function chooseWindowsBash({ gitBash, roots, works }) {
  const all = [gitBash, ...roots.flatMap(r => [twinOf(join(r, "usr", "bin")), join(r, "bin", "bash.exe"), join(r, "usr", "bin", "bash.exe")])];
  for (const exe of all.filter(Boolean)) {
    const direct = /[\\/]usr[\\/]bin$/i.test(dirname(exe));
    const usrBin = direct ? dirname(exe) : join(dirname(exe), "..", "usr", "bin");
    if (!existsSync(exe) || !existsSync(join(usrBin, "bash.exe")) || !works(exe)) continue;
    return { exe, usrBin, image: "/usr/bin/" + (direct ? basename(exe).replace(/\.exe$/i, "") : "bash") };
  }
  return null;
}

// What `$BASH` is in the bash that `exe` starts, or null if it does not start.
function probe(exe) {
  const r = spawnSync(exe, ["-c", 'echo "$BASH"'], { encoding: "utf8", argv0: "bash" });
  return r.status === 0 && r.stdout.trim() || null;
}

function find() {
  if (process.platform !== "win32") {
    const image = probe("bash");
    return image && { exe: "bash", image };
  }
  const git = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
  const roots = [git.status === 0 && join(git.stdout.trim(), "..", "..", ".."), "C:/Program Files/Git"].filter(Boolean);
  return chooseWindowsBash({ gitBash: process.env.GIT_BASH, roots, works: probe });
}
const found = find();

// null when there is no bash: the tests skip.
export const bash = found && found.exe;
export const usesTwin = !!found && basename(found.exe).toLowerCase() === "sh.exe";
if (found) {
  if (found.usrBin) process.env.PATH = found.usrBin + delimiter + process.env.PATH;
  process.env.TEST_BASH = found.image;                 // for execBash; every sandbox inherits it
}

// Start bash from Node: always under the name `bash`.
export const runBash = (args, options = {}) => spawnSync(bash, args, { argv0: "bash", ...options });
export const startBash = (args, options = {}) => spawn(bash, args, { argv0: "bash", ...options });
// The same bash from inside a script, in place of `exec "$BASH"`, which names bash.exe. It replaces the
// shell it runs in: wrap it in ( … ) where the script goes on.
export const execBash = 'exec -a bash "$TEST_BASH"';
// First lines of a fake command. A #! line cannot choose the name, so sh.exe is told to be bash there.
export const shebang = usesTwin ? "#!/usr/bin/sh\nset +o posix" : "#!/usr/bin/env bash";
