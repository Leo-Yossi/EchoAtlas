# 结构与验收记录

本地基线来自英语学习项目 v0 的产品基线.md，围绕真实材料、听感优先、跨场景复现设计。交互参考用户提出的 Deja 类视频词汇工具，未复用第三方源码。

## 组件边界

- Atlas.cs 编译为 Windows GUI 入口。负责启动 Node 子进程、原生文件选择框和导出。子进程通过标准输入输出请求选文件，网页没有任意本地路径读取接口。
- host.cjs 管理桌面生命周期、随机回环端口、一次会话的随机令牌、媒体选择与导入。主窗口使用单独的浏览器用户目录。public/desktop.js 访问同源 RPC。桌面页用每 750 毫秒一次的版本检查接收插件变化，精听中不强行重载。
- bridge.cjs 仅监听 127.0.0.1:18376。POST /api/pair 接收 code，返回随机 token，数据库只存令牌摘要。其余接口须 Bearer。POST /api/capture 接收 title、scene、url、cues、action、term、index。GET /api/status?url= 返回 saved、hard、known、position。媒体 URL 使用每次启动独立生成的随机路径并支持 Range。
- store.cjs 管理 SQLite WAL 与事务。media 存放来源、场景和时间轴，events 为独立的个人事件，devices 存配对摘要。字幕时间为秒，事件时间为毫秒。同网址字幕按起始毫秒和英文原文合并，更新历史事件位置。公开语料统计当前仅以本机导入集合为样本。
- public/studio.js 控制原声、字幕定位、遮挡、跟读和笔记。public/insights.js 处理词频、语块、语境召回与复习日程。extension 是按需注入的 Manifest V3 插件。所有应用代码可直接查看。

## 验收与约束

npm test 覆盖解析、索引、时间轴插入、事务、鉴权、媒体字节范围、复习和扩展核心。tests/desktop.py 使用 Python Playwright 和 ATLAS_TEST_BROWSER 指定的 Chromium，启动真实 exe，使用隔离临时库，在测试浏览器中打开同一页面。tests/extension_e2e.py 用 CHROME_EXE 指定测试 Chromium，在临时扩展副本和模拟视频页验证双向操作。测试前关闭正常桌面端。测试仅限本地模拟环境。

首版不含自动语音转写、音素级对齐、基于声学的连读判定、生成式对话、线上共享统计、完整考试词表或远期硬件功能。大库仍需分页与独立索引。网页字幕抓取受页面结构限制，测试没有覆盖线上视频网站、真实麦克风、系统文件选择框和所有媒体编码。
