# DSH Desktop

DeepSeek Harness 的桌面客户端：本地 AI Agent 工作台，开箱即用。

内置完整运行时，无需安装 Node.js、pnpm 或任何命令行环境——下载、安装、打开即用。

## 特性

- **开箱即用**：内置 Electron、Node.js 运行时与 Harness 核心，安装包一步到位
- **原生桌面体验**：透明标题栏、Mica 材质窗口、圆角、系统托盘常驻，窗口跟随系统主题
- **原生文件夹选择**：选择工作区目录直接使用 Windows 系统对话框
- **运行时热更新**：Harness 核心与壳分离。内置更新器自动检查上游新版本，提示确认后一键安装，重启即生效——核心常新，壳不用换
- **插件生态**：一切皆插件。模型、工具、界面、工作流都可以作为插件组合进同一运行时
- **内置终端**：一键打开预配置好的 DSH 命令环境

## 安装

| 平台 | 方式 |
| --- | --- |
| Windows x64 | 运行 NSIS 安装程序 |
| macOS (Apple Silicon) | 打开 DMG，拖入 Applications |

首次启动自动创建默认 `desktop` 工作配置并启动本地服务。

## 更新

应用内侧边栏底部点击「**检查更新**」，或等待启动后的自动检查：

- **Harness 核心更新**：弹窗提示 → 确认 → 自动下载安装 → 重启生效。新核心启动失败时自动回退到上一个可用版本
- **壳更新**：托盘菜单「Check for Updates…」检查壳自身的新版本

## 开发

环境要求：Node.js ≥ 24、Corepack。

```sh
corepack yarn install --immutable
corepack yarn dev        # 构建并启动应用
corepack yarn check      # 构建 + 类型检查 + 测试 + 冒烟校验
corepack yarn dist:win   # 打包 Windows 安装包
corepack yarn dist:mac   # 打包 macOS DMG
```

### 目录结构

```
dsh-plugin-desktop/     桌面壳源码（窗口、托盘、终端、更新、目录选择）
├── src/
│   ├── main.ts                 主进程入口与启动编排
│   ├── electron-runtime.ts     窗口 / 托盘 / 对话框等原生能力
│   ├── window-options.ts       窗口构造（标题栏、Mica、圆角参数）
│   ├── directory-picker.ts     系统文件夹选择器
│   ├── harness-updates.ts      Harness 核心热更新
│   ├── harness-runtime.ts      运行时覆盖层管理
│   └── client/                 渲染端外壳（布局、样式、界面按钮）
dsh-community-fabric/   插件协议
dsh-community-market/   插件市场
deepseek-harness/       Harness 核心源码（固定版本）
```

## 插件开发

插件是为 DSH 添加能力的扩展包。桌面插件可以访问托盘、工作配置、终端等桌面能力。通过内置终端管理插件：

```sh
dsh plugin add <插件名>
dsh plugin remove <插件名>
dsh plugin update
```

## 开源说明

本项目基于 MIT 协议发布，构建于以下开源项目之上：[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)、[deepseek-harness-desktop](https://github.com/anywhere-labs/deepseek-harness-desktop)、[Cordis](https://github.com/cordiverse/cordis)、[Koishi.js](https://koishi.chat/)。
