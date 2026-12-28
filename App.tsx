// 应用外壳：左侧导航（图标 + 标题 + 一句话说明）+ 右侧内容区 + 底部操作记录。
import { effect, Image, mount, Scroll, Text, View, type ImageAsset } from "nsh";
import { Toggle, ToggleGroup } from "nsh/base";
import { Window } from "nsh/desktop";
import archiveIcon from "./src/assets/icons/archive.svg";
import fileTextIcon from "./src/assets/icons/file-text.svg";
import folderIcon from "./src/assets/icons/folder.svg";
import keyIcon from "./src/assets/icons/key.svg";
import serverIcon from "./src/assets/icons/server.svg";
import { BackupPage } from "./src/pages/BackupPage";
import { ConfigPage } from "./src/pages/ConfigPage";
import { HostsPage } from "./src/pages/HostsPage";
import { KeystorePage } from "./src/pages/KeystorePage";
import { KeyPage } from "./src/pages/KeyPage";
import { activeTab, setTab, type TabId } from "./src/lib/nav";
import { initStore } from "./src/lib/store";
import { LogView } from "./src/ui/LogView";

const NAV: Array<{ id: TabId; title: string; desc: string; icon: ImageAsset }> = [
  { id: "key", title: "密钥与推送", desc: "生成密钥、推送到主机", icon: keyIcon },
  { id: "hosts", title: "主机", desc: "已授权主机管理", icon: serverIcon },
  { id: "config", title: "SSH 配置", desc: "编辑 ~/.ssh/config", icon: fileTextIcon },
  { id: "keystore", title: "密钥库", desc: "本机 ~/.ssh 私钥", icon: folderIcon },
  { id: "backup", title: "备份", desc: "自动备份与恢复", icon: archiveIcon },
];

effect(() => {
  void initStore();
});

function App() {
  const page = () => {
    switch (activeTab()) {
      case "hosts":
        return <HostsPage />;
      case "config":
        return <ConfigPage />;
      case "keystore":
        return <KeystorePage />;
      case "backup":
        return <BackupPage />;
      default:
        return <KeyPage />;
    }
  };
  return (
    <View class="flex-1 flex-row bg-background">
      <View class="w-56 shrink-0 gap-5 border-r border-sidebar-border bg-sidebar p-4">
        <View class="gap-0.5 px-2 pt-1">
          <Text class="text-base font-semibold text-sidebar-foreground">SSH 密钥管理器</Text>
          <Text class="text-xs text-muted-foreground">本机密钥 · 远程授权</Text>
        </View>
        <ToggleGroup axis="vertical" class="gap-1" accessibilityLabel="功能导航">
          <Each of={NAV} key={(n) => n.id}>
            {(n) => (
              <Toggle
                testID={`nav-${n().id}`}
                pressed={activeTab() === n().id}
                accessibilityLabel={n().title}
                onChange={({ pressed }) => {
                  if (pressed) setTab(n().id);
                }}
                class="group w-full flex-row items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-sidebar-accent/60 aria-pressed:bg-sidebar-accent"
              >
                <Image
                  src={n().icon}
                  class="size-4 shrink-0 tint-muted-foreground group-aria-pressed:tint-sidebar-accent-foreground"
                />
                <View class="flex-1 gap-0.5">
                  <Text class="text-sm font-medium text-muted-foreground group-aria-pressed:text-sidebar-accent-foreground">
                    {n().title}
                  </Text>
                  <Text class="text-xs text-muted-foreground">{n().desc}</Text>
                </View>
              </Toggle>
            )}
          </Each>
        </ToggleGroup>
        <View class="flex-1" />
        <Text class="px-3 text-xs text-muted-foreground">v1.0.0</Text>
      </View>
      <View class="flex-1 min-w-0">
        <View class="flex-1 min-h-0 p-6 pb-3">
          <Scroll class="flex-1">{page()}</Scroll>
        </View>
        <LogView class="mx-6 mb-4" />
      </View>
    </View>
  );
}

mount(() => (
  <Window id="main">
    <App />
  </Window>
));
