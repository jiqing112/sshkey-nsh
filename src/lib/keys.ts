// 本地密钥操作：生成、指纹、删除、密钥库扫描。全部通过 ssh-keygen 与 fs/promises 完成。
import fs from "fs/promises";
import { basename, join } from "path";
import processApi from "process";
import { logError, logInfo, logOk } from "./log";
import { appDataDir, sshDir, timestamp } from "./paths";

export type KeyAlgorithm = "ed25519" | "rsa4096";

export interface GeneratedKey {
  algorithm: KeyAlgorithm;
  privateKeyPath: string;
  publicKeyPath: string;
  publicKey: string;
  fingerprint: string;
  hasPassphrase: boolean;
  createdAt: string;
}

export function describeError(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { code?: string; message?: string; syscall?: string };
    if (e.code === "ENOENT") return "文件不存在";
    if (e.code === "EACCES" || e.code === "EPERM") return "没有权限访问该文件";
    if (e.code === "ETIMEDOUT") return "操作超时";
    if (e.code === "ERR_ACCESS_DENIED") return "权限被拒绝（未在 nsh.json capabilities 中授权）";
    if (e.message) return e.message;
  }
  return String(error);
}

/** 生成 SSH 密钥对。passphrase 为空字符串表示无口令。 */
export async function generateKeyPair(
  algorithm: KeyAlgorithm,
  passphrase: string,
  filename: string
): Promise<GeneratedKey> {
  const dir = sshDir();
  await fs.mkdir(dir, { recursive: true });
  const safeName = filename.trim() || (algorithm === "ed25519" ? "id_ed25519" : "id_rsa");
  const privateKeyPath = join(dir, safeName);
  const publicKeyPath = `${privateKeyPath}.pub`;

  // 已存在则先备份为 .old-<时间戳>，避免覆盖丢失
  for (const p of [privateKeyPath, publicKeyPath]) {
    if (await fs.exists(p)) {
      const backup = `${p}.old-${timestamp()}`;
      await fs.rename(p, backup);
      logInfo(`已存在同名密钥，旧文件备份为 ${basename(backup)}`);
    }
  }

  const args: string[] =
    algorithm === "ed25519"
      ? ["-t", "ed25519"]
      : ["-t", "rsa", "-b", "4096"];
  args.push("-N", passphrase, "-f", privateKeyPath, "-C", `nsh-keymgr-${timestamp()}`);

  logInfo(`运行 ssh-keygen 生成 ${algorithm === "ed25519" ? "Ed25519" : "RSA-4096"} 密钥…`);
  try {
    const out = await processApi.run("ssh-keygen", args, { timeoutMs: 30000 });
    if (out.code !== 0) {
      throw new Error(`ssh-keygen 退出码 ${out.code}：${out.stderr.trim() || out.stdout.trim() || "未知错误"}`);
    }
  } catch (error) {
    logError(`生成失败：${describeError(error)}`);
    throw error;
  }

  const publicKey = await fs.readFile(publicKeyPath, "utf8");
  const fingerprint = await fingerprintOf(publicKey);
  const key: GeneratedKey = {
    algorithm,
    privateKeyPath,
    publicKeyPath,
    publicKey: publicKey.trim(),
    fingerprint,
    hasPassphrase: passphrase.length > 0,
    createdAt: new Date().toISOString(),
  };
  logOk(`密钥已生成：${fingerprint}`);
  return key;
}

/** 计算公钥指纹（ssh-keygen -lf <file>）。 */
export async function fingerprintOf(publicKeyLine: string): Promise<string> {
  const tmp = join(appDataDir(), `fp-${timestamp()}-${Math.floor(Math.random() * 1e6)}.pub`);
  await fs.mkdir(appDataDir(), { recursive: true });
  await fs.writeFile(tmp, `${publicKeyLine.trim()}\n`);
  try {
    const out = await processApi.run("ssh-keygen", ["-lf", tmp], { timeoutMs: 10000 });
    if (out.code !== 0) return "（无法计算指纹）";
    // 输出形如：3072 SHA256:xxxxxx comment (RSA)
    const m = out.stdout.match(/SHA256:[A-Za-z0-9+/=]+/);
    return m ? m[0] : out.stdout.trim().split("\n")[0] ?? "（未知）";
  } catch (error) {
    return `（指纹计算失败：${describeError(error)}）`;
  } finally {
    await fs.unlink(tmp).catch(() => undefined);
  }
}

/** 读取公钥文件内容。 */
export async function readPublicKey(publicKeyPath: string): Promise<string> {
  const text = await fs.readFile(publicKeyPath, "utf8");
  return text.trim();
}

/** 删除本地密钥对（私钥 + 公钥），可选同时清理 ~/.ssh 下生成的 .old 备份。 */
export async function deleteKeyPair(privateKeyPath: string): Promise<void> {
  const targets = [privateKeyPath, `${privateKeyPath}.pub`];
  for (const p of targets) {
    if (await fs.exists(p)) {
      await fs.unlink(p);
      logInfo(`已删除 ${basename(p)}`);
    }
  }
}

export interface KeystoreEntry {
  file: string;
  privateKeyPath: string;
  publicKeyPath: string | null;
  algorithm: string;
  fingerprint: string | null;
  publicKey: string | null;
  mtimeMs: number;
  mark: "inuse" | "retired";
  encrypted: "unknown" | "yes" | "no";
}

const KEY_SKIP_NAMES = new Set(["authorized_keys", "known_hosts", "config", "environment"]);
const PRIVATE_KEY_MAGIC = "-----BEGIN";

function algoFromPub(pub: string): string {
  const first = pub.split(/\s+/)[0] ?? "";
  const map: Record<string, string> = {
    "ssh-ed25519": "Ed25519",
    "ssh-rsa": "RSA",
    "ecdsa-sha2-nistp256": "ECDSA-P256",
    "ecdsa-sha2-nistp384": "ECDSA-P384",
    "ecdsa-sha2-nistp521": "ECDSA-P521",
    "ssh-dss": "DSA",
  };
  return (map[first] ?? first) || "未知";
}

/** 扫描 ~/.ssh 下的私钥文件（有对应 .pub 的才能显示算法/指纹）。 */
export async function scanKeystore(marks: Record<string, "inuse" | "retired">): Promise<KeystoreEntry[]> {
  const dir = sshDir();
  const entries: KeystoreEntry[] = [];
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return entries; // ~/.ssh 不存在
  }
  const pubSet = new Set(names.filter((n) => n.endsWith(".pub")).map((n) => n.slice(0, -4)));
  for (const name of names) {
    if (name.endsWith(".pub") || name.endsWith(".old") || name.includes(".old-")) continue;
    if (KEY_SKIP_NAMES.has(name) || name.startsWith("known_hosts")) continue;
    if (name.endsWith(".ppk")) continue;
    const privateKeyPath = join(dir, name);
    let st;
    try {
      st = await fs.stat(privateKeyPath);
    } catch {
      continue;
    }
    if (!st.isFile() || st.size > 256 * 1024) continue;
    // 内容嗅探：确认是私钥文件（文本开头为 PEM/OPENSSH 头）
    let head = "";
    try {
      const text = await fs.readFile(privateKeyPath, "utf8");
      head = text.slice(0, 64);
    } catch {
      continue; // 二进制等非文本跳过
    }
    if (!head.includes(PRIVATE_KEY_MAGIC)) continue;

    const hasPub = pubSet.has(name);
    let publicKey: string | null = null;
    let fingerprint: string | null = null;
    if (hasPub) {
      try {
        publicKey = (await fs.readFile(`${privateKeyPath}.pub`, "utf8")).trim();
        fingerprint = await fingerprintOf(publicKey);
      } catch {
        publicKey = null;
      }
    }
    entries.push({
      file: name,
      privateKeyPath,
      publicKeyPath: hasPub ? `${privateKeyPath}.pub` : null,
      algorithm: publicKey ? algoFromPub(publicKey) : "未知（无 .pub）",
      fingerprint,
      publicKey,
      mtimeMs: st.mtimeMs,
      mark: marks[name] ?? "inuse",
      encrypted: "unknown",
    });
  }
  entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return entries;
}
