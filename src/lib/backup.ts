// 本地备份库：~/.ssh_key_manager_backups/ 下按时间戳归档，支持查看/恢复/删除。
import fs from "fs/promises";
import { join } from "path";
import { describeError } from "./keys";
import { logInfo, logWarn } from "./log";
import { backupsDir, sshConfigPath, timestamp } from "./paths";
import { backupRemoteKeys, sshStdinWrite, type SshTarget } from "./remote";

export interface BackupEntry {
  name: string;
  size: number;
  mtimeMs: number;
  kind: "ssh_config" | "authorized_keys" | "other";
  /** authorized_keys 备份解析出的目标：user@host:port */
  target: string | null;
}

function classify(name: string): Pick<BackupEntry, "kind" | "target"> {
  if (name.startsWith("ssh_config--")) return { kind: "ssh_config", target: null };
  const m = name.match(/^authorized_keys--(.+?)--(\d+)--/);
  if (m) return { kind: "authorized_keys", target: `${m[1]}:${m[2]}` };
  return { kind: "other", target: null };
}

export async function listBackups(): Promise<BackupEntry[]> {
  try {
    const names = await fs.readdir(backupsDir());
    const entries: BackupEntry[] = [];
    for (const name of names) {
      const st = await fs.stat(join(backupsDir(), name)).catch(() => null);
      if (!st || !st.isFile()) continue;
      entries.push({ name, size: st.size, mtimeMs: st.mtimeMs, ...classify(name) });
    }
    entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
    return entries;
  } catch {
    return [];
  }
}

export async function readBackup(name: string): Promise<string> {
  return fs.readFile(join(backupsDir(), name), "utf8");
}

export async function deleteBackup(name: string): Promise<void> {
  await fs.unlink(join(backupsDir(), name));
  logInfo(`已删除备份 ${name}`);
}

export async function backupSshConfig(): Promise<string> {
  const name = `ssh_config--${timestamp()}`;
  try {
    const text = await fs.readFile(sshConfigPath(), "utf8");
    await fs.mkdir(backupsDir(), { recursive: true });
    await fs.writeFile(join(backupsDir(), name), text);
  } catch {
    logWarn("config 不存在，跳过备份");
    return "（无原文件）";
  }
  return name;
}

/** 用备份恢复 ~/.ssh/config：恢复前先备份当前版本。 */
export async function restoreSshConfig(name: string): Promise<void> {
  const text = await readBackup(name);
  await backupSshConfig();
  await fs.writeFile(sshConfigPath(), text);
  logInfo(`已从 ${name} 恢复 config`);
}

/** 用备份恢复远程 authorized_keys：以该主机管理记录中的私钥认证，恢复前双份备份。 */
export async function restoreAuthorizedKeys(
  name: string,
  target: SshTarget,
  keyPath: string
): Promise<{ ok: boolean; reason: string }> {
  const text = await readBackup(name);
  const auth = { kind: "key" as const, keyPath };
  await backupRemoteKeys(target, auth);
  const result = await sshStdinWrite(
    target,
    auth,
    "cat > ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys",
    text.endsWith("\n") ? text : `${text}\n`
  );
  if (result.ok) logInfo(`已从 ${name} 恢复 ${target.user}@${target.host} 的 authorized_keys`);
  else logWarn(`恢复失败：${result.reason}`);
  return result;
}

/** 只保留最近 limit 份 config 备份（limit ≤ 0 表示不限制）。authorized_keys 备份不在此列。 */
export async function pruneSshConfigBackups(limit: number): Promise<number> {
  if (limit <= 0) return 0;
  const configs = (await listBackups()).filter((e) => e.kind === "ssh_config");
  const excess = configs.slice(limit);
  let removed = 0;
  for (const entry of excess) {
    try {
      await fs.unlink(join(backupsDir(), entry.name));
      removed += 1;
    } catch {
      // 单个文件清理失败不影响其余
    }
  }
  if (removed > 0) logInfo(`已清理 ${removed} 份旧备份（保留最近 ${limit} 份）`);
  return removed;
}

export async function ensureBackupsDir(): Promise<void> {
  await fs.mkdir(backupsDir(), { recursive: true }).catch((e) => logWarn(describeError(e)));
}
