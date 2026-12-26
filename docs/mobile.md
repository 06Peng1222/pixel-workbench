# 可选的手机同步

[返回首页](../README.md)

只在 Windows 上使用可跳过本页。手机端是浏览器应用，桌面提醒仍由电脑端负责。

## 只想预览布局

启动桌面工作台后打开 [移动端预览](http://127.0.0.1:17853/?mobile-preview)。这个页面使用浏览器的独立存储，不会自动读取桌面任务。

## 在自己的账户部署

准备 PowerShell 7、Node.js、npm 和可以部署 Workers 与 Durable Objects 的 Cloudflare 账户。请先查阅 [部署脚本](../mobile/deploy.ps1) 和 [Worker 配置](../mobile/wrangler.toml)，确认愿意在自己的账户下创建资源，并核对服务用量及费用。默认脚本会通过 npx 调用指定版本的 Wrangler。

1. 在项目根目录的 PowerShell 7 中运行 `npx wrangler login`，登录自己的 Cloudflare 账户。
2. 运行 `.\mobile\deploy.ps1`。脚本会生成 `mobile/pairing.local.json`、发布手机页面、设置中转凭据并输出 HTTPS 地址。首次部署请勿使用 `-KeepRelaySecret`。
3. 用默认数据目录和端口重新启动桌面端，进入「手机同步」，按提示连接设备。在自己的手机浏览器里打开配对链接或扫描二维码。
4. 先用一条测试计划验证双向同步。若有冲突，按页面提示核对两端内容再选择保留哪一侧。

更新手机页面时保留原配对文件，运行 `.\mobile\deploy.ps1 -KeepRelaySecret`。部署前先备份。仅修改 GitHub 仓库不会更新已发布的 Worker。

## 数据边界

- 单个 Worker 为一组个人设备提供一个共享快照。请勿将同一配对信息分发给不同用户。
- 页面在设备上加密快照，再发送给中转服务。请只使用自己信任的页面和部署环境，配对密钥、配对链接和二维码都应保密。
- 手机数据保存在当前浏览器的 IndexedDB。清理站点数据或更换浏览器前，先导出备份并确认桌面已同步。
- 桌面端本机数据和导出的 JSON 是明文。请勿把桌面端口映射到公网。
