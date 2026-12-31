# Lexlume 阅光

一款为 iPad 设计的外语（英文）阅读 App，类似 SentiaRead / DexSpeak 的阅读体验：
读自己想读的英文文章和原著，边读边把生词和长难句就地解决。

## 功能

- **每日推荐**：按你的英语水平与兴趣领域，每天从免费英文长文来源（Aeon、Psyche、
  Knowable Magazine、SAPIENS 等）里挑 5 篇，附中文导读和「为什么推给你」；
  其中一篇会跳出你的日常阅读圈，帮你破信息茧房。点「开始阅读」抓取全文在 App 内读。
- **点词查义**：阅读时点任意单词，结合当前句子的语境给出最贴切的那一个意思，
  附音标、简单英文解释、例句（中英对照）和常用搭配，不用跳出页面查词典。
- **长难句拆解**：切换到「拆长难句」模式点任意句子，得到中文翻译、
  简单英文重述、结构拆解和句中生词。
- **段落翻译与朗读**：每段可一键译成中文对照，也可朗读（设备语音）。
- **生词本**：查过的词一键存入，带原句和例句；之后在任何文章里再遇到都会
  高亮提醒。按遗忘曲线间隔复习（忘了 / 模糊 / 记得三档），可导出 Anki TSV。
- **导入自己的内容**：粘贴文本、上传电子书文件、或贴一个网页链接后台抓取全文。
  支持 EPUB、PDF（提取文字层；扫描版按页图片浏览）、MOBI / AZW / AZW3 / PRC、
  FB2、DOCX、ODT、RTF、HTML、TXT、Markdown、CBZ 漫画，以及内含上述格式的 ZIP；
  全部在浏览器本地解析，自动按章节/页拆分，导入后点词查词、拆长难句、生词高亮、
  进度记录都可用。带 DRM 或密码保护的文件会明确提示，无法导入。
- **阅读进度与习惯**：书架记录每本书的进度，首页显示今日阅读时长与每日目标、
  近一周阅读量。字号、行距、主题（浅色 / 护眼纸色 / 深色）、水平与兴趣都可在设置里改。

## 技术结构

本仓库是 [Muse](https://muse.ai) Web Artifact（Space）的源码：

```
client/          React 19 + Tailwind CSS v4 前端（iPad 两栏 / 手机单栏）
  src/App.tsx    全部界面：今日推荐、书架、阅读器、生词本、复习、设置、导入
  src/ebook.ts   电子书解析器：EPUB/PDF/MOBI/FB2/DOCX/ODT/RTF/HTML/CBZ 等
  src/theme.css  主题色与阅读字体
server/
  src/actions.ts 服务端 actions：推荐抓取与策展、查词/拆句/段译（模型推理）、
                 生词本与间隔复习、导入、进度
  src/schema.ts  Drizzle ORM 表结构（SQLite）
drizzle/         数据库迁移 SQL
space.json       Space 元数据
```

服务端能力（查词解释、句子拆解、推荐策展、网页全文抓取）由 Muse Space
运行时提供（`@hatch/space-sdk` 的 `ctx.inference` / `ctx.tool.web_search` /
`ctx.agent.spawnTask`），数据存在 Space 自己的 SQLite 数据库里。

## 运行与部署

这个 App 运行在 Muse 里：在 Muse 中打开对应的 Space 即可使用，
iPad、手机、电脑多端同步阅读进度与生词本。

如需在本地改代码：

```bash
bun install        # 需要 Muse Space SDK（@hatch/space-sdk）
bun run typecheck  # 类型检查
```

注意 `package.json` 中的 `@hatch/space-sdk` 指向 Muse 运行时自带的 SDK 包，
脱离 Muse 环境时需要替换为你自己的后端实现（actions 层是唯一的服务端边界，
前端只通过类型化 RPC 调用它）。

## 数据与隐私

- 本仓库只包含源代码，**不包含任何个人数据**：生词本、阅读进度、导入的书籍
  都存在 Space 的数据库里，不会进入仓库。
- `.gitignore` 已排除数据库文件、密钥与环境变量文件；提交前请勿把
  `app.db`、`.env` 等文件加入版本控制。

## 同步约定

每一版修改都会同步到本仓库（https://github.com/seablue1985/folio-yuejie）。
