// 应用设置：主题、备份策略、托盘行为。持久化到 ~/.ssh_key_manager_settings.json。
import fs from "fs/promises";
import { signal } from "nsh";
import { describeError } from "./keys";
import { logWarn } from "./log";
import { settingsStorePath } from "./paths";

export type ThemeMode = "system" | "light" | "dark";

export interface AppSettings {
  theme: ThemeMode;
  /** 保存 config 前自动备份（关闭后不产生新备份，已有备份保留）。 */
  autoBackup: boolean;
  /** 保留的 SSH 配置备份数量上限；0 表示不限制。 */
  backupLimit: number;
  /** 关闭窗口时隐藏到系统托盘而不是退出。 */
  minimizeToTray: boolean;
}

const DEFAULTS: AppSettings = {
  theme: "system",
  autoBackup: true,
  backupLimit: 10,
  minimizeToTray: true,
};

const settings = signal<AppSettings>(DEFAULTS);
let initialized = false;

export const allSettings = () => settings();

function sanitize(raw: unknown): AppSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<AppSettings>;
  const theme: ThemeMode = s.theme === "light" || s.theme === "dark" || s.theme === "system" ? s.theme : DEFAULTS.theme;
  const limit =
    typeof s.backupLimit === "number" && Number.isInteger(s.backupLimit) && s.backupLimit >= 0
      ? s.backupLimit
      : DEFAULTS.backupLimit;
  return {
    theme,
    autoBackup: typeof s.autoBackup === "boolean" ? s.autoBackup : DEFAULTS.autoBackup,
    backupLimit: limit,
    minimizeToTray: typeof s.minimizeToTray === "boolean" ? s.minimizeToTray : DEFAULTS.minimizeToTray,
  };
}

/** 应用启动时调用一次；重复调用无害。 */
export async function initSettings(): Promise<void> {
  if (initialized) return;
  initialized = true;
  try {
    const text = await fs.readFile(settingsStorePath(), "utf8");
    settings.set(sanitize(JSON.parse(text)));
  } catch {
    // 首次运行或文件损坏：使用默认值
  }
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<void> {
  const next = sanitize({ ...settings(), ...patch });
  settings.set(next);
  try {
    await fs.writeFile(settingsStorePath(), JSON.stringify(next, null, 2));
  } catch (error) {
    logWarn(`写入设置失败：${describeError(error)}`);
  }
}
