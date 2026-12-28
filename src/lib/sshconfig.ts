// ~/.ssh/config 的无损解析与编辑。
// 解析保留每一行的原始文本（含注释、空行、缩进、未知指令）；
// 编辑只触碰目标行，序列化即原始行拼接。
import fs from "fs/promises";
import { logInfo } from "./log";
import { backupSshConfig, pruneSshConfigBackups } from "./backup";
import { allSettings } from "./settings";
import { sshConfigPath, sshDir } from "./paths";

export interface SshField {
  keyword: string;
  value: string;
  lineIndex: number;
}

export interface SshBlock {
  /** "Host" 或 "Match" 块的参数原文（Host a b 整体保留）。 */
  pattern: string;
  /** 块头行的行号。 */
  headerIndex: number;
  /** 块内字段（首次出现为准）。 */
  fields: SshField[];
  /** 是否 Host 块（Match 块只读展示，不允许编辑）。 */
  isHost: boolean;
}

export interface ParsedConfig {
  lines: string[];
  blocks: SshBlock[];
}

const HOST_RE = /^\s*Host\s+(.+)$/i;
const MATCH_RE = /^\s*Match\s+.+$/i;
const FIELD_RE = /^(\s*)([A-Za-z][A-Za-z0-9]*)\s+(.*?)(\s*)$/;

export function parseSshConfig(text: string): ParsedConfig {
  const lines = text.split("\n");
  const blocks: SshBlock[] = [];
  let current: SshBlock | null = null;
  lines.forEach((raw, i) => {
    const hostM = raw.match(HOST_RE);
    const matchM = raw.match(MATCH_RE);
    if (hostM) {
      current = { pattern: hostM[1].trim(), headerIndex: i, fields: [], isHost: true };
      blocks.push(current);
      return;
    }
    if (matchM) {
      current = { pattern: raw.trim(), headerIndex: i, fields: [], isHost: false };
      blocks.push(current);
      return;
    }
    const fieldM = raw.match(FIELD_RE);
    if (current && fieldM) {
      const keyword = fieldM[2][0].toUpperCase() + fieldM[2].slice(1);
      if (!current.fields.some((f) => f.keyword.toLowerCase() === keyword.toLowerCase())) {
        current.fields.push({ keyword, value: fieldM[3], lineIndex: i });
      }
    }
  });
  return { lines, blocks };
}

export function getField(block: SshBlock, keyword: string): string | null {
  const f = block.fields.find((x) => x.keyword.toLowerCase() === keyword.toLowerCase());
  return f ? f.value : null;
}

/** 设置字段：已有则原地替换（保留缩进），没有则在块头之后插入。返回新行数组。 */
export function setField(lines: string[], block: SshBlock, keyword: string, value: string): string[] {
  const next = [...lines];
  const existing = block.fields.find((x) => x.keyword.toLowerCase() === keyword.toLowerCase());
  if (existing) {
    const indent = next[existing.lineIndex].match(/^\s*/)?.[0] ?? "  ";
    next[existing.lineIndex] = `${indent}${keyword} ${value}`;
    return next;
  }
  const indent = next[block.headerIndex].match(/^\s*/)?.[0] ?? "";
  const insertAt = block.headerIndex + 1;
  // 插入位置要避开紧随其后的字段行的原有位置：字段按块内顺序天然满足
  next.splice(insertAt, 0, `${indent}  ${keyword} ${value}`);
  return next;
}

/** 删除字段行。 */
export function removeField(lines: string[], block: SshBlock, keyword: string): string[] {
  const existing = block.fields.find((x) => x.keyword.toLowerCase() === keyword.toLowerCase());
  if (!existing) return lines;
  const next = [...lines];
  next.splice(existing.lineIndex, 1);
  return next;
}

/** 追加一个 Host 块。 */
export function appendHost(lines: string[], pattern: string, fields: Array<[string, string]>): string[] {
  const next = [...lines];
  if (next.length > 0 && next[next.length - 1].trim() !== "") next.push("");
  next.push(`Host ${pattern}`);
  for (const [k, v] of fields) next.push(`  ${k} ${v}`);
  return next;
}

/** 删除一个块（含其后所属字段行，到下一个块头为止）。 */
export function removeBlock(lines: string[], blocks: SshBlock[], block: SshBlock): string[] {
  const sorted = [...blocks].sort((a, b) => a.headerIndex - b.headerIndex);
  const idx = sorted.indexOf(block);
  const start = block.headerIndex;
  const end = idx + 1 < sorted.length ? sorted[idx + 1].headerIndex : lines.length;
  const next = [...lines];
  next.splice(start, end - start);
  return next;
}

export async function loadSshConfig(): Promise<{ parsed: ParsedConfig; exists: boolean }> {
  try {
    const text = await fs.readFile(sshConfigPath(), "utf8");
    return { parsed: parseSshConfig(text), exists: true };
  } catch {
    return { parsed: parseSshConfig(""), exists: false };
  }
}

/** 保存前按设置自动备份（并按保留上限清理旧备份），然后无损写回。 */
export async function saveSshConfig(lines: string[]): Promise<string> {
  return saveSshConfigText(lines.join("\n"));
}

/** 以原始文本保存 ~/.ssh/config（结构化编辑与原始编辑共用同一入口）。 */
export async function saveSshConfigText(text: string): Promise<string> {
  const { autoBackup, backupLimit } = allSettings();
  let backupName: string | null = null;
  if (autoBackup) {
    backupName = await backupSshConfig();
    await pruneSshConfigBackups(backupLimit);
  }
  await fs.mkdir(sshDir(), { recursive: true });
  const body = text === "" || text.endsWith("\n") ? text : `${text}\n`;
  await fs.writeFile(sshConfigPath(), body);
  logInfo(backupName ? `config 已保存（已备份为 ${backupName}）` : "config 已保存");
  return sshConfigPath();
}

/** 结构化管理的关键字：编辑 Host 时整体替换，未填写的会被移除。 */
export const MANAGED_KEYWORDS = [
  "HostName",
  "User",
  "Port",
  "IdentityFile",
  "ProxyJump",
  "ProxyCommand",
  "StrictHostKeyChecking",
  "ServerAliveInterval",
  "ForwardAgent",
  "LocalForward",
  "RemoteForward",
  "DynamicForward",
] as const;

/**
 * 用 fields 整体替换某个 Host 块中受管理的字段：先删掉受管理关键字，再在块头后按顺序插入。
 * 块内其它未知指令、注释与空行原样保留。
 */
export function replaceBlockFields(lines: string[], block: SshBlock, fields: Array<[string, string]>): string[] {
  let next = [...lines];
  for (const keyword of MANAGED_KEYWORDS) {
    const parsed = parseSshConfig(next.join("\n"));
    const target = parsed.blocks.find((b) => b.headerIndex === block.headerIndex);
    if (!target) return next;
    if (getField(target, keyword) !== null) next = removeField(next, target, keyword);
  }
  const indent = `${next[block.headerIndex].match(/^\s*/)?.[0] ?? ""}  `;
  const inserts = fields.map(([k, v]) => `${indent}${k} ${v}`);
  next.splice(block.headerIndex + 1, 0, ...inserts);
  return next;
}

/** 生成 SOCKS5 代理命令（需要 nc 支持 -x）。 */
export function socks5ProxyCommand(host: string, port: string): string {
  return `nc -x ${host}:${port} %h %p`;
}

/** 从 ProxyCommand 中识别 nc -x 形式的 SOCKS5 配置。 */
export function parseSocks5ProxyCommand(command: string): { host: string; port: string } | null {
  const m = command.match(/nc\s+(?:-X\s+5\s+)?-x\s+([^:\s]+):(\d+)/);
  if (!m) return null;
  return { host: m[1], port: m[2] };
}

/** ProxyCommand 必须带 %h 与 %p 占位符，否则无法指向目标主机。 */
export function isValidProxyCommand(command: string): boolean {
  return command.includes("%h") && command.includes("%p");
}
