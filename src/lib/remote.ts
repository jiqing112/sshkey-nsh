// 远程主机操作：连接、推送公钥、撤销公钥、免密测试、诊断。
// 认证：密码经 SSH_ASKPASS 注入；密钥走 -i 与 BatchMode。
import fs from "fs/promises";
import { join } from "path";
import processApi from "process";
import { describeError } from "./keys";
import { logInfo } from "./log";
import { appDataDir, backupsDir, timestamp } from "./paths";

export type SshAuth = { kind: "password"; password: string } | { kind: "key"; keyPath: string };

export interface SshTarget {
  host: string;
  port: number;
  user: string;
}

export interface SshOutcome {
  ok: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
  reason: string;
}

const isWindows = processApi.platform === "windows";
const isUnix = processApi.platform === "macos" || processApi.platform === "linux";

/** 输入校验：host/user/port 只允许安全字符（会拼入终端命令，必须收紧）。 */
export function validateTarget(target: { host: string; port: string; user: string }): string | null {
  if (!/^[A-Za-z0-9._-]+$/.test(target.host.trim())) return "主机地址格式不正确";
  if (!/^[A-Za-z0-9._-]+$/.test(target.user.trim())) return "用户名格式不正确";
  const port = Number(target.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "端口须为 1–65535";
  return null;
}

function sshArgs(target: SshTarget, auth: SshAuth, remoteCommand: string, timeoutSec = 8, hostChecking: "accept-new" | "yes" = "accept-new"): string[] {
  const args = [
    "-p",
    String(target.port),
    "-o",
    `ConnectTimeout=${timeoutSec}`,
    "-o",
    `StrictHostKeyChecking=${hostChecking}`,
  ];
  if (auth.kind === "key") {
    args.push("-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-i", auth.keyPath);
  } else {
    args.push(
      "-o",
      "PubkeyAuthentication=no",
      "-o",
      "PreferredAuthentications=password,keyboard-interactive",
      "-o",
      "NumberOfPasswordPrompts=1"
    );
  }
  args.push(`${target.user}@${target.host}`, remoteCommand);
  return args;
}

function mapSshFailure(code: number | null, stderr: string, error: unknown): string {
  const s = stderr.toLowerCase();
  if (error && typeof error === "object" && (error as { code?: string }).code === "ETIMEDOUT") return "连接超时";
  const errCode = (error as { code?: string } | undefined)?.code;
  if (errCode === "ENOENT") return "本机未找到 ssh 命令";
  if (errCode === "ERR_ACCESS_DENIED") return "未获 process 能力授权";
  if (s.includes("permission denied")) return "认证失败：密码或私钥不被接受";
  if (s.includes("host key verification failed")) return "known_hosts 校验失败";
  if (s.includes("identification has changed")) return "远程主机密钥变更，被 known_hosts 拦截";
  if (s.includes("unprotected private key") || s.includes("bad permissions")) return "私钥文件权限过宽，被 ssh 拒绝";
  if (s.includes("no such file or directory") && s.includes("load key")) return "私钥文件不存在";
  if (s.includes("invalid format")) return "私钥格式无效";
  if (s.includes("connection refused")) return "连接被拒绝（端口未开放）";
  if (s.includes("connection timed out")) return "连接超时";
  if (s.includes("could not resolve hostname")) return "主机名无法解析";
  if (code !== null && code !== 0) return `远程命令退出码 ${code}`;
  return "未知错误";
}

async function runSsh(target: SshTarget, auth: SshAuth, remoteCommand: string, timeoutMs = 20000): Promise<SshOutcome> {
  return runSshArgs(sshArgs(target, auth, remoteCommand), timeoutMs);
}

/** 严格 known_hosts 校验的探测连接（诊断用）。 */
function runSshHostStrict(target: SshTarget, auth: SshAuth, timeoutMs = 15000): Promise<SshOutcome> {
  return runSshArgs(sshArgs(target, auth, "true", 10, "yes"), timeoutMs);
}

async function runSshArgs(args: string[], timeoutMs: number): Promise<SshOutcome> {
  try {
    const out = await processApi.run("ssh", args, { timeoutMs });
    const ok = out.code === 0;
    return {
      ok,
      code: out.code ?? null,
      stdout: out.stdout,
      stderr: out.stderr,
      reason: ok ? "" : mapSshFailure(out.code ?? null, out.stderr, undefined),
    };
  } catch (error) {
    return { ok: false, code: null, stdout: "", stderr: String(error), reason: mapSshFailure(null, String(error), error) };
  }
}

interface ChildExit {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** spawn 一个子进程并等待其退出（用于向 stdin 传输数据）。 */
function spawnAwait(command: string, args: string[], stdin: string, timeoutMs = 20000): Promise<ChildExit> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const child = processApi.spawn(command, args, { stdin: "pipe" });
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        resolve({ code: null, stdout, stderr: `${stderr}\ntimed out` });
      }
    }, timeoutMs);
    child.on("stdout", (text) => {
      stdout += text;
    });
    child.on("stderr", (text) => {
      stderr += text;
    });
    child.on("exit", (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: result.code ?? (result.error ? -1 : 0), stdout, stderr });
    });
    child.write(stdin);
    child.end();
  });
}

/** 向远程命令的 stdin 写入内容（authorized_keys 的追加与改写共用）。须在 withAuth 作用域内使用。 */
export async function sshStdinWrite(
  target: SshTarget,
  auth: SshAuth,
  remoteCommand: string,
  stdin: string
): Promise<{ ok: boolean; reason: string }> {
  const result = await spawnAwait("ssh", sshArgs(target, auth, remoteCommand), stdin);
  const ok = result.code === 0;
  return { ok, reason: ok ? "" : mapSshFailure(result.code, result.stderr, undefined) };
}

// ---------- 密码认证：SSH_ASKPASS 注入 ----------

let askpassPath: string | null = null;

function shellQuote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

function cmdEscape(text: string): string {
  return text
    .replace(/%/g, "%%")
    .replace(/([&|<>()^])/g, "^$1");
}

async function prepareAskpass(password: string): Promise<void> {
  if (isWindows && /["\r\n]/.test(password)) {
    throw new Error("密码包含引号或换行，密码方式推送暂不支持；请改用已有私钥认证");
  }
  await fs.mkdir(appDataDir(), { recursive: true });
  const file = join(appDataDir(), `askpass-${timestamp()}-${Math.floor(Math.random() * 1e6)}.${isWindows ? "cmd" : "sh"}`);
  if (isWindows) {
    await fs.writeFile(file, `@echo off\r\necho ${cmdEscape(password)}\r\n`);
  } else {
    await fs.writeFile(file, `#!/bin/sh\nprintf '%s\\n' ${shellQuote(password)}\n`);
    const chmod = await processApi.run("chmod", ["700", file], { timeoutMs: 5000 });
    if (chmod.code !== 0) throw new Error("无法设置 askpass 脚本权限");
  }
  askpassPath = file;
  processApi.env.SSH_ASKPASS = file;
  processApi.env.SSH_ASKPASS_REQUIRE = "force";
  if (isUnix && !processApi.env.DISPLAY) processApi.env.DISPLAY = ":0";
}

async function cleanupAskpass(): Promise<void> {
  if (askpassPath) {
    await fs.unlink(askpassPath).catch(() => undefined);
    askpassPath = null;
  }
  delete processApi.env.SSH_ASKPASS;
  delete processApi.env.SSH_ASKPASS_REQUIRE;
}

async function withAuth<T>(target: SshTarget, auth: SshAuth, run: () => Promise<T>): Promise<T> {
  if (auth.kind === "password") {
    await prepareAskpass(auth.password);
    try {
      return await run();
    } finally {
      await cleanupAskpass();
    }
  }
  return run();
}

// ---------- 业务操作 ----------

const PERMS_CMD = "mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys";
const READ_KEYS_CMD = "cat ~/.ssh/authorized_keys 2>/dev/null || true";

/** 修改 authorized_keys 前的双份备份：远端就地 + 本地归档。 */
export async function backupRemoteKeys(target: SshTarget, auth: SshAuth): Promise<void> {
  const ts = timestamp();
  // 远端就地备份
  await runSsh(target, auth, `cp ~/.ssh/authorized_keys ~/.ssh/authorized_keys.bak-nshmgr-${ts} 2>/dev/null || true`);
  // 本地留档
  const read = await runSsh(target, auth, READ_KEYS_CMD);
  await fs.mkdir(backupsDir(), { recursive: true });
  const localName = `authorized_keys--${target.user}@${target.host}--${target.port}--${ts}.txt`;
  await fs.writeFile(join(backupsDir(), localName), read.stdout);
  logInfo(`已备份 authorized_keys → ${localName}`);
}

export interface PushStep {
  stage: "connect" | "auth" | "write" | "done";
  message: string;
}

/** 推送公钥：建目录与权限 → 读取去重 → 追加 → 完成。onStep 用于进度日志。 */
export async function pushPublicKey(
  target: SshTarget,
  auth: SshAuth,
  publicKey: string,
  onStep?: (step: PushStep) => void
): Promise<SshOutcome> {
  const step = (stage: PushStep["stage"], message: string) => onStep?.({ stage, message });
  return withAuth(target, auth, async () => {
    step("connect", "连接中…");
    step("auth", auth.kind === "password" ? "密码认证中…" : "私钥认证中…");

    const perms = await runSsh(target, auth, PERMS_CMD);
    if (!perms.ok) {
      step("write", "写入失败");
      return perms;
    }

    const existing = await runSsh(target, auth, READ_KEYS_CMD);
    if (!existing.ok) return existing;
    const line = publicKey.trim();
    if (existing.stdout.split("\n").some((l) => l.trim() === line)) {
      const done: SshOutcome = { ok: true, code: 0, stdout: "exists", stderr: "", reason: "" };
      step("done", "公钥已存在，跳过追加");
      return done;
    }

    step("write", "写入 authorized_keys…");
    await backupRemoteKeys(target, auth);
    const append = await sshStdinWrite(target, auth, "cat >> ~/.ssh/authorized_keys", `${line}\n`);
    const outcome: SshOutcome = {
      ok: append.ok,
      code: append.ok ? 0 : -1,
      stdout: "",
      stderr: append.reason,
      reason: append.ok ? "" : append.reason,
    };
    if (outcome.ok) {
      await runSsh(target, auth, PERMS_CMD);
      step("done", "推送完成");
    } else {
      step("write", `写入失败：${outcome.reason}`);
    }
    return outcome;
  });
}

/** 读取远程 authorized_keys 全文。 */
export async function fetchAuthorizedKeys(target: SshTarget, auth: SshAuth): Promise<SshOutcome> {
  return withAuth(target, auth, () => runSsh(target, auth, READ_KEYS_CMD));
}

/** 从远程 authorized_keys 中删除指定指纹对应的公钥行。 */
export async function revokePublicKey(
  target: SshTarget,
  auth: SshAuth,
  fingerprint: string,
  onStep?: (step: PushStep) => void
): Promise<SshOutcome & { removed: boolean }> {
  const step = (stage: PushStep["stage"], message: string) => onStep?.({ stage, message });
  return withAuth(target, auth, async () => {
    step("connect", "连接中…");
    const read = await runSsh(target, auth, READ_KEYS_CMD);
    if (!read.ok) return { ...read, removed: false };

    const lines = read.stdout.split("\n");
    const keep: string[] = [];
    let removed = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        keep.push(line);
        continue;
      }
      const fp = await fingerprintOfLine(trimmed);
      if (fp && fp === fingerprint) {
        removed = true;
        continue;
      }
      keep.push(line);
    }
    if (!removed) {
      return { ok: false, code: 0, stdout: "", stderr: "", reason: "远程未找到该指纹对应的公钥", removed: false };
    }

    step("write", "改写 authorized_keys…");
    await backupRemoteKeys(target, auth);
    const write = await sshStdinWrite(
      target,
      auth,
      "cat > ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys",
      `${keep.join("\n")}\n`
    );
    const outcome: SshOutcome & { removed: boolean } = {
      ok: write.ok,
      code: write.ok ? 0 : -1,
      stdout: "",
      stderr: write.reason,
      reason: write.ok ? "" : write.reason,
      removed,
    };
    if (outcome.ok) step("done", "撤销完成");
    return outcome;
  });
}

async function fingerprintOfLine(line: string): Promise<string | null> {
  const tmp = join(appDataDir(), `rvk-${timestamp()}-${Math.floor(Math.random() * 1e6)}.pub`);
  await fs.mkdir(appDataDir(), { recursive: true });
  await fs.writeFile(tmp, `${line}\n`);
  try {
    const out = await processApi.run("ssh-keygen", ["-lf", tmp], { timeoutMs: 10000 });
    if (out.code !== 0) return null;
    const m = out.stdout.match(/SHA256:[A-Za-z0-9+/=]+/);
    return m ? m[0] : null;
  } catch {
    return null;
  } finally {
    await fs.unlink(tmp).catch(() => undefined);
  }
}

/** 用指定私钥测试免密登录。 */
export async function testPasswordless(
  target: SshTarget,
  keyPath: string,
  timeoutMs = 15000
): Promise<SshOutcome> {
  const auth: SshAuth = { kind: "key", keyPath };
  const probe = await runSsh(target, auth, "echo NSH_OK", timeoutMs);
  return { ...probe, ok: probe.ok && probe.stdout.includes("NSH_OK") };
}

export type DiagStatus = "ok" | "fail" | "warn";

export interface DiagItem {
  name: string;
  status: DiagStatus;
  detail: string;
}

/** 连接诊断：本地权限 / 远程权限 / PubkeyAuthentication / known_hosts。 */
export async function diagnose(
  target: SshTarget,
  keyPath: string
): Promise<DiagItem[]> {
  const items: DiagItem[] = [];
  const auth: SshAuth = { kind: "key", keyPath };

  // 1. 本地私钥存在性与权限
  let keySt;
  try {
    keySt = await fs.stat(keyPath);
  } catch {
    items.push({ name: "本地私钥", status: "fail", detail: "文件不存在" });
    return items;
  }
  if (!isWindows) {
    const mode = keySt.mode & 0o777;
    if (mode !== 0o600) {
      items.push({ name: "本地私钥权限", status: "warn", detail: `当前 ${(mode & 0o755).toString(8)}，建议 600` });
    } else {
      items.push({ name: "本地私钥权限", status: "ok", detail: "600" });
    }
  } else {
    items.push({ name: "本地私钥", status: "ok", detail: "权限由 Windows ACL 控制" });
  }

  // 2. known_hosts 是否拦截（严格模式探测一次）
  const strict = await withAuth(target, auth, () => runSshHostStrict(target, auth, 15000));
  const blocked =
    !strict.ok &&
    (strict.stderr.toLowerCase().includes("identification has changed") ||
      strict.stderr.toLowerCase().includes("host key verification failed"));
  items.push({
    name: "known_hosts",
    status: blocked ? "fail" : strict.ok ? "ok" : "warn",
    detail: blocked ? "主机密钥校验失败，连接被拦截" : strict.ok ? "无拦截" : strict.reason,
  });
  if (blocked || !strict.ok) return items;

  // 3. 远程目录与文件权限
  const perms = await runSsh(target, auth, "stat -c '%a' ~/.ssh 2>/dev/null; stat -c '%a' ~/.ssh/authorized_keys 2>/dev/null");
  if (perms.ok) {
    const [dirMode, fileMode] = perms.stdout.trim().split("\n");
    const dirOk = dirMode === "700";
    const fileOk = !fileMode || fileMode === "600";
    items.push({
      name: "远程 ~/.ssh 权限",
      status: dirOk ? "ok" : "warn",
      detail: dirMode ? dirMode : "未读取",
    });
    items.push({
      name: "远程 authorized_keys 权限",
      status: fileOk ? "ok" : "warn",
      detail: fileMode ? fileMode : "文件不存在",
    });
  } else {
    items.push({ name: "远程权限", status: "warn", detail: `无法读取：${perms.reason}` });
  }

  // 4. 远端 sshd 是否启用公钥认证：能登录即为启用；读 sshd -T 尽力确认
  const conf = await runSsh(target, auth, "sudo -n sshd -T 2>/dev/null | grep -i '^pubkeyauthentication' || sshd -T 2>/dev/null | grep -i '^pubkeyauthentication'");
  if (conf.ok && conf.stdout.trim()) {
    const enabled = /pubkeyauthentication\s+yes/i.test(conf.stdout);
    items.push({ name: "sshd 公钥认证", status: enabled ? "ok" : "fail", detail: conf.stdout.trim() });
  } else {
    items.push({ name: "sshd 公钥认证", status: "ok", detail: "当前密钥可登录，视为已启用" });
  }
  return items;
}

/** 在系统终端里打开一个交互式 SSH 会话。 */
export async function openTerminal(target: SshTarget, keyPath?: string): Promise<{ ok: boolean; reason: string }> {
  const keyPart = keyPath ? ` -i "${keyPath}"` : "";
  const cmd = `ssh -p ${target.port}${keyPart} ${target.user}@${target.host}`;
  try {
    if (isWindows) {
      const out = await processApi.run("cmd.exe", ["/d", "/c", "start", "", "ssh", "-p", String(target.port), ...(keyPath ? ["-i", keyPath] : []), `${target.user}@${target.host}`], { timeoutMs: 10000 });
      return { ok: out.code === 0, reason: out.code === 0 ? "" : `退出码 ${out.code}` };
    }
    if (processApi.platform === "macos") {
      const script = `tell application "Terminal" to do script ${shellQuote(cmd)}`;
      const out = await processApi.run("osascript", ["-e", script], { timeoutMs: 10000 });
      return { ok: out.code === 0, reason: out.code === 0 ? "" : out.stderr.trim() };
    }
    for (const term of ["gnome-terminal", "x-terminal-emulator", "konsole", "xfce4-terminal", "xterm"]) {
      const out = await processApi.run(term, ["-e", cmd], { timeoutMs: 5000 }).catch(() => null);
      if (out && out.code === 0) return { ok: true, reason: "" };
    }
    return { ok: false, reason: "未找到可用的终端程序" };
  } catch (error) {
    return { ok: false, reason: describeError(error) };
  }
}
