<div align="center">

<img src="workbench-192.png" width="86" alt="Pixel Workbench">

# Pixel Workbench · 像素工作台

**把今天要做的事、快到期的作业和每天的小习惯，放进一座会开花的像素花园。**

A local-first Windows study planner with a pixel pet, deadline reminders and a habit calendar.

[下载 ZIP](https://github.com/06Peng1222/pixel-workbench/archive/refs/heads/main.zip) · [快速开始](#快速开始) · [界面预览](#界面预览) · [参与开发](CONTRIBUTING.md) · [MIT](LICENSE)

</div>

![动图演示：打卡、勾选每日计划、完成截止事项和返回花圃](docs/demo.gif)

> 动图和截图使用虚构数据。首次打开时，工作台是空的。

## 快速开始

准备一台 Windows 电脑、带 Tcl/Tk 的 [Python 3.13](https://www.python.org/downloads/windows/) 和一个现代浏览器。桌面端使用 Python 标准库和原生 JavaScript，无需账号、Node.js 或 pip 依赖。

1. 下载 [源码 ZIP](https://github.com/06Peng1222/pixel-workbench/archive/refs/heads/main.zip)，完整解压到自己有写入权限的文件夹。
2. 双击 **打开工作台.cmd**。默认浏览器会打开工作台，桌面上会出现一只小桌宠。
3. 在「每日计划」添加今天要做的第一件事。试试「提醒设置 → 测试提醒」，确认桌宠能弹出提示。

也可以在 PowerShell 中运行：

```powershell
git clone https://github.com/06Peng1222/pixel-workbench.git
cd pixel-workbench
python workbench.py
```

如果浏览器没有自动打开，请在程序运行时访问 [本机工作台](http://127.0.0.1:17853/)。直接打开 `index.html` 无法连接数据服务。

## 从一份周五要交的报告开始

- **先定截止时间。** 新建 DDL，填上周五 18 点，添加「整理数据」「画图」「检查引用」三个子项目，选好提醒时间。
- **再安排今天。** 在 DDL 行末点「··· → 排入计划」，或直接在今天写下「画第一张图」。完成当天的计划后，报告仍会留在截止清单里，等正式提交后再勾掉。
- **关掉网页也能收到提醒。** 点击桌宠看最近三项待办，拖动可以换位置。提醒到来时可打开详情，也可延后 10 分钟。请保持电脑开机且服务运行。要彻底关闭，点击桌宠菜单里的「退出服务」。
- **周末看进度。** 总览按计划日期和实际完成时间分别统计计划与 DDL。每完成一项 DDL，花圃都会向前生长一步。回顾可以复制或保存。

## 界面预览

| [总览](docs/overview.png) | [生活月历](docs/habits.png) |
| --- | --- |
| ![两日计划、截止雷达、打卡及周回顾](docs/overview.png) | ![用种子、嫩芽和花朵展示打卡进度](docs/habits.png) |

**生活**支持一天打卡多次，例如每天喝水 5 次。月历可以补记，也能按习惯筛选。调整目标后，过去的日期仍按当时的目标统计。动效跟随系统的减少动态效果设置。

**项目与科研**可以整理学生活动、赛事进度、论文和实验记录。给项目写下下一步，就可以把它排入每日计划。

**推免与综测**共用课程和成果明细。当前内置学年和权重是特定学校的历史示例，使用前请核对自己的学院、年级和认定规则。详见[试算说明](docs/academics.md)。

## 我的数据在哪里？

| 内容 | 保存位置或网络行为 |
| --- | --- |
| 桌面计划、成绩、记录 | 默认在项目目录的 `workbench-data.json`，首次保存时创建 |
| 桌宠天气 | 选定城市后写入 `pet-weather.json`。城市搜索和天气查询使用 [Open-Meteo](https://open-meteo.com/) |
| 手机端 | 使用浏览器本地存储。需要跨设备时，可选配[自托管同步](docs/mobile.md) |

**升级或换电脑前，先在页面底部「数据备份」导出 JSON。** 导入会按记录 ID 合并，同 ID 以当前记录为主。数据和备份为明文，请妥善保管。不要将备份、配对文件、二维码或带配对参数的链接上传到 GitHub。电脑端只监听回环地址，请勿将本机服务直接暴露到公网。

## Fork 后从哪里改？

在 GitHub 顶部点击 **Fork**，将自己的副本克隆到电脑，再按上面的步骤运行。建议先用独立测试数据试改。

```powershell
python workbench.py --port 17854 --data-dir .\tmp\demo
```

| 想改什么 | 从这些文件开始 |
| --- | --- |
| 页面配色、布局、花圃和动效 | [styles.css](styles.css) · [pixel-workbench.js](pixel-workbench.js) · [像素素材](assets/pixel/) |
| 计划、打卡、DDL 和周回顾 | [app.js](app.js) · [workbench-organizer.js](workbench-organizer.js) |
| 桌宠和提醒面板 | [desktop_pet.py](desktop_pet.py) · [desktop_pet_panel.py](desktop_pet_panel.py) |
| 学年、加分和奖学金规则 | [academics.js](academics.js) · [academic-rules.js](academic-rules.js) |
| 数据校验与本机服务 | [workbench.py](workbench.py) |

## 常见问题

- **双击没有反应？** 在项目目录运行 `python workbench.py` 查看报错。若提示缺少 Tk，可运行 `python -m tkinter` 检查安装。系统使用 Python 启动器时可用 `py -3.13 workbench.py`。
- **端口被占用？** 先退出旧版桌宠服务，或使用 `--port 17854`。不要让两个进程同时写同一份数据。
- **能在 macOS 或 Linux 上使用吗？** 桌宠、系统提醒与开机启动依赖 Windows API，当前桌面版本仅支持 Windows。
- **更新了源码却没变化？** 退出桌宠服务后重新启动并刷新页面。已部署的手机端需要单独更新。

## 开源许可

项目代码采用 [MIT 许可](LICENSE)。欢迎 Fork、修改和分享。字体、地图图块、图标及二维码库的来源与许可见 [第三方说明](THIRD_PARTY.md)。
