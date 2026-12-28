// Tab「Config」：~/.ssh/config 的查看与编辑。保存自动备份，改动无损（保留注释/空行/未知指令）。
import { effect, signal, Text, View } from "nsh";
import { AlertDialog } from "nsh/base";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { describeError } from "../lib/keys";
import { logError, logOk } from "../lib/log";
import { loadSshConfig, saveSshConfig, appendHost, removeBlock, setField, getField, type ParsedConfig } from "../lib/sshconfig";

const MANAGED_FIELDS: Array<[string, string]> = [
  ["HostName", "主机名"],
  ["User", "用户"],
  ["Port", "端口"],
  ["IdentityFile", "私钥"],
];

export function ConfigPage() {
  const parsed = signal<ParsedConfig | null>(null);
  const missing = signal(false);
  const editing = signal(-1);
  const busy = signal(false);

  const ePattern = signal("");
  const eHost = signal("");
  const eUser = signal("");
  const ePort = signal("");
  const eIdentity = signal("");

  const newPattern = signal("");
  const newHost = signal("");
  const newUser = signal("");
  const newPort = signal("");
  const newIdentity = signal("");

  async function reload() {
    try {
      const { parsed: config, exists } = await loadSshConfig();
      parsed.set(config);
      missing.set(!exists);
      editing.set(-1);
    } catch (error) {
      logError(`读取 config 失败：${describeError(error)}`);
    }
  }

  effect(() => {
    void reload();
  });

  function startEdit(index: number) {
    const block = parsed()?.blocks[index];
    if (!block) return;
    editing.set(index);
    ePattern.set(block.pattern);
    eHost.set(getField(block, "HostName") ?? "");
    eUser.set(getField(block, "User") ?? "");
    ePort.set(getField(block, "Port") ?? "");
    eIdentity.set(getField(block, "IdentityFile") ?? "");
  }

  async function saveEdit() {
    const config = parsed();
    const index = editing();
    if (!config || index < 0) return;
    const block = config.blocks[index];
    if (!block) return;
    busy.set(true);
    try {
      let lines = config.lines;
      if (eHost().trim()) lines = setField(lines, block, "HostName", eHost().trim());
      if (eUser().trim()) lines = setField(lines, block, "User", eUser().trim());
      if (ePort().trim()) lines = setField(lines, block, "Port", ePort().trim());
      if (eIdentity().trim()) lines = setField(lines, block, "IdentityFile", eIdentity().trim());
      await saveSshConfig(lines);
      logOk(`Host ${block.pattern} 已更新`);
      await reload();
    } catch (error) {
      logError(`保存失败：${describeError(error)}`);
    } finally {
      busy.set(false);
    }
  }

  async function removeOne(index: number) {
    const config = parsed();
    const block = config?.blocks[index];
    if (!config || !block) return;
    const { action } = await AlertDialog.show({
      title: `删除 Host ${block.pattern}？`,
      description: "保存前自动备份当前 config，可在「备份」页恢复。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (action !== "delete") return;
    busy.set(true);
    try {
      await saveSshConfig(removeBlock(config.lines, config.blocks, block));
      logOk(`Host ${block.pattern} 已删除`);
      await reload();
    } catch (error) {
      logError(`删除失败：${describeError(error)}`);
    } finally {
      busy.set(false);
    }
  }

  async function addHost() {
    const config = parsed();
    const pattern = newPattern().trim();
    if (!config || !pattern || !/^[A-Za-z0-9.*?-\s]+$/.test(pattern)) {
      logError("请填写合法的 Host 别名");
      return;
    }
    busy.set(true);
    try {
      const fields: Array<[string, string]> = [];
      if (newHost().trim()) fields.push(["HostName", newHost().trim()]);
      if (newUser().trim()) fields.push(["User", newUser().trim()]);
      if (newPort().trim()) fields.push(["Port", newPort().trim()]);
      if (newIdentity().trim()) fields.push(["IdentityFile", newIdentity().trim()]);
      await saveSshConfig(appendHost(config.lines, pattern, fields));
      logOk(`Host ${pattern} 已添加`);
      newPattern.set("");
      newHost.set("");
      newUser.set("");
      newPort.set("");
      newIdentity.set("");
      await reload();
    } catch (error) {
      logError(`添加失败：${describeError(error)}`);
    } finally {
      busy.set(false);
    }
  }

  const blocks = () => parsed()?.blocks ?? [];

  return (
    <View class="gap-4">
      <If when={missing()}>
        <Card>
          <Text class="text-sm text-muted-foreground">~/.ssh/config 不存在，保存后自动创建。</Text>
        </Card>
      </If>

      <View class="gap-2">
        <Each of={blocks()} key={(b) => `${b.headerIndex}-${b.pattern}`}>
          {(b) => (
            <View
              style={{ borderCurve: "continuous" }}
              class="flex-row items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
            >
              <View class="min-w-72 flex-1 gap-0.5">
                <Text class="text-sm font-medium text-foreground">{b().pattern}</Text>
                <Text class="text-xs text-muted-foreground">
                  {MANAGED_FIELDS.map(([kw]) => getField(b(), kw))
                    .filter((v) => v)
                    .join("  ·  ") || "—"}
                </Text>
              </View>
              <If when={b().isHost && editing() !== blocks().indexOf(b())}>
                <View class="flex-row gap-1">
                  <Button label="编辑" size="sm" variant="ghost" onPress={() => startEdit(blocks().indexOf(b()))} />
                  <Button label="删除" size="sm" variant="ghost" onPress={() => void removeOne(blocks().indexOf(b()))} />
                </View>
              </If>
            </View>
          )}
        </Each>
      </View>

      <If when={editing() >= 0}>
        <Card title={`编辑 ${ePattern()}`}>
          <View class="flex-row items-start gap-4">
            <Field label="HostName" value={eHost()} onChange={eHost.set} class="flex-1" />
            <Field label="User" value={eUser()} onChange={eUser.set} class="w-44" />
            <Field label="Port" value={ePort()} onChange={ePort.set} class="w-24" />
            <Field label="IdentityFile" value={eIdentity()} onChange={eIdentity.set} class="flex-1" />
          </View>
          <View class="flex-row gap-2">
            <Button label="保存" variant="primary" size="sm" onPress={() => void saveEdit()} disabled={busy()} />
            <Button label="取消" size="sm" onPress={() => editing.set(-1)} />
          </View>
        </Card>
      </If>

      <Card title="新增 Host">
        <View class="flex-row items-start gap-4">
          <Field label="Host 别名" value={newPattern()} onChange={newPattern.set} class="w-52" placeholder="vt-lan" />
          <Field label="HostName" value={newHost()} onChange={newHost.set} class="flex-1" />
          <Field label="User" value={newUser()} onChange={newUser.set} class="w-44" />
          <Field label="Port" value={newPort()} onChange={newPort.set} class="w-24" placeholder="22" />
          <Field label="IdentityFile" value={newIdentity()} onChange={newIdentity.set} class="flex-1" />
        </View>
        <View class="flex-row">
          <Button label="添加" variant="primary" size="sm" onPress={() => void addHost()} disabled={busy()} />
        </View>
      </Card>
    </View>
  );
}
