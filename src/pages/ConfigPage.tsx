// 页面「SSH 配置」：~/.ssh/config 的查看与编辑。
// 表单模式无损保存（保留注释/空行/未知指令），支持搜索、代理与高级选项；原始模式直接编辑全文。
import { effect, signal, Text, View } from "nsh";
import { AlertDialog, Editor, Input } from "nsh/base";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";
import { Field } from "../ui/Field";
import { PageHeader } from "../ui/PageHeader";
import { Segmented } from "../ui/Segmented";
import type { SelectOption } from "../ui/Select";
import { CONTROL, RADIUS, TEXT } from "../ui/tokens";
import { describeError } from "../lib/keys";
import { logError, logOk } from "../lib/log";
import {
  appendHost,
  getField,
  isValidProxyCommand,
  loadSshConfig,
  parseSocks5ProxyCommand,
  removeBlock,
  replaceBlockFields,
  saveSshConfig,
  saveSshConfigText,
  socks5ProxyCommand,
  type ParsedConfig,
  type SshBlock,
} from "../lib/sshconfig";

type ProxyType = "none" | "jump" | "socks5" | "command";
type StrictMode = "" | "yes" | "no" | "ask";

const PROXY_OPTIONS: SelectOption<ProxyType>[] = [
  { value: "none", title: "无" },
  { value: "jump", title: "跳板机" },
  { value: "socks5", title: "SOCKS5" },
  { value: "command", title: "自定义" },
];

const STRICT_OPTIONS: SelectOption<StrictMode>[] = [
  { value: "", title: "默认" },
  { value: "ask", title: "询问" },
  { value: "yes", title: "是" },
  { value: "no", title: "否" },
];

const AGENT_OPTIONS: SelectOption<"no" | "yes">[] = [
  { value: "no", title: "否" },
  { value: "yes", title: "是" },
];

function createDraft() {
  return {
    host: signal(""),
    port: signal(""),
    user: signal(""),
    identity: signal(""),
    proxyType: signal<ProxyType>("none"),
    jump: signal(""),
    socksHost: signal(""),
    socksPort: signal("1080"),
    proxyCommand: signal(""),
    strict: signal<StrictMode>(""),
    alive: signal(""),
    forwardAgent: signal(false),
    localForward: signal(""),
    remoteForward: signal(""),
    dynamicForward: signal(""),
    portError: signal<string | null>(null),
    proxyError: signal<string | null>(null),
  };
}

type HostDraft = ReturnType<typeof createDraft>;

function fillDraft(d: HostDraft, block: SshBlock | null) {
  d.host.set(block ? getField(block, "HostName") ?? "" : "");
  d.user.set(block ? getField(block, "User") ?? "" : "");
  d.port.set(block ? getField(block, "Port") ?? "" : "");
  d.identity.set(block ? getField(block, "IdentityFile") ?? "" : "");
  d.jump.set("");
  d.socksHost.set("");
  d.socksPort.set("1080");
  d.proxyCommand.set("");
  d.proxyType.set("none");
  d.strict.set("");
  d.alive.set("");
  d.forwardAgent.set(false);
  d.localForward.set("");
  d.remoteForward.set("");
  d.dynamicForward.set("");
  d.portError.set(null);
  d.proxyError.set(null);
  if (!block) return;

  const jump = getField(block, "ProxyJump") ?? "";
  const command = getField(block, "ProxyCommand") ?? "";
  const socks = command ? parseSocks5ProxyCommand(command) : null;
  if (jump.trim()) {
    d.proxyType.set("jump");
    d.jump.set(jump);
  } else if (socks) {
    d.proxyType.set("socks5");
    d.socksHost.set(socks.host);
    d.socksPort.set(socks.port);
  } else if (command.trim()) {
    d.proxyType.set("command");
    d.proxyCommand.set(command);
  }

  const strict = (getField(block, "StrictHostKeyChecking") ?? "").toLowerCase();
  d.strict.set(strict === "yes" || strict === "no" || strict === "ask" ? strict : "");
  d.alive.set(getField(block, "ServerAliveInterval") ?? "");
  d.forwardAgent.set((getField(block, "ForwardAgent") ?? "").toLowerCase() === "yes");
  d.localForward.set(getField(block, "LocalForward") ?? "");
  d.remoteForward.set(getField(block, "RemoteForward") ?? "");
  d.dynamicForward.set(getField(block, "DynamicForward") ?? "");
}

function isValidPort(value: string): boolean {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535;
}

function validateDraft(d: HostDraft): { portError: string | null; proxyError: string | null } {
  const port = d.port().trim();
  const portError = port && !isValidPort(port) ? "端口需为 1–65535" : null;
  let proxyError: string | null = null;
  const type = d.proxyType();
  if (type === "jump" && !d.jump().trim()) {
    proxyError = "请填写跳板机";
  } else if (type === "socks5") {
    if (!d.socksHost().trim()) proxyError = "请填写 SOCKS5 地址";
    else if (!isValidPort(d.socksPort().trim())) proxyError = "SOCKS5 端口需为 1–65535";
  } else if (type === "command") {
    const command = d.proxyCommand().trim();
    if (!command) proxyError = "请填写代理命令";
    else if (!isValidProxyCommand(command)) proxyError = "命令需包含 %h 与 %p";
  }
  return { portError, proxyError };
}

function fieldsOfDraft(d: HostDraft): Array<[string, string]> {
  const fields: Array<[string, string]> = [];
  const push = (keyword: string, value: string) => {
    const v = value.trim();
    if (v) fields.push([keyword, v]);
  };
  push("HostName", d.host());
  push("User", d.user());
  push("Port", d.port());
  push("IdentityFile", d.identity());
  const type = d.proxyType();
  if (type === "jump") push("ProxyJump", d.jump());
  else if (type === "socks5") push("ProxyCommand", socks5ProxyCommand(d.socksHost().trim(), d.socksPort().trim()));
  else if (type === "command") push("ProxyCommand", d.proxyCommand());
  if (d.strict()) push("StrictHostKeyChecking", d.strict());
  push("ServerAliveInterval", d.alive());
  if (d.forwardAgent()) push("ForwardAgent", "yes");
  push("LocalForward", d.localForward());
  push("RemoteForward", d.remoteForward());
  push("DynamicForward", d.dynamicForward());
  return fields;
}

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
  const jump = getField(block, "ProxyJump");
  const command = getField(block, "ProxyCommand");
  if (jump) {
    out.push(["代理", `跳板机 ${jump}`]);
  } else if (command) {
    const socks = parseSocks5ProxyCommand(command);
    out.push(["代理", socks ? `SOCKS5 ${socks.host}:${socks.port}` : "自定义"]);
  }
  const forwards: string[] = [];
  const local = getField(block, "LocalForward");
  if (local) forwards.push(`L ${local}`);
  const remote = getField(block, "RemoteForward");
  if (remote) forwards.push(`R ${remote}`);
  const dynamic = getField(block, "DynamicForward");
  if (dynamic) forwards.push(`D ${dynamic}`);
  if (forwards.length > 0) out.push(["转发", forwards.join(" · ")]);
  return out;
}

function matchesQuery(block: SshBlock, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (block.pattern.toLowerCase().includes(q)) return true;
  return block.fields.some((f) => f.keyword.toLowerCase().includes(q) || f.value.toLowerCase().includes(q));
}

/** 主机字段表单：新增与编辑共用。包含基础字段、代理与高级选项。 */
function HostForm(props: {
  draft: HostDraft;
  pattern?: { value: () => string; onChange: (v: string) => void; error: () => string | null };
}) {
  const d = () => props.draft;
  const clearProxyError = () => {
    if (d().proxyError()) d().proxyError.set(null);
  };
  const socksPreview = () => {
    const host = d().socksHost().trim();
    const port = d().socksPort().trim();
    return host && isValidPort(port) ? socks5ProxyCommand(host, port) : "";
  };
  return (
    <View class="gap-3">
      <View class="flex-row items-start gap-3">
        <If when={props.pattern}>
          <Field
            label="别名"
            value={props.pattern!.value()}
            onChange={(v) => props.pattern!.onChange(v)}
            placeholder="myserver"
            error={props.pattern!.error()}
            class="w-44"
          />
        </If>
        <Field label="主机地址" value={d().host()} onChange={d().host.set} placeholder="192.168.1.10" class="flex-1" />
        <Field
          label="端口"
          value={d().port()}
          onChange={(v) => {
            d().port.set(v);
            if (d().portError()) d().portError.set(null);
          }}
          placeholder="22"
          error={d().portError()}
          class="w-24"
        />
        <If when={!props.pattern}>
          <Field label="用户名" value={d().user()} onChange={d().user.set} placeholder="root" class="w-36" />
        </If>
      </View>

      <View class="flex-row items-start gap-3">
        <If when={props.pattern}>
          <Field label="用户名" value={d().user()} onChange={d().user.set} placeholder="root" class="w-44" />
        </If>
        <Field label="私钥文件" value={d().identity()} onChange={d().identity.set} placeholder="~/.ssh/id_ed25519" class="flex-1" />
      </View>

      <View class="gap-3 border-t border-border pt-3">
        <View class="gap-2">
          <Text class={TEXT.label}>代理</Text>
          <Segmented
            options={PROXY_OPTIONS}
            value={d().proxyType()}
            onChange={(v) => {
              d().proxyType.set(v);
              clearProxyError();
            }}
            accessibilityLabel="代理"
            class="w-72"
          />
        </View>
        <If when={d().proxyType() === "jump"}>
          <Field
            label="跳板机地址"
            value={d().jump()}
            onChange={(v) => {
              d().jump.set(v);
              clearProxyError();
            }}
            placeholder="user@bastion:22"
          />
        </If>
        <If when={d().proxyType() === "socks5"}>
          <View class="gap-2">
            <View class="flex-row items-start gap-3">
              <Field
                label="SOCKS5 地址"
                value={d().socksHost()}
                onChange={(v) => {
                  d().socksHost.set(v);
                  clearProxyError();
                }}
                placeholder="127.0.0.1"
                class="flex-1"
              />
              <Field
                label="SOCKS5 端口"
                value={d().socksPort()}
                onChange={(v) => {
                  d().socksPort.set(v);
                  clearProxyError();
                }}
                placeholder="1080"
                class="w-32"
              />
            </View>
            <If when={socksPreview()}>
              <Text class={TEXT.mono}>{socksPreview()}</Text>
            </If>
          </View>
        </If>
        <If when={d().proxyType() === "command"}>
          <Field
            label="代理命令"
            value={d().proxyCommand()}
            onChange={(v) => {
              d().proxyCommand.set(v);
              clearProxyError();
            }}
            placeholder="nc -X 5 -x 127.0.0.1:1080 %h %p"
          />
        </If>
        <If when={d().proxyError()}>
          <Text class={TEXT.error}>{d().proxyError()}</Text>
        </If>
      </View>

      <View class="flex-row items-start gap-3 border-t border-border pt-3">
        <View class="gap-2">
          <Text class={TEXT.label}>主机密钥校验</Text>
          <Segmented
            options={STRICT_OPTIONS}
            value={d().strict()}
            onChange={d().strict.set}
            accessibilityLabel="主机密钥校验"
            class="w-56"
          />
        </View>
        <View class="gap-2">
          <Text class={TEXT.label}>代理转发</Text>
          <Segmented
            options={AGENT_OPTIONS}
            value={d().forwardAgent() ? "yes" : "no"}
            onChange={(v) => d().forwardAgent.set(v === "yes")}
            accessibilityLabel="代理转发"
            class="w-28"
          />
        </View>
        <Field label="心跳间隔 (秒)" value={d().alive()} onChange={d().alive.set} placeholder="60" class="w-32" />
      </View>

      <View class="flex-row items-start gap-3">
        <Field label="本地转发" value={d().localForward()} onChange={d().localForward.set} placeholder="8080 localhost:80" class="flex-1" />
        <Field label="远程转发" value={d().remoteForward()} onChange={d().remoteForward.set} placeholder="9090 localhost:3000" class="flex-1" />
        <Field label="动态转发" value={d().dynamicForward()} onChange={d().dynamicForward.set} placeholder="1080" class="w-32" />
      </View>
    </View>
  );
}

export function ConfigPage() {
  const parsed = signal<ParsedConfig | null>(null);
  const missing = signal(false);
  const editing = signal(-1);
  const adding = signal(false);
  const busy = signal(false);
  const query = signal("");

  const rawMode = signal(false);
  const rawText = signal("");
  const rawDirty = signal(false);

  const editDraft = createDraft();
  const newDraft = createDraft();
  const newPattern = signal("");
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
  const filtered = () => blocks().filter((b) => matchesQuery(b, query()));
  const indexOfBlock = (b: SshBlock) => blocks().indexOf(b);

  function startEdit(index: number) {
    const block = parsed()?.blocks[index];
    if (!block) return;
    fillDraft(editDraft, block);
    adding.set(false);
    editing.set(index);
  }

  async function saveEdit() {
    const config = parsed();
    const index = editing();
    if (!config || index < 0) return;
    const block = config.blocks[index];
    if (!block) return;
    const { portError, proxyError } = validateDraft(editDraft);
    editDraft.portError.set(portError);
    editDraft.proxyError.set(proxyError);
    if (portError || proxyError) return;
    busy.set(true);
    try {
      await saveSshConfig(replaceBlockFields(config.lines, block, fieldsOfDraft(editDraft)));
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
      patternError.set("请填写别名");
      logError("请填写别名");
      return;
    }
    if (!/^[A-Za-z0-9.*?-\s]+$/.test(pattern)) {
      patternError.set("只能包含字母、数字、点、星号、问号和连字符");
      logError("别名格式不正确");
      return;
    }
    if (!config) return;
    const { portError, proxyError } = validateDraft(newDraft);
    newDraft.portError.set(portError);
    newDraft.proxyError.set(proxyError);
    if (portError || proxyError) return;
    busy.set(true);
    try {
      await saveSshConfig(appendHost(config.lines, pattern, fieldsOfDraft(newDraft)));
      logOk(`Host ${pattern} 已添加`);
      newPattern.set("");
      fillDraft(newDraft, null);
      patternError.set(null);
      adding.set(false);
      await reload();
    } catch (error) {
      logError(`添加失败：${describeError(error)}`);
    } finally {
      busy.set(false);
    }
  }

  function enterRaw() {
    rawText.set(parsed()?.lines.join("\n") ?? "");
    rawDirty.set(false);
    adding.set(false);
    editing.set(-1);
    rawMode.set(true);
  }

  async function resetRaw() {
    await reload();
    rawText.set(parsed()?.lines.join("\n") ?? "");
    rawDirty.set(false);
  }

  async function saveRaw() {
    busy.set(true);
    try {
      await saveSshConfigText(rawText());
      await reload();
      rawText.set(parsed()?.lines.join("\n") ?? "");
      rawDirty.set(false);
      logOk("config 已保存");
    } catch (error) {
      logError(`保存失败：${describeError(error)}`);
    } finally {
      busy.set(false);
    }
  }

  return (
    <View class="gap-6">
      <PageHeader title="SSH 配置">
        <View class="flex-row items-center gap-2">
          <If when={rawMode()}>
            <Button
              testID="config-mode-form"
              label="表单视图"
              variant="ghost"
              size="sm"
              onPress={() => {
                rawMode.set(false);
                void reload();
              }}
            />
            <Button
              testID="config-raw-reset"
              label="还原"
              variant="ghost"
              size="sm"
              disabled={!rawDirty() || busy()}
              onPress={() => void resetRaw()}
            />
            <Button
              testID="config-raw-save"
              label="保存"
              variant="primary"
              size="sm"
              disabled={!rawDirty() || busy()}
              onPress={() => void saveRaw()}
            />
          </If>
          <If when={!rawMode()}>
            <Button testID="config-mode-raw" label="原始编辑" variant="ghost" size="sm" onPress={() => enterRaw()} />
            <Button
              testID="config-add"
              label={adding() ? "取消" : "新增主机"}
              variant={adding() ? "ghost" : "primary"}
              size="sm"
              onPress={() => {
                adding.update((v) => !v);
                editing.set(-1);
                patternError.set(null);
              }}
            />
          </If>
        </View>
      </PageHeader>

      <If when={missing()}>
        <View class="flex-row items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2">
          <Badge label="提示" tone="warning" />
          <Text class={TEXT.muted}>~/.ssh/config 不存在，保存后自动创建</Text>
        </View>
      </If>

      <If when={rawMode()}>
        <View class="gap-3">
          <View class="flex-row items-center gap-2">
            <Text class={TEXT.mono}>~/.ssh/config</Text>
            <If when={rawDirty()}>
              <Badge label="未保存" tone="warning" />
            </If>
          </View>
          <View style={{ height: 480 }} class="overflow-hidden rounded-xl border border-border bg-card">
            <Editor
              testID="config-editor"
              value={rawText()}
              onChange={({ value }) => {
                rawText.set(value);
                rawDirty.set(true);
              }}
              language="ini"
              lineNumbers
              softWrap
              accessibilityLabel="config 原始内容"
              class="h-full"
            />
          </View>
        </View>
      </If>

      <If when={!rawMode()}>
        <If when={adding()}>
          <Card title="新增主机">
            <View class="gap-3">
              <HostForm
                draft={newDraft}
                pattern={{
                  value: newPattern,
                  onChange: (v) => {
                    newPattern.set(v);
                    if (patternError()) patternError.set(null);
                  },
                  error: patternError,
                }}
              />
              <View class="flex-row gap-2">
                <Button testID="config-add-submit" label="添加" variant="primary" size="sm" onPress={() => void addHost()} disabled={busy()} />
                <Button label="取消" variant="ghost" size="sm" onPress={() => adding.set(false)} />
              </View>
            </View>
          </Card>
        </If>

        <If when={blocks().length > 0}>
          <Input
            value={query()}
            onChange={({ value }) => query.set(value)}
            placeholder="搜索主机"
            accessibilityLabel="搜索主机"
            class={`${CONTROL} ${RADIUS.control} w-72`}
          />
        </If>

        <If when={blocks().length === 0}>
          <EmptyState title="暂无 Host 配置">
            <Button testID="config-add-empty" label="新增主机" size="sm" variant="primary" onPress={() => adding.set(true)} />
          </EmptyState>
        </If>

        <If when={blocks().length > 0 && filtered().length === 0}>
          <EmptyState title="无匹配的主机" />
        </If>

        <If when={filtered().length > 0}>
          <View class="gap-2">
            <Each of={filtered()} key={(b) => `${b.headerIndex}-${b.pattern}`}>
              {(b) => (
                <View style={{ borderCurve: "continuous" }} class="gap-3 rounded-xl border border-border bg-card p-4">
                  <View class="flex-row items-center gap-3">
                    <View class="flex-1 min-w-0 gap-1.5">
                      <View class="flex-row items-center gap-2">
                        <Text class="font-mono text-sm font-semibold text-foreground">
                          {b().isHost ? `Host ${b().pattern}` : b().pattern}
                        </Text>
                        <If when={!b().isHost}>
                          <Badge label="只读" />
                        </If>
                      </View>
                      <View class="flex-row flex-wrap items-center gap-1.5">
                        <Each of={chipsOf(b())} key={(c) => c[0]}>
                          {(c) => (
                            <View class="flex-row items-center gap-1 rounded-md bg-muted/60 px-2 py-1">
                              <Text class={TEXT.muted}>{c()[0]}</Text>
                              <Text class="text-xs text-foreground">{c()[1]}</Text>
                            </View>
                          )}
                        </Each>
                        <If when={chipsOf(b()).length === 0}>
                          <Text class={TEXT.muted}>未设置字段</Text>
                        </If>
                      </View>
                    </View>
                    <If when={b().isHost && editing() !== indexOfBlock(b())}>
                      <View class="flex-row gap-1">
                        <Button
                          testID={`config-edit-${b().pattern}`}
                          label="编辑"
                          size="sm"
                          variant="ghost"
                          onPress={() => startEdit(indexOfBlock(b()))}
                        />
                        <Button
                          testID={`config-delete-${b().pattern}`}
                          label="删除"
                          size="sm"
                          variant="danger"
                          onPress={() => void removeOne(indexOfBlock(b()))}
                          disabled={busy()}
                        />
                      </View>
                    </If>
                  </View>

                  <If when={b().isHost && editing() === indexOfBlock(b())}>
                    <View class="gap-3 border-t border-border pt-3">
                      <HostForm draft={editDraft} />
                      <View class="flex-row gap-2">
                        <Button label="保存" variant="primary" size="sm" onPress={() => void saveEdit()} disabled={busy()} />
                        <Button label="取消" variant="ghost" size="sm" onPress={() => editing.set(-1)} />
                      </View>
                    </View>
                  </If>
                </View>
              )}
            </Each>
          </View>
        </If>
      </If>
    </View>
  );
}
