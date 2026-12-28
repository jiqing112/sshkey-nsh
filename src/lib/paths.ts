// 路径集中管理：~/.ssh、应用数据文件、备份目录。
import { join } from "path";
import os from "os";

export const homeDir = () => os.homedir();

export const sshDir = () => join(homeDir(), ".ssh");

export const sshConfigPath = () => join(sshDir(), "config");

export const hostsStorePath = () => join(homeDir(), ".ssh_key_manager_hosts.json");

export const marksStorePath = () => join(homeDir(), ".ssh_key_manager_marks.json");

export const settingsStorePath = () => join(homeDir(), ".ssh_key_manager_settings.json");

export const backupsDir = () => join(homeDir(), ".ssh_key_manager_backups");

export const appDataDir = (): string => {
  const dir = process.dataDir;
  if (dir) return dir;
  // 退化：宿主没有数据目录时使用 ~/.ssh_key_manager_tmp
  return join(homeDir(), ".ssh_key_manager_tmp");
};

/** 时间戳（本地时间，形如 20261227-214500）。 */
export function timestamp(d = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
