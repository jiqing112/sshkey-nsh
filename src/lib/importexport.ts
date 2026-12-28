// 导入导出：从 ~/.ssh/config 导入 Host；管理列表导出 JSON；.ppk 检测。
import fs from "fs/promises";
import { join } from "path";
import { allHosts, upsertHost, type ManagedHost } from "./store";
import { getField, loadSshConfig, type ParsedConfig } from "./sshconfig";
import { homeDir, sshDir, timestamp } from "./paths";
import { logInfo } from "./log";

/** 从 ~/.ssh/config 的 Host 块导入主机条目（按 user@host:port 去重合并）。 */
export async function importFromSshConfig(parsed?: ParsedConfig): Promise<number> {
  const { parsed: config } = parsed ? { parsed } : await loadSshConfig();
  let imported = 0;
  for (const block of config.blocks) {
    if (!block.isHost) continue;
    const hostName = getField(block, "HostName") ?? block.pattern.split(/\s+/)[0];
    if (!hostName || !/^[A-Za-z0-9._-]+$/.test(hostName)) continue;
    const user = getField(block, "User") ?? "root";
    const port = Number(getField(block, "Port") ?? 22);
    const identity = getField(block, "IdentityFile");
    const existing = allHosts().find((h) => h.host === hostName && h.user === user && h.port === port);
    if (existing) continue;
    await upsertHost({
      host: hostName,
      port: Number.isInteger(port) && port > 0 ? port : 22,
      user,
      keyPath: identity ?? "",
      publicKey: "",
      fingerprint: "",
    });
    imported += 1;
  }
  if (imported > 0) logInfo(`从 config 导入 ${imported} 台主机`);
  return imported;
}

/** 导出管理列表到 ~/.ssh_key_manager_export-<ts>.json。 */
export async function exportHosts(): Promise<string> {
  const path = join(homeDir(), `.ssh_key_manager_export-${timestamp()}.json`);
  await fs.writeFile(path, JSON.stringify(allHosts(), null, 2));
  logInfo(`已导出 ${allHosts().length} 条主机记录 → ${path}`);
  return path;
}

/** 检测 ~/.ssh 下的 .ppk 文件（PuTTY 格式，OpenSSH 无法直接使用）。 */
export async function detectPpkFiles(): Promise<string[]> {
  try {
    const names = await fs.readdir(sshDir());
    return names.filter((n) => n.toLowerCase().endsWith(".ppk"));
  } catch {
    return [];
  }
}

export type { ManagedHost };
