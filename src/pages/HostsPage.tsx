// Tab「主机」：已管理主机列表（多选批量操作）、撤销公钥。
import { Clipboard, signal, Text, View } from "nsh";
import { AlertDialog } from "nsh/base";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Check } from "../ui/Check";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import { logError, logInfo, logOk, logWarn } from "../lib/log";
import { deleteKeyPair, generateKeyPair } from "../lib/keys";
import { openTerminal, pushPublicKey, revokePublicKey, testPasswordless } from "../lib/remote";
import { allHosts, currentKeyInfo, removeHost, setCurrentKey, upsertHost, type ManagedHost } from "../lib/store";
import { exportHosts, importFromSshConfig } from "../lib/importexport";

const AUTH_OPTIONS = [
  { value: "key", title: "记录的私钥" },
  { value: "password", title: "密码" },
];

export function HostsPage() {
  const selected = signal<Record<string, boolean>>({});
  const busy = signal(false);

  // 撤销区
  const revokeTargetId = signal("");
  const revokeFingerprint = signal("");
  const revokeAuth = signal("key");
  const revokePassword = signal("");

  const hosts = () => allHosts();
  const key = () => currentKeyInfo();
  const selectedIds = () => hosts().filter((h) => selected()[h.id]).map((h) => h.id);
  const allChecked = () => hosts().length > 0 && selectedIds().length === hosts().length;

  function toggleAll(checked: boolean) {
    const next: Record<string, boolean> = {};
    if (checked) for (const h of hosts()) next[h.id] = true;
    selected.set(next);
  }

  function revokeTarget() {
    return hosts().find((h) => h.id === revokeTargetId());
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
    logInfo(`${h.id} 未记录公钥内容`);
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
      selected.update((s) => {
        const next = { ...s };
        delete next[h.id];
        return next;
      });
    }
  }

  async function pushSelected() {
    const k = key();
    if (!k) {
      logError("请先在「密钥」页生成密钥");
      return;
    }
    const ids = selectedIds();
    if (ids.length === 0) {
      logInfo("未选择主机");
      return;
    }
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
    const ids = selectedIds();
    const targets = ids.length > 0 ? hosts().filter((h) => selected()[h.id]) : hosts();
    if (targets.length === 0) {
      logInfo("暂无主机");
      return;
    }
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
      const generated = await generateKeyPair("ed25519", "", "");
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

  async function doRevoke() {
    const h = revokeTarget();
    if (!h) {
      logError("请选择主机");
      return;
    }
    const fingerprint = revokeFingerprint().trim() || h.fingerprint;
    if (!fingerprint.startsWith("SHA256:")) {
      logError("请填写 SHA256: 开头的公钥指纹");
      return;
    }
    const { action } = await AlertDialog.show({
      title: `撤销 ${h.id} 上的公钥？`,
      description: "撤销后对应的私钥将无法再登录此主机。",
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "revoke", label: "撤销", role: "destructive" },
      ],
    });
    if (action !== "revoke") return;
    busy.set(true);
    try {
      const auth =
        revokeAuth() === "password"
          ? ({ kind: "password", password: revokePassword() } as const)
          : ({ kind: "key", keyPath: h.keyPath } as const);
      if (auth.kind === "password" && !auth.password) {
        logError("请输入密码");
        return;
      }
      if (auth.kind === "key" && !auth.keyPath) {
        logError("该主机未记录私钥路径，请改用密码认证");
        return;
      }
      const outcome = await revokePublicKey({ host: h.host, port: h.port, user: h.user }, auth, fingerprint);
      if (outcome.ok) logOk(`已在 ${h.id} 撤销 ${fingerprint}`);
      else logError(`撤销失败：${outcome.reason}`);
    } finally {
      busy.set(false);
    }
  }

  const hostOptions = () => hosts().map((h) => ({ value: h.id, title: h.id }));

  return (
    <View class="gap-4">
      <View class="flex-row items-center gap-2">
        <Check label="全选" checked={allChecked()} onChange={toggleAll} />
        <View class="flex-1" />
        <Button label="推送到选中" variant="primary" size="sm" onPress={() => void pushSelected()} disabled={busy() || !key()} />
        <Button label="批量测试" size="sm" onPress={() => void testSelected()} disabled={busy()} />
        <Button label="重新生成并替换" variant="danger" size="sm" onPress={() => void regenerateAndReplace()} disabled={busy()} />
        <Button label="导入" size="sm" onPress={() => void doImport()} disabled={busy()} />
        <Button label="导出" size="sm" onPress={() => void doExport()} disabled={busy()} />
      </View>

      <If when={hosts().length === 0}>
        <Card>
          <Text class="text-sm text-muted-foreground">暂无主机</Text>
        </Card>
      </If>

      <View class="gap-2">
        <Each of={hosts()} key={(h) => h.id}>
          {(h) => (
            <View
              style={{ borderCurve: "continuous" }}
              class="flex-row items-center gap-3 rounded-lg border border-border bg-card px-4 py-3"
            >
              <Check
                label=""
                accessibilityLabel={`选择 ${h().id}`}
                checked={!!selected()[h().id]}
                onChange={(checked) => selected.update((s) => ({ ...s, [h().id]: checked }))}
              />
              <View class="min-w-56 flex-1 gap-0.5">
                <Text class="text-sm font-medium text-foreground">{h().id}</Text>
                <Text class="font-mono text-xs text-muted-foreground">{h().fingerprint || "—"}</Text>
              </View>
              <Text class="text-xs text-muted-foreground">{h().lastPushAt?.slice(0, 10) ?? ""}</Text>
              <View class="flex-row gap-1">
                <Button label="连接" size="sm" variant="ghost" onPress={() => void connectOne(h())} />
                <Button label="公钥" size="sm" variant="ghost" onPress={() => void showPublicKey(h())} />
                <Button label="移除" size="sm" variant="ghost" onPress={() => void removeOne(h())} />
              </View>
            </View>
          )}
        </Each>
      </View>

      <Card title="撤销公钥">
        <View class="flex-row items-start gap-4">
          <Select
            label="主机"
            options={hostOptions()}
            value={revokeTargetId()}
            placeholder="选择主机"
            onChange={(v) => {
              revokeTargetId.set(v);
              const h = hosts().find((x) => x.id === v);
              revokeFingerprint.set(h?.fingerprint ?? "");
            }}
            class="flex-1"
          />
          <Field label="指纹" value={revokeFingerprint()} onChange={revokeFingerprint.set} class="flex-1" placeholder="SHA256:…" />
          <Select label="认证" options={AUTH_OPTIONS} value={revokeAuth()} onChange={revokeAuth.set} class="w-44" />
        </View>
        <If when={revokeAuth() === "password"}>
          <Field label="密码" value={revokePassword()} onChange={revokePassword.set} masked />
        </If>
        <View class="flex-row">
          <Button label="撤销" variant="destructive" onPress={() => void doRevoke()} disabled={busy()} />
        </View>
      </Card>
    </View>
  );
}
