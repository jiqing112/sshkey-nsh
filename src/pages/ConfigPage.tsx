// 页面「SSH 配置」：~/.ssh/config 的查看与编辑。保存自动备份，改动无损（保留注释/空行/未知指令）。
// 列表用「Host 别名 + 中文标签字段块」呈现；编辑在条目内展开，新增表单默认收起。
import { effect, signal, Text, View } from "nsh";
import { AlertDialog } from "nsh/base";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";
import { Field } from "../ui/Field";
import { PageHeader } from "../ui/PageHeader";
import { describeError } from "../lib/keys";
import { logError, logOk } from "../lib/log";
import { loadSshConfig, saveSshConfig, appendHost, removeBlock, setField, getField, type ParsedConfig, type SshBlock } from "../lib/sshconfig";

function chipsOf(block: SshBlock): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const hostName = getField(block, "HostName");
  if (hostName) out.push(["地址", hostName]);
  const user = getField(block, "User");
  if (user) out.push(["用户", user]);
  const port = getField(block, "Port");
  if (port) out.push(["端口", port]);
  const identity = getField(block, "IdentityFile");
  if (identity) out.push(["私钥", identity]);
  return out;
}

export function ConfigPage() {
  const parsed = signal<ParsedConfig | null>(null);
  const missing = signal(false);
  const editing = signal(-1);
  const adding = signal(false);
  const busy = signal(false);

  // 编辑中的字段
  const eHost = signal("");
  const eUser = signal("");
  const ePort = signal("");
  const eIdentity = signal("");

  // 新增表单字段
  const newPattern = signal("");
  const newHost = signal("");
  const newUser = signal("");
  const newPort = signal("");
  const newIdentity = signal("");
  const patternError = signal<string | null>(null);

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

  const blocks = () => parsed()?.blocks ?? [];
  const indexOfBlock = (b: SshBlock) => blocks().indexOf(b);

  function startEdit(index: number) {
    const block = parsed()?.blocks[index];
    if (!block) return;
    editing.set(index);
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
    if (!pattern) {
      patternError.set("请填写 Host 别名");
      logError("请填写 Host 别名");
      return;
    }
    if (!/^[A-Za-z0-9.*?-\s]+$/.test(pattern)) {
      patternError.set("别名只能包含字母、数字、点、星号、问号和连字符");
      logError("别名只能包含字母、数字、点、星号、问号和连字符");
      return;
    }
    if (!config) return;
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
      patternError.set(null);
      adding.set(false);
      await reload();
    } catch (error) {
      logError(`添加失败：${describeError(error)}`);
    } finally {
      busy.set(false);
    }
  }

  return (
    <View class="gap-5">
      <PageHeader title="SSH 配置" description="查看与编辑 ~/.ssh/config。只改动你填写的字段，注释、空行和未知指令原样保留；每次保存前自动备份。">
        <Button
          label={adding() ? "取消新增" : "新增主机"}
          variant={adding() ? "ghost" : "primary"}
          size="sm"
          onPress={() => {
            adding.update((v) => !v);
            patternError.set(null);
          }}
        />
      </PageHeader>

      <If when={missing()}>
        <View class="flex-row items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2">
          <Badge label="提示" tone="warning" />
          <Text class="text-xs text-muted-foreground">~/.ssh/config 尚不存在，第一次保存时会自动创建。</Text>
        </View>
      </If>

      <If when={adding()}>
        <Card title="新增主机" subtitle="只有「别名」必填，其余可以留空，之后随时可以编辑补全。">
          <View class="flex-row items-start gap-3">
            <Field
              label="别名（Host）"
              value={newPattern()}
              onChange={(v) => {
                newPattern.set(v);
                if (patternError()) patternError.set(null);
              }}
              placeholder="例如 myserver"
              error={patternError()}
              help="以后用 ssh myserver 就能连这台主机"
              class="w-56"
            />
            <Field label="主机地址（HostName）" value={newHost()} onChange={newHost.set} placeholder="192.168.1.10 或 example.com" class="flex-1" />
            <Field label="端口（Port）" value={newPort()} onChange={newPort.set} placeholder="22" class="w-28" />
          </View>
          <View class="flex-row items-start gap-3">
            <Field label="用户名（User）" value={newUser()} onChange={newUser.set} placeholder="root" class="w-56" />
            <Field label="私钥文件（IdentityFile）" value={newIdentity()} onChange={newIdentity.set} placeholder="~/.ssh/id_ed25519" class="flex-1" />
          </View>
          <View class="flex-row items-center gap-2">
            <Button label="添加主机" variant="primary" size="sm" onPress={() => void addHost()} disabled={busy()} />
            <Button label="取消" variant="ghost" size="sm" onPress={() => adding.set(false)} />
          </View>
        </Card>
      </If>

      <View class="gap-2">
        <Text class="text-sm font-medium text-muted-foreground">{`已有配置（${blocks().length}）`}</Text>

        <If when={blocks().length === 0}>
          <EmptyState
            title="~/.ssh/config 里还没有 Host 配置"
            hint="点击右上角「新增主机」创建第一条。保存时会自动创建 config 文件并留一份备份。"
          />
        </If>

        <View class="gap-2">
          <Each of={blocks()} key={(b) => `${b.headerIndex}-${b.pattern}`}>
            {(b) => (
              <View style={{ borderCurve: "continuous" }} class="gap-3 rounded-xl border border-border bg-card p-4">
                <View class="flex-row items-center gap-3">
                  <View class="flex-1 min-w-0 gap-1.5">
                    <View class="flex-row items-center gap-2">
                      <Text class="font-mono text-sm font-semibold text-foreground">
                        {b().isHost ? `Host ${b().pattern}` : b().pattern}
                      </Text>
                      <If when={!b().isHost}>
                        <Badge label="Match 规则 · 只读" />
                      </If>
                    </View>
                    <View class="flex-row flex-wrap items-center gap-1.5">
                      <Each of={chipsOf(b())} key={(c) => c[0]}>
                        {(c) => (
                          <View class="flex-row items-center gap-1 rounded-md bg-muted/60 px-2 py-1">
                            <Text class="text-xs text-muted-foreground">{c()[0]}</Text>
                            <Text class="text-xs text-foreground">{c()[1]}</Text>
                          </View>
                        )}
                      </Each>
                      <If when={chipsOf(b()).length === 0}>
                        <Text class="text-xs text-muted-foreground">未设置地址、用户、端口或私钥</Text>
                      </If>
                    </View>
                  </View>
                  <If when={b().isHost && editing() !== indexOfBlock(b())}>
                    <View class="flex-row gap-1">
                      <Button label="编辑" size="sm" variant="ghost" onPress={() => startEdit(indexOfBlock(b()))} />
                      <Button label="删除" size="sm" variant="danger" onPress={() => void removeOne(indexOfBlock(b()))} disabled={busy()} />
                    </View>
                  </If>
                </View>

                <If when={b().isHost && editing() === indexOfBlock(b())}>
                  <View class="gap-3 border-t border-border pt-3">
                    <Text class="text-xs text-muted-foreground">{`编辑 Host ${b().pattern}：留空的字段保持不变`}</Text>
                    <View class="flex-row items-start gap-3">
                      <Field label="主机地址" value={eHost()} onChange={eHost.set} placeholder="HostName" class="flex-1" />
                      <Field label="端口" value={ePort()} onChange={ePort.set} placeholder="Port" class="w-28" />
                      <Field label="用户名" value={eUser()} onChange={eUser.set} placeholder="User" class="w-44" />
                    </View>
                    <Field label="私钥文件" value={eIdentity()} onChange={eIdentity.set} placeholder="IdentityFile，例如 ~/.ssh/id_ed25519" />
                    <View class="flex-row gap-2">
                      <Button label="保存修改" variant="primary" size="sm" onPress={() => void saveEdit()} disabled={busy()} />
                      <Button label="取消" variant="ghost" size="sm" onPress={() => editing.set(-1)} />
                    </View>
                  </View>
                </If>
              </View>
            )}
          </Each>
        </View>
      </View>
    </View>
  );
}
