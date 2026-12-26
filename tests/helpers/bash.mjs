// The bash the workflow-script tests run (TUN-170). On Linux and macOS: `bash`. On Windows: Git's own
// bash, never the WSL `bash.exe` that PATH may offer first — found from `git --exec-path`
// (<git>/<mingw64 or ucrt64>/libexec/git-core), so wherever Git is installed.
//
// Git for Windows ships its bash twice, as usr/bin/bash.exe and usr/bin/sh.exe, byte for byte the same.
// On the owner's machine every start and fork of the first is held for 0.1–0.3 s (the second is not),
// which made these tests take 40 minutes. So where the two files are identical the tests run sh.exe
// under the name `bash`: bash decides by that name (argv[0]) whether to be sh, so this is bash in bash
// mode — `BASH_VERSION`, `$BASH` and POSIX mode as if bash.exe had been run (tests/bash-helper.test.mjs).
// GIT_BASH=<path to a bash.exe> runs that one instead, exactly as it is.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, join } from "node:path";

const windows = process.platform === "win32";

// usr/bin/sh.exe of this Git, or null where it is missing or is not the same program as its bash.exe.
export function twinOf(usrBin) {
  const [sh, own] = [join(usrBin, "sh.exe"), join(usrBin, "bash.exe")];
  return existsSync(sh) && existsSync(own) && readFileSync(sh).equals(readFileSync(own)) ? sh : null;
}

// { exe, image, usrBin }: what Node starts; the same program as a script under it names it; and the
// folder to add to PATH when exe is not Git's bin/bash.exe, whose job that is.
function find() {
  const works = c => {
    const r = spawnSync(c, ["-c", 'echo "ok $BASH"'], { encoding: "utf8", argv0: "bash" });
    return r.status === 0 && r.stdout.startsWith("ok ") ? r.stdout.trim().slice(3) : null;
  };
  if (!windows) return works("bash") ? { exe: "bash", image: works("bash") } : null;
  const git = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
  const root = git.status === 0 ? join(git.stdout.trim(), "..", "..", "..") : "C:/Program Files/Git";
  const usrBin = join(root, "usr", "bin");
  const sh = !process.env.GIT_BASH && twinOf(usrBin);
  if (sh && works(sh)) return { exe: sh, image: "/usr/bin/sh", usrBin };
  for (const exe of [process.env.GIT_BASH, join(root, "bin", "bash.exe"), "C:/Program Files/Git/bin/bash.exe"]) {
    const image = exe && existsSync(exe) && works(exe);
    if (image) return { exe, image };
  }
  return null;
}
const found = find();

// null when there is no bash: the tests skip.
export const bash = found && found.exe;
export const usesTwin = !!(found && found.usrBin);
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
