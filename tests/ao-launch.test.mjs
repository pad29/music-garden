// Static contract only: these checks cannot prove AO starts/stops a process,
// navigates its browser, serves this worktree, or isolates concurrent workers.
// The mutations below exercise the same assertions against in-memory copies;
// neither the launch configuration nor any other production file is rewritten.
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";

const launch = JSON.parse(readFileSync(new URL("../.ao/launch.json", import.meta.url), "utf8"));
const browserDoc = readFileSync(new URL("../.claude/skills/work-ticket/browser.md", import.meta.url), "utf8");
const SERVER_SPEC = /^http-server@\d+\.\d+\.\d+$/;

// The commands in the bash block of browser.md's "If `ao preview start` fails" bullet, comments
// stripped — only what a worker would actually run, not an example elsewhere in the doc.
function fallbackCommands(doc) {
  const lines = doc.split(/\r?\n/);
  const bullet = lines.findIndex(line => line.startsWith("- **If `ao preview start` fails**"));
  assert.ok(bullet >= 0, "browser.md keeps its fallback bullet");
  // The list item runs until the first non-blank line indented less than its content (two columns after
  // `- `, as Markdown reads it): a bullet, a heading, text — even one indented a single space.
  const content = lines[bullet].match(/^ *- +/)[0].length;
  let end = lines.findIndex((line, i) => i > bullet && line.trim() !== "" && line.search(/\S/) < content);
  if (end < 0) end = lines.length;
  const item = lines.slice(bullet + 1, end);
  const open = item.findIndex(line => line.trim() === "```bash");
  const close = item.findIndex((line, i) => i > open && line.trim() === "```");
  assert.ok(open >= 0 && close > open, "the fallback bullet has a bash block of its own");
  return item.slice(open + 1, close).map(line => line.replace(/(^|\s)#.*$/, "").trim()).filter(Boolean);
}

function singleConfiguration(value) {
  assert.strictEqual(value.version, 1);
  assert.ok(Array.isArray(value.configurations));
  assert.strictEqual(value.configurations.length, 1, "bare preview start needs exactly one configuration");
  const config = value.configurations[0];
  assert.ok(typeof config.name === "string" && config.name.trim().length > 0);
  assert.strictEqual(config.targetKind, "app");
  return config;
}

function serverContract(config) {
  assert.strictEqual(config.cwd, ".", "resolve the server from the session worktree");
  assert.strictEqual(config.autoPort, true);
  assert.strictEqual(config.runtimeExecutable, "npx");
  const args = config.runtimeArgs;
  assert.ok(Array.isArray(args) && args.every(arg => typeof arg === "string"));
  // npx's own options come before the package; its first positional argument is what it runs.
  assert.strictEqual(args[0], "--yes", "an unattended install must not prompt");
  // Pinned exactly (owner, TUN-72): an empty npx cache would otherwise run whatever the registry serves.
  assert.match(args[1], SERVER_SPEC, "npx runs an exactly pinned http-server");
  // A second http-server spec would be http-server's first positional argument: its document root.
  assert.strictEqual(args.filter(arg => /^http-server(?:@|$)/.test(arg)).length, 1, "one http-server");
  // This checks the documented split-argument form, not every possible CLI spelling.
  for (const [flag, expected] of [["-p", "${PORT}"], ["-a", "127.0.0.1"]]) {
    assert.strictEqual(args.filter(arg => arg === flag).length, 1, `one ${flag} argument`);
    assert.strictEqual(args[args.indexOf(flag) + 1], expected, flag);
  }
  assert.ok(args.includes("-c-1"), "browser checks need uncached source files");
  assert.strictEqual(args.at(-1), ".", "serve the worktree root");
}

function urlContract(config) {
  assert.ok(typeof config.url === "string");
  assert.strictEqual(config.url.split("${PORT}").length, 2, "URL must use the allocated port once");
  const url = new URL(config.url.replace("${PORT}", "54321"));
  assert.strictEqual(url.protocol, "http:");
  assert.strictEqual(url.hostname, "127.0.0.1");
  assert.strictEqual(url.port, "54321");
  assert.strictEqual(url.username, "");
  assert.strictEqual(url.password, "");
}

// The fallback in work-ticket/browser.md serves the worktree when `ao preview start` fails: it must run
// the version AO runs, so a bump that edits one place and not the other fails here.
function fallbackMatches(doc, config) {
  const npx = fallbackCommands(doc).filter(command => /^npx\s/.test(command));
  assert.strictEqual(npx.length, 1, "the fallback runs one npx command");
  const [, yes, spec] = npx[0].split(/\s+/);
  assert.strictEqual(yes, "--yes", "the fallback's install must not prompt either");
  assert.strictEqual(spec, config.runtimeArgs[1], "fallback and launch.json run one spec");
}

function timeoutContract(config) {
  if (Object.hasOwn(config, "readyTimeoutMs")) {
    assert.ok(Number.isInteger(config.readyTimeoutMs));
    assert.ok(config.readyTimeoutMs >= 0 && config.readyTimeoutMs <= 55000);
  }
}

// Faults: add a second configuration; bind publicly; hardcode a URL port;
// exceed AO's timeout range (which invalidates the entire configuration file).
test("AO launch has one app configuration for a bare preview start", () => singleConfiguration(launch));
test("AO server binds loopback using the allocated port and the worktree root", () => serverContract(launch.configurations[0]));
test("AO browser URL uses the server's allocated loopback HTTP origin", () => urlContract(launch.configurations[0]));
test("AO readiness timeout is omitted or within the accepted range", () => timeoutContract(launch.configurations[0]));
// A small browser.md: the fallback bullet, its bash block holding `command` (none if null, no block at
// all if `block` is false), with `before` and `after` lines around the bullet.
function fallbackDoc({ command, block = true, before = [], after = [], eol = "\n" }) {
  return [
    "# Checking the game", "", ...before,
    "- **If `ao preview start` fails** — serve the worktree yourself:",
    ...(block ? ["  ```bash", "  PORT=$((8400 + ${AO_SESSION_ID##*-}))   # first candidate",
      ...(command === null ? [] : [`  ${command}`]), "  ```"] : []),
    "  Stop the server when you are done.", ...after,
    "- AO redacts query values in the URLs it reports.", "",
  ].join(eol);
}

// Faults: the fallback left unpinned, or on the old version after launch.json is bumped; its command
// commented out, or missing while a pinned command survives elsewhere in the doc — after the bullet, or
// as its whole block moved under the next heading, flush left or one space in; its --yes dropped.
test("work-ticket's fallback server runs the same pinned http-server as AO's preview", () => {
  const config = launch.configurations[0];
  fallbackMatches(browserDoc, config);
  const spec = config.runtimeArgs[1];
  const bumped = structuredClone(config);
  bumped.runtimeArgs[1] = "http-server@99.0.0";
  assert.throws(() => fallbackMatches(browserDoc, bumped), { name: "AssertionError" });

  const good = `npx --yes ${spec} -p $PORT -c-1 -a 127.0.0.1 .   # background`;
  const elsewhere = ["", "## Example", "```bash", `npx --yes ${spec} -p 8377 .`, "```", ""];
  for (const doc of [
    fallbackDoc({ command: good }),
    fallbackDoc({ command: good, eol: "\r\n" }),
    fallbackDoc({ command: `npx  --yes   ${spec}   -p $PORT .` }),
    fallbackDoc({ command: good, before: ["```bash", "npx --yes http-server@0.0.1 .", "```", ""] }),
  ]) fallbackMatches(doc, config);
  for (const doc of [
    fallbackDoc({ command: "npx --yes http-server -p $PORT ." }),
    fallbackDoc({ command: "npx --yes http-server@14 -p $PORT ." }),
    fallbackDoc({ command: `# ${good}` }),
    fallbackDoc({ command: null, after: elsewhere }),
    fallbackDoc({ command: null, block: false, after: elsewhere }),
    fallbackDoc({ command: null, block: false, after: elsewhere.map(line => line && ` ${line}`) }),
    fallbackDoc({ command: `npx ${spec} -p $PORT .` }),
  ]) assert.throws(() => fallbackMatches(doc, config), { name: "AssertionError" }, doc);
});

test("AO launch contract rejects representative configuration regressions", () => {
  const cases = [
    [singleConfiguration, value => { value.version = 2; }],
    [singleConfiguration, value => { value.configurations = []; }],
    [singleConfiguration, value => { value.configurations.push(structuredClone(value.configurations[0])); }],
    [serverContract, config => { config.cwd = ".."; }],
    [serverContract, config => { config.autoPort = false; }],
    [serverContract, config => { config.runtimeArgs[config.runtimeArgs.indexOf("-p") + 1] = "8377"; }],
    [serverContract, config => { config.runtimeArgs[config.runtimeArgs.indexOf("-a") + 1] = "0.0.0.0"; }],
    [serverContract, config => { config.runtimeArgs.pop(); }],
    ...["http-server", "http-server@14", "http-server@latest", "http-server@^14.1.1"].map(spec =>
      [serverContract, config => { config.runtimeArgs[1] = spec; }]),
    // npx would run `serve`, passing the pinned spec to it; --yes after the package is the package's.
    [serverContract, config => { config.runtimeArgs.splice(1, 0, "serve"); }],
    [serverContract, config => { config.runtimeArgs.splice(0, 2, config.runtimeArgs[1], "--yes"); }],
    [serverContract, config => { config.runtimeArgs.splice(2, 0, config.runtimeArgs[1]); }],
    [urlContract, config => { config.url = config.url.replace("${PORT}", "8377"); }],
    [urlContract, config => { config.url = config.url.replace("127.0.0.1", "example.com"); }],
    [urlContract, config => { config.url = config.url.replace("http:", "https:"); }],
    ...[-1, 55001, "30000", 1.5, null].map(value => [timeoutContract, config => { config.readyTimeoutMs = value; }]),
  ];
  for (const [check, mutate] of cases) {
    const copy = structuredClone(check === singleConfiguration ? launch : launch.configurations[0]);
    mutate(copy);
    assert.throws(() => check(copy), { name: "AssertionError" }, String(mutate));
  }
  // Both documented endpoints are valid; absence of the field uses AO's default.
  for (const readyTimeoutMs of [0, 30000, 55000]) timeoutContract({ readyTimeoutMs });
});
