> [!CAUTION]
>
> 本项目含有 **AI 生成内容**。
>

# BiliWebEnhance — 哔哩哔哩（B站）网页端增强（篡改猴脚本）

保持 **B 站原版页面布局** 完全不变、零 DOM 节点搬移，支持 **视频页、番剧页、影视页（电影/剧集/纪录片等）、稍后再看/合集、课堂页** 以及 **用户个人主页**，专注稳定集成以下功能于单个零外部依赖的 Tampermonkey（篡改猴）脚本：

## 核心功能

1. **评论区 & 相关推荐 原位隐藏/显示（默认显示）**
   - 适用于 **视频页**（`/video/*`、`/list/*`、`/medialist/*`）以及 **番剧 / 影视 / 课堂页**（`/bangumi/play/*`、`/cheese/play/*`）。
   - 保持视频、UP主/演职信息、弹幕列表、选集、评论区、相关推荐在各自原位，不改动原站 Vue/React DOM 结构。
   - **评论区**与**相关推荐**默认显示，可随时一键收起/展开（可在设置中开启「记住开关状态」）。
   - 三种随时一键开关的方式：
     - **原位折叠横条**：评论区原位顶部与右侧**集数/选集下方**（无集数时位于相关推荐上方）各有一条「收起 / 展开」横条。
     - **右下角可拖动悬浮胶囊**：随时一键开关 `💬 评论`、`📺 推荐`、`🌲 树状/原生`、`⚙ 设置`（按住 `⋮⋮` 拖动记忆位置，双击复位）。
     - **快捷键**：`Alt+C` 开关评论区，`Alt+R` 开关相关推荐。

2. **可折叠的时间轴评论树 & 字体/字间距调节（整合改造自 [`607651`](https://greasyfork.org/zh-CN/scripts/607651-b%E7%AB%99%E8%AF%84%E8%AE%BA%E6%A0%91-%E6%97%B6%E9%97%B4%E8%BD%B4)）**
   - 对齐原生 `bili-comments` 排版（根评论头像 `40px` 左距 `20px`、正文左距 `80px`，与发布框垂直对齐）。
   - **分批展开回复**：默认每次展开 `10` 条回复（设置中可调 `5 / 10 / 15 / 20` 条），自动展开上限默认 `≤ 3` 条（可设为 `0` 关闭），支持继续展开与一键收起。
   - 支持切换**评论区字体**（**B站默认（默认）** / **浏览器设置** / **跟随系统默认**）与**评论区字间距**（`0px` / `0.4px` / **`0.8px`（默认）** / `1.2px`），可在设置面板实时预览切换（同时作用于树状评论与原生评论）。
   - 按 `parent` 指针重建真实多级楼中楼树，每栋楼与嵌套回复均带有时间轴竖线、T 形挂钩、圆环折叠节点以及顶部/底部折叠胶囊。
   - 支持随时一键切换 **树状时间轴 ↔ 原生评论**。
   - 优先使用内置 **WBI 签名接口**（`/x/v2/reply/wbi/main`），防 `-352` 风控，支持表情、图片预览灯箱、@ 链接、视频时间点点击跳转、点赞与点踩（互斥联动）以及**带 B 站表情选择器的内联回复框**（支持 `Ctrl+Enter` 发送），自动跟随深浅色主题。

3. **评论区 IP 属地显示（现代化改造自 [`448434`](https://greasyfork.org/zh-CN/scripts/448434-b%E7%AB%99%E8%AF%84%E8%AE%BA%E5%8C%BA%E5%BC%80%E7%9B%92) / [`BiliReveal`](https://greasyfork.org/zh-CN/scripts/466815-bilireveal-%E5%93%94%E5%93%A9%E5%93%94%E5%93%A9%E7%BD%91%E9%A1%B5%E7%89%88%E6%98%BE%E7%A4%BA-ip-%E5%B1%9E%E5%9C%B0)）**
   - 树状视图在用户名旁直接显示 IP 属地标签。
   - 原生 `bili-comments` 通过 `customElements.define` 拦截 `bili-comment-action-buttons-renderer` 的 `update` 生命周期注入 IP 属地，无需 `eval` 源码。

4. **用户主页 IP 属地显示（`space.bilibili.com/*`，参考 [`BiliRevealForSpace`](https://github.com/Space3044/BiliRevealForSpace)）**
   - 通过移动端接口 `app.bilibili.com/x/v2/space` 查询并在用户名旁展示 IP 属地。
   - 内置纯 JS MD5 与纯 JS 本地二维码生成器（不经过任何第三方二维码接口），凭证仅保存在本地油猴存储中。

5. **阿瓦隆吞评自动检测（现代化改造自 [`439770`](https://greasyfork.org/zh-CN/scripts/439770-b%E7%AB%99%E9%98%BF%E7%93%A6%E9%9A%86%E6%A3%80%E6%B5%8B%E5%B7%A5%E5%85%B7)）**
   - 同时支持现代 `fetch`、传统 `XMLHttpRequest` 与评论树内联回复的 `/x/v2/reply/add` 请求。
   - 发评约 1.8 秒后自动以匿名游客视角检测可见性，异常时右下角弹出非阻塞提示卡片，支持 **复制并删除 / 仅复制 / 复检 / 忽略**。

## 安装与使用

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（或 Violentmonkey / ScriptCat）。
2. 点击 [一键安装 `BiliWebEnhance.user.js`](https://raw.githubusercontent.com/ShiauPa46/BiliWebEnhance/main/BiliWebEnhance.user.js)（支持后续自动检查更新），或手动新建脚本粘贴 [`BiliWebEnhance.user.js`](./BiliWebEnhance.user.js) 全部内容并保存。
3. 打开任意 B 站视频、番剧或影视播放页即可使用原位横条、右下角悬浮胶囊或快捷键 `Alt+C` / `Alt+R` 开关评论区与相关推荐。
4. **启用用户主页 IP 属地**：打开任意 `space.bilibili.com/<UID>` 主页，点击用户名旁的 **「IP属地：点击扫码授权」**（或在油猴菜单点击 **「👤 主页IP：扫码授权」**），允许访问 `app.bilibili.com` 与 `passport.bilibili.com` 后使用哔哩哔哩 App 扫码确认即可。
