const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const cli = require("../src/cli");

test("runtime detection covers macos, linux, windows, and wsl", () => {
  assert.equal(cli.detectRuntime({ platform: "darwin" }), "macos");
  assert.equal(cli.detectRuntime({ platform: "linux", isWsl: false }), "linux");
  assert.equal(cli.detectRuntime({ platform: "linux", isWsl: true }), "wsl");
  assert.equal(cli.detectRuntime({ platform: "win32" }), "windows");
});

test("macos runtime uses native Cursor and WakaTime paths", () => {
  const home = path.join(os.tmpdir(), "cursor-wakatime-mac-home");
  const homebrewCli = ["/opt/homebrew/bin/wakatime-cli", "/usr/local/bin/wakatime-cli"].find((candidate) => fs.existsSync(candidate));
  const expectedWakatimeCli = homebrewCli || path.join(home, ".wakatime", "wakatime-cli");

  const paths = cli.resolveRuntimePaths({
    platform: "darwin",
    homeDir: home,
  });

  assert.equal(paths.runtime, "macos");
  assert.equal(paths.cursorHooks, path.join(home, ".cursor", "hooks.json"));
  assert.equal(paths.cursorWindowsHooks, null);
  assert.equal(paths.wakatimeCli, expectedWakatimeCli);
  assert.equal(paths.wakatimeConfig, path.join(home, ".wakatime.cfg"));
  assert.equal(cli.toHeartbeatPath("/Users/example/project/app.js", paths), "/Users/example/project/app.js");
});

test("native linux runtime uses native Cursor and WakaTime paths", () => {
  const home = path.join(os.tmpdir(), "cursor-wakatime-linux-home");
  const paths = cli.resolveRuntimePaths({
    platform: "linux",
    isWsl: false,
    homeDir: home,
  });

  assert.equal(paths.runtime, "linux");
  assert.equal(paths.cursorHooks, path.join(home, ".cursor", "hooks.json"));
  assert.equal(paths.cursorWindowsHooks, null);
  assert.equal(paths.wakatimeConfig, path.join(home, ".wakatime.cfg"));
});

test("native runtime resolves WakaTime CLI from PATH before platform fallback", () => {
  const home = path.join(os.tmpdir(), "cursor-wakatime-path-home");
  const bin = path.join(os.tmpdir(), "cursor-wakatime-path-bin");
  const wakatimeCli = path.join(bin, "wakatime-cli");
  const staleWakatimeCli = path.join(home, ".wakatime", "wakatime-cli-darwin-arm64");
  const previousPath = process.env.PATH;

  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(wakatimeCli, "#!/bin/sh\n");
  fs.chmodSync(wakatimeCli, 0o755);
  fs.mkdirSync(path.dirname(staleWakatimeCli), { recursive: true });
  fs.writeFileSync(staleWakatimeCli, "");
  process.env.PATH = bin;

  try {
    const paths = cli.resolveRuntimePaths({
      platform: "darwin",
      homeDir: home,
      arch: "arm64",
    });

    assert.equal(paths.wakatimeCli, wakatimeCli);
  } finally {
    process.env.PATH = previousPath;
  }
});

test("wsl runtime keeps Windows WakaTime paths and installs both Cursor hook files", () => {
  const home = path.join(os.tmpdir(), "cursor-wakatime-wsl-home");
  const paths = cli.resolveRuntimePaths({
    platform: "linux",
    isWsl: true,
    homeDir: home,
    windowsHome: {
      win: "C:\\Users\\User",
      wsl: "/mnt/c/Users/User",
    },
    distro: "Ubuntu",
  });

  assert.equal(paths.runtime, "wsl");
  assert.equal(paths.cursorHooks, path.join(home, ".cursor", "hooks.json"));
  assert.equal(paths.cursorWindowsHooks, "/mnt/c/Users/User/.cursor/hooks.json");
  assert.equal(paths.wakatimeCli, "/mnt/c/Users/User/.wakatime/wakatime-cli-windows-amd64.exe");
  assert.equal(paths.wakatimeConfig, "C:\\Users\\User\\.wakatime.cfg");
  assert.equal(paths.queueFile, path.join(home, ".wakatime", "cursor-agent-wakatime-turns", "events.jsonl"));
  assert.equal(cli.toHeartbeatPath("/home/user/project/app.js", paths), "\\\\wsl.localhost\\Ubuntu\\home\\user\\project\\app.js");
});

test("wsl setup checks read Windows config through the mounted host path", () => {
  assert.equal(cli.toReadableHostPath("C:\\Users\\User\\.wakatime.cfg"), "/mnt/c/Users/User/.wakatime.cfg");
});

test("windows runtime uses native Windows paths and hook shape", () => {
  const paths = cli.resolveRuntimePaths({
    platform: "win32",
    windowsHome: {
      win: "C:\\Users\\User",
      wsl: "/mnt/c/Users/User",
    },
  });

  assert.equal(paths.runtime, "windows");
  assert.equal(paths.cursorHooks, "C:\\Users\\User\\.cursor\\hooks.json");
  assert.equal(paths.cursorWindowsHooks, null);
  assert.equal(paths.wakatimeCli, "C:\\Users\\User\\.wakatime\\wakatime-cli-windows-amd64.exe");
  assert.equal(paths.wakatimeConfig, "C:\\Users\\User\\.wakatime.cfg");
});

test("hook matching replaces old installs from different package paths", () => {
  assert.equal(cli.isOurWslHookEntry({
    command: "node '/tmp/local/cursor-agent-wakatime/bin/cursor-agent-wakatime.js' hook-wsl",
  }), true);
  assert.equal(cli.isOurWslHookEntry({
    command: "node '/usr/local/lib/node_modules/cursor-agent-wakatime/bin/cursor-agent-wakatime.js' hook-wsl",
  }), true);
  assert.equal(cli.isOurWindowsHookEntry({
    command: '& "C:\\Program Files\\nodejs\\node.exe" "\\\\wsl.localhost\\Ubuntu\\repo\\cursor-agent-wakatime\\bin\\cursor-agent-wakatime.js" hook-windows',
  }), true);
  assert.equal(cli.isOurWslHookEntry({
    command: "node '/tmp/other-tool/bin/other-tool.js' hook-wsl",
  }), false);
});

test("wsl runtime accepts WAKATIME_CLI_PATH override", () => {
  const previous = process.env.WAKATIME_CLI_PATH;
  process.env.WAKATIME_CLI_PATH = "/custom/wakatime-cli";

  try {
    const paths = cli.resolveRuntimePaths({
      platform: "linux",
      isWsl: true,
      windowsHome: {
        win: "C:\\Users\\User",
        wsl: "/mnt/c/Users/User",
      },
    });

    assert.equal(paths.wakatimeCli, "/custom/wakatime-cli");
  } finally {
    if (previous === undefined) {
      delete process.env.WAKATIME_CLI_PATH;
    } else {
      process.env.WAKATIME_CLI_PATH = previous;
    }
  }
});

test("parseOptions keeps command flags out of positional arguments", () => {
  const options = cli.parseOptions(["--skip-checks", "extra"]);

  assert.equal(options.skipChecks, true);
  assert.deepEqual(options.rest, ["extra"]);
});

test("buildPluginString uses the WakaTime Cursor Agent identity", () => {
  const packageJson = require("../package.json");

  assert.equal(cli.buildPluginString(), `cursor-agent/${packageJson.version}`);
});

test("buildPluginString supports explicit identity overrides", () => {
  const packageJson = require("../package.json");

  assert.equal(cli.buildPluginString({
    editorName: "cursor",
    pluginName: "cursor-agent-wakatime",
  }), `cursor/1.0.0 cursor-agent-wakatime/${packageJson.version}`);
});

test("filterTrackableFiles keeps only existing files inside the project", () => {
  const cwd = path.join(os.tmpdir(), "cursor-wakatime-filter-project");
  const sourceFile = path.join(cwd, "src", "cli.js");
  const nestedDir = path.join(cwd, "src", "folder.js");
  const outsideFile = path.join(os.tmpdir(), "cursor-wakatime-outside.js");

  fs.mkdirSync(path.dirname(sourceFile), { recursive: true });
  fs.mkdirSync(nestedDir, { recursive: true });
  fs.writeFileSync(sourceFile, "");
  fs.writeFileSync(outsideFile, "");

  const files = cli.filterTrackableFiles([
    { path: sourceFile, isWrite: true },
    { path: nestedDir, isWrite: true },
    { path: outsideFile, isWrite: false },
    { path: path.join(cwd, "missing.js"), isWrite: false },
  ], cwd);

  assert.deepEqual(files, [
    { path: sourceFile, isWrite: true },
  ]);
});

test("extractEditedFilesFromHookPayload captures afterFileEdit paths", () => {
  const cwd = path.join(os.tmpdir(), "cursor-wakatime-after-file-edit-project");
  const sourceFile = path.join(cwd, "src", "cli.js");

  assert.deepEqual(cli.extractEditedFilesFromHookPayload({
    hook_event_name: "afterFileEdit",
    file_path: "src/cli.js",
  }, cwd), [
    { path: sourceFile, isWrite: true },
  ]);
});

test("extractEditedFilesFromHookPayload only accepts write postToolUse tools", () => {
  const cwd = path.join(os.tmpdir(), "cursor-wakatime-post-tool-use-project");
  const sourceFile = path.join(cwd, "src", "cli.js");

  assert.deepEqual(cli.extractEditedFilesFromHookPayload({
    hook_event_name: "postToolUse",
    tool_name: "Edit",
    tool_input: { file_path: "src/cli.js" },
  }, cwd), [
    { path: sourceFile, isWrite: true },
  ]);

  assert.deepEqual(cli.extractEditedFilesFromHookPayload({
    hook_event_name: "postToolUse",
    tool_name: "Read",
    tool_input: { file_path: "src/cli.js" },
  }, cwd), []);
});

test("install writes response and structured edit hooks", () => {
  const home = path.join(os.tmpdir(), "cursor-wakatime-install-home");
  const wakatimeCli = path.join(home, ".wakatime", "wakatime-cli");
  const wakatimeConfig = path.join(home, ".wakatime.cfg");
  const cursorHooks = path.join(home, ".cursor", "hooks.json");

  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(wakatimeCli), { recursive: true });
  fs.writeFileSync(wakatimeCli, "");
  fs.writeFileSync(wakatimeConfig, "");

  const originalLog = console.log;
  console.log = () => {};

  try {
    cli.install({
      homeDir: home,
      cursorHooks,
      wakatimeCli,
      wakatimeConfig,
      platform: "darwin",
    });
  } finally {
    console.log = originalLog;
  }

  const hooks = JSON.parse(fs.readFileSync(cursorHooks, "utf8")).hooks;
  const command = hooks.afterAgentResponse[0].command;
  const configFile = path.join(home, ".wakatime", "cursor-agent-wakatime.config.json");

  assert.equal(hooks.afterAgentResponse.length, 1);
  assert.equal(hooks.afterFileEdit.length, 1);
  assert.equal(hooks.postToolUse.length, 1);
  assert.equal(cli.isOurWslHookEntry(hooks.afterAgentResponse[0]), true);
  assert.match(command, /--state-file/);
  assert.match(command, /--queue-file/);
  assert.match(command, /--config-file/);
  assert.match(command, /--cursor-log/);
  assert.deepEqual(JSON.parse(fs.readFileSync(configFile, "utf8")), {
    debug: false,
    maxFileHeartbeats: 30,
  });
});

test("wsl install writes explicit Windows hook paths and config", () => {
  const home = path.join(os.tmpdir(), "cursor-wakatime-wsl-install-home");
  const windowsHome = path.join(os.tmpdir(), "cursor-wakatime-wsl-install-windows");
  const cursorHooks = path.join(home, ".cursor", "hooks.json");
  const cursorWindowsHooks = path.join(windowsHome, ".cursor", "hooks.json");

  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(windowsHome, { recursive: true, force: true });

  const originalLog = console.log;
  console.log = () => {};

  try {
    cli.install({
      homeDir: home,
      cursorHooks,
      cursorWindowsHooks,
      windowsHome: {
        win: "C:\\Users\\User",
        wsl: windowsHome,
      },
      platform: "linux",
      isWsl: true,
      skipChecks: true,
    });
  } finally {
    console.log = originalLog;
  }

  const windowsHooks = JSON.parse(fs.readFileSync(cursorWindowsHooks, "utf8")).hooks;
  const windowsCommand = windowsHooks.afterAgentResponse[0].command;
  const windowsConfigFile = path.join(windowsHome, ".wakatime", "cursor-agent-wakatime.config.json");

  assert.equal(cli.isOurWindowsHookEntry(windowsHooks.afterAgentResponse[0]), true);
  assert.match(windowsCommand, /--state-file "C:\\Users\\User\\\.wakatime\\cursor-agent-wakatime\.json"/);
  assert.match(windowsCommand, /--queue-file "C:\\Users\\User\\\.wakatime\\cursor-agent-wakatime-turns\\events\.jsonl"/);
  assert.match(windowsCommand, /--config-file "C:\\Users\\User\\\.wakatime\\cursor-agent-wakatime\.config\.json"/);
  assert.match(windowsCommand, /--cursor-windows-log "C:\\Users\\User\\\.cursor\\cursor-agent-wakatime\.log"/);
  assert.deepEqual(JSON.parse(fs.readFileSync(windowsConfigFile, "utf8")), {
    debug: false,
    maxFileHeartbeats: 30,
  });
});

test("install writes hooks even when setup validation warns", () => {
  const home = path.join(os.tmpdir(), "cursor-wakatime-install-warning-home");
  const cursorHooks = path.join(home, ".cursor", "hooks.json");
  const originalLog = console.log;
  const originalWarn = console.warn;
  const warnings = [];

  console.log = () => {};
  console.warn = (message) => warnings.push(message);

  try {
    cli.install({
      homeDir: home,
      cursorHooks,
      wakatimeCli: path.join(home, ".wakatime", "missing-cli"),
      wakatimeConfig: path.join(home, ".wakatime.cfg"),
      platform: "darwin",
    });
  } finally {
    console.log = originalLog;
    console.warn = originalWarn;
  }

  const hooks = JSON.parse(fs.readFileSync(cursorHooks, "utf8")).hooks;

  assert.match(warnings.join("\n"), /Setup check failed/);
  assert.equal(hooks.afterAgentResponse.length, 1);
  assert.equal(hooks.afterFileEdit.length, 1);
  assert.equal(hooks.postToolUse.length, 1);
});

test("install enables WakaTime global AI transcript sync", () => {
  const home = path.join(os.tmpdir(), "cursor-wakatime-ai-sync-home");
  const wakatimeCli = path.join(home, ".wakatime", "wakatime-cli");
  const wakatimeConfig = path.join(home, ".wakatime.cfg");
  const cursorHooks = path.join(home, ".cursor", "hooks.json");
  const originalLog = console.log;

  fs.rmSync(home, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(wakatimeCli), { recursive: true });
  fs.writeFileSync(wakatimeCli, "");
  fs.writeFileSync(wakatimeConfig, "[settings]\napi_key = test\nsync_ai_disabled = true\n");
  console.log = () => {};

  try {
    cli.install({
      homeDir: home,
      cursorHooks,
      wakatimeCli,
      wakatimeConfig,
      platform: "darwin",
    });
  } finally {
    console.log = originalLog;
  }

  assert.equal(cli.isWakatimeAiSyncDisabled({ wakatimeConfig }), false);
  assert.match(fs.readFileSync(wakatimeConfig, "utf8"), /sync_ai_disabled = false/);
  assert.doesNotThrow(() => cli.validateSetup({
    wakatimeCli,
    wakatimeConfig,
    runtime: "macos",
  }));
});

test("Linux CLI discovery selects architecture binaries and excludes Darwin binaries", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cursor-linux-arch-"));
  const previousPath = process.env.PATH;
  const previousCli = process.env.WAKATIME_CLI_PATH;
  process.env.PATH = "";
  delete process.env.WAKATIME_CLI_PATH;
  try {
    const dir = path.join(home, ".wakatime");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "wakatime-cli-darwin-arm64"), "");
    for (const [arch, name] of [["x64", "amd64"], ["arm64", "arm64"], ["ia32", "386"], ["arm", "arm"]]) {
      const options = { platform: "linux", isWsl: false, arch, homeDir: home };
      const binary = path.join(dir, `wakatime-cli-linux-${name}`);
      assert.equal(cli.resolveRuntimePaths(options).wakatimeCli, binary);
      fs.writeFileSync(binary, "");
      const paths = cli.resolveRuntimePaths(options);
      assert.equal(paths.wakatimeCli, binary);
      assert.equal(paths.cursorWindowsHooks, null);
      assert.equal(cli.toHeartbeatPath("/home/user/project/main.js", paths), "/home/user/project/main.js");
      fs.unlinkSync(binary);
    }
    const generic = path.join(dir, "wakatime-cli");
    fs.writeFileSync(generic, "");
    assert.equal(cli.resolveRuntimePaths({ platform: "linux", isWsl: false, homeDir: home }).wakatimeCli, generic);
  } finally {
    process.env.PATH = previousPath;
    if (previousCli === undefined) delete process.env.WAKATIME_CLI_PATH;
    else process.env.WAKATIME_CLI_PATH = previousCli;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("native installed hooks preserve CLI overrides and send Linux file/project heartbeats", () => {
  const { spawnSync } = require("node:child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cursor-native-e2e-"));
  const project = path.join(home, "project with spaces");
  const binary = path.join(home, "capture-cli");
  const capture = path.join(home, "heartbeats.jsonl");
  const config = path.join(home, "custom config.cfg");
  fs.mkdirSync(project);
  const source = path.join(project, "main.js");
  fs.writeFileSync(source, "export {};\n");
  fs.writeFileSync(config, "[settings]\napi_key = test\n");
  fs.writeFileSync(binary, `#!${process.execPath}\nrequire('node:fs').appendFileSync(${JSON.stringify(capture)}, JSON.stringify(process.argv.slice(2)) + '\\n');\n`, { mode: 0o755 });
  const options = { platform: "linux", isWsl: false, homeDir: home, wakatimeCli: binary, wakatimeConfig: config };
  const paths = cli.resolveRuntimePaths(options);
  const originalLog = console.log;
  console.log = () => {};
  try {
    cli.install(options);
    cli.install(options);
    const hooks = JSON.parse(fs.readFileSync(paths.cursorHooks, "utf8")).hooks;
    assert.equal(hooks.afterAgentResponse.length, 1);
    assert.equal(hooks.afterFileEdit.length, 1);
    assert.equal(hooks.postToolUse.length, 1);
    assert.equal(hooks.beforeSubmitPrompt.length, 1);
    assert.equal(hooks.stop.length, 1);
    const base = { conversation_id: "c", generation_id: "g", workspace_roots: [project] };
    const invoke = (event, payload) => {
      const result = spawnSync("/bin/sh", ["-c", hooks[event][0].command], {
        input: JSON.stringify({ ...base, ...payload, hook_event_name: event }), encoding: "utf8", cwd: home,
        env: { ...process.env, CURSOR_PROJECT_DIR: "", WAKATIME_CLI_PATH: "/missing/cli" },
      });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), event === "beforeSubmitPrompt" ? { continue: true } : {});
    };
    invoke("afterFileEdit", { file_path: source });
    assert.equal(fs.existsSync(capture), false);
    invoke("afterAgentResponse", {});
    let calls = fs.readFileSync(capture, "utf8").trim().split("\n").map(JSON.parse);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][calls[0].indexOf("--entity") + 1], source);
    assert.equal(calls[0][calls[0].indexOf("--project-folder") + 1], project);
    assert.equal(calls[0][calls[0].indexOf("--config") + 1], config);
    assert.equal(calls[0][calls[0].indexOf("--plugin") + 1], `cursor-agent/${require("../package.json").version}`);
    assert.ok(calls[0].includes("--write"));
    invoke("afterAgentResponse", { generation_id: "next" });
    calls = fs.readFileSync(capture, "utf8").trim().split("\n").map(JSON.parse);
    assert.equal(calls.length, 2);
    assert.equal(calls[1][calls[1].indexOf("--entity") + 1], project);
    assert.equal(calls[1][calls[1].indexOf("--entity-type") + 1], "app");
    invoke("afterAgentResponse", { generation_id: "next" });
    assert.equal(fs.readFileSync(capture, "utf8").trim().split("\n").length, 2);

    invoke("beforeSubmitPrompt", { conversation_id: "span", prompt: "hi" });
    invoke("stop", { conversation_id: "span", status: "completed" });
    const deadline = Date.now() + 3000;
    const findSpanCall = () => fs.readFileSync(capture, "utf8").trim().split("\n").map(JSON.parse).find((args) => args.includes("--extra-heartbeats"));
    while (!findSpanCall() && Date.now() < deadline) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
    const spanCall = findSpanCall();
    assert.ok(spanCall, "stop after beforeSubmitPrompt sends a span heartbeat");
    assert.equal(spanCall[spanCall.indexOf("--project") + 1], path.basename(project));
    assert.equal(spanCall[spanCall.indexOf("--category") + 1], "ai coding");
    assert.ok(Number(spanCall[spanCall.indexOf("--time") + 1]) > 0);
  } finally {
    console.log = originalLog;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("native WakaTime command options support explicit paths", () => {
  assert.equal(cli.parseOptions(["--wakatime-cli", "/custom/cli"]).wakatimeCli, "/custom/cli");
  assert.equal(cli.parseOptions(["--wakatime-config=/custom/config"]).wakatimeConfig, "/custom/config");
  assert.throws(() => cli.parseOptions(["--wakatime-cli"]), /Missing value/);
});

test("send-span sends a finished span through wakatime-cli and waits for it", () => {
  const { spawnSync } = require("node:child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cursor-send-span-"));
  const project = path.join(home, "proj");
  const binary = path.join(home, "capture-cli");
  const capture = path.join(home, "calls.jsonl");
  fs.mkdirSync(project);
  fs.writeFileSync(binary, `#!${process.execPath}\nconst fs=require('node:fs');fs.appendFileSync(${JSON.stringify(capture)}, JSON.stringify({args:process.argv.slice(2),stdin:fs.readFileSync(0,'utf8')}) + '\\n');\n`, { mode: 0o755 });
  const bin = path.join(__dirname, "..", "bin", "cursor-agent-wakatime.js");
  const run = (args) => spawnSync(process.execPath, [bin, "send-span", ...args], {
    encoding: "utf8", env: { ...process.env, HOME: home, WAKATIME_CLI_PATH: binary },
  });
  try {
    const sent = run(["--start", "1000", "--end", "1600", "--cwd", project]);
    assert.equal(sent.status, 0, sent.stderr);
    assert.equal(JSON.parse(sent.stdout).beats, 6);
    const [call] = fs.readFileSync(capture, "utf8").trim().split("\n").map(JSON.parse);
    assert.equal(call.args[call.args.indexOf("--time") + 1], "1600");
    assert.equal(call.args[call.args.indexOf("--project") + 1], "proj");
    assert.deepEqual(JSON.parse(call.stdin).map((beat) => beat.time), [1000, 1120, 1240, 1360, 1480]);

    assert.equal(run(["--start", "1000", "--end", "1600", "--cwd", project, "--dry-run"]).status, 0);
    assert.equal(run(["--start", "0", "--end", "21601", "--cwd", project]).status, 1);
    assert.equal(run(["--start", "1000", "--cwd", project]).status, 1);
    assert.equal(fs.readFileSync(capture, "utf8").trim().split("\n").length, 1);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
