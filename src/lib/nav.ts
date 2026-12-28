// 页面导航状态：侧栏与各页共享（空状态里的「去推送公钥」等跨页跳转用）。
import { signal } from "nsh";

export type TabId = "key" | "hosts" | "config" | "keystore" | "backup" | "settings";

export const activeTab = signal<TabId>("key");

export function setTab(tab: TabId) {
  activeTab.set(tab);
}
