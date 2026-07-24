# CLAUDE.md — pretty-card 项目说明（给未来迭代用）

> 一句话：把**任意文字**变成**好看的可视化卡片图**。同一套设计语言，三种交付形态。
> 本文件是项目的“记忆”，新会话/迭代前先读它，避免重复踩坑。

---

## 1. 项目目标

输入任意文本（粘贴 / 本地文件 / 网页 / 插件传入），输出一张可下载的卡片 PNG。
风格可换（杂志 / 小红书 / 莫兰迪 / 极简 / 手帐×4 主题），尺寸可换（竖 / 方 / 横）。
内容设计走 **“本地优先”**：默认本地启发式拆解文案；若有 Claude API Key 则升级为 Claude 设计。

---

## 2. 三种交付形态（都在本仓库）

| 形态 | 位置 | 出图引擎 | 何时用 |
|------|------|----------|--------|
| **Claude Skill** | `.claude/skills/pretty-card/` | shot-scraper（手动/Claude 调用） | 在 Claude Code 里说“做张卡片” |
| **网页小工具** | `card-tool/`（`index.html` + `server.py`） | 本地 Python 后台 + shot-scraper | 想要和现在像素级一致的产物；需先 `python3 server.py` |
| **Chrome 插件** | `card-extension/` | 浏览器内 modern-screenshot（无后台） | 日常一键使用，最省事；见其 README |

三者**视觉规范一致**，但**渲染实现不同**（见第 5 节，重要）。

---

## 3. 关键环境：shot-scraper + Playwright 版本钉死 ⚠️

`shot-scraper`（CLI，把 HTML 渲染成 PNG）装在仓库内的 venv：`.venv-shot/`（已 gitignore，~115MB）。

**必须 `playwright < 1.51`**。新版 Playwright 删除了 `launch()` 的 `devtools` 参数，
而 shot-scraper 1.8 仍在传它，会报 `TypeError: launch() got an unexpected keyword argument 'devtools'`。

重建环境：
```bash
python3 -m venv .venv-shot
.venv-shot/bin/pip install -q --upgrade pip shot-scraper 'playwright==1.48.0'
.venv-shot/bin/shot-scraper install      # 下载匹配的 Chromium
.venv-shot/bin/shot-scraper --version     # 验证（应为 1.8）
```
渲染命令固定带 `--retina --wait 2000`（retina=2倍清晰；wait=等 Google 字体加载）。

---

## 4. 视觉设计规范（pretty-card DNA）

源自第一张 `vibe-card.html`，所有风格沿用这套骨架：
顶部序号+栏目（细线分隔）→ 小标签(CONCEPT) + 衬线大标题 + 一句副标题 → 编号要点列表 → 底部品牌(细线分隔)。
英文用 Playfair Display 斜体做点缀色；中文标题思源宋体，正文思源黑体。

**配色 / 尺寸 的唯一权威表在** `.claude/skills/pretty-card/reference.md`。要点：
- 基础风格（调色板替换）：`magazine`(米橙#ece7de/#e8682a) / `xiaohongshu`(粉) / `morandi`(灰) / `minimal`(黑白)
- 手帐 `journal`（**结构不同**，不是换色）：和纸胶带 + 便签纸 + 清单 + 心情点 + note 便利贴；
  4 个子主题：`cream`(默认) / `cute`(粉嫩·爱心·站酷快乐体) / `mint-grid`(格纸) / `kraft`(牛皮纸)
- 尺寸：`xhs`1080×1350(默认) / `square`1080×1080 / `landscape`1280×720

模板文件：`assets/template.html`（基础四风格）、`assets/template-journal.html`（手帐，含 4 主题，靠 `<body class="theme-*">` 切换）。

---

## 5. 渲染实现的取舍（踩过的坑，别重蹈）

- **Skill / 网页工具** → 用 **shot-scraper（真 Chromium）**，最高保真，但需要本地能跑 Python。
- **Chrome 插件** → 浏览器内出图，**用 `modern-screenshot`（SVG foreignObject，浏览器原生排版 + 自动内嵌字体）**。
  - ❌ 先试过 **html2canvas，失败**：它对 **flexbox/grid 支持差**，会把元素错位、丢文字。
    因此插件的卡片 CSS（`card-extension/app.js` 里的 `buildBase`/`buildJournal`）**刻意只用 block + float + 绝对定位**，
    不用 flex/grid。改插件 CSS 时务必保持这一约束。
  - 出图前要 `document.fonts.load(...)` 把**当前卡片用到的确切字形**按字加载（CJK 必须传样本文字），否则会冻结成回退字体。
- **内容拆解逻辑**在两处各有一份（`card-tool/server.py` 的 Python 版、`card-extension/app.js` 的 JS 版），
  改规则要**两边同步**（这是已知的重复，见第 7 节）。

---

## 6. 决策记录（为什么是现在这样）

- 用户不懂技术，要“能用”：插件选了**点图标开新标签页**（不是挤在 popup），布局更大更舒服。
- 插件**不申请 `<all_urls>`**（避免“读取所有网站数据”的吓人授权）；因此插件**不自动抓链接正文**，请粘贴文本。
  只申请了 `storage`（存 Key）和 `host_permissions: api.anthropic.com`（可选 Claude）。
- “本地 claude 模型”：本机实际没有可调用的 Claude（装的是 Codex 桌面 App，无 CLI/API，**无法被程序调用**）。
  所以做成**有 Key 自动用 Claude、无 Key 用本地拆解**的即插即用方案。**不要再尝试调用 codex**。

---

## 7. 已知问题 / 待办（按优先级）

1. **内容拆解重复两份**（server.py / app.js）——以后可抽成单一真源。
2. **手帐·可爱标题字体**：ZCOOL KuaiLe 偶尔嵌入失败回退（已设友好回退）；彻底解决=把该字体本地内置进插件。
3. 代码评审历史发现并已在插件版**修复**的 3 点（server.py 里仍存在，未改）：
   - Claude 返回的 point 非 2 元素会崩 → 插件已规范化为 2 元素。
   - 拆解时第 2 行可能误吞为副标题（吃掉一个要点）→ 插件已加更严格条件。
   - 英文点缀 `en` 与标题重复（如出现两次 Vibe Coding）→ 插件已加“en 在标题里则不显示”。
   若继续用 `card-tool/server.py`，可把这三处同样修掉。
4. 网页工具与插件的卡片 CSS 是各自实现，存在分叉风险（手帐 4 主题只在 skill 模板 + 插件里有，server.py 仍是单一奶油色）。

---

## 8. 常用命令

```bash
# 换新电脑 / 首次：一键重建渲染环境（venv + shot-scraper + playwright 1.48 + Chromium）
bash setup.sh

# 渲染单个 HTML 成卡片（skill 手动用法）
.venv-shot/bin/shot-scraper xxx.html --width 1080 --height 1350 --retina --wait 2000 -o xxx.png

# 启动网页工具
cd card-tool && python3 server.py        # 然后开 http://localhost:8765

# 插件：chrome://extensions → 开发者模式 → 加载已解压 → 选 card-extension/ ；改完点刷新↻
```

验证插件渲染（无需开 Chrome，用 shot-scraper 跑真 Chromium 验证 app.js 的产物）：
写个 harness HTML 引入 `card-extension/lib/modern-screenshot.js` 和 `app.js`，
调用 `renderToPng(buildCard(style,w,h,card),w,h)` 把结果塞进 `<img>`，再 shot-scraper 截图该 img。

---

## 9. 文件地图

```
.
├── CLAUDE.md                     ← 本文件
├── .venv-shot/                   shot-scraper venv（gitignore）
├── .claude/skills/pretty-card/   Claude Skill（SKILL.md, reference.md, assets/ 两个模板）
├── card-tool/                    网页工具（index.html, server.py）
├── card-extension/               Chrome 插件（见其 README.md）
├── vibe-card.html / .png         初版样例（设计规范源头）
└── journal-*.html / .png         手帐 4 主题样例
```
