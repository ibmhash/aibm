# 找活儿 · 蓝领零工招聘平台

面向蓝领/零工求职者的用工对接平台，围绕「订单群 + 私聊」设计：招聘方发布用工订单，求职者报名进群，群内只发结构化通知，咨询走私聊。

平台只做对接：不收报名押金、不介入线下工资结算、不做到岗签到与信用评分。

## 仓库内容

| 目录 | 说明 |
|---|---|
| `design-original/` | **Claude 原始设计稿**（从对话导出中逐字重建的 14 个页面）。`project/` 是原始 `.dc.html` 源码，`pages/` 是浏览器可直接打开的转换版，`index.html` 单页浏览，`canvas.html` 画布总览。 |
| `recruit-server/` | **完整可运行的后端项目**。Node.js + 内置 SQLite，零第三方依赖，含账号体系、订单发布/报名/候补、群消息、合规拦截、一键重置演示数据。 |

## 快速开始

### 设计稿

直接打开 `design-original/index.html`（单页浏览，可切换 14 个页面）或 `design-original/canvas.html`（画布总览）。

### 后端项目

需要 Node.js 22.5+（用到内置的 `node:sqlite`）。

```bash
cd recruit-server
node server.js
# 默认 http://localhost:3000，可用 PORT 环境变量改端口
```

演示账号：`demo_worker`（求职者）/ `demo_boss`（招聘方），密码均为 `123456`。

详细部署到阿里云/腾讯云的步骤见 `recruit-server/README.md`。

## 项目背景

原始设计由 Claude 在 2026-12-08 的对话中生成，后从对话导出的 `content` 字段（bash 工具调用记录）中逐字重建。`design-original/project/` 保留了原始源码。
