// 页面「密钥」：生成密钥对 → 推送公钥到主机（测试免密 / 诊断）。私钥只保存在本机。
import { Clipboard, effect, signal, Text, View } from "nsh";
import { AlertDialog } from "nsh/base";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Check } from "../ui/Check";
import { Field } from "../ui/Field";
import { InfoRow } from "../ui/InfoRow";
import { PageHeader } from "../ui/PageHeader";
import { Segmented } from "../ui/Segmented";
import { Select } from "../ui/Select";
import type { SelectOption } from "../ui/Select";
import { TEXT } from "../ui/tokens";
import { logError, logInfo, logOk, logWarn } from "../lib/log";
import {
  ALGORITHM_DEFAULTS,
  ALGORITHM_LABEL,
  deleteKeyPair,
  fingerprintOf,
  generateKeyPair,
  scanKeystore,
  type KeyAlgorithm,
  type KeystoreEntry,
} from "../lib/keys";
import { diagnose, pushPublicKey, testPasswordless, validateTarget, type DiagItem } from "../lib/remote";
import { allMarks, currentKeyInfo, setCurrentKey, upsertHost } from "../lib/store";

const ALGO_OPTIONS: SelectOption<KeyAlgorithm>[] = [
  { value: "ed25519", title: "Ed25519" },
  { value: "rsa", title: "RSA" },
  { value: "ecdsa", title: "ECDSA" },
];

type AuthKind = "password" | "key";

const AUTH_OPTIONS: SelectOption<AuthKind>[] = [
  { value: "password", title: "密码" },
  { value: "key", title: "私钥" },
];

function algoLabel(k: { algorithm: KeyAlgorithm; bits: number }): string {
  return k.algorithm === "ed25519" ? ALGORITHM_LABEL.ed25519 : `${ALGORITHM_LABEL[k.algorithm]} ${k.bits}`;
}

const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;

function shortFingerprint(fp: string): string {
  if (!fp) return "无指纹";
  return fp.length > 22 ? `${fp.slice(0, 21)}…` : fp;
}

export function KeyPage() {
  const algo = signal<KeyAlgorithm>("ed25519");
  const bits = signal<number>(ALGORITHM_DEFAULTS.ed25519.bits);
  const passphrase = signal("");
  const filename = signal("");
  const comment = signal("");
  const busy = signal(false);
  const keys = signal<KeystoreEntry[]>([]);

  const host = signal("");
  const port = signal("22");
  const user = signal("root");
  const authKind = signal<AuthKind>("password");
  const password = signal("");
  const keyChoice = signal("");
  const saveToHosts = signal(true);
  const tried = signal(false);
  const pwdError = signal<string | null>(null);

  const diagItems = signal<DiagItem[]>([]);
  const diagBusy = signal(false);

  const key = () => currentKeyInfo();
  const defaultFilename = () => ALGORITHM_DEFAULTS[algo()].filename;
  const bitOptions = (): SelectOption[] =>
    ALGORITHM_DEFAULTS[algo()].bitOptions.map((b) => ({ value: String(b), title: String(b) }));

  function selectAlgo(next: KeyAlgorithm) {
    algo.set(next);
    bits.set(ALGORITHM_DEFAULTS[next].bits);
  }
  const targetName = () => filename().trim() || defaultFilename();

  /** 用于登录远程的私钥：优先手动选择，否则用当前密钥。 */
  const activeKeyPath = () => keyChoice() || key()?.privateKeyPath || "";

  const keyOptions = (): SelectOption[] => {
    const opts: SelectOption[] = keys().map((e) => ({ value: e.privateKeyPath, title: e.file }));
    const cur = key();
    if (cur && !opts.some((o) => o.value === cur.privateKeyPath)) {
      opts.unshift({ value: cur.privateKeyPath, title: fileName(cur.privateKeyPath) });
    }
    return opts;
  };

  const keySelectValue = () => {
    const p = activeKeyPath();
    return keyOptions().some((o) => o.value === p) ? p : "";
  };

  async function loadKeys() {
    try {
      keys.set(await scanKeystore(allMarks()));
    } catch {
      // 扫描失败只影响下拉选项
    }
  }

  effect(() => {
    void loadKeys();
  });

  const hostError = () => {
    if (!tried()) return null;
    const v = host().trim();
    if (!v) return "请填写主机地址";
    if (!/^[A-Za-z0-9._-]+$/.test(v)) return "格式不正确";
    return null;
  };
  const userError = () => {
    if (!tried()) return null;
    const v = user().trim();
    if (!v) return "请填写用户名";
    if (!/^[A-Za-z0-9._-]+$/.test(v)) return "格式不正确";
    return null;
  };
  const portError = () => {
    if (!tried()) return null;
    const p = Number(port());
    if (!Number.isInteger(p) || p < 1 || p > 65535) return "1–65535";
    return null;
  };

  async function generate() {
    busy.set(true);
    try {
      const generated = await generateKeyPair({
        algorithm: algo(),
        passphrase: passphrase(),
        filename: targetName(),
        bits: bits(),
        comment: comment(),
      });
      setCurrentKey(generated);
      keyChoice.set("");
      passphrase.set("");
      comment.set("");
      await loadKeys();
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
      await loadKeys();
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
    tried.set(true);
    const problem = validateTarget({ host: host(), port: port(), user: user() });
    if (problem) {
      logError(problem);
      return null;
    }
    return { host: host().trim(), port: Number(port()), user: user().trim() };
  }

  async function push() {
    const k = key();
    if (!k) return;
    const t = target();
    if (!t) return;
    if (authKind() === "password" && !password()) {
      pwdError.set("请输入密码");
      logError("请输入密码");
      return;
    }
    if (authKind() === "key" && !activeKeyPath()) {
      logError("请选择登录私钥");
      return;
    }
    busy.set(true);
    try {
      const auth =
        authKind() === "password"
          ? ({ kind: "password", password: password() } as const)
          : ({ kind: "key", keyPath: activeKeyPath() } as const);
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
    const path = activeKeyPath();
    if (!path) {
      logError("没有可用的私钥");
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
    const path = activeKeyPath();
    if (!t) return;
    if (!path) {
      logError("诊断需要本机私钥");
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
    <View class="gap-6">
      <PageHeader title="密钥" />

      <View class="flex-row items-stretch gap-4">
        <Card title="生成密钥对" class="flex-1">
          <View class="flex-row items-start gap-3">
            <View class="flex-1 gap-2">
              <Text class={TEXT.label}>算法</Text>
              <Segmented options={ALGO_OPTIONS} value={algo()} onChange={selectAlgo} accessibilityLabel="算法" />
            </View>
            <If when={bitOptions().length > 0}>
              <View class="w-48 gap-2">
                <Text class={TEXT.label}>长度</Text>
                <Segmented
                  options={bitOptions()}
                  value={String(bits())}
                  onChange={(v) => bits.set(Number(v))}
                  accessibilityLabel="长度"
                />
              </View>
            </If>
          </View>
          <View class="flex-row items-start gap-3">
            <Field label="文件名" value={filename()} onChange={filename.set} placeholder={defaultFilename()} class="flex-1" />
            <Field
              label="口令"
              value={passphrase()}
              onChange={passphrase.set}
              masked
              placeholder="可选"
              class="flex-1"
            />
            <Field label="备注" value={comment()} onChange={comment.set} placeholder="user@host" class="flex-1" />
          </View>
          <Button label="生成密钥对" variant="primary" onPress={() => void generate()} busy={busy()} disabled={busy()} />
        </Card>

        <Card
          title="当前密钥"
          class="flex-1"
          headerRight={
            <If when={key()}>{(k) => <Text class={TEXT.muted}>{algoLabel(k())}</Text>}</If>
          }
        >
          <If
            when={key()}
            else={
              <View class="flex-1 items-center justify-center py-6">
                <Text class={TEXT.muted}>尚未生成</Text>
              </View>
            }
          >
            {(k) => (
              <View class="gap-3">
                <View class="gap-1.5 rounded-lg bg-muted/40 p-3">
                  <InfoRow label="指纹" value={k().fingerprint} mono />
                  <InfoRow label="私钥" value={k().privateKeyPath} mono />
                  <If when={k().comment}>
                    <InfoRow label="备注" value={k().comment} />
                  </If>
                </View>
                <View class="max-h-16 overflow-hidden rounded-(--radius) border border-border bg-muted/30 p-2">
                  <Text class="font-mono text-xs text-foreground">{k().publicKey}</Text>
                </View>
                <View class="flex-row gap-2">
                  <Button label="复制公钥" size="sm" onPress={() => void copyPublicKey()} />
                  <Button label="删除" variant="danger" size="sm" onPress={() => void confirmRemove()} disabled={busy()} />
                </View>
              </View>
            )}
          </If>
        </Card>
      </View>

      <Card
        title="推送公钥"
        headerRight={
          <If when={key()} else={<Text class={TEXT.warning}>尚未生成密钥</Text>}>
            {(k) => (
              <Text class={TEXT.muted}>
                {`${fileName(k().privateKeyPath)} · ${shortFingerprint(k().fingerprint)}`}
              </Text>
            )}
          </If>
        }
      >
        <View class="flex-row items-start gap-3">
          <Field
            label="主机地址"
            value={host()}
            onChange={host.set}
            placeholder="192.168.1.10"
            error={hostError()}
            class="flex-1"
          />
          <Field label="端口" value={port()} onChange={port.set} placeholder="22" error={portError()} class="w-24" />
          <Field label="用户名" value={user()} onChange={user.set} placeholder="root" error={userError()} class="w-36" />
          <View class="w-52 gap-2">
            <Text class={TEXT.label}>登录方式</Text>
            <Segmented options={AUTH_OPTIONS} value={authKind()} onChange={authKind.set} accessibilityLabel="登录方式" />
          </View>
        </View>

        <If
          when={authKind() === "password"}
          else={
            <Select
              label="登录私钥"
              options={keyOptions()}
              value={keySelectValue()}
              onChange={(v) => keyChoice.set(v)}
              placeholder="选择私钥"
              class="w-80"
            />
          }
        >
          <Field
            label="远程密码"
            value={password()}
            onChange={(v) => {
              password.set(v);
              if (pwdError()) pwdError.set(null);
            }}
            masked
            placeholder="远程主机密码"
            error={pwdError()}
            class="w-80"
          />
        </If>

        <View class="flex-row items-center gap-2">
          <Button
            label="推送公钥"
            variant="primary"
            onPress={() => void push()}
            disabled={busy() || !key() || (authKind() === "key" && !activeKeyPath())}
          />
          <Button label="测试免密" onPress={() => void testLogin()} disabled={busy()} />
          <Button label="诊断" onPress={() => void runDiagnose()} disabled={diagBusy()} />
          <View class="flex-1" />
          <Check label="加入主机列表" checked={saveToHosts()} onChange={saveToHosts.set} />
        </View>

        <If when={diagItems().length > 0}>
          <View class="gap-2 rounded-lg border border-border p-3">
            <Each of={diagItems()} key={(item) => item.name}>
              {(item) => (
                <View class="flex-row items-center gap-2">
                  <Badge
                    label={item().status === "ok" ? "正常" : item().status === "warn" ? "警告" : "失败"}
                    tone={item().status === "ok" ? "primary" : item().status === "warn" ? "warning" : "destructive"}
                    class="w-12"
                  />
                  <Text class="w-40 text-sm text-foreground">{item().name}</Text>
                  <Text class={`flex-1 ${TEXT.muted}`}>{item().detail}</Text>
                </View>
              )}
            </Each>
          </View>
        </If>
      </Card>
    </View>
  );
}
