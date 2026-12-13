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
const serverIndex = args => args.findIndex(arg => arg.startsWith("http-server"));

// The specs of every `npx … http-server…` command in a doc, in order.
function npxServerSpecs(text) {
  return [...text.matchAll(/\bnpx(?: +--?[\w-]+)* +(http-server\S*)/g)].map(match => match[1]);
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
  assert.ok(args.includes("--yes"), "an unattended install must not prompt");
  // Pinned exactly (owner, TUN-72): an empty npx cache would otherwise run whatever the registry serves.
  assert.strictEqual(args.filter(arg => SERVER_SPEC.test(arg)).length, 1, "one exactly pinned http-server");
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
  const specs = npxServerSpecs(doc);
  assert.ok(specs.length > 0, "browser.md's fallback runs http-server through npx");
  const launched = config.runtimeArgs[serverIndex(config.runtimeArgs)];
  for (const spec of specs) assert.strictEqual(spec, launched, "fallback and launch.json run one spec");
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
// Faults: the fallback left unpinned, or left on the old version after launch.json is bumped.
test("work-ticket's fallback server runs the same pinned http-server as AO's preview", () => {
  fallbackMatches(browserDoc, launch.configurations[0]);
  const spec = launch.configurations[0].runtimeArgs[serverIndex(launch.configurations[0].runtimeArgs)];
  const bumped = structuredClone(launch.configurations[0]);
  bumped.runtimeArgs[serverIndex(bumped.runtimeArgs)] = "http-server@99.0.0";
  for (const [doc, config] of [
    [browserDoc.replaceAll(spec, "http-server"), launch.configurations[0]],
    [browserDoc.replaceAll(spec, "http-server@14"), launch.configurations[0]],
    [browserDoc, bumped],
    [browserDoc.replaceAll(/npx[^\n]*http-server\S*/g, "serve the worktree"), launch.configurations[0]],
  ]) assert.throws(() => fallbackMatches(doc, config), { name: "AssertionError" });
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
      [serverContract, config => { config.runtimeArgs[serverIndex(config.runtimeArgs)] = spec; }]),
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
