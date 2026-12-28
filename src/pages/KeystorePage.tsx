// 页面「密钥库」：~/.ssh 私钥总览（表格式列表 + 中文表头）、筛选、复制公钥、使用状态标记。
import { Clipboard, effect, signal, Text, View } from "nsh";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { Field } from "../ui/Field";
import { PageHeader } from "../ui/PageHeader";
import { describeError } from "../lib/keys";
import { logError, logOk, logWarn } from "../lib/log";
import { detectPpkFiles } from "../lib/importexport";
import { scanKeystore, type KeystoreEntry } from "../lib/keys";
import { allMarks, currentKeyInfo, setKeyMark } from "../lib/store";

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
  const inUseCount = () => entries().filter((e) => e.mark !== "retired").length;
  const retiredCount = () => entries().filter((e) => e.mark === "retired").length;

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
    <View class="gap-5">
      <PageHeader title="密钥库" description="扫描 ~/.ssh 下的私钥文件，查看算法、指纹、修改时间与使用状态。">
        <Button label="重新扫描" size="sm" onPress={() => void reload()} disabled={busy()} />
      </PageHeader>

      <View class="flex-row items-end gap-3">
        <Field label="筛选" value={query()} onChange={query.set} placeholder="输入文件名或指纹关键字" class="w-80" />
        <Text class="pb-2 text-xs text-muted-foreground">
          {`共 ${entries().length} 个私钥 · 使用中 ${inUseCount()} · 已废弃 ${retiredCount()}`}
        </Text>
      </View>

      <If when={ppkCount() > 0}>
        <View class="flex-row items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2">
          <Badge label="注意" tone="warning" />
          <Text class="flex-1 text-xs text-muted-foreground">
            {`检测到 ${ppkCount()} 个 .ppk 文件（PuTTY 格式），OpenSSH 无法直接使用，需要先用 PuTTYgen 转换为 OpenSSH 格式。`}
          </Text>
        </View>
      </If>

      <If
        when={filtered().length === 0}
        else={
          <View class="gap-2">
            <View class="flex-row items-center gap-3 px-4">
              <Text class="flex-1 text-xs font-medium text-muted-foreground">文件名 / 指纹</Text>
              <Text class="w-20 text-xs font-medium text-muted-foreground">算法</Text>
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
                        <Badge label="当前密钥" tone="primary" />
                      </If>
                    </View>
                    <Text class="font-mono text-xs text-muted-foreground">{e().fingerprint ?? "缺少 .pub 文件，无法计算指纹"}</Text>
                  </View>
                  <Text class="w-20 text-xs text-muted-foreground">{e().algorithm}</Text>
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
                      label={e().mark === "inuse" ? "标记废弃" : "恢复使用"}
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
        <EmptyState
          title={query() ? "没有匹配的私钥" : "~/.ssh 下没有发现私钥文件"}
          hint={query() ? "换一个文件名或指纹关键字再试。" : "在「密钥与推送」页生成一个密钥对后，这里会自动列出它。"}
        />
      </If>
    </View>
  );
}
