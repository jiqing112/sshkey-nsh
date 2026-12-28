import { expect, open, test } from "nsh/test";

test("侧栏导航可在五个页面间切换", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("生成密钥对");

  await app.press("id:nav-hosts");
  await app.waitFor("主机详情");
  expect(app.shows("text:暂无主机")).toBe(true);

  await app.press("id:nav-config");
  await app.waitFor("新增主机");

  await app.press("id:nav-keystore");
  await app.waitFor("重新扫描");

  await app.press("id:nav-backup");
  await app.waitFor("暂无备份");

  await app.press("id:nav-key");
  await app.waitFor("生成密钥对");
});

test("登录方式在密码与私钥之间切换，只显示对应的凭据字段", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("推送公钥");

  expect(app.shows("text:远程密码")).toBe(true);
  expect(app.shows("label:登录私钥")).toBe(false);

  await app.press("label:私钥");
  await app.waitFor("label:登录私钥");
  expect(app.shows("text:远程密码")).toBe(false);

  await app.press("label:密码");
  await app.waitFor("远程密码");
  expect(app.shows("label:登录私钥")).toBe(false);
});

test("未填主机时给出校验提示", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("推送公钥");
  await app.press("text:测试免密");
  await app.waitFor("text:主机地址格式不正确");
});

test("SSH 配置页新增表单默认收起，点击后展开", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("生成密钥对");
  await app.press("id:nav-config");
  await app.waitFor("新增主机");
  expect(app.shows("label:别名")).toBe(false);

  await app.press("id:config-add");
  await app.waitFor("label:别名");
  expect(app.shows("label:主机地址")).toBe(true);
});
