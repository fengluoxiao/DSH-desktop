# DSH Desktop（定制版）

基于 [anywhere-labs/deepseek-harness-desktop](https://github.com/anywhere-labs/deepseek-harness-desktop)（MIT）二次开发的 DeepSeek Harness 桌面客户端。

## 与上游的差异

本分支在上游基础上做了以下改动：

- **透明标题栏常驻**：删除兼容/高级双模式，Windows 始终使用隐藏标题栏 + 悬浮窗控 + Mica 材质 + 圆角窗口；macOS 始终使用透明 vibrancy；Linux 保留朴素原生窗口（平台兜底，不再是可选模式）
- **系统文件夹选择器**：Windows 上选择工作区目录改用 Win32 原生文件夹对话框（`IFileOpenDialog`，模态附着于应用窗口），替代应用内的网页目录浏览器
- **Harness 运行时热更新**：壳与 Harness 核心解耦——启动后自动检查 npm registry 上的 `@deepseek-ai/dsh` 新版本，发现后弹窗提示，确认即用内置 pnpm 安装到运行时覆盖层（`<DSH_HOME>/harness-runtime/`），重启生效；新版本启动失败自动回退到内置运行时。**上游 Harness 发新版不再需要重新打包壳**
- **界面检查更新按钮**：侧边栏底部新增「检查更新」按钮，点击即触发上述检查

## 开发

环境要求：Node.js ≥ 24、Corepack（Yarn 4 自动接管）。

```sh
corepack yarn install --immutable
corepack yarn dev        # 构建并启动桌面应用
corepack yarn check      # 构建 + 类型检查 + 测试 + 冒烟校验
```

打包 Windows 安装包：

```sh
corepack yarn dist:win
```

## 目录结构

```
dsh-plugin-desktop/     桌面壳全部源码（窗口、托盘、终端、更新、目录选择器）
├── src/
│   ├── main.ts                 Electron 主进程入口与启动编排
│   ├── electron-runtime.ts     窗口/托盘/对话框等原生能力实现
│   ├── window-options.ts       窗口构造（Mica、透明标题栏参数在这调）
│   ├── directory-picker.ts     系统文件夹选择器 Host 后端
│   ├── harness-updates.ts      Harness 热更新插件（检查/提示/安装/回滚）
│   ├── harness-runtime.ts      运行时覆盖层状态与解析锚点
│   └── client/                 渲染端桌面外壳（布局、样式、更新按钮）
dsh-community-fabric/   插件协议草案
dsh-community-market/   插件市场设计文档
deepseek-harness/       上游 DeepSeek Harness 固定版本源码（一般不需要动）
```

## 致谢

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（核心智能体与插件系统）
- [DSH Desktop](https://github.com/anywhere-labs/deepseek-harness-desktop)（桌面端上游，MIT）
- [Cordis](https://github.com/cordiverse/cordis) / [Koishi.js](https://koishi.chat/)（插件化基础）
