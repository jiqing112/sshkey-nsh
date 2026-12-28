// 应用外壳：Tab 导航 + 内容区 + 底部操作记录。页面逻辑在各 pages/ 内。
import { effect, mount, signal, Scroll, Text, View } from "nsh";
import { Tab, Tabs } from "nsh/base";
import { Window } from "nsh/desktop";
import { BackupPage } from "./src/pages/BackupPage";
import { ConfigPage } from "./src/pages/ConfigPage";
import { HostsPage } from "./src/pages/HostsPage";
import { KeystorePage } from "./src/pages/KeystorePage";
import { KeyPage } from "./src/pages/KeyPage";
import { initStore } from "./src/lib/store";
import { LogView } from "./src/ui/LogView";

const TABS = [
  { id: "key", title: "密钥" },
  { id: "hosts", title: "主机" },
  { id: "config", title: "Config" },
  { id: "keystore", title: "密钥库" },
  { id: "backup", title: "备份" },
];

const active = signal("key");

effect(() => {
  void initStore();
});

function App() {
  const page = () => {
    switch (active()) {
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
    <View class="flex-1 bg-background p-6 pt-4 gap-4">
      <Tabs
        class="flex-row self-start gap-1 rounded-lg bg-muted p-1"
        indicatorClass="inset-y-1 rounded-(--radius) bg-background"
        accessibilityLabel="功能区"
      >
        <Each of={TABS} key={(t) => t.id}>
          {(t) => (
            <Tab
              selected={active() === t().id}
              onPress={() => active.set(t().id)}
              class="group rounded-(--radius) px-3 py-1.5"
            >
              <Text class="text-sm text-muted-foreground group-selected:text-foreground">{t().title}</Text>
            </Tab>
          )}
        </Each>
      </Tabs>
      <View class="flex-1 overflow-hidden">
        <Scroll class="flex-1">{page()}</Scroll>
      </View>
      <LogView />
    </View>
  );
}

mount(() => (
  <Window id="main">
    <App />
  </Window>
));
