// 页面「主机」：左侧主机列表（勾选批量操作）+ 右侧主机详情（连接 / 测试 / 推送 / 撤销 / 移除）。
import { Clipboard, signal, Text, View } from "nsh";
import { AlertDialog, Input } from "nsh/base";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Check } from "../ui/Check";
import { EmptyState } from "../ui/EmptyState";
import { Field } from "../ui/Field";
import { InfoRow } from "../ui/InfoRow";
import { PageHeader } from "../ui/PageHeader";
import { Select } from "../ui/Select";
import type { SelectOption } from "../ui/Select";
import { CONTROL, RADIUS, TEXT } from "../ui/tokens";
import { logError, logInfo, logOk, logWarn } from "../lib/log";
import { deleteKeyPair, fingerprintOf, generateKeyPair } from "../lib/keys";
import { openTerminal, pushPublicKey, revokePublicKey, testPasswordless } from "../lib/remote";
import { allHosts, currentKeyInfo, removeHost, setCurrentKey, upsertHost, type ManagedHost } from "../lib/store";
import { exportHosts, importFromSshConfig } from "../lib/importexport";
import { setTab } from "../lib/nav";

type RevokeAuth = "key" | "password";

const REVOKE_AUTH_OPTIONS: SelectOption<RevokeAuth>[] = [
  { value: "key", title: "记录的私钥" },
  { value: "password", title: "密码" },
];

const fileName = (p: string) => (p ? p.split(/[\\/]/).pop() ?? p : "未记录");
const shortFp = (fp: string) => (fp ? (fp.length > 24 ? `${fp.slice(0, 23)}…` : fp) : "未记录指纹");
const shortDate = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");

export function HostsPage() {
  const selected = signal<Record<string, boolean>>({});
  const detailId = signal("");
  const busy = signal(false);
  const query = signal("");

  const revokeOpen = signal(false);
  const revokeFingerprint = signal("");
  const revokeAuth = signal<RevokeAuth>("key");
  const revokePassword = signal("");

  const hosts = () => allHosts();
  const key = () => currentKeyInfo();
  const visible = () => {
    const q = query().trim().toLowerCase();
    if (!q) return hosts();
    return hosts().filter((h) => `${h.id} ${h.host} ${h.user} ${h.keyPath} ${h.fingerprint}`.toLowerCase().includes(q));
  };
  const selectedIds = () => visible().filter((h) => selected()[h.id]).map((h) => h.id);
  const allChecked = () => visible().length > 0 && visible().every((h) => selected()[h.id]);
  const partiallyChecked = () => visible().some((h) => selected()[h.id]) && !allChecked();
  const detailHost = () => hosts().find((h) => h.id === detailId()) ?? null;

  function toggleAll(checked: boolean) {
    const next = { ...selected() };
    for (const h of visible()) {
      if (checked) next[h.id] = true;
      else delete next[h.id];
    }
    selected.set(next);
  }

  function openDetail(h: ManagedHost) {
    detailId.set(h.id);
    revokeOpen.set(false);
    revokeFingerprint.set(h.fingerprint);
    revokeAuth.set("key");
    revokePassword.set("");
  }

  function openRevoke(h: ManagedHost) {
    revokeFingerprint.set(h.fingerprint);
    revokeAuth.set("key");
    revokePassword.set("");
    revokeOpen.set(true);
  }

  async function connectOne(h: ManagedHost) {
    const result = await openTerminal({ host: h.host, port: h.port, user: h.user }, h.keyPath || undefined);
    if (!result.ok) logError(`无法打开终端：${result.reason}`);
  }

  async function showPublicKey(h: ManagedHost) {
    if (h.publicKey) {
      await Clipboard.writeText(h.publicKey);
      logOk(`已复制 ${h.id} 的公钥`);
      return;
    }
    logInfo(`${h.id} 未记录公钥`);
  }

  async function removeOne(h: ManagedHost) {
    const { action } = await AlertDialog.show({
      title: `移除 ${h.id}？`,
      description: "仅删除本列表记录，不影响远程 authorized_keys。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "remove", label: "移除", role: "destructive" },
      ],
    });
    if (action === "remove") {
      await removeHost(h.id);
      if (detailId() === h.id) detailId.set("");
      selected.update((s) => {
        const next = { ...s };
        delete next[h.id];
        return next;
      });
    }
  }

  async function testOne(h: ManagedHost) {
    if (!h.keyPath) {
      logWarn(`${h.id} 未记录私钥路径，无法测试`);
      return;
    }
    busy.set(true);
    try {
      const result = await testPasswordless({ host: h.host, port: h.port, user: h.user }, h.keyPath);
      if (result.ok) logOk(`${h.id} 免密登录可用`);
      else logError(`${h.id} 免密登录失败：${result.reason}`);
    } finally {
      busy.set(false);
    }
  }

  async function pushOne(h: ManagedHost) {
    const k = key();
    if (!k) return;
    busy.set(true);
    try {
      const keyPath = h.keyPath || k.privateKeyPath;
      const outcome = await pushPublicKey(
        { host: h.host, port: h.port, user: h.user },
        { kind: "key", keyPath },
        k.publicKey
      );
      if (outcome.ok) {
        logOk(`已推送公钥到 ${h.id}`);
        await upsertHost({
          host: h.host,
          port: h.port,
          user: h.user,
          keyPath,
          publicKey: k.publicKey,
          fingerprint: k.fingerprint.startsWith("SHA256:") ? k.fingerprint : await fingerprintOf(k.publicKey),
        });
      } else {
        logError(`推送 ${h.id} 失败：${outcome.reason}`);
      }
    } finally {
      busy.set(false);
    }
  }

  async function pushSelected() {
    const k = key();
    if (!k) return;
    const ids = selectedIds();
    if (ids.length === 0) return;
    busy.set(true);
    try {
      for (const id of ids) {
        const h = hosts().find((x) => x.id === id);
        if (!h) continue;
        const outcome = await pushPublicKey(
          { host: h.host, port: h.port, user: h.user },
          { kind: "key", keyPath: h.keyPath || k.privateKeyPath },
          k.publicKey
        );
        if (outcome.ok) logOk(`已推送 ${h.id}`);
        else logError(`推送 ${h.id} 失败：${outcome.reason}`);
      }
    } finally {
      busy.set(false);
    }
  }

  async function testSelected() {
    const targets = hosts().filter((h) => selected()[h.id]);
    if (targets.length === 0) return;
    busy.set(true);
    try {
      let okCount = 0;
      for (const h of targets) {
        if (!h.keyPath) {
          logWarn(`${h.id} 未记录私钥路径，跳过`);
          continue;
        }
        const result = await testPasswordless({ host: h.host, port: h.port, user: h.user }, h.keyPath);
        if (result.ok) {
          okCount += 1;
          logOk(`${h.id} 免密可用`);
        } else {
          logError(`${h.id} 免密失败：${result.reason}`);
        }
      }
      logOk(`批量测试完成：${okCount}/${targets.length} 可用`);
    } finally {
      busy.set(false);
    }
  }

  async function regenerateAndReplace() {
    const { action } = await AlertDialog.show({
      title: "重新生成并替换？",
      description: "删除当前本地密钥，生成新密钥，并推送到列表中的所有主机。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "replace", label: "替换", role: "destructive" },
      ],
    });
    if (action !== "replace") return;
    busy.set(true);
    try {
      const previous = key();
      if (previous) await deleteKeyPair(previous.privateKeyPath);
      const generated = await generateKeyPair({ algorithm: "ed25519", passphrase: "", filename: "" });
      setCurrentKey(generated);
      for (const h of hosts()) {
        const outcome = await pushPublicKey(
          { host: h.host, port: h.port, user: h.user },
          { kind: "key", keyPath: h.keyPath || generated.privateKeyPath },
          generated.publicKey
        );
        if (outcome.ok) {
          logOk(`已推送 ${h.id}`);
          await upsertHost({
            host: h.host,
            port: h.port,
            user: h.user,
            keyPath: generated.privateKeyPath,
            publicKey: generated.publicKey,
            fingerprint: generated.fingerprint,
          });
        } else {
          logError(`推送 ${h.id} 失败：${outcome.reason}`);
        }
      }
    } finally {
      busy.set(false);
    }
  }

  async function doImport() {
    const count = await importFromSshConfig();
    if (count === 0) logInfo("没有可导入的新主机");
  }

  async function doExport() {
    await exportHosts();
  }

  async function doRevoke(h: ManagedHost) {
    const fingerprint = revokeFingerprint().trim() || h.fingerprint;
    if (!fingerprint.startsWith("SHA256:")) {
      logError("请填写 SHA256: 开头的公钥指纹");
      return;
    }
    const auth =
      revokeAuth() === "password"
        ? ({ kind: "password", password: revokePassword() } as const)
        : ({ kind: "key", keyPath: h.keyPath } as const);
    if (auth.kind === "password" && !auth.password) {
      logError("请输入远程密码");
      return;
    }
    if (auth.kind === "key" && !auth.keyPath) {
      logError("该主机未记录私钥路径，请改用密码");
      return;
    }
    const { action } = await AlertDialog.show({
      title: `撤销 ${h.id} 上的公钥？`,
      description: "将从远程 ~/.ssh/authorized_keys 删除该指纹对应的公钥行，撤销后对应私钥无法再登录此主机。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "revoke", label: "撤销", role: "destructive" },
      ],
    });
    if (action !== "revoke") return;
    busy.set(true);
    try {
      const outcome = await revokePublicKey({ host: h.host, port: h.port, user: h.user }, auth, fingerprint);
      if (outcome.ok) {
        logOk(`已在 ${h.id} 撤销 ${fingerprint}`);
        revokeOpen.set(false);
      } else {
        logError(`撤销失败：${outcome.reason}`);
      }
    } finally {
      busy.set(false);
    }
  }

  return (
    <View class="gap-6">
      <PageHeader title="主机">
        <Button label="导入" size="sm" onPress={() => void doImport()} disabled={busy()} />
        <Button label="导出" size="sm" onPress={() => void doExport()} disabled={busy()} />
      </PageHeader>

      <View class="flex-row items-start gap-4">
        <View class="flex-1 min-w-0 gap-3">
          <If when={hosts().length > 0}>
            <Input
              value={query()}
              onChange={({ value }) => query.set(value)}
              placeholder="搜索主机"
              accessibilityLabel="搜索主机"
              class={`${CONTROL} ${RADIUS.control} w-72`}
            />
          </If>
          <View class="flex-row items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
            <Check label="全选" checked={allChecked()} indeterminate={partiallyChecked()} onChange={toggleAll} />
            <View class="flex-1" />
            <Button
              label="推送公钥"
              size="sm"
              variant="primary"
              onPress={() => void pushSelected()}
              disabled={busy() || selectedIds().length === 0 || !key()}
            />
            <Button label="测试免密" size="sm" onPress={() => void testSelected()} disabled={busy() || selectedIds().length === 0} />
            <Button
              label="重新生成并替换"
              size="sm"
              variant="danger"
              onPress={() => void regenerateAndReplace()}
              disabled={busy() || hosts().length === 0}
            />
          </View>

          <If when={hosts().length === 0}>
            <EmptyState title="暂无主机">
              <Button label="去推送公钥" size="sm" variant="primary" onPress={() => setTab("key")} />
            </EmptyState>
          </If>
          <If when={hosts().length > 0 && visible().length === 0}>
            <EmptyState title="无匹配的主机" />
          </If>
          <If when={visible().length > 0}>
            <View class="gap-2">
              <Each of={visible()} key={(h) => h.id}>
                  {(h) => (
                    <View
                      style={{ borderCurve: "continuous" }}
                      class={`flex-row items-center gap-3 rounded-lg border px-3 py-3 transition-colors ${
                        detailId() === h().id ? "border-primary bg-primary/5" : "border-border bg-card"
                      }`}
                    >
                      <Check
                        label=""
                        accessibilityLabel={`选择 ${h().id}`}
                        checked={!!selected()[h().id]}
                        onChange={(checked) => selected.update((s) => ({ ...s, [h().id]: checked }))}
                      />
                      <View
                        class="flex-1 min-w-0 gap-0.5"
                        role="button"
                        accessibilityLabel={`查看 ${h().id} 详情`}
                        onPress={() => openDetail(h())}
                      >
                        <Text class="text-sm font-medium text-foreground">{h().id}</Text>
                        <Text class={TEXT.muted}>
                          {`${fileName(h().keyPath)} · ${shortFp(h().fingerprint)}`}
                        </Text>
                      </View>
                      <Text class={TEXT.muted}>{shortDate(h().lastPushAt)}</Text>
                    </View>
                  )}
                </Each>
            </View>
          </If>
        </View>

        <Card title="主机详情" class="w-80 shrink-0">
          <If
            when={detailHost()}
            else={
              <View class="items-center py-6">
                <Text class={TEXT.muted}>未选择主机</Text>
              </View>
            }
          >
            {(h) => (
              <View class="gap-3">
                <View class="gap-0.5">
                  <Text class="text-sm font-semibold text-foreground">{h().id}</Text>
                  <Text class="font-mono text-xs text-muted-foreground">{h().fingerprint || "未记录指纹"}</Text>
                </View>

                <If
                  when={revokeOpen()}
                  else={
                    <View class="gap-3">
                      <View class="gap-1.5 rounded-lg bg-muted/40 p-3">
                        <InfoRow label="地址" value={h().host} />
                        <InfoRow label="端口" value={String(h().port)} />
                        <InfoRow label="用户名" value={h().user} />
                        <InfoRow label="私钥" value={h().keyPath || "未记录"} mono />
                        <InfoRow label="最近推送" value={shortDate(h().lastPushAt)} />
                      </View>

                      <View class="gap-2">
                        <Button label="连接" variant="primary" stretch onPress={() => void connectOne(h())} />
                        <Button label="测试免密" stretch onPress={() => void testOne(h())} disabled={busy()} />
                        <Button label="推送公钥" stretch onPress={() => void pushOne(h())} disabled={busy() || !key()} />
                        <Button label="复制公钥" stretch onPress={() => void showPublicKey(h())} />
                      </View>

                      <View class="border-t border-border pt-3">
                        <Button label="撤销公钥" variant="danger" stretch onPress={() => openRevoke(h())} disabled={busy()} />
                      </View>

                      <Button label="移除记录" variant="ghost" stretch onPress={() => void removeOne(h())} />
                    </View>
                  }
                >
                  <View class="gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                    <Field
                      label="指纹"
                      value={revokeFingerprint()}
                      onChange={revokeFingerprint.set}
                      placeholder="SHA256:…"
                    />
                    <Select label="认证" options={REVOKE_AUTH_OPTIONS} value={revokeAuth()} onChange={revokeAuth.set} />
                    <If when={revokeAuth() === "password"}>
                      <Field
                        label="远程密码"
                        value={revokePassword()}
                        onChange={revokePassword.set}
                        masked
                        placeholder="远程主机密码"
                      />
                    </If>
                    <View class="flex-row gap-2">
                      <Button label="确认撤销" variant="destructive" size="sm" onPress={() => void doRevoke(h())} disabled={busy()} />
                      <Button label="取消" variant="ghost" size="sm" onPress={() => revokeOpen.set(false)} />
                    </View>
                  </View>
                </If>
              </View>
            )}
          </If>
        </Card>
      </View>
    </View>
  );
}
