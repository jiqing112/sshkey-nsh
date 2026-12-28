// 页面「备份」：修改前的自动备份（config 与 authorized_keys），支持查看内容 / 恢复 / 删除。
import { effect, signal, Text, View } from "nsh";
import { AlertDialog } from "nsh/base";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { PageHeader } from "../ui/PageHeader";
import { describeError } from "../lib/keys";
import { logError, logOk } from "../lib/log";
import {
  deleteBackup,
  listBackups,
  readBackup,
  restoreAuthorizedKeys,
  restoreSshConfig,
  type BackupEntry,
} from "../lib/backup";
import { allHosts } from "../lib/store";

const KIND_LABEL: Record<BackupEntry["kind"], string> = {
  ssh_config: "SSH 配置",
  authorized_keys: "远程授权",
  other: "其他",
};

function formatMeta(entry: BackupEntry): string {
  const d = new Date(entry.mtimeMs);
  const p = (n: number) => String(n).padStart(2, "0");
  const size = entry.size > 10240 ? `${(entry.size / 1024).toFixed(0)} KB` : `${entry.size} B`;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} · ${size}`;
}

function titleOf(entry: BackupEntry): string {
  if (entry.kind === "authorized_keys") return `authorized_keys · ${entry.target ?? "未知主机"}`;
  if (entry.kind === "ssh_config") return "~/.ssh/config";
  return entry.name;
}

export function BackupPage() {
  const entries = signal<BackupEntry[]>([]);
  const expanded = signal("");
  const content = signal("");
  const busy = signal(false);

  async function reload() {
    entries.set(await listBackups());
  }

  effect(() => {
    void reload();
  });

  async function toggleExpand(entry: BackupEntry) {
    if (expanded() === entry.name) {
      expanded.set("");
      return;
    }
    try {
      const text = await readBackup(entry.name);
      content.set(text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text);
      expanded.set(entry.name);
    } catch (error) {
      logError(`读取备份失败：${describeError(error)}`);
    }
  }

  async function restore(entry: BackupEntry) {
    if (entry.kind === "ssh_config") {
      const { action } = await AlertDialog.show({
        title: "恢复此 config 备份？",
        description: "当前 config 会先备份一份再覆盖。",
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "restore", label: "恢复", role: "destructive" },
        ],
      });
      if (action !== "restore") return;
      busy.set(true);
      try {
        await restoreSshConfig(entry.name);
        logOk("config 已恢复");
      } catch (error) {
        logError(`恢复失败：${describeError(error)}`);
      } finally {
        busy.set(false);
      }
      return;
    }
    if (entry.kind === "authorized_keys" && entry.target) {
      const [userHost, port] = entry.target.split(":");
      const at = userHost.indexOf("@");
      const user = userHost.slice(0, at);
      const host = userHost.slice(at + 1);
      const record = allHosts().find((h) => h.host === host && h.user === user && h.port === Number(port));
      if (!record || !record.keyPath) {
        logError("主机不在管理列表或未记录私钥，无法自动恢复；可手动将备份内容写回 authorized_keys");
        return;
      }
      const { action } = await AlertDialog.show({
        title: `恢复 ${record.id} 的 authorized_keys？`,
        description: "远端与本地都会先备份当前版本。",
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "restore", label: "恢复", role: "destructive" },
        ],
      });
      if (action !== "restore") return;
      busy.set(true);
      try {
        const result = await restoreAuthorizedKeys(entry.name, { host, port: Number(port), user }, record.keyPath);
        if (result.ok) logOk(`${record.id} 的 authorized_keys 已恢复`);
        else logError(`恢复失败：${result.reason}`);
      } finally {
        busy.set(false);
      }
    }
  }

  async function remove(entry: BackupEntry) {
    const { action } = await AlertDialog.show({
      title: `删除备份 ${entry.name}？`,
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (action !== "delete") return;
    try {
      await deleteBackup(entry.name);
      if (expanded() === entry.name) expanded.set("");
      await reload();
    } catch (error) {
      logError(`删除失败：${describeError(error)}`);
    }
  }

  return (
    <View class="gap-5">
      <PageHeader
        title="备份"
        description="修改 ~/.ssh/config 或远程 authorized_keys 之前自动留存的副本，可以查看内容、恢复或删除。"
      >
        <Button label="刷新" size="sm" onPress={() => void reload()} />
      </PageHeader>

      <If
        when={entries().length === 0}
        else={
          <View class="gap-2">
            <Each of={entries()} key={(e) => e.name}>
              {(e) => (
                <View class="gap-2">
                  <View
                    style={{ borderCurve: "continuous" }}
                    class="flex-row items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
                  >
                    <Badge label={KIND_LABEL[e().kind]} tone={e().kind === "ssh_config" ? "primary" : "neutral"} />
                    <View class="flex-1 min-w-0 gap-0.5">
                      <Text class="text-sm font-medium text-foreground">{titleOf(e())}</Text>
                      <Text class="font-mono text-xs text-muted-foreground">{e().name}</Text>
                    </View>
                    <Text class="w-40 text-right text-xs text-muted-foreground tabular-nums">{formatMeta(e())}</Text>
                    <View class="flex-row gap-1">
                      <Button
                        label={expanded() === e().name ? "收起" : "查看"}
                        size="sm"
                        variant="ghost"
                        onPress={() => void toggleExpand(e())}
                      />
                      <If when={e().kind !== "other"}>
                        <Button label="恢复" size="sm" onPress={() => void restore(e())} disabled={busy()} />
                      </If>
                      <Button label="删除" size="sm" variant="danger" onPress={() => void remove(e())} />
                    </View>
                  </View>
                  <If when={expanded() === e().name}>
                    <View class="gap-1.5 rounded-lg border border-border bg-muted/30 p-3">
                      <Text class="text-xs font-medium text-muted-foreground">备份内容（最多显示前 4000 个字符）</Text>
                      <View class="max-h-48 overflow-hidden">
                        <Text class="font-mono text-xs text-foreground">{content()}</Text>
                      </View>
                    </View>
                  </If>
                </View>
              )}
            </Each>
          </View>
        }
      >
        <EmptyState
          title="暂无备份"
          hint="修改 ~/.ssh/config 或推送、撤销远程公钥时，会自动在这里留一份备份。"
        />
      </If>
    </View>
  );
}
