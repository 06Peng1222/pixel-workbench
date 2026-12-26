# 参与开发

欢迎提交问题或 Pull Request。报告问题时请附上 Windows 版本、Python 版本、浏览器、复现步骤与预期结果。截图请遮挡课程成绩、姓名、配对信息等个人内容。

## 在独立数据目录中测试

Fork 后克隆自己的仓库，在项目根目录运行以下命令。桌面端使用 Windows 和带 Tk 的 Python 3.13。前端单元测试另需 Node.js 18 或更高版本。

```powershell
git switch -c improve-planner
python workbench.py --port 17854 --data-dir .\tmp\demo
```

访问 [测试实例](http://127.0.0.1:17854/)。测试结束后在桌宠菜单中退出服务。

```powershell
python -m unittest discover -s tests -v
node --test tests/academic-rules.test.js tests/daily-progress.test.js tests/workbench.test.js
```

## 提交前检查

- 新增数据字段时，同时检查服务端校验、前端校验、旧版备份导入与手机合并逻辑。
- 新增静态文件时，检查 `workbench.py` 的资源清单、`service-worker.js` 的缓存清单及 `mobile/deploy.ps1` 的发布清单。变更离线资源后更新缓存版本。
- 涉及界面时，检查窄屏布局、键盘焦点和减少动态效果模式。使用虚构数据制作演示。
- 用 `git diff --cached --stat` 和 `git diff --cached` 核对文件。勿提交个人数据、配置、配对密钥、临时文件或未获分发许可的素材。
- 提交 PR 时简述解决了什么问题、如何验证、哪些环境尚未验证。
