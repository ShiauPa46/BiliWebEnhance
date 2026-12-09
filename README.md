> [!CAUTION]
>
> 本项目含有 **AI 生成内容**。

# BiliWebEnhance — 哔哩哔哩（B站）网页端增强脚本

一个面向 B 站网页端的 Tampermonkey（篡改猴）综合增强脚本，支持 **视频页、番剧/影视页、稍后再看/合集、课堂页** 及 **用户个人主页**，无需外部依赖。

## 主要功能

### 1. 评论区与相关推荐折叠开关
- 支持一键收起或展开评论区与右侧相关推荐，可在设置中开启「记住开关状态」。
- 提供三种切换方式：
  - **页面横条**：位于评论区顶部和右侧选集下方。
  - **右下角悬浮条**：支持按住 `⋮⋮` 拖动位置、双击复位，全屏观看时自动隐藏。
  - **快捷键**：`Alt+C` 开关评论区，`Alt+R` 开关相关推荐。

### 2. 可折叠的时间轴评论树
- 参考 [`B站评论树 · 时间轴`](https://greasyfork.org/zh-CN/scripts/607651-b%E7%AB%99%E8%AF%84%E8%AE%BA%E6%A0%91-%E6%97%B6%E9%97%B4%E8%BD%B4)，按回复关系重建多级楼中楼树，支持随时切换回原生评论区。
- **分批展开回复**：默认每次展开 `10` 条回复，支持在设置中调整每次展开数量及小楼自动展开上限。
- **完整互动体验**：支持点赞/点踩、图片灯箱预览、视频时间点点击跳转，以及带 B 站表情选择器的内联回复框（支持 `Ctrl+Enter` 发送）。
- **准确时间显示**：在评论树与原生评论区均显示精确到秒的发布时间（`YYYY-MM-DD HH:mm:ss`）。
- **字体与字间距设置**：支持切换 B 站默认 / 浏览器设置 / 跟随系统字体，提供四档评论区字间距实时预览。

### 3. 链接自动识别与跳转修复
- **自动生成超链接**：自动识别评论与视频简介中的网址、BV/av 号、`b23.tv` 短链接及 Niconico `sm/nm` 号，点击即可跳转。
- **视频标题解析**：将评论与简介中的 BV 号、`b23.tv` 短链接自动解析并显示对应的视频标题。
- **简介 `sm` 号跳转修复**：将 B 站原版简介中已失效的 `acg.tv/sm...` 链接自动修正为 `nicovideo.jp/watch/sm...`。

### 4. IP 属地显示
- **评论区 IP 属地**：参考 [`B站评论区开盒`](https://greasyfork.org/zh-CN/scripts/448434-b%E7%AB%99%E8%AF%84%E8%AE%BA%E5%8C%BA%E5%BC%80%E7%9B%92) 与 [`BiliReveal`](https://greasyfork.org/zh-CN/scripts/466815-bilireveal-%E5%93%94%E5%93%A9%E5%93%94%E5%93%A9%E7%BD%91%E9%A1%B5%E7%89%88%E6%98%BE%E7%A4%BA-ip-%E5%B1%9E%E5%9C%B0)，在评论树与原生评论区均可显示发言者 IP 属地。
- **用户主页 IP 属地**：参考 [`BiliRevealForSpace`](https://github.com/Space3044/BiliRevealForSpace)，在 `space.bilibili.com/*` 用户名旁展示 IP 属地（扫码授权后启用，凭证仅存本地油猴存储，不上传云端）。

### 5. 阿瓦隆吞评自动检测
- 参考 [`B站阿瓦隆检测工具`](https://greasyfork.org/zh-CN/scripts/439770-b%E7%AB%99%E9%98%BF%E7%93%A6%E9%9A%86%E6%A3%80%E6%B5%8B%E5%B7%A5%E5%85%B7)，发送评论后自动以游客视角检查可见性。
- 若检测到异常（仅自己可见或进入审核），右下角弹出提示卡片，支持一键 **复制并删除 / 仅复制 / 复检 / 忽略**。

## 安装与使用

1. 安装浏览器扩展 [Tampermonkey](https://www.tampermonkey.net/)（或 Violentmonkey / ScriptCat）。
2. 点击 [一键安装 `BiliWebEnhance.user.js`](https://raw.githubusercontent.com/ShiauPa46/BiliWebEnhance/main/BiliWebEnhance.user.js)（支持自动检查更新），或手动复制 [`BiliWebEnhance.user.js`](./BiliWebEnhance.user.js) 内容新建脚本。
3. 打开任意 B 站视频、番剧或影视播放页即可使用；点击评论区横条或右下角悬浮条中的 **⚙ 设置** 可自定义各项功能。
4. **启用用户主页 IP 属地**：打开任意 `space.bilibili.com/<UID>` 页面，点击用户名旁的「IP属地：点击扫码授权」（或在油猴菜单选择「主页IP：扫码授权」），使用哔哩哔哩 App 扫码确认即可。
