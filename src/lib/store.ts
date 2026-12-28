// 应用状态仓库：私有 signal，页面通过导出的函数读写（owner 唯一）。
// 主机列表与密钥标记持久化到 ~/.ssh 下的两个 JSON 文件。
import { signal } from "nsh";
import fs from "fs/promises";
import type { GeneratedKey } from "./keys";
import { describeError } from "./keys";
import { logWarn } from "./log";
import { hostsStorePath, marksStorePath } from "./paths";

export interface ManagedHost {
  id: string;
  host: string;
  port: number;
  user: string;
  keyPath: string;
  publicKey: string;
  fingerprint: string;
  lastPushAt: string | null;
}

export type KeyMark = "inuse" | "retired";

const hosts = signal<ManagedHost[]>([]);
const marks = signal<Record<string, KeyMark>>({});
/** 最近一次生成的密钥（跨页共享：Tab1 生成 → Tab2/其他页推送）。 */
const currentKey = signal<GeneratedKey | null>(null);

let initialized = false;

async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const text = await fs.readFile(path, "utf8");
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(path: string, value: unknown): Promise<boolean> {
  try {
    await fs.writeFile(path, JSON.stringify(value, null, 2));
    return true;
  } catch (error) {
    logWarn(`写入 ${path} 失败：${describeError(error)}`);
    return false;
  }
}

/** 应用启动时调用一次；重复调用无害。 */
export async function initStore(): Promise<void> {
  if (initialized) return;
  initialized = true;
  hosts.set(await readJson<ManagedHost[]>(hostsStorePath(), []));
  marks.set(await readJson<Record<string, KeyMark>>(marksStorePath(), {}));
}

export const allHosts = () => hosts();
export const currentKeyInfo = () => currentKey();
export const allMarks = () => marks();

export function setCurrentKey(key: GeneratedKey | null) {
  currentKey.set(key);
}

export async function upsertHost(entry: Omit<ManagedHost, "id" | "lastPushAt"> & { lastPushAt?: string | null }): Promise<void> {
  const id = `${entry.user}@${entry.host}:${entry.port}`;
  const next: ManagedHost = { ...entry, id, lastPushAt: entry.lastPushAt ?? new Date().toISOString() };
  hosts.update((list) => {
    const idx = list.findIndex((h) => h.id === id);
    if (idx >= 0) {
      const copy = [...list];
      copy[idx] = { ...copy[idx], ...next };
      return copy;
    }
    return [...list, next];
  });
  await writeJson(hostsStorePath(), hosts());
}

export async function removeHost(id: string): Promise<void> {
  hosts.update((list) => list.filter((h) => h.id !== id));
  await writeJson(hostsStorePath(), hosts());
}

export function findHost(id: string): ManagedHost | undefined {
  return hosts().find((h) => h.id === id);
}

export async function setKeyMark(file: string, mark: KeyMark): Promise<void> {
  marks.update((m) => ({ ...m, [file]: mark }));
  await writeJson(marksStorePath(), marks());
}
