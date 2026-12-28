// 应用外壳：左侧导航（Tabs/Tab 语义：role=tablist，方向键可切换）+ 内容区 + 底部操作记录。
import { effect, Image, mount, Scroll, Text, View, type ImageAsset } from "nsh";
import { Tab, Tabs } from "nsh/base";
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
import { RADIUS } from "./src/ui/tokens";

const NAV: Array<{ id: TabId; title: string; icon: ImageAsset }> = [
  { id: "key", title: "密钥", icon: keyIcon },
  { id: "hosts", title: "主机", icon: serverIcon },
  { id: "config", title: "配置", icon: fileTextIcon },
  { id: "keystore", title: "密钥库", icon: folderIcon },
  { id: "backup", title: "备份", icon: archiveIcon },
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
      <View class="w-48 shrink-0 gap-4 border-r border-sidebar-border bg-sidebar p-3">
        <Text class="px-3 pt-1 text-sm font-semibold text-sidebar-foreground">SSH 密钥管理器</Text>
        <Tabs orientation="vertical" accessibilityLabel="导航" class="gap-0.5">
          <Each of={NAV} key={(n) => n.id}>
            {(n) => (
              <Tab
                testID={`nav-${n().id}`}
                selected={activeTab() === n().id}
                onPress={() => setTab(n().id)}
                class={`group w-full flex-row items-center gap-2.5 px-3 py-2 ${RADIUS.control} transition-colors hover:bg-sidebar-accent/60 selected:bg-sidebar-accent`}
              >
                <Image
                  src={n().icon}
                  class="size-4 shrink-0 tint-muted-foreground group-selected:tint-sidebar-accent-foreground"
                />
                <Text class="text-sm text-muted-foreground group-selected:font-medium group-selected:text-sidebar-accent-foreground">
                  {n().title}
                </Text>
              </Tab>
            )}
          </Each>
        </Tabs>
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
