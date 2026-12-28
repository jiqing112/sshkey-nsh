// 全局操作日志：所有远程/本地敏感操作都写一行，UI 各页共享展示。
import { signal } from "nsh";

export type LogLevel = "info" | "ok" | "warn" | "error";

export interface LogLine {
  id: number;
  at: string;
  level: LogLevel;
  text: string;
}

const MAX_LINES = 500;

const lines = signal<LogLine[]>([]);
let nextId = 1;

const LEVEL_TAG: Record<LogLevel, string> = { info: "··", ok: "√√", warn: "!!", error: "××" };

function push(level: LogLevel, text: string) {
  const at = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  const id = nextId++;
  lines.update((all) => {
    const next = [...all, { id, at, level, text }];
    return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next;
  });
}

export const allLogLines = () => lines();

export function logInfo(text: string) {
  push("info", text);
}

export function logOk(text: string) {
  push("ok", text);
}

export function logWarn(text: string) {
  push("warn", text);
}

export function logError(text: string) {
  push("error", text);
}

export function logLine(level: LogLevel, text: string) {
  push(level, text);
}

export function clearLog() {
  lines.set([]);
}

export function formatLogLine(line: LogLine): string {
  return `${line.at} ${LEVEL_TAG[line.level]} ${line.text}`;
}
