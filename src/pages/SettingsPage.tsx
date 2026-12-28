// 页面「设置」：外观、备份策略、窗口与路径。设置即改即存，无需保存按钮。
import { Text, View } from "nsh";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { InfoRow } from "../ui/InfoRow";
import { PageHeader } from "../ui/PageHeader";
import { Segmented } from "../ui/Segmented";
import { Switch } from "../ui/Switch";
import { TEXT } from "../ui/tokens";
import { allSettings, updateSettings, type ThemeMode } from "../lib/settings";
import { backupsDir, homeDir, sshConfigPath, sshDir } from "../lib/paths";
import { APP_VERSION, openDirectory } from "../lib/system";
import type { SelectOption } from "../ui/Select";
import { Select } from "../ui/Select";

const THEME_OPTIONS: SelectOption<ThemeMode>[] = [
  { value: "system", title: "跟随系统" },
  { value: "light", title: "浅色" },
  { value: "dark", title: "深色" },
];

const LIMIT_OPTIONS: SelectOption[] = [
  { value: "5", title: "5 份" },
  { value: "10", title: "10 份" },
  { value: "20", title: "20 份" },
  { value: "50", title: "50 份" },
  { value: "0", title: "不限制" },
];

export function SettingsPage() {
  const s = () => allSettings();
  return (
    <View class="gap-6">
      <PageHeader title="设置" />

      <Card title="外观">
        <View class="gap-2">
          <Text class={TEXT.label}>主题</Text>
          <Segmented
            options={THEME_OPTIONS}
            value={s().theme}
            onChange={(theme) => void updateSettings({ theme })}
            accessibilityLabel="主题"
            class="w-72"
          />
        </View>
      </Card>

      <Card title="备份">
        <Switch
          label="保存 config 前自动备份"
          checked={s().autoBackup}
          onChange={(autoBackup) => void updateSettings({ autoBackup })}
        />
        <View class="flex-row items-end gap-3">
          <Select
            label="保留数量上限"
            options={LIMIT_OPTIONS}
            value={String(s().backupLimit)}
            onChange={(v) => void updateSettings({ backupLimit: Number(v) })}
            disabled={!s().autoBackup}
            class="w-48"
          />
        </View>
      </Card>

      <Card title="窗口">
        <Switch
          label="关闭窗口时最小化到托盘"
          checked={s().minimizeToTray}
          onChange={(minimizeToTray) => void updateSettings({ minimizeToTray })}
        />
      </Card>

      <Card title="位置">
        <View class="gap-1.5 rounded-lg bg-muted/40 p-3">
          <InfoRow label="SSH 配置" value={sshConfigPath()} mono />
          <InfoRow label="密钥目录" value={sshDir()} mono />
          <InfoRow label="备份目录" value={backupsDir()} mono />
          <InfoRow label="设置文件" value={`${homeDir()}/.ssh_key_manager_settings.json`} mono />
          <InfoRow label="版本" value={APP_VERSION} />
        </View>
        <View class="flex-row gap-2">
          <Button label="打开 SSH 目录" size="sm" onPress={() => void openDirectory(sshDir())} />
          <Button label="打开备份目录" size="sm" onPress={() => void openDirectory(backupsDir())} />
        </View>
      </Card>
    </View>
  );
}
