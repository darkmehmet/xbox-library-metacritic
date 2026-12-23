<p align="center"><img src="docs/logo.svg" width="112" alt="Xbox 游戏库图标"></p>

# Xbox 游戏库

[English](README.md) · [Türkçe](README.tr.md) · **简体中文**

把你的 Xbox 游戏、Metacritic 评分和 HowLongToBeat 通关时长放在同一张表里。想找一款周末能通关的游戏？切到「未玩」，把用户评分设为 8 分及以上，再把通关时长限制在 10 小时以内。

**[下载最新版本](https://github.com/darkmehmet/xbox-library-metacritic/releases/latest)** · [更新记录](CHANGELOG.md) · [GitHub Releases](https://github.com/darkmehmet/xbox-library-metacritic/releases)

![Xbox 游戏库简体中文界面](docs/screenshots/overview-zh-CN.jpg)

上图使用示例数据。连接 Xbox 后，扩展会显示可用的游戏封面。

## 安装与升级

支持 Chrome、Edge、Brave 等兼容 Manifest V3 的 Chromium 浏览器。扩展尚未上架 Chrome 网上应用店，需要手动加载。

1. 在最新版本页面的 **Assets** 中下载 `xbox-library-metacritic-<版本号>.zip`。如果没有安装包，请下载 **Source code (zip)**。将 ZIP 解压到准备长期保留的文件夹。
2. 在 Chrome 打开 `chrome://extensions`，或在 Edge 打开 `edge://extensions`，启用「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择**直接包含 `manifest.json` 的文件夹**。安装包解压后即可加载；源码版请选择 `src/`，旧版源码请选择仓库根目录。
4. 点击浏览器工具栏中的扩展图标。界面默认使用英语。从 3.5.0 起，点击右上角「中文」即可切换到简体中文。扩展会记住你的选择。

**升级前先备份。** 在旧版中选择「⋯ → 下载备份」。如果继续使用原安装目录，更新文件后在扩展管理页点击「重新加载」。如果从旧版仓库根目录改为加载 `src/`，或换了安装路径，浏览器可能会分配新的扩展 ID。请在新版中选择「⋯ → 从备份恢复…」，重新连接 Xbox，确认数据完整后再移除旧版。

## 导入游戏

- **连接 Xbox：** 点击「连接 Xbox」，在新打开的 `play.xbox.com` 标签页登录 Microsoft 账户。扩展识别登录状态后会返回游戏库，读取已购买的游戏、玩过的 Game Pass 和免费游戏，再逐步补齐评分、通关时长和成就。
- **只查几款游戏：** 选择「粘贴列表」，每行输入一个游戏名称，点击「加载列表」。不需要登录 Xbox。要保留已有游戏，请勾选「添加到当前列表」。手动输入的游戏名按原样显示。

首次加载大型游戏库需要一些时间。扩展会缓存结果，通常每 14 天更新 Metacritic 评分，每 30 天更新 HowLongToBeat 通关时长。点击「从 Xbox 刷新」更新游戏列表和游玩时长；点击「刷新评分」重新查询评分与通关时长。

## 使用游戏库

### 筛选、评分和笔记

- 在列表和网格之间切换，按设备、购买状态、游戏类型、评分、评分人数或通关时长筛选。还可以按个人评分、购买日期或上次游玩时间排序。
- 点击游戏查看用户评分、媒体评分、成就进度、相似游戏，以及自己的游玩时长与主线、主线加支线、全收集时长的对比。你可以给游戏打 1 至 10 分，并写下仅保存在本机的笔记。
- 在「设置」中调整「已玩」的判定条件。例如，游玩满 2 小时或解锁 1% 的成就就算已玩。手动标记的「已玩」和「未玩」优先。
- 把感兴趣的游戏加入「稍后玩」。不想看到的游戏可以从列表隐藏，随后撤销，或在设置中恢复。

![游戏详情与通关时长对比](docs/screenshots/details.png)

### 推荐和统计

首页提供今日推荐、月度目标、游戏库趣闻和往年今日的购买记录。点击「玩点什么？」可以从「所有未玩游戏」或「稍后玩列表」中抽取游戏，按心情选择短篇游戏、长篇冒险、冷门佳作或经典作品。

「统计」页可以查看玩家类型、游玩时间分布、成就、购买历史和游戏类型偏好，比较你的评分与玩家、媒体的评价，还能根据每天可用的时间估算清完积压游戏需要多久。

| 玩家与媒体评分对比 | 积压游戏计算器 |
| --- | --- |
| ![玩家与媒体评分对比](docs/screenshots/stats-players-vs-critics.png) | ![积压游戏计算器](docs/screenshots/stats-backlog.png) |

### 语言和搜索

界面支持英语、土耳其语和简体中文。切换语言后，扩展会在后台获取对应语言的 Xbox 游戏名和封面。没有译名或封面时保留原内容。原名和已缓存的译名都能用于搜索，切换语言不会丢失评分、笔记、游玩记录和手动匹配结果。

Metacritic 的游戏类型由扩展在本地翻译。通过「⋯ → 下载 CSV 文件」导出当前筛选结果时，表头和游戏类型也会使用当前语言。CSV 用于查看和分析；迁移数据请使用 JSON 备份。

### 快捷键与 Windows 快捷方式

| 快捷键 | 功能 |
| --- | --- |
| <kbd>/</kbd> | 跳到搜索框 |
| <kbd>R</kbd> | 打开「玩点什么？」 |
| <kbd>S</kbd> | 切换统计页 |
| <kbd>Esc</kbd> | 关闭当前面板或菜单 |

Windows 用户可以双击源码目录中的 `scripts/Create-Desktop-Shortcut.bat` 创建快捷方式。脚本会查找加载了 `src/` 的 Chrome 配置。如果从其他目录安装，请按提示输入 `chrome://extensions` 中显示的扩展 ID。安装包不包含此脚本。

## 数据来源与隐私

| 数据 | 来源 |
| --- | --- |
| 玩过的游戏、成就、上次游玩时间 | `titlehub.xboxlive.com` |
| 游玩时长 | `userstats.xboxlive.com` |
| 已购买的游戏、游戏名和封面 | `collections.mp.microsoft.com`、`displaycatalog.mp.microsoft.com` |
| 用户评分、媒体评分、游戏类型和发行日期 | `backend.metacritic.com` |
| 主线、主线加支线和全收集时长 | `howlongtobeat.com` |

扩展直接在浏览器中运行，无需额外注册或申请 API 密钥。它使用 `storage` 和 `unlimitedStorage` 将游戏库、评分、个人标记、笔记和 Xbox 会话信息保存在当前浏览器的 `chrome.storage.local` 中。`declarativeNetRequest` 用于设置接口需要的请求头。

连接账户时，扩展在 `play.xbox.com` 和 `www.xbox.com` 读取已有的 Xbox 登录会话，用于向微软请求你的游戏数据。查询评分和通关时长时，扩展会向对应服务发送游戏名称等查询信息，不会把 Xbox 会话令牌发给这些服务。项目没有自建中转服务器，也不收集使用统计。

**备份不包含 Xbox 会话令牌**，但可能包含账户信息和私人笔记，请妥善保管。「清空游戏列表」会保留个人标记、笔记和 Xbox 连接；「重置所有数据」会清除扩展保存的全部数据，包括会话令牌，且无法撤销。

## 常见问题

**为什么游戏名称仍是英文？** Xbox 并非为每款游戏都提供中文资料。首次切换语言时请等后台加载完成；如果 Xbox 会话已过期，请重新连接后点击「从 Xbox 刷新」。

**评分对应了错误的游戏怎么办？** 扩展会忽略平台和版本后缀，结合续作编号、发行年份匹配游戏。标有 `≈` 的结果可能不准确。打开游戏旁的「⋯ → 修正 Metacritic 匹配」，粘贴正确的 Metacritic 游戏页面地址即可，修正结果会保存在本机。

**为什么部分游戏没有游玩时长？** Xbox 不提供所有游戏的时长数据，部分老游戏和 PC 游戏尤其如此。仍可通过成就进度判定，或手动标记为已玩。

## 开发与发布

开发时可直接加载 `src/`。测试和打包需要 Node.js 18 或更高版本，无需运行 `npm install`。Windows 使用系统自带的 `tar.exe`，macOS 和 Linux 需要 `zip`。

```sh
npm test       # 运行测试
npm run build  # 检查资源并打包
```

构建产物位于 `dist/`：`xbox-library-metacritic-<版本号>/` 可直接加载，同名 ZIP 用于发布。测试和构建也会在推送分支或提交拉取请求时自动执行。发布时将 `src/manifest.json` 和 `package.json` 的版本号更新为相同值，提交后推送对应的 `vX.Y.Z` 标签。检查通过后，GitHub Actions 创建 Release 并附上安装包。

界面文案位于 `src/_locales/{en,tr,zh_CN}/ui.json`，扩展名称和描述位于各语言目录的 `messages.json`。添加文案时请在三种语言中使用同一个键。HTML 用 `data-i18n`、`data-i18n-title` 或 `data-i18n-placeholder` 引用，动态文案使用 `L("key", value, ...)`。翻译缺失时回退到英语。

## 免责声明与许可

本项目为非官方开源扩展，与 Microsoft、Xbox、Metacritic 和 HowLongToBeat 无隶属或背书关系。相关商标归各自所有者所有。扩展依赖的服务接口可能随时变化，请遵守各服务的使用条款和请求频率限制。

[MIT 许可证](LICENSE)
