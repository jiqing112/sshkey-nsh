// Tab「密钥」：生成密钥对 → 推送公钥 → 测试与诊断。
import { Clipboard, signal, Text, View } from "nsh";
import { AlertDialog } from "nsh/base";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Check } from "../ui/Check";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";
import { logError, logInfo, logOk, logWarn } from "../lib/log";
import type { SelectOption } from "../ui/Select";
import { deleteKeyPair, fingerprintOf, generateKeyPair, type KeyAlgorithm } from "../lib/keys";
import { diagnose, pushPublicKey, testPasswordless, validateTarget, type DiagItem } from "../lib/remote";
import { currentKeyInfo, setCurrentKey, upsertHost } from "../lib/store";

const ALGO_OPTIONS: SelectOption<KeyAlgorithm>[] = [
  { value: "ed25519", title: "Ed25519" },
  { value: "rsa4096", title: "RSA 4096" },
];

const AUTH_OPTIONS = [
  { value: "key", title: "已有私钥" },
  { value: "password", title: "密码" },
];

export function KeyPage() {
  const algo = signal<KeyAlgorithm>("ed25519");
  const passphrase = signal("");
  const filename = signal("");
  const busy = signal(false);

  const host = signal("");
  const port = signal("22");
  const user = signal("root");
  const authKind = signal("key");
  const password = signal("");
  const keyPathInput = signal("");
  const saveToHosts = signal(true);

  const diagItems = signal<DiagItem[]>([]);
  const diagBusy = signal(false);

  const key = () => currentKeyInfo();
  const defaultFilename = () => (algo() === "ed25519" ? "id_ed25519" : "id_rsa");
  const pushKeyPath = () => (authKind() === "key" ? keyPathInput().trim() || key()?.privateKeyPath || "" : "");

  async function generate() {
    busy.set(true);
    try {
      const name = filename().trim() || defaultFilename();
      const generated = await generateKeyPair(algo(), passphrase(), name);
      setCurrentKey(generated);
      keyPathInput.set(generated.privateKeyPath);
    } catch {
      // 失败详情已写入日志
    } finally {
      busy.set(false);
    }
  }

  async function copyPublicKey() {
    const k = key();
    if (!k) return;
    const result = await Clipboard.writeText(k.publicKey);
    if (result === "written") logOk("公钥已复制到剪贴板");
    else logWarn("剪贴板未确认写入，请手动选择复制");
  }

  async function removeCurrent() {
    const k = key();
    if (!k) return;
    busy.set(true);
    try {
      await deleteKeyPair(k.privateKeyPath);
      setCurrentKey(null);
      logOk(`已删除 ${k.privateKeyPath}`);
    } catch (error) {
      logError(`删除失败：${String(error)}`);
    } finally {
      busy.set(false);
    }
  }

  async function confirmRemove() {
    const k = key();
    if (!k) return;
    const { action } = await AlertDialog.show({
      title: "删除本地密钥？",
      description: `${k.privateKeyPath} 与对应 .pub 将被删除，已推送的主机将无法再用它登录。`,
      actions: [
        { id: "cancel", label: "取消", role: "cancel" },
        { id: "delete", label: "删除", role: "destructive" },
      ],
    });
    if (action === "delete") await removeCurrent();
  }

  function target() {
    const problem = validateTarget({ host: host(), port: port(), user: user() });
    if (problem) {
      logError(problem);
      return null;
    }
    return { host: host().trim(), port: Number(port()), user: user().trim() };
  }

  async function push() {
    const k = key();
    const t = target();
    if (!k || !t) return;
    if (authKind() === "password" && !password()) {
      logError("请输入密码");
      return;
    }
    busy.set(true);
    try {
      const auth =
        authKind() === "password"
          ? ({ kind: "password", password: password() } as const)
          : ({ kind: "key", keyPath: pushKeyPath() } as const);
      const outcome = await pushPublicKey(t, auth, k.publicKey, (step) => {
        if (step.stage === "done") logOk(step.message);
        else if (step.message.includes("失败")) logError(step.message);
        else logInfo(step.message);
      });
      if (outcome.ok) {
        logOk(`公钥已推送至 ${t.user}@${t.host}:${t.port}`);
        if (saveToHosts()) {
          const fp = k.fingerprint.startsWith("SHA256:") ? k.fingerprint : await fingerprintOf(k.publicKey);
          await upsertHost({
            host: t.host,
            port: t.port,
            user: t.user,
            keyPath: k.privateKeyPath,
            publicKey: k.publicKey,
            fingerprint: fp,
          });
        }
      } else {
        logError(`推送失败：${outcome.reason}`);
      }
    } finally {
      busy.set(false);
    }
  }

  async function testLogin() {
    const t = target();
    if (!t) return;
    const path = pushKeyPath() || key()?.privateKeyPath || "";
    if (!path) {
      logError("没有可用的私钥路径");
      return;
    }
    busy.set(true);
    try {
      const result = await testPasswordless(t, path);
      if (result.ok) logOk(`免密登录成功 ${t.user}@${t.host}`);
      else logError(`免密登录失败：${result.reason}`);
    } finally {
      busy.set(false);
    }
  }

  async function runDiagnose() {
    const t = target();
    const path = pushKeyPath() || key()?.privateKeyPath || "";
    if (!t || !path) {
      logError("诊断需要主机信息与本地私钥");
      return;
    }
    diagBusy.set(true);
    try {
      diagItems.set(await diagnose(t, path));
    } finally {
      diagBusy.set(false);
    }
  }

  return (
    <View class="gap-4">
      <View class="flex-row gap-4">
        <Card title="生成密钥对" class="flex-1">
          <Select label="算法" options={ALGO_OPTIONS} value={algo()} onChange={algo.set} />
          <Field label="口令" value={passphrase()} onChange={passphrase.set} masked placeholder="留空则不设口令" />
          <Field label="文件名" value={filename()} onChange={filename.set} placeholder={defaultFilename()} />
          <Button label="生成" variant="primary" onPress={() => void generate()} disabled={busy()} />
        </Card>

        <Card title="当前密钥" class="flex-1">
          <If
            when={key()}
            else={
              <View class="flex-1 items-center justify-center">
                <Text class="text-sm text-muted-foreground">尚未生成</Text>
              </View>
            }
          >
            {(k) => (
              <View class="gap-3">
                <Text class="font-mono text-xs text-muted-foreground">{k().fingerprint}</Text>
                <View
                  class="max-h-24 overflow-hidden rounded-(--radius) border border-border bg-muted/40 p-2"
                  onPress={() => void copyPublicKey()}
                  role="button"
                >
                  <Text class="font-mono text-xs text-foreground">{k().publicKey}</Text>
                </View>
                <Text class="text-xs text-muted-foreground">{k().privateKeyPath}</Text>
                <View class="flex-row gap-2">
                  <Button label="复制公钥" size="sm" onPress={() => void copyPublicKey()} />
                  <Button label="删除" variant="destructive" size="sm" onPress={() => void confirmRemove()} disabled={busy()} />
                </View>
              </View>
            )}
          </If>
        </Card>
      </View>

      <Card title="推送公钥">
        <View class="flex-row gap-4">
          <Field label="主机" value={host()} onChange={host.set} class="flex-1" placeholder="192.168.1.10" />
          <Field label="端口" value={port()} onChange={port.set} class="w-24" />
          <Field label="用户名" value={user()} onChange={user.set} class="w-44" />
          <Select label="认证方式" options={AUTH_OPTIONS} value={authKind()} onChange={authKind.set} class="w-44" />
        </View>
        <If when={authKind() === "password"}>
          <Field label="密码" value={password()} onChange={password.set} masked />
        </If>
        <If when={authKind() === "key"}>
          <Field
            label="私钥路径"
            value={keyPathInput()}
            onChange={keyPathInput.set}
            placeholder={key()?.privateKeyPath ?? "~/.ssh/id_ed25519"}
          />
        </If>
        <View class="flex-row items-center gap-2">
          <Button label="推送" variant="primary" onPress={() => void push()} disabled={busy() || !key()} />
          <Button label="测试" onPress={() => void testLogin()} disabled={busy()} />
          <Button label="诊断" onPress={() => void runDiagnose()} disabled={diagBusy()} />
          <Check label="完成后加入主机列表" checked={saveToHosts()} onChange={saveToHosts.set} class="ml-2" />
        </View>
        <If when={diagItems().length > 0}>
          <View class="gap-1">
            <Each of={diagItems()} key={(item) => item.name}>
              {(item) => (
                <View class="flex-row items-center gap-2">
                  <View
                    class={`size-1.5 rounded-full ${
                      item().status === "ok" ? "bg-primary" : item().status === "warn" ? "bg-warning" : "bg-destructive"
                    }`}
                  />
                  <Text class="text-xs text-foreground">{item().name}</Text>
                  <Text class="text-xs text-muted-foreground">{item().detail}</Text>
                </View>
              )}
            </Each>
          </View>
        </If>
      </Card>
    </View>
  );
}
