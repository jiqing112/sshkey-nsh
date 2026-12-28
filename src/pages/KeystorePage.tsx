// Tab「密钥库」：~/.ssh 私钥总览、指纹检索、使用状态标记。
import { Clipboard, effect, signal, Text, View } from "nsh";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { describeError } from "../lib/keys";
import { logError, logOk, logWarn } from "../lib/log";
import { detectPpkFiles } from "../lib/importexport";
import { scanKeystore, type KeystoreEntry } from "../lib/keys";
import { allMarks, setKeyMark } from "../lib/store";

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
    <View class="gap-4">
      <View class="flex-row items-center gap-3">
        <Field label="检索" value={query()} onChange={query.set} class="w-96" placeholder="指纹或文件名" />
        <Button label="刷新" size="sm" onPress={() => void reload()} disabled={busy()} class="self-end" />
      </View>

      <If when={ppkCount() > 0}>
        <Card>
          <Text class="text-sm text-warning">检测到 {ppkCount()} 个 .ppk 文件（PuTTY 格式），OpenSSH 无法直接使用，需先转换。</Text>
        </Card>
      </If>

      <If when={filtered().length === 0}>
        <Card>
          <Text class="text-sm text-muted-foreground">{query() ? "无匹配项" : "~/.ssh 下未发现私钥文件"}</Text>
        </Card>
      </If>

      <View class="gap-2">
        <Each of={filtered()} key={(e) => e.file}>
          {(e) => (
            <View
              style={{ borderCurve: "continuous" }}
              class="flex-row items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
            >
              <View class="min-w-48 flex-1 gap-0.5">
                <View class="flex-row items-center gap-2">
                  <Text class="text-sm font-medium text-foreground">{e().file}</Text>
                  <If when={e().mark === "retired"}>
                    <Text class="text-xs text-warning">已废弃</Text>
                  </If>
                </View>
                <Text class="font-mono text-xs text-muted-foreground">{e().fingerprint ?? "—"}</Text>
              </View>
              <Text class="w-24 text-xs text-muted-foreground">{e().algorithm}</Text>
              <Text class="w-28 text-xs text-muted-foreground">{formatDate(e().mtimeMs)}</Text>
              <View class="flex-row gap-1">
                <Button label="公钥" size="sm" variant="ghost" disabled={!e().publicKey} onPress={() => void copyPub(e())} />
                <Button
                  label={e().mark === "inuse" ? "废弃" : "复用"}
                  size="sm"
                  variant="ghost"
                  onPress={() => void toggleMark(e())}
                />
              </View>
            </View>
          )}
        </Each>
      </View>
    </View>
  );
}
