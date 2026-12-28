// 页面「密钥与推送」：步骤 1 生成密钥对 → 步骤 2 把公钥推送到远程主机（测试免密 / 连接诊断）。
import { Clipboard, effect, signal, Text, View } from "nsh";
import { AlertDialog, Toggle } from "nsh/base";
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
import { logError, logInfo, logOk, logWarn } from "../lib/log";
import { deleteKeyPair, fingerprintOf, generateKeyPair, scanKeystore, type KeyAlgorithm, type KeystoreEntry } from "../lib/keys";
import { diagnose, pushPublicKey, testPasswordless, validateTarget, type DiagItem } from "../lib/remote";
import { allMarks, currentKeyInfo, setCurrentKey, upsertHost } from "../lib/store";

const ALGO_OPTIONS: SelectOption<KeyAlgorithm>[] = [
  { value: "ed25519", title: "Ed25519（推荐）" },
  { value: "rsa4096", title: "RSA 4096" },
];

type AuthKind = "password" | "key";

const ALGO_LABEL: Record<KeyAlgorithm, string> = { ed25519: "Ed25519", rsa4096: "RSA 4096" };

const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;

function shortFingerprint(fp: string): string {
  if (!fp) return "无指纹";
  return fp.length > 22 ? `${fp.slice(0, 21)}…` : fp;
}

export function KeyPage() {
  // 步骤 1：生成密钥
  const algo = signal<KeyAlgorithm>("ed25519");
  const passphrase = signal("");
  const filename = signal("");
  const busy = signal(false);
  const keys = signal<KeystoreEntry[]>([]);

  // 步骤 2：推送公钥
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
  const defaultFilename = () => (algo() === "ed25519" ? "id_ed25519" : "id_rsa");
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
      // 扫描失败不影响推送，只是下拉里少一些选项
    }
  }

  effect(() => {
    void loadKeys();
  });

  // 字段级校验：提交过一次后才显示
  const hostError = () => {
    if (!tried()) return null;
    const v = host().trim();
    if (!v) return "请填写主机地址";
    if (!/^[A-Za-z0-9._-]+$/.test(v)) return "只能包含字母、数字、点、下划线和连字符";
    return null;
  };
  const userError = () => {
    if (!tried()) return null;
    const v = user().trim();
    if (!v) return "请填写用户名";
    if (!/^[A-Za-z0-9._-]+$/.test(v)) return "只能包含字母、数字、点、下划线和连字符";
    return null;
  };
  const portError = () => {
    if (!tried()) return null;
    const p = Number(port());
    if (!Number.isInteger(p) || p < 1 || p > 65535) return "端口须为 1–65535";
    return null;
  };

  async function generate() {
    busy.set(true);
    try {
      const generated = await generateKeyPair(algo(), passphrase(), targetName());
      setCurrentKey(generated);
      keyChoice.set("");
      passphrase.set("");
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
    if (!k) {
      logError("请先在步骤 1 生成密钥");
      return;
    }
    const t = target();
    if (!t) return;
    if (authKind() === "password" && !password()) {
      pwdError.set("请输入远程密码");
      logError("请输入远程密码");
      return;
    }
    if (authKind() === "key" && !activeKeyPath()) {
      logError("请选择用于登录的私钥");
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
      logError("没有可用的私钥，请先生成密钥或选择登录私钥");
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
      logError("诊断需要本机私钥，请先生成密钥或选择登录私钥");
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
    <View class="gap-5">
      <PageHeader title="密钥与推送" description="生成 SSH 密钥对，再把公钥装到远程主机上。私钥只保存在本机，不会离开这台电脑。" />

      <View class="flex-row items-stretch gap-4">
        <Card title="步骤 1 · 生成密钥对" class="flex-1">
          <View class="gap-2">
            <Text class="text-sm font-medium text-foreground">算法</Text>
            <Segmented options={ALGO_OPTIONS} value={algo()} onChange={algo.set} accessibilityLabel="密钥算法" />
          </View>
          <View class="flex-row items-start gap-3">
            <Field
              label="文件名"
              value={filename()}
              onChange={filename.set}
              placeholder={defaultFilename()}
              help={`保存为 ~/.ssh/${targetName()}`}
              class="flex-1"
            />
            <Field
              label="口令（可选）"
              value={passphrase()}
              onChange={passphrase.set}
              masked
              placeholder="留空表示不设口令"
              help="设置后每次使用此密钥都需输入"
              class="flex-1"
            />
          </View>
          <View class="flex-row items-center gap-3">
            <Button label="生成密钥对" variant="primary" onPress={() => void generate()} busy={busy()} disabled={busy()} />
            <Text class="flex-1 text-xs text-muted-foreground">同名密钥先备份为 .old-时间戳</Text>
          </View>
        </Card>

        <Card title="当前密钥" class="flex-1">
          <If
            when={key()}
            else={
              <View class="flex-1 items-center justify-center gap-1.5 py-6">
                <Text class="text-sm font-medium text-foreground">尚未生成密钥</Text>
                <Text class="text-center text-xs text-muted-foreground">在左侧选择算法并点击「生成密钥对」，生成后会自动设为当前密钥</Text>
              </View>
            }
          >
            {(k) => (
              <View class="gap-3">
                <View class="flex-row items-center gap-2">
                  <Badge label="已就绪" tone="primary" />
                  <Text class="text-xs text-muted-foreground">{ALGO_LABEL[k().algorithm]}</Text>
                  <Badge label={k().hasPassphrase ? "已设口令" : "无口令"} tone="neutral" />
                  <View class="flex-1" />
                  <Text class="text-xs text-muted-foreground">{k().createdAt.slice(0, 10)}</Text>
                </View>
                <View class="gap-2 rounded-lg bg-muted/40 p-3">
                  <InfoRow label="指纹" value={k().fingerprint} mono />
                  <InfoRow label="私钥" value={k().privateKeyPath} mono />
                </View>
                <View class="gap-1">
                  <Text class="text-xs text-muted-foreground">公钥内容（推送到远程的就是这一行）</Text>
                  <View class="max-h-16 overflow-hidden rounded-(--radius) border border-border bg-muted/30 p-2">
                    <Text class="font-mono text-xs text-foreground">{k().publicKey}</Text>
                  </View>
                </View>
                <View class="flex-row gap-2">
                  <Button label="复制公钥" size="sm" onPress={() => void copyPublicKey()} />
                  <Button label="删除密钥" variant="danger" size="sm" onPress={() => void confirmRemove()} disabled={busy()} />
                </View>
              </View>
            )}
          </If>
        </Card>
      </View>

      <Card
        title="步骤 2 · 推送公钥到主机"
        subtitle="把当前密钥的公钥追加到远程主机的 ~/.ssh/authorized_keys，之后就能免密登录。"
        headerRight={
          <If when={key()} else={<Text class="text-xs text-warning">尚未生成密钥，请先完成步骤 1</Text>}>
            {(k) => (
              <Text class="text-xs text-muted-foreground">
                {`将推送 ${fileName(k().privateKeyPath)} · ${shortFingerprint(k().fingerprint)}`}
              </Text>
            )}
          </If>
        }
      >
        <View class="gap-3">
          <Text class="text-sm font-medium text-foreground">目标主机</Text>
          <View class="flex-row items-start gap-3">
            <Field
              label="主机地址"
              value={host()}
              onChange={host.set}
              placeholder="192.168.1.10 或 example.com"
              error={hostError()}
              class="flex-1"
            />
            <Field label="端口" value={port()} onChange={port.set} placeholder="22" error={portError()} class="w-28" />
            <Field label="用户名" value={user()} onChange={user.set} placeholder="root" error={userError()} class="w-44" />
          </View>
        </View>

        <View class="gap-2">
          <Text class="text-sm font-medium text-foreground">登录方式</Text>
          <Text class="text-xs text-muted-foreground">推送前需要用一种方式登录到远程主机一次，选你现在能登录的方式。</Text>
          <View class="flex-row gap-3">
            <Toggle
              pressed={authKind() === "password"}
              accessibilityLabel="密码登录"
              onChange={({ pressed }) => {
                if (pressed) authKind.set("password");
              }}
              class="group flex-1 flex-row items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-muted/40 aria-pressed:border-primary aria-pressed:bg-primary/5"
            >
              <View class="mt-0.5 size-4 items-center justify-center rounded-full border border-border group-aria-pressed:border-primary">
                <If when={authKind() === "password"}>
                  <View class="size-2 rounded-full bg-primary" />
                </If>
              </View>
              <View class="flex-1 gap-0.5">
                <Text class="text-sm font-medium text-foreground">密码登录</Text>
                <Text class="text-xs text-muted-foreground">用远程账号的密码登录，适合第一次配置的主机</Text>
              </View>
            </Toggle>
            <Toggle
              pressed={authKind() === "key"}
              accessibilityLabel="私钥登录"
              onChange={({ pressed }) => {
                if (pressed) authKind.set("key");
              }}
              class="group flex-1 flex-row items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-muted/40 aria-pressed:border-primary aria-pressed:bg-primary/5"
            >
              <View class="mt-0.5 size-4 items-center justify-center rounded-full border border-border group-aria-pressed:border-primary">
                <If when={authKind() === "key"}>
                  <View class="size-2 rounded-full bg-primary" />
                </If>
              </View>
              <View class="flex-1 gap-0.5">
                <Text class="text-sm font-medium text-foreground">私钥登录</Text>
                <Text class="text-xs text-muted-foreground">用本机已有的一把私钥登录，适合已经能免密登录的主机</Text>
              </View>
            </Toggle>
          </View>
        </View>

        <View class="gap-3 rounded-lg border border-border bg-muted/30 p-3">
          <If
            when={authKind() === "password"}
            else={
              <Select
                label="登录私钥"
                options={keyOptions()}
                value={keySelectValue()}
                onChange={(v) => keyChoice.set(v)}
                placeholder="请选择 ~/.ssh 下的私钥"
                help={activeKeyPath() ? `使用 ${activeKeyPath()}` : "未找到可用私钥，请先在步骤 1 生成"}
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
              placeholder="远程主机的登录密码"
              error={pwdError()}
              help="仅本次连接使用：写入临时脚本传给 ssh，用完即删，不会保存"
            />
          </If>
        </View>

        <View class="flex-row items-center gap-2">
          <Button
            label="推送公钥"
            variant="primary"
            onPress={() => void push()}
            disabled={busy() || !key() || (authKind() === "key" && !activeKeyPath())}
          />
          <Button label="测试免密登录" onPress={() => void testLogin()} disabled={busy()} />
          <Button label="连接诊断" onPress={() => void runDiagnose()} disabled={diagBusy()} />
          <View class="flex-1" />
          <Check label="推送成功后加入主机列表" checked={saveToHosts()} onChange={saveToHosts.set} />
        </View>

        <If when={diagItems().length > 0}>
          <View class="gap-2 rounded-lg border border-border p-3">
            <Text class="text-xs font-medium text-muted-foreground">诊断结果</Text>
            <View class="gap-2">
              <Each of={diagItems()} key={(item) => item.name}>
                {(item) => (
                  <View class="flex-row items-center gap-2">
                    <Badge
                      label={item().status === "ok" ? "正常" : item().status === "warn" ? "警告" : "失败"}
                      tone={item().status === "ok" ? "primary" : item().status === "warn" ? "warning" : "destructive"}
                      class="w-12"
                    />
                    <Text class="w-40 text-sm text-foreground">{item().name}</Text>
                    <Text class="flex-1 text-xs text-muted-foreground">{item().detail}</Text>
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>
      </Card>
    </View>
  );
}
