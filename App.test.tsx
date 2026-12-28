import { expect, open, test } from "nsh/test";

function hasTextStartingWith(app: { texts(): string[] }, prefix: string): boolean {
  return app.texts().some((t) => t.startsWith(prefix));
}

test("标签页切换", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("生成密钥对");
  await app.press("text:主机");
  await app.waitFor("撤销公钥");
  await app.press("text:备份");
  expect(hasTextStartingWith(app, "暂无备份")).toBe(true);
  await app.press("text:密钥");
  await app.waitFor("生成密钥对");
});

test("推送表单包含核心操作", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("推送公钥");
  expect(app.texts()).toContain("推送");
  expect(app.texts()).toContain("诊断");
  expect(app.texts()).toContain("认证方式");
});
