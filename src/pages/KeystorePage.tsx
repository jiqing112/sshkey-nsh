// 页面「密钥库」：~/.ssh 私钥总览（表头对齐的列表）、筛选、复制公钥、使用状态标记。
import { Clipboard, effect, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { PageHeader } from "../ui/PageHeader";
import { CONTROL, RADIUS, TEXT } from "../ui/tokens";
import { describeError } from "../lib/keys";
import { logError, logOk, logWarn } from "../lib/log";
import { detectPpkFiles } from "../lib/importexport";
import { scanKeystore, type KeystoreEntry } from "../lib/keys";
import { allMarks, currentKeyInfo, setKeyMark } from "../lib/store";

function algoText(e: KeystoreEntry): string {
  if (e.algorithm === "RSA" && e.bits) return `RSA ${e.bits}`;
  return e.algorithm;
}

function formatDate(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function KeystorePage() {
  const entries = signal<KeystoreEntry[]>([]);
  const query = signal("");
  const ppkCount = signal(0);
  const busy = signal(false);

  async function reload() {
    busy.set(true);
    try {
      entries.set(await scanKeystore(allMarks()));
      ppkCount.set((await detectPpkFiles()).length);
    } catch (error) {
      logError(`扫描失败：${describeError(error)}`);
    } finally {
      busy.set(false);
    }
  }

  effect(() => {
    void reload();
  });

  const filtered = () => {
    const q = query().trim().toLowerCase();
    if (!q) return entries();
    return entries().filter(
      (e) => e.file.toLowerCase().includes(q) || (e.fingerprint ?? "").toLowerCase().includes(q)
    );
  };

  async function copyPub(entry: KeystoreEntry) {
    if (!entry.publicKey) return;
    const result = await Clipboard.writeText(entry.publicKey);
    if (result === "written") logOk(`已复制 ${entry.file} 的公钥`);
    else logWarn("剪贴板未确认写入");
  }

  async function toggleMark(entry: KeystoreEntry) {
    const next = entry.mark === "inuse" ? "retired" : "inuse";
    await setKeyMark(entry.file, next);
    entries.update((list) => list.map((e) => (e.file === entry.file ? { ...e, mark: next } : e)));
    logOk(`${entry.file} 已标记为${next === "retired" ? "已废弃" : "使用中"}`);
  }

  return (
    <View class="gap-6">
      <PageHeader title="密钥库">
        <Button label="重新扫描" size="sm" onPress={() => void reload()} disabled={busy()} />
      </PageHeader>

      <View class="flex-row items-center gap-3">
        <Input
          value={query()}
          onChange={({ value }) => query.set(value)}
          accessibilityLabel="筛选"
          placeholder="按文件名或指纹筛选"
          class={`${CONTROL} ${RADIUS.control} w-72`}
        />
      </View>

      <If when={ppkCount() > 0}>
        <View class="flex-row items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2">
          <Badge label="注意" tone="warning" />
          <Text class={TEXT.muted}>{`检测到 ${ppkCount()} 个 .ppk 文件，OpenSSH 无法直接使用，需先用 PuTTYgen 转换`}</Text>
        </View>
      </If>

      <If
        when={filtered().length === 0}
        else={
          <View class="gap-2">
            <View class="flex-row items-center gap-3 px-4">
              <Text class="flex-1 text-xs font-medium text-muted-foreground">文件名 / 指纹</Text>
              <Text class="w-24 text-xs font-medium text-muted-foreground">算法</Text>
              <Text class="w-24 text-xs font-medium text-muted-foreground">修改时间</Text>
              <Text class="w-16 text-xs font-medium text-muted-foreground">状态</Text>
              <Text class="w-40 text-right text-xs font-medium text-muted-foreground">操作</Text>
            </View>
            <Each of={filtered()} key={(e) => e.file}>
              {(e) => (
                <View
                  style={{ borderCurve: "continuous" }}
                  class="flex-row items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
                >
                  <View class="flex-1 min-w-0 gap-0.5">
                    <View class="flex-row items-center gap-2">
                      <Text class="text-sm font-medium text-foreground">{e().file}</Text>
                      <If when={e().privateKeyPath === currentKeyInfo()?.privateKeyPath}>
                        <Badge label="当前" tone="primary" />
                      </If>
                      <If when={e().encrypted === "yes"}>
                        <Badge label="已加密" />
                      </If>
                    </View>
                    <View class="flex-row items-center gap-1.5">
                      <Text class="font-mono text-xs text-muted-foreground">
                        {e().fingerprint ?? "缺少 .pub 文件"}
                      </Text>
                      <If when={e().comment}>
                        <Text class="text-xs text-muted-foreground">{`· ${e().comment}`}</Text>
                      </If>
                    </View>
                  </View>
                  <Text class="w-24 text-xs text-muted-foreground">{algoText(e())}</Text>
                  <Text class="w-24 text-xs text-muted-foreground tabular-nums">{formatDate(e().mtimeMs)}</Text>
                  <View class="w-16">
                    <Badge
                      label={e().mark === "retired" ? "已废弃" : "使用中"}
                      tone={e().mark === "retired" ? "neutral" : "primary"}
                    />
                  </View>
                  <View class="w-40 flex-row justify-end gap-1">
                    <Button label="复制公钥" size="sm" variant="ghost" disabled={!e().publicKey} onPress={() => void copyPub(e())} />
                    <Button
                      label={e().mark === "inuse" ? "废弃" : "恢复"}
                      size="sm"
                      variant="ghost"
                      onPress={() => void toggleMark(e())}
                    />
                  </View>
                </View>
              )}
            </Each>
          </View>
        }
      >
        <EmptyState title={query() ? "无匹配项" : "暂无密钥"} />
      </If>
    </View>
  );
}
