// 系统级小工具：打开目录、应用版本。
import fs from "fs/promises";
import os from "os";
import processApi from "process";
import { describeError } from "./keys";
import { logWarn } from "./log";

/** 与 nsh.json 的 version 保持一致。 */
export const APP_VERSION = "1.1.0";

/** 用系统文件管理器打开目录；目录不存在时先创建。 */
export async function openDirectory(dir: string): Promise<void> {
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch {
    // 目录创建失败时仍尝试打开，由系统报错
  }
  const platform = os.platform();
  const command = platform === "win32" ? "explorer.exe" : platform === "darwin" ? "open" : "xdg-open";
  try {
    await processApi.run(command, [dir], { timeoutMs: 5000 });
  } catch (error) {
    logWarn(`打开目录失败：${describeError(error)}`);
  }
}
