import { expect, open, test } from "nsh/test";

function hasTextStartingWith(app: { texts(): string[] }, prefix: string): boolean {
  return app.texts().some((t) => t.startsWith(prefix));
}

test("侧栏导航可在五个页面间切换", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("生成密钥对");

  await app.press("id:nav-hosts");
  await app.waitFor("主机详情");
  expect(hasTextStartingWith(app, "还没有主机记录")).toBe(true);

  await app.press("id:nav-config");
  await app.waitFor("新增主机");

  await app.press("id:nav-keystore");
  await app.waitFor("重新扫描");

  await app.press("id:nav-backup");
  await app.waitFor("暂无备份");

  await app.press("id:nav-key");
  await app.waitFor("生成密钥对");
});

test("推送表单：登录方式切换后字段随之变化且各有一组凭据", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("推送公钥");

  // 默认是密码登录：显示远程密码输入，不显示登录私钥下拉
  expect(app.shows("text:远程密码")).toBe(true);
  expect(app.shows("label:登录私钥")).toBe(false);

  // 切到私钥登录：显示登录私钥下拉，密码输入消失
  await app.press("label:私钥登录");
  await app.waitFor("label:登录私钥");
  expect(app.shows("text:远程密码")).toBe(false);

  // 再切回密码登录
  await app.press("label:密码登录");
  await app.waitFor("远程密码");
  expect(app.shows("label:登录私钥")).toBe(false);
});

test("推送前未填主机时在操作记录里给出校验提示", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("推送公钥");
  await app.press("text:测试免密登录");
  await app.waitFor("text:主机地址格式不正确");
});

test("SSH 配置页新增表单默认收起，点击后展开中文标签表单", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("生成密钥对");
  await app.press("id:nav-config");
  await app.waitFor("新增主机");
  expect(app.shows("label:别名（Host）")).toBe(false);

  await app.press("text:新增主机");
  await app.waitFor("label:别名（Host）");
  expect(app.shows("label:主机地址（HostName）")).toBe(true);
});
