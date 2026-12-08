# 项目记忆库

这是给 AI 看的长期记忆：每次开工前它会先读这里，做完事会往下面追加。你也可以直接改。不要写密钥、密码。

## 项目是什么

法考 AI 学习助手（暂定代号「法考消盲 / LawMaster AI」）：以「消灭考点」为核心的刷题工具，做错当场给考点总结和思维导图，掌握的考点不再出现，考点按 ABCDE 分层，手机和电脑都能用。

计划用 Next.js + TypeScript + Tailwind，后期加 PostgreSQL（见 `docs/02-产品设计与技术架构方案.md`）。开发以 `docs/04-架构方案-第二版.md` 为准（01、02 是最初的记录，03 是联网核实）。

现状（2026-12-08）：有刷题引擎 `packages/core` 和内容包 `packages/content`（内容格式、校验、样本题库 `decks/civil-general.json`）。在项目根目录运行 `npm test` 跑两个包的测试，共 22 项（Node 24 以上，不用安装依赖）。网页 `apps/web` 还没做。目录还不是 git 仓库。

## 约定

- （例如：接口统一放 src/api，提交信息用中文）
- 2026-12-08 刷题规则全写在 `packages/core`，它不读写、不联网、没有依赖；改规则先改 `packages/core/test/engine.test.ts`。
- 2026-12-08 公共库不用 ABCDE（那是觉晓的体系），用自己的四档：必拿、常考、选学、可放。分级方案是题库自带的数据。
- 2026-12-08 我起草的法考内容一律标「待审」，懂法考的人审过才能给考生用。
- 2026-12-08 文档里的数字要挂出处，并标明来源是官方、媒体还是机构宣传稿；没核实的写「待核实」。
- 2026-12-08 联网查资料的脚本和结果放 `.mygw/tasks/web/`（不进版本库）：`node web.js batch <输出> <查询清单>` 搜索，`node fetchall.js <输出> <网址清单>` 抓正文。
- 2026-12-08 写题只依据法条原文，条文不凭记忆写：先抓官方全文，用 `.mygw/tasks/web/articles.js` 按条号摘出来，再用 `fill-law-text.js` 逐字填进题库的 `lawRefs`。要用到司法解释的考点，没抓到原文之前不出题。
- 2026-12-08 题库进库前过 `validateContent`，样本题库要做到没有错误也没有提醒；给考生用的内容一律经过 `publishable`（公共库只留人工审过的）。
- 2026-12-08 查 GitHub 用 `.mygw/tasks/web/gh.js`：`node gh.js search <输出> <查询清单>`（搜索接口每分钟 10 次，脚本自己隔 7 秒；一行写多个 `repo:a/b` 可以一次核对多个仓库），`node gh.js license <输出> <owner/repo>...` 取 LICENSE 开头。引入或移植别人的代码前先看 LICENSE 原文；AGPL、GPL、禁商用、没有许可证的一律不用。

## 做过的事

- （日期）做了什么、结果怎样
- 2026-12-08 队员接手项目：读了 `docs/01-市场与竞品调研报告.md` 和 `docs/02-产品设计与技术架构方案.md`，只填了这份记忆库，别的文件没动，等派活。
- 2026-12-08 联网核实了 01、02 两份文档，写成 `docs/03-文档审视与优化建议-联网核实版.md`（含 15 条改动建议）。01、02 没改，等用户选哪些条目要改进去。要点：ABCDE 分级是觉晓的体系；四个「结构性机会」都已有竞品在做；DeepSeek 现在的模型是 deepseek-flash / deepseek-v4-pro；Next.js 最新 16.5.1。
- 2026-12-08 用户说「按你的想法，开始做架构」。写了 `docs/04-架构方案-第二版.md`；实现了 `packages/core`（按选项归因、掌握判定、蒙对不算、回马枪、隔天抽查、按错误次数再来一轮、题库校验），14 项测试全过；01、02 开头加了更新说明，01 改正了三处数字。下一步：内容格式和样本题库、网页雏形。等用户定：谁审内容、样本选哪科、域名和营业主体。
- 2026-12-08 用户说「继续刚才的项目」。做了 `packages/content`：内容格式、`validateContent`、`publishable`、`reviewStats`、导图工具，8 项测试，连引擎共 22 项全过。按法条起草了民法典总则编样本：7 个考点 21 道题，全部标待审，档位是临时填的（没有考频统计），条文原文取自最高人民法院网。样本科目用户没定，是按 `docs/04` 的建议先做的。`docs/04` 第 3、4、5、10、11 节跟着改了。没做类型检查（没装 TypeScript，只跑了测试）。下一步：网页雏形 `apps/web`，要装依赖，等用户点头。
- 2026-12-08 用户要找可以拿来改的开源框架，要同时支持 PC 和手机。查了 GitHub（原始结果在 `.mygw/tasks/web/` 的 `gr1.txt`、`gr2.txt`、`glic1.txt`、`glic2.txt`、`gf2.txt`、`gf3.txt`）。结论：没有许可证合适又玩法对口的成品。建议用 Next.js + Tailwind + shadcn/ui 做响应式网页，页面结构借 MIT 的 `sanidhyy/duolingo-clone`（要换掉它的 Clerk、Stripe、Neon），规则用自己的引擎；本地优先和 FSRS 的做法参考 MIT 的 `designfuchen/word-atlas`；上架 App 用 Capacitor，小程序用 Taro，都只换界面。不能用：`mindskip/xzs`、`cuixueshe/earthworm`、`lingdojo/kana-dojo`、`ankitects/anki`（AGPL），`CaviraOSS/PageLM`（禁商用），`kesixin/dati`（没有许可证）。调研还没写成 docs 文档。等用户定：「手机端」指手机网页、微信小程序还是上架的 App。

## 踩过的坑

- （日期）什么问题、怎么解决的
- 2026-12-08 自带的联网工具（web_search / web_fetch）全部被拒：本机代理把域名解析到 198.18.x.x，客户端当成内网地址。用户同意后改用命令行脚本 `.mygw/tasks/web/web.js` 查。
- 2026-12-08 必应对脚本请求返回的结果和查询词无关，DuckDuckGo 连着问会返回 202。搜狗、360、百度能用，轮流问并隔 2.5 秒。
- 2026-12-08 这个终端里没有 python（只有应用商店的占位程序），脚本用 node 写。
- 2026-12-08 民法典全文：中国政府网的地址 404，人大网和最高检的跳回首页，最高人民法院网的能抓到全部 1260 条：`https://www.court.gov.cn/zixun/xiangqing/233181.html`。
- 2026-12-08 PowerShell 里直接敲 `npm` 会被执行策略拦住（npm.ps1），要写 `npm.cmd`，比如 `npm.cmd test`。
