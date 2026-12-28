import { expect, open, test } from "nsh/test";

test("侧栏导航可在六个页面间切换", async () => {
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

  await app.press("id:nav-settings");
  await app.waitFor("text:外观");
  expect(app.shows("text:关闭窗口时最小化到托盘")).toBe(true);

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

test("SSH 配置页代理选项随选择切换并预览 SOCKS5 命令", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("生成密钥对");
  await app.press("id:nav-config");
  await app.waitFor("新增主机");
  await app.press("id:config-add");
  await app.waitFor("label:别名");

  expect(app.shows("label:主机密钥校验")).toBe(true);
  expect(app.shows("label:代理转发")).toBe(true);

  await app.press("label:SOCKS5");
  await app.waitFor("label:SOCKS5 地址");
  await app.type("label:SOCKS5 地址", "127.0.0.1");
  await app.waitFor("text:nc -x 127.0.0.1:1080 %h %p");

  await app.press("label:跳板机");
  await app.waitFor("label:跳板机地址");
  expect(app.shows("label:SOCKS5 地址")).toBe(false);

  await app.press("label:自定义");
  await app.waitFor("label:代理命令");
});

test("SSH 配置页可切换到原始编辑并返回表单", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("生成密钥对");
  await app.press("id:nav-config");
  await app.waitFor("新增主机");

  await app.press("id:config-mode-raw");
  await app.waitFor("label:config 原始内容");
  expect(app.shows("text:表单视图")).toBe(true);

  await app.press("id:config-mode-form");
  await app.waitFor("新增主机");
  expect(app.shows("label:config 原始内容")).toBe(false);
});

test("设置页展示外观、备份与窗口选项", async () => {
  const app = await open("./App.tsx");
  await app.waitFor("生成密钥对");
  await app.press("id:nav-settings");
  await app.waitFor("text:外观");

  expect(app.shows("label:跟随系统")).toBe(true);
  expect(app.shows("label:浅色")).toBe(true);
  expect(app.shows("label:深色")).toBe(true);
  expect(app.shows("text:保存 config 前自动备份")).toBe(true);
  expect(app.shows("label:保留数量上限")).toBe(true);
  expect(app.shows("text:关闭窗口时最小化到托盘")).toBe(true);
  expect(app.shows("text:打开 SSH 目录")).toBe(true);
  expect(app.shows("text:打开备份目录")).toBe(true);
});
