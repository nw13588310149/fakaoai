# 项目记忆库

这是给 AI 看的长期记忆：每次开工前它会先读这里，做完事会往下面追加。你也可以直接改。不要写密钥、密码。

## 项目是什么

法考 AI 学习助手（暂定代号「法考消盲 / LawMaster AI」）：以「消灭考点」为核心的刷题工具，做错当场给考点总结和思维导图，掌握的考点不再出现，考点按 ABCDE 分层，手机和电脑都能用。

计划用 Next.js + TypeScript + Tailwind，后期加 PostgreSQL（见 `docs/02-产品设计与技术架构方案.md`）。开发以 `docs/04-架构方案-第二版.md` 为准（01、02 是最初的记录，03 是联网核实）。

现状（2026-12-08）：有刷题引擎 `packages/core`、内容包 `packages/content`（内容格式、校验、样本题库 `decks/civil-general.json`）和网页雏形 `apps/web`（Next.js 16，手机和电脑共用一套响应式界面：刷题闭环、急救卡、隔天抽查、进度存浏览器本地、AI 追问）。在项目根目录先 `npm install`，再 `npm test`（33 项）、`npm run typecheck`、`npm run trial`（构建并启动内部试用，打印手机该打开的地址）。怎么跑、做了什么、没做什么见 `docs/04` 第 12 节。已经是 git 仓库；本机没配 git 的姓名和邮箱，仓库里用的是占位身份 `fakao-local`。

网页 0.2 版（2026-12-08 晚，见 `docs/04` 第 13 节）：界面整体重做成四个入口（今天、考点、资料、我的）加整屏刷题；新增自带资料（贴文字或传 txt、md、docx，生成只存在自己浏览器里的题库）、法条库（读 `data/law/`，可以挑条文直接出题）、考试信息、考频（`data/freq/`）、报错、备份。`npm test` 现在是 54 项。

网页 0.3 版（2026-12-08 深夜，见 `docs/04` 第 14 节，和 0.2 不一致的地方以它为准）：改成闯关——首页是地图（一关一个考点），四个入口是闯关、复习、资料、我的；有经验值、等级、每日目标、连续天数、星星、14 个成就、结算页、彩纸和提示音、错题本、专练某一关、欢迎页；公共题库有两份（样本题库、「近三年真题（回忆版）」74 个考点 84 道题），都是待审，只在内部试用里看得到。`npm test` 现在是 66 项。引擎 `packages/core` 没动。

网页 0.4 版（2026-12-08 晚，见 `docs/06-UI-UX重构设计规范.md`）：UI / UX 全面重构为「朱砂 · 墨」专业备考风格（暖纸底 `#F6F4EF` + 藏青主色 + 朱砂印章 + 系统级亮/暗色自适应，全组件 0 硬编码色值）。入口调整为 5 个（今天、考点、复习、资料、我的）；取消蜿蜒闯关地图，首页改「今天」指挥台（剩余考点大数字 Hero + 分段战况 + 到期抽查 + 最该补 + 本周节奏），新增「考点方阵」支持搜索、状态/分组筛选与方阵/列表切换；答题页精简吸顶进度条、考点卡「导图 / 原文」分栏切换、手机端 AI 追问收进底部抽屉、消灭/清零全屏朱砂盖章动效。引擎 `packages/core` 与内容格式 `packages/content` 未动。

网页 0.5 版（2026-12-09，见 `docs/07-爱上法考-旗舰UI架构规范.md`，当前以此为准）：品牌正式升级为**「爱上法考」（AI 上法考）**，设计语言彻底重构为**「智感琉璃」（Luminous Precision）**大厂旗舰风格。技术底座引入 GitHub 主流 MIT/ISC 开源体系：`shadcn/ui` 架构（`class-variance-authority` + `clsx` + `tailwind-merge`）+ `@radix-ui/react-{dialog,tabs,switch,progress,collapsible,tooltip}` + `lucide-react` 矢量图标库 + `motion`（Framer Motion for React 19）弹簧物理动效；新增 `lib/theme.ts` 支持手动一键三态切换（浅色 / 深色 / 自动，零闪烁初始化）。通过 Google Flow 新增 10 件 3D 琉璃视觉资产（`ai-brand-logo.jpg`、`ai-hero-banner.jpg`、`ai-hero-motion.mp4`、`ai-onboarding-art.jpg`、`ai-tutor-orb.jpg`、`subj-{criminal-civil,procedure-admin,commercial-theory}.jpg`、`ai-trophy-crystal.jpg`、`ai-empty-state.jpg`）。PC 端采用悬浮毛玻璃侧栏 + 12 列非对称 Bento Grid；手机端采用吸顶毛玻璃品牌栏 + 底部悬浮毛玻璃胶囊坞（Floating Glass Dock）+ 双列 3D 学科矩阵。

网页 1.0 版（2026-12-09，见 `docs/08-网页1.0版-设计与实现说明.md`，界面以它为准，顶替 0.4、0.5 的界面部分）：按用户给的设计包 `figma/fakao_figma_design_package/` 重做。黑白加朱砂红（品牌色 `#E5484D`），纯色、细边框、弱阴影，不再用渐变、玻璃、3D 图。一级导航四个：今日、刷题、错题、我的；计划、记录、收藏、成就、设置在「我的」下面。答题整屏，电脑上提交后左题右解，手机上解析分「解析 / 考点 / 问 AI」三个页签。新加了今日任务、为你推荐、错题连着重练、收藏、学习计划、学习记录的图表、答题计时。界面上「消灭考点」统一改叫「掌握」，「一局」改叫「一组」，「闯关」改叫「今日练习」（`lib/` 里的老词没改，有测试靠它）。`npm test` 现在是 74 项。引擎、内容格式、服务端接口没动。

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
- 2026-12-08 手机端先做响应式网页（用户说「由你决定」）：以后上架 App 用 Capacitor 套壳，小程序用 Taro 重写界面，引擎和题库格式不动。界面是自己写的，只用 Next.js、React、Tailwind，没有拷贝开源项目的代码。
- 2026-12-08 网页里带 `'use client'` 的组件和它们引用的文件，不要导入题库 JSON 或 `apps/web/lib/deck.ts`：题库在服务端（`app/page.tsx`）筛好再当参数传给页面，否则没审过的题会被打进发给浏览器的代码。改过这一块要用正式构建（`npm run build`）再到 `apps/web/.next/static` 里搜一遍待审题干确认。
- 2026-12-08 `apps/web` 用的是 Next.js 16，写法和旧版本有差别，动手前查随包的文档 `node_modules/next/dist/docs/`。`apps/web/AGENTS.md` 是 `next dev` 自动生成的，删了会再生成。
- 2026-12-08 改了界面要用真浏览器点一遍：先用 `HOST=127.0.0.1` 跑 `npm run trial`，再 `node .mygw/tasks/ui.mjs e2e`（整条流程，105 处核对）和 `node .mygw/tasks/ui.mjs shots`（各界面 390 和 1440 宽的截图，存 `.mygw/tasks/shots/`）。0.1 版的脚本 `browser.mjs` 已经对不上新界面，别再用。界面上的文字改了，脚本里按文字找按钮的地方要跟着改。
- 2026-12-08 AI 追问的密钥写在 `apps/web/.env.local`（不进版本库，配置项见 `.env.example`），只在服务端用；不要写进代码、文档、记忆库和提交信息。给模型的材料由服务端按题号从题库取（`apps/web/lib/tutor.ts`），浏览器端组件只引入它的类型。模型接口的写法以 DeepSeek 官方文档为准（追问要传 `thinking: {type: "disabled"}`）。要真的调用模型来测，跑 `ui.mjs e2e` 前设 `E2E_TUTOR=1`。
- 2026-12-08 资料库放在 `data/`（进版本库，1.5 MB）：`data/law/` 法条按条 JSON、`data/exams/` 真题、`data/syllabus/` 大纲目录、`data/sources.json` 来源台账（含 A 官方/B 官方转载/C 机构稿/D 考生回忆版四级）。原始抓取物留 `.mygw/tasks/web/`，不进版本库。
- 2026-12-08 法条只用抓到的原文，`data/law/*.json` 的 `articles[]` 是 `{ no, label, text }`；切条后脚本自动核对条数，缺口写进 `gaps`。要新法条就往 `scripts/law-sources.json` 加一条再跑 `node scripts/build-laws.js`，不要手改 JSON。
- 2026-12-08 真题一律标「回忆版」（`recallVersion: true`）：法考真题官方从不公布，司法部公告明确「不公布试题及参考答案」。真题的 `answer` 不是标准答案，出题不能拿它当依据，要回到法条推。
- 2026-12-08 大纲只有「章级目录」和官方公告的科目/题型/分值；大纲正文是纸质书、无公开电子版。分科分值官方根本不存在，机构估算互相矛盾，只能当参考，不能写进代码当硬约束。
- 2026-12-08 网页 0.2 版的页面用地址里 `#` 后面的部分区分（`apps/web/lib/route.ts`），根组件是 `apps/web/components/app.tsx`。带 `'use client'` 的组件只能引入 `lib/library.ts`、`lib/tutor.ts` 的类型，不能引入 `lib/deck.ts`、`lib/server.ts`、`lib/ingest.ts`、`lib/docx.ts` 的代码（它们读文件、用密钥、带提示词）。
- 2026-12-08 自带资料的题要过四道检查才留下：格式、每个选项的依据在原文里逐字找得到、另一个模型只看原文重做答案一样、强模型带着答案按现行法律审稿。提示词和检查都在 `apps/web/lib/ingest.ts`；改了要用真实模型再试（`node .mygw/tasks/ui.mjs ingest`，设 `INGEST_FROM`、`INGEST_TO` 可以换民法典的条文范围），并且逐题读结果。用户的资料和生成的题不记日志，只存在用户的浏览器里。
- 2026-12-08 回忆版真题（`data/exams/`）的题目文字不进产品、不发给浏览器，只用来统计考频：`node scripts/tag-exams.mjs` 生成 `data/freq/objective.json`（只有年份、小节、题号、学科、法律、条文号、考点名）。页面上出现考频的地方都要写明：回忆版样本、AI 标注、没有人工核对、只能说明考过。要不要把真题文字放进题库，等用户定。
- 2026-12-08 产品读资料库只走 `apps/web/lib/library.ts`（服务端、只读）；资料库不在时相关入口不显示，读资料库的测试会跳过。
- 2026-12-08（0.3 版起，顶替上面提到 `lib/deck.ts` 的两条）公共题库不再当参数传给页面：页面只拿清单（`catalog()`），要闯哪一份再向 `GET /api/deck?id=` 取，服务端在 `apps/web/lib/decks.ts` 按审核状态筛好。带 `'use client'` 的组件只能引入 `lib/decks.ts`、`lib/library.ts`、`lib/tutor.ts` 的类型。改过这一块，用正式构建（`npm run build`，不开内部试用）跑 `node .mygw/tasks/scan-build.mjs` 和 `node .mygw/tasks/prod-check.mjs` 确认待审内容拿不到。
- 2026-12-08（顶替上面「真题文字不进产品」那条）用户定了真题文字进题库：`node scripts/build-exam-deck.mjs` 生成 `packages/content/decks/exam-recall.json`。规矩：只收完整的题、题干选项照录不补写；模型看不到答案独立作答，和回忆版一致才收；全部标待审，题目带 `origin`，界面上标「某年真题 · 回忆版」；人工审过之前只在内部试用里可见。考频的做法没变。
- 2026-12-08 激励（经验值、连对、星星、成就）只是加在引擎结果上的一层，都在 `apps/web/lib/profile.ts`、`journey.ts`、`play.ts`，不许它改变出题和过关；要改规则还是改 `packages/core`。答错不放彩纸、不扣分。
- 2026-12-08 改了界面要用真浏览器点一遍，0.3 版的脚本是 `.mygw/tasks/ui3.mjs`（`e2e` 155 处核对，`shots [词]` 截图到 `.mygw/tasks/shots3/`）；0.2 版的 `ui.mjs` 已经对不上。重启本机预览用 `powershell -File .mygw\tasks\restart.ps1`（只监听 127.0.0.1:3000）。
- 2026-12-09（1.0 版起）界面的颜色只用 `apps/web/app/globals.css` 里的变量（`bg-surface`、`text-ink`、`bg-brand`、`text-ok-ink` 这些），组件里不写死色值，深色主题才跟得上。红色只给主操作、当前位置和错误，绿色只给正确和已掌握，状态一律配图标或文字。不加渐变、玻璃、发光、3D 图和循环的装饰动画。
- 2026-12-09 页面上的数都要算得出来：今日任务、推荐、计划、图表、错题归类写在 `apps/web/lib/today.ts`（纯函数，测试在 `test/v1.test.ts`），只用引擎记的进度和学习档案。设计图里的数字、题目是占位，不能拿来当数据。还没做的功能（模拟考试、账号、会员、提醒）不放入口。
- 2026-12-09 改了界面要用真浏览器点一遍，1.0 版的脚本是 `.mygw/tasks/ui6.mjs`（`e2e` 36 处核对，`shots [词]` 截图到 `.mygw/tasks/shots6/`，用 `BASE` 指定地址，默认 `http://127.0.0.1:3100`）；`ui3`、`ui4`、`ui5` 已经对不上。按钮和关键区域都有 `data-*` 标记（`data-cta`、`data-task`、`data-play`、`data-submit`、`data-continue`、`data-nav` ……），脚本按标记找，不按文字找。演示状态多了一个 `?demo=rich`（练了两周的样子，用引擎一道一道答出来的）。
- 2026-12-09 收藏（`lib/favorites.ts`）按题库分开存，备份文件多了 `favorites` 一项；老备份没有这一项，按空的算。

## 做过的事

- （日期）做了什么、结果怎样
- 2026-12-08 队员接手项目：读了 `docs/01-市场与竞品调研报告.md` 和 `docs/02-产品设计与技术架构方案.md`，只填了这份记忆库，别的文件没动，等派活。
- 2026-12-08 联网核实了 01、02 两份文档，写成 `docs/03-文档审视与优化建议-联网核实版.md`（含 15 条改动建议）。01、02 没改，等用户选哪些条目要改进去。要点：ABCDE 分级是觉晓的体系；四个「结构性机会」都已有竞品在做；DeepSeek 现在的模型是 deepseek-flash / deepseek-v4-pro；Next.js 最新 16.5.1。
- 2026-12-08 用户说「按你的想法，开始做架构」。写了 `docs/04-架构方案-第二版.md`；实现了 `packages/core`（按选项归因、掌握判定、蒙对不算、回马枪、隔天抽查、按错误次数再来一轮、题库校验），14 项测试全过；01、02 开头加了更新说明，01 改正了三处数字。下一步：内容格式和样本题库、网页雏形。等用户定：谁审内容、样本选哪科、域名和营业主体。
- 2026-12-08 用户说「继续刚才的项目」。做了 `packages/content`：内容格式、`validateContent`、`publishable`、`reviewStats`、导图工具，8 项测试，连引擎共 22 项全过。按法条起草了民法典总则编样本：7 个考点 21 道题，全部标待审，档位是临时填的（没有考频统计），条文原文取自最高人民法院网。样本科目用户没定，是按 `docs/04` 的建议先做的。`docs/04` 第 3、4、5、10、11 节跟着改了。没做类型检查（没装 TypeScript，只跑了测试）。下一步：网页雏形 `apps/web`，要装依赖，等用户点头。
- 2026-12-08 用户要找可以拿来改的开源框架，要同时支持 PC 和手机。查了 GitHub（原始结果在 `.mygw/tasks/web/` 的 `gr1.txt`、`gr2.txt`、`glic1.txt`、`glic2.txt`、`gf2.txt`、`gf3.txt`）。结论：没有许可证合适又玩法对口的成品。建议用 Next.js + Tailwind + shadcn/ui 做响应式网页，页面结构借 MIT 的 `sanidhyy/duolingo-clone`（要换掉它的 Clerk、Stripe、Neon），规则用自己的引擎；本地优先和 FSRS 的做法参考 MIT 的 `designfuchen/word-atlas`；上架 App 用 Capacitor，小程序用 Taro，都只换界面。不能用：`mindskip/xzs`、`cuixueshe/earthworm`、`lingdojo/kana-dojo`、`ankitects/anki`（AGPL），`CaviraOSS/PageLM`（禁商用），`kesixin/dati`（没有许可证）。调研还没写成 docs 文档。等用户定：「手机端」指手机网页、微信小程序还是上架的 App。
- 2026-12-08 用户说「由你决定，开始构建」。先 `git init` 提交了基线，再做了 `apps/web` 网页雏形：首页、答题、答对反馈、答错急救卡（导图标红）、一局结束、清零和再来一轮、隔天抽查、本地进度、审核闸门、键盘操作、`npm run trial`。验证：28 项测试、类型检查、构建都过；用本机 Chrome 无界面模式把整条流程点了一遍，116 处核对全过；看了 390 和 1440 宽的截图。`docs/04` 加了第 12 节。没做：AI 追问（要模型密钥）、真实手机和微信里的测试、账号、报错按钮。
- 2026-12-08 用户给了 DeepSeek 密钥，说「直接帮我接好并完善」。接通了 AI 追问：服务端接口 `apps/web/app/api/tutor/route.ts`（流式、每人每天 30 次、用量和问答记到 `apps/web/var/tutor-log.jsonl`）、提示词和计算 `lib/tutor.ts`、界面 `components/tutor.tsx`。验证：33 项测试、类型检查、构建都过；用真实模型问了三问（答对并写了条文号、能接着上文答、无关的问题会拒绝），三次共约 0.002 元；整条流程 116 处核对全过。`docs/04` 第 12 节更新了。还缺：模型备案号没核实、没开内容安全审核、真机没测。密钥是用户在对话里直接发的，已提醒他可以考虑换一个。
- 2026-12-08 用户说「严重缺少资料，要找最近 3 年真实法考资料」。建了 `data/` 资料库：**法条 10 部 3063 条**（民法典 1260、刑法 451、刑诉 308、民诉 306、行政诉讼法 103、行政处罚法 86、公司法 266、宪法 143、合同编通则解释 69、担保制度解释 71，全部按条切好、条数核对过）；**真题 241 道客观题**（2024 年 75 / 2025 年 85 / 2026 年 81，去重后，含选项与答案的分别 73/56/69 道）+ **2025 主观题 5 科**（刑法 6 问、民综 9 问、理论法论述、商法 6 问、刑诉 6 问）；**三年大纲目录**（18 科 199/205/205 章）；官方口径的科目、题型、分值、合格线、时间安排。抓取与解析脚本在 `scripts/`（`build-laws.js`、`parse-exams.js`、`parse-subjective.js`、`parse-syllabus.js`、`build-data-index.js`），来源台账 `data/sources.json`，说明 `data/README.md`。没拿到的：2024 主观题、2025 主观行政法选做题、2026 主观题完整案情、三年大纲正文。
- 2026-12-08 资料库交接说明写在 `docs/05-资料库交接说明.md`（给开发 agent 看的）：数据结构逐字段、可信度 A/B/C/D 用法、五条硬规则、真题转题库要补的四个字段（type/primaryKpId/correct/why+nodeId）、已知缺陷清单（哪些 `incomplete` 的题不能入库）、还缺什么、常用命令、验收清单。改资料库结构要同步改这份文档。
- 2026-12-08 用户说「3 项都做，资料我稍后补充，彻底重构 UI 和功能」，随后发来 `docs/05`。做了网页 0.2 版（`docs/04` 第 13 节）：四个入口和整屏刷题、考点列表和详情、报错、选项和导图节点对应、设置和备份、多份题库；自带资料（四道检查）；法条库（10 部 3063 条，按条号或关键词查，查到的条文可以直接拿去出题）；考试信息；考频（240 道回忆版客观题标了学科，158 道对上条文）。验证：54 项测试、类型检查、构建都过；`ui.mjs e2e` 105 处核对全过；自带资料用真实模型试了五次，前两次留下的题约五分之一有错，加了审稿等检查后的三次 50 道里我只看出 2 道有毛病（我不是法考老师，不能当审核），但题偏简单。这次模型一共花了约 1.6 元。没做：人工审题、PDF、离线、真机测试。
- 2026-12-08 用户说「资料库提交，真题文字进题库，UI 和交互逻辑彻底重构，闯关动画、成功激励都要考虑，当成可落地的商业项目做」。提交了资料库；做了网页 0.3 版（`docs/04` 第 14 节）：闯关地图、复习页和错题本、经验值和等级、每日目标、连续天数、星星、14 个成就、结果条、结算页、清零庆祝、彩纸和提示音、专练某一关、欢迎页、多份公共题库按需取；用 `scripts/build-exam-deck.mjs` 把 125 道完整的回忆版真题整理成 74 个考点 84 道题（模型和回忆版答案不一致的 28 道、拿不准的 10 道、重复的 3 道没收）。验证：66 项测试、类型检查、构建都过；`ui3.mjs e2e` 155 处核对全过；正式构建里搜不到待审内容、接口拿不到待审题库；追问用真实模型试了三次。我抽读 11 道真题的解析，3 道推理有问题（我不是法考老师）。整理真题花了约 8 到 9 元。没做：人工审题、账号和云端同步、支付、真机上听声音和看动画。
- 2026-12-08 0.4 UI/UX 全面重构（见 `docs/06-UI-UX重构设计规范.md`）：重写 `app/globals.css` 与全部 `apps/web/components/*`（15 个组件）、升级 `lib/route.ts` 支持 5 入口与 `#/kps/<分组>`。验证：`npm.cmd test` 66/66 通过、`npm.cmd run typecheck` 零错误、`npm.cmd run build` 正式构建通过且 `scan-build.mjs` 扫描 36 项待审/隐私字段 0 泄露；用本机 Chrome 无界面模式（`.mygw/tasks/ui4.mjs`）遍历 18 个页面/视口（桌面 1440 + 手机 390 + 亮色/暗色），横向溢出 0、控制台报错 0，并逐张审阅了截图（`.mygw/tasks/shots4/`）。
- 2026-12-09 通过内置浏览器调用 Google Flow（`Nano Banana 2.1` + `Omni 1.2 Flash`，项目「法考消盲视觉资源」）生成 6 件「朱砂 · 墨」主题视觉资产并沉淀到 `apps/web/public/assets/`：`brand-seal.jpg`（品牌立体印章，集成至 `Seal` 与 `manifest.ts`）、`hero-bg.jpg`（首页 Hero 藏青金线底纹）、`welcome-hero.jpg`（欢迎页法典天平静物头图）、`trophy-emblem.jpg`（结算与清零鎏金奖章）、`law-library-cover.jpg`（法条库布面法典封面）、`brand-loop.mp4`（清零庆祝循环氛围视频，带 `prefers-reduced-motion` 静态回退）。
- 2026-12-09 0.5 旗舰版重构（品牌升级为「爱上法考 · AI 上法考」，见 `docs/07-爱上法考-旗舰UI架构规范.md`）：接入 `shadcn/ui` + `@radix-ui/*` + `lucide-react` + `motion` 开源框架底座，通过 Google Flow 新建「爱上法考旗舰视觉」生成并集成 10 件 3D 琉璃设计资产，重构 PC Bento Grid 与移动端悬浮毛玻璃胶囊坞、一键浅色/深色/自动主题切换及全部 5 大入口页面与沉浸式 AI 刷题舱。验证：`npm.cmd test` 66/66 通过、`npm.cmd run typecheck` 0 错误、正式构建 `scan-build.mjs` 0 泄露；Chrome 无界面脚本 `.mygw/tasks/ui5.mjs` 遍历 21 个桌面/手机 + 浅色/深色视口，横向溢出 0、控制台报错 0（截图见 `.mygw/tasks/shots5/`）。
- 2026-12-09 用户给了设计包 `figma/fakao_figma_design_package/`，说「在设计图的基础上从设计、UI、UX、交互、动效全面优化，直接给全新的 1.0 版」。做了网页 1.0 版（`docs/08`）：重写了 `globals.css` 和全部 16 个组件，新增 `practice.tsx`、`charts.tsx`、`lib/today.ts`、`lib/favorites.ts`。验证：74 项测试、类型检查、正式构建都过；`scan-build` 36 样 0 处、`prod-check` 7 处都对；`ui6.mjs e2e` 36 处全对；54 张截图没有横向溢出和控制台报错；追问用真实模型问了一句。动手前把别人没提交的 0.4、0.5 版备份在 `.mygw/tasks/backup-0.5/`（补丁加整份拷贝）。1.0 还没提交，等用户定。没做：小程序、模拟考试、账号、真机测试。0.5 版的 3D 图和视频（`apps/web/public/assets/`，约 14 MB）不再引用，文件没删。

## 踩过的坑

- （日期）什么问题、怎么解决的
- 2026-12-08 自带的联网工具（web_search / web_fetch）全部被拒：本机代理把域名解析到 198.18.x.x，客户端当成内网地址。用户同意后改用命令行脚本 `.mygw/tasks/web/web.js` 查。
- 2026-12-08 必应对脚本请求返回的结果和查询词无关，DuckDuckGo 连着问会返回 202。搜狗、360、百度能用，轮流问并隔 2.5 秒。
- 2026-12-08 这个终端里没有 python（只有应用商店的占位程序），脚本用 node 写。
- 2026-12-08 民法典全文：中国政府网的地址 404，人大网和最高检的跳回首页，最高人民法院网的能抓到全部 1260 条：`https://www.court.gov.cn/zixun/xiangqing/233181.html`。
- 2026-12-08 PowerShell 里直接敲 `npm` 会被执行策略拦住（npm.ps1），要写 `npm.cmd`，比如 `npm.cmd test`。
- 2026-12-08 无界面 Chrome 的窗口最窄约 500 像素，`--window-size=390` 截出来的图右边被裁掉，看着像页面溢出，其实不是。改用调试协议设设备宽度（`.mygw/tasks/browser.mjs`）。
- 2026-12-08 pwsh 工具里直接跑的服务到了时限会被杀掉。要一直开着的服务用 `Start-Process node ... -PassThru` 起，记下进程号，用完 `taskkill /PID <号> /T /F`。
- 2026-12-08 Next 的开发服务器默认不让别的设备访问（要配 `allowedDevOrigins`），所以给手机试用走正式构建（`npm run trial`）。监听 0.0.0.0 时 Windows 可能弹窗问要不要允许 Node.js 访问网络，我自己验证时只监听 127.0.0.1。
- 2026-12-08 第一版把题库 JSON 直接导进了浏览器端组件，正式构建虽然不显示待审题，但题目全文在发给浏览器的代码里。改成服务端筛好再传参数，并在构建产物里搜题干确认没有了。
- 2026-12-08 TypeScript 最新是 7.x，项目锁在 5.9（Next 16 搭配它构建和类型检查都正常），7.x 没试过。
- 2026-12-08 国家法律法规数据库 `flk.npc.gov.cn` 是 Vite SPA，老接口 `/api/list` 已废。能用的接口（脚本 `.mygw/tasks/web/flk.js`）：`POST /law-search/search/list`（body 用 ruoyi 的 pageNum/pageSize + searchRange/searchType/searchContent，`searchType:1` 搜标题、`2` 搜正文）、`GET /law-search/search/flfgDetails?bbbs=`（元数据 + 章节树 + ossFile）、`POST /law-search/search/hitDisplay`（只回命中的零星段落）。正文文件在 `ossFile.ossWordPath`，`amazonFile/previewLink` 签出的 download_url 指向内网 `flkoss.obs-bj2-internal.cucloud.cn`，换公网 host 返回 403（签名带 host），所以全文下不到，只能拿元数据核对条文版本。
- 2026-12-08 切法条时，条号必须只在「行首」认（`^第X条`）：正文里「依照本法第二百零四条」这种交叉引用会把条号切乱，民法典因此多出 60 多个假条号。另有两种例外：行政处罚法整篇条号不在行首（要退回行内模式），刑法/公司法页面的正文前面有「上一篇/打印本页」等导航，会让整段被误当正文（按行过滤 FOOTER 解决）。
- 2026-12-08 别把「缺条」当 bug：刑法第 199 条已被《刑法修正案（九）》删除、编号保留无内容，所以 452 条的刑法切出来是 451 条，`law-sources.json` 里用 `knownGaps` 记了这件事。
- 2026-12-08 抓下来的法律全文要先看是不是「真·这部法」：贵州省市场监管局那页标题写公司法、正文却是民诉法全文（因为页面挂的是通用法规库），按条数一对就露馅。换源后用法条号做校验（公司法 266 条、民诉法 306 条）比看标题可靠。
- 2026-12-08 真题正规源全是「回忆版」，且每篇只放几道题：hqwx/eol 的「更多真题点击免费下载」是资料下载页（要登录/付费），2026 客观题的部分页面正文是 PNG 图，抓不到文字。网易号「法考锦鲤」的两篇是题量最大、正文最干净的文本源。
- 2026-12-08 PowerShell 里用 `node -e` 写带正则和引号的复合脚本会被引号转义搞死（反斜杠被吃掉或提前终止字符串）。这类 patch 一律写成 `.js` 文件再 `node 文件.js` 跑。
- 2026-12-08 PowerShell 5.1 里 `命令 | Select-Object -First N` 取够 N 行就会把前面的命令掐掉，跑得久的脚本会被中途结束；要看开头就先存进变量再取。
- 2026-12-08 用户会在我干活时把窗口切到别的目录，之后相对路径就指到别处，文件工具也够不到这个项目（报「路径越界」）。收到切换目录的消息后先 `Get-Location` 确认。用户没切回来又继续派这个项目的活时，我是在当时的绑定目录里写好文件，再用一个只认本项目目录的小脚本同步过来的。
- 2026-12-08 Next 16 里在组件里直接改 `document.title` 会被它自己输出的标题盖回去：标题要跟着页面变时，不在 `layout.tsx` 的 metadata 里写 title，改在组件里渲染 `<title>`（React 会把它放进 head）。
- 2026-12-08 Tailwind 的两个同类工具类（比如 `ring-1` 和 `ring-2`、两种 ring 颜色）同时写在一个元素上，谁生效不看书写顺序：要换样式就给组件加一个参数选一套（见 `ui.tsx` 里 `Card` 的 `accent`），不要靠后写的类去盖。
- 2026-12-08 让模型「只用资料里的内容」出题，它会把资料没提到的说法当成错误选项（法律上可能是对的），资料很短时还会自己发挥出错题；只看原文重做的第二个模型会犯同样的错，挡不住。要带着答案让强模型按现行法律审稿，打开思考模式挑得更准；开着思考时它偶尔交不出完整的 JSON，要准备不带思考的重试。
- 2026-12-08 `data/exams/2025.json` 有 5 个小节的标题都叫「题目」，按标题找小节会找错：考频文件里用小节序号 `s` 加题号定位原题。
- 2026-12-08 PowerShell 里 `node 脚本 2>&1 | Out-String` 会把 node 写到错误输出的警告包成红色的 NativeCommandError，看着像出错，其实退出码是 0；输出长的先 `Out-File` 再读文件。
- 2026-12-08 让模型一次答一个考点的几道题并返回 JSON：题多了输出会被 `max_tokens` 截断（JSON 不完整）或者超时，额度要按题数放大，超过 4 道的要拆开做；它给的字段形状也不稳（答案有时是数组有时是字母串，导图的要点有时是对象有时是一句话），解析要宽松。打开思考重做很贵：101 组花了约 8 元，大头是思考的输出。慢的批处理用 `Start-Process` 放后台，边做边写缓存，断了能接着跑。
- 2026-12-08 `data/exams/` 里同一道题可能在两个小节各有一份（年份、题干、选项都一样），这次是「题干不重复」的测试查出来的。用它做统计或者整理时先去重。
- 2026-12-08 题库文件名和题库编号不是一回事（`civil-general.json` 的 `id` 不是 `civil-general`），脚本里要用编号时从文件里读，别写死。
- 2026-12-08 题库改成打开页面后再取，就有了先后顺序的问题：题库取回来时顺手清空提示，会把已经显示的「备份导入好了」冲掉；同一次操作里连着改两次学习档案，第二次读到的还是旧值（根组件里用了一个随时能读到最新值的引用）。
- 2026-12-08 在 pwsh 工具里跑 `powershell -File restart.ps1` 时不要接管道或重定向（`| Out-Null`、`> $null`）：脚本里起的服务会继承那个输出句柄，命令一直不返回。直接跑就行（中文输出会乱码，因为 PowerShell 5.1 把没有 BOM 的 UTF-8 脚本当成 GBK，不影响执行）。
- 2026-12-08 等本机的后台任务（整理题库、自测）时，在 pwsh 里用 `Start-Sleep` 循环查进程还在不在，一次不超过半分钟：一条命令超过四十秒左右会被转到后台，输出要另外取。
- 2026-12-09 入场动画别用 `both`（`forwards`）：动画做完以后元素上会一直留着 `transform`，里面 `position: fixed` 的东西会跟着它定位，整页截图时这一层还会发淡甚至整块不见（看着像页面坏了，其实是截图的假象）。起始样子和元素本来的样子只差「进场」的，用 `backwards`；只有盖章、淡出这种结束样子不同的才用 `both`。
- 2026-12-09 无界面 Chrome 截整页：不要用 `captureBeyondViewport` 加 `clip`（做过动画的层会发淡），把窗口高度设成页面高度再截（`ui6.mjs` 的 `capture`）。只换地址里 `#` 后面那段时 `Page.navigate` 不会重新加载（返回里没有 `loaderId`），演示状态要重算就得再 `Page.reload`。
- 2026-12-09 这台机器不让跑 `.ps1`（执行策略）：`powershell -File .mygw\tasks\restart.ps1` 会被拦。重启预览要把里面的命令直接敲：先确认 3000 端口上是本项目的 `next` 进程再停，然后 `$env:HOST='127.0.0.1'; Start-Process node -ArgumentList 'apps/web/scripts/trial.mjs' ... -PassThru`，进程号记到 `.mygw/tasks/server.pid`。
- 2026-12-09 弹性布局换成竖排（`sm:flex-col`）时，子元素上的 `flex-1` 会把高度压扁（按钮变成一条线）：竖排时加 `sm:flex-none`。
- 2026-12-09 网页 1.1：加了账号（手机号或邮箱 + 密码）、多设备同步、模拟考试、智能组卷、举一反三、笔记、法条收藏、学习时长和轨迹、提醒、全局搜索、反馈。说明在 `docs/09-网页1.1版-账号同步与新功能说明.md`。后端是 Node 自带的 SQLite，文件 `apps/web/var/fakao.db`（不进版本库，上线要备份），读写都在 `lib/db.ts`、`lib/auth.ts`。
- 2026-12-09 同步的规矩在 `lib/sync-shared.ts`：只有一边改过用那边；两边都改过或第一次登录时，收藏和笔记并起来、进度留学得多的、档案留经验多的；错题本、考试记录、学习时长总是并。新加一种要同步的数据时：键名加进 `isSyncKey`，想清楚属于哪一类，写测试。
- 2026-12-09 本地存储的写入都走 `writeLocal` / `removeLocal`（会记修改时间、通知同步）；直接 `localStorage.setItem` 的数据不会同步（设备编号、今天提醒过没有、上次同步的是哪个账号，这几样是故意不同步的）。
- 2026-12-09 验证脚本：`.mygw/tasks/api-check.mjs`（接口 34 处）、`flow-account.mjs`（浏览器里的账号流程 19 步）、`ui6.mjs e2e`（页面 53 处，其中模拟考试和新功能的步骤在 `probe-exam.js`、`probe-extras.js`）。要对着一个用测试数据库的服务跑：环境变量 `FAKAO_DB` 指到 `.mygw/tasks/test.db`、`NEXT_PUBLIC_PREVIEW=1`，在 `apps/web` 下 `next start -p 3100`，跑完停掉并删 `test.db*`。别对着 3000 端口的预览跑，会往真的数据库里写测试账号。
- 2026-12-09 坑：CDP 的 `Runtime.evaluate` 带 `returnByValue` 时，表达式的结果如果是页面元素就取不回来，等待条件会一直不成立；等元素出现要写成 `Boolean(document.querySelector(...))`。
- 2026-12-09 坑：PowerShell 把参数传给 node 时会吃掉里面的双引号，带引号的选择器（属性值里有 `#`、`/` 的）到了页面里就不合法。页面内要跑的脚本放在文件里读，或者换一种不带引号的找法。
- 2026-12-09 坑：对话框（Radix Dialog）打开时会把焦点放到自己的第一个按钮上，想让里面的输入框拿到焦点，要稍等几十毫秒再 `focus()`。
- 2026-12-09 坑：启动时如果要先等一个异步的东西（比如等同步），等完要重新读一遍地址来定显示哪个页面，不要用等之前读到的（这期间地址可能变了）。
- 2026-12-09 没做、要记得的：找回密码、验证手机号或邮箱是不是本人的、短信和微信登录、会员支付、主观题、管理后台（看用户提的意见要查 `feedback` 表）、AI 变式题。
- 2026-12-09 登录注册的入口和个人信息在每个页面右上角的顶部栏（`components/topbar.tsx`，照设计稿 PC_01：搜索、铃铛、头像），登录是单独一页 `/login`（`app/login/page.tsx`、`components/login.tsx`），原来的登录弹窗去掉了。这是用户明确要的：「登录注册，我的信息应该在左侧导航栏或者右上角顶部栏中，并且帮我单独做一个登录页」。以后加账号相关的入口，放顶部栏，不要藏在「我的」里。
- 2026-12-09 坑：绑定的项目目录可能在干活途中被切走（这次从 fakao 变成了 maikeai，有一个文件写进了别的项目，后来按用户说的删掉了）。每次写文件、改文件后看一眼返回的完整路径是不是这个项目的；会改东西的 pwsh 命令开头先判断当前目录，不对就停下来告诉用户。
- 2026-12-09 网页 1.2：必须登录才能用（没登录跳 `/login`，题库、法条、搜索、问 AI、导入等接口返回 401）；账号有管理员身份，管理端在 `/admin`；套餐（入门 199、旗舰 499）、订单、问答点。规则在 `lib/billing.ts`，说明在 `docs/10-网页1.2版-必须登录与管理端说明.md`。管理员用 `node apps/web/scripts/admin.mjs grant <账号>` 授权。用户自己的管理员账号是 135****0149，已经在预览的数据库里注册并授权（密码不记在任何文件里）。
- 2026-12-09 收款没有接在线支付：用户下单 → 按管理端「设置」里的收款说明付款 → 管理员在「订单」里确认到账，这时才给问答点。套餐送多少点（2000 / 6000）、注册送 20 点、问一次扣 1 点都是我先填的默认值，管理端能改。用户说过「管理端可使用开源后台管理」，这次没引外部框架（用项目自己的组件做的），他要换再换。
- 2026-12-09 必须登录以后的数据规矩：退出时先同步再清掉本机的学习数据；登录时本机留着别的账号的数据就清掉；没有账号记号的（以前不登录时留下的、注销后留下的）并进登录的账号。改这块之前先看 `lib/account.ts` 里那段注释。
- 2026-12-09 检查脚本现在都要先登录：`ui6.mjs` 开头自己注册临时账号；`api-check.mjs`（75 处）、`flow-account.mjs`（41 步）要带和服务一样的 `FAKAO_DB`（里面会调授权脚本）；`prod-check.mjs` 自己用临时数据库。同一个地址一小时最多注册 10 个号，反复跑检查要重启检查用的服务。
- 2026-12-09 坑：3001 端口上有别人起的 `next dev`（不是我起的，没动它）。同一个目录不能再起第二个 `next dev`，要验证就 `next build` 加 `next start -p 3100`；构建会换掉 `.next` 里的文件，所以构建前先停 3000 的预览，构建完再起。
- 2026-12-09 坑：PowerShell 里管道只出来一个字符串时，`(...) + '另一个'` 是拼字符串不是加进数组（我用脚本改引入列表时把两个名字粘在了一起）：先用 `@(...)` 包成数组。命令里的中文用作匹配条件时可能对不上，输出先写文件再读。
- 2026-12-09 还没做、要记得的：在线支付、退款流程、找回密码（现在必须登录，忘了密码就进不来，管理端也还不能替用户重置）、验证手机号归属、管理端的操作日志页、按档位锁功能。
- 2026-12-09 登录页改成了视频背景版（`components/login.tsx`，入场动画是 `globals.css` 里的 `login-*`）：素材是 `public/assets/v1/login-equilibrium.mp4` 和它的封面图；这一页不跟主题走、始终深色（`.force-dark`）；画面特意往上挪了一截，好让标题不和摆动的圆盘、方块叠在一起，改版式时别挪回去。表单里的内容要等问完服务器才画出来，出场时间是按卡片入场的进度算的（`Lead`）。说明在 docs/10 第 11 节。
- 2026-12-09 按用户的话删掉了 `figma/` 整个目录（设计包，没进过 git，找不回来）和 `apps/web/public/assets/` 顶层 16 张没人用的旧图。文档里提到的设计图文件名（PC_01 之类）现在对不上文件了。
- 2026-12-09 这个工作区同时有别人在改（设计图片那一轮、3001 的 dev 服务）：动手前先 `git status` 看一眼，不是自己的改动不要还原。登录页在我重写之前有过别人做的一个视频版，留在提交 `db1a675` 里。

## 2026-12-10 机构模拟题（搬题 + 来源台账）

- 用户要「把觉晓和其他各大机构的模拟题全部搬过来，充实题库，并做好题目来源」。做了完整一条流水线：抓取 → 拆题 → 组装题库 → 界面标来源，另加人工导入通道。
- 现实：觉晓/瑞达/柏杜/文都/独角兽的域名在本机被 DNS 劫到 198.18.1.0 段、TLS 直接失败；镜像站只有 SPA 壳；公众号首发页 302 到验证页；知乎/简书 403；小红书登录墙；ppkao 403 WAF；chinalawedu 证书过期。这些全写在 `data/mocks/institutions.json` 的 `channels[].evidence` 里，别重试。
- 真正拿到的量：120 套无忧考网转载 + 厚大（网易号）/众合·粉笔（搜狐号）/环球网校，合计 126 套 2387 题，可用 1367 题，组装成 `packages/content/decks/mock-institutions.json`（17 个科目考点 1137 题，去重 195 道）。
- 新文件：`scripts/mock-fetch.mjs`、`mock-parse.mjs`、`mock-discover.mjs`、`mock-import.mjs`、`build-mock-deck.mjs`、`lib/mock-text.mjs`、`scripts/mock-sources.json`（抓取清单）、`data/mocks/*`（语料 + index + institutions 台账）、`docs/11-机构模拟题-来源与接入说明.md`、`packages/content/test/mock.test.ts`。
- 内容格式动了：`QuestionOrigin` 现在 `kind: 'recall' | 'mock'`，模拟题必须带 `institution / series / url / answerBy:'institution'`，缺机构名或套次直接 error（validate.ts）。界面：`question.tsx` 的 `OriginBadge` 显示「机构 · 模拟题」并链回原文；library/home/practice 都加了机构模拟题的分支文案。
- 编码坑：站点标错编码是常态（实测 hqwx 页面 meta 写 gb2312、字节其实是 utf-8；51test 是真的 gb2312）。解码规则改成「先 UTF-8 严格解，失败再按声明编码、再 gb18030」。
- 解析坑：题号写法五花八门（`1.` `第73题` `52 ` `01` `12.11-02-64`）、答案有逗号有附录、四个选项挤一行、解析不带标记。答案合并正则里不要用 \s（会把下一行的题号吞掉）。
- 组装规矩：只收四选项齐全 + 有答案 + 答案字母对得上选项的题；同题干只留一份；选项 why 用机构解析原文，机构没逐项说明就如实写，不编。全 pending + aiGenerated:false。
- 待办：觉晓等拿不到的机构只能人工导入（`mock-import.mjs` 支持 txt/md/html/docx）；科目里还有 179 题是「综合」，要逐题标科目/章；51test 还有 400 多条候选没抓（多是 Word/图片版，收益低）。

## 2026-12-10 觉晓打通（juexiaotime / api.juexiaotime.com）

- 关键更正：觉晓 Web 端在 `juexiaotime.com`，题库在 `api.juexiaotime.com`，不是被封的 `juexiao.com` 那族。
- 鉴权 = `Authorization: Bearer <token>` + 前端自算签名：`n=<32随机>&u=<userId>&s=5&t=<毫秒>` 用 SHA256withRSA 签，私钥内嵌在 `static/js/@juexiao-*.js` 的 `SIGNATURE_PRIVATE_KEY`。token 由用户提供，只走环境变量。
- 拉题接口 `POST /studyNewApi/userTopic/listTopicListForPractice {categoryId, topicNum, ...}`，章节 id 靠区间扫（1890–2200 有效，2200+ 空洞）。
- 成果：5617 题 / 253 章（含解析）→ `data/mocks/juexiao-objective.json`（14.7 MB）→ 题库 6805 题里占 5580。数据/题库都变大了，注意 git 和 Next 构建内存。
- 用到的脚本：`scripts/juexiao-pull.mjs`（拉，只读）、`scripts/juexiao-build.mjs`（转成资料库格式）；私钥 PEM 在 `.mygw/tasks/web/juexiao/signature-key.pem`（不进版本库）。
- 纪律：只读、token 不落盘（临时脚本已清掉并 grep 复查）、每道题 origin 带「觉晓法考 + 章节 + 练习页链接」。

## 2026-12-10 觉晓主观题

- 同一套鉴权（token + 前端签名），接口换成 `subjectiveUserTopic/selectTopicBySubject`（列表）+ `searchTopicAndAnswerById`（详情+参考答案）。
- 科目 id：刑法 2345 / 民法 2254 / 刑诉 2382 / 民诉 2287 / 行政法 2219 / 商法 2315；mtype 1 官方模拟题、2 真题类、3 专项。
- 成果：389 道大题 / 2082 个设问，全带参考答案 + 结论 + 采分点 + 法条引用 → `data/mocks/subjective/juexiao-subjective.json`（4.7 MB）。
- 脚本：`scripts/juexiao-pull-subjective.mjs`（只读，约 389 次请求）、`scripts/juexiao-build-subjective.mjs`（转格式 + 写进 data/mocks/index.json 的 subjective 字段）。
- 主观题不进客观题库（引擎要四选项）；要用得单独做主观题答题页 + 批改。

## 2026-12-10 答题页四项改进（计时、接着做、刷新不丢、难度）

- 用户提了五项：计时器、做完举一反三回到原进度、标难度且 AI 按真题难度出题、刷新不丢正在做的题、搬机构模拟题（第五项见上面两节）。前四项说明在 `docs/10` 第 13 节。
- 计时：`play.tsx` 的 `TopBar` 手机上也显示，主数字是这道题的用时，宽屏带「· 共」总用时。
- 被打断的今日练习存在 `app.tsx` 的 `paused`（`beginRun` 开非 round 局时存，`resume` 先恢复它）。结算页「接着做今日练习」调 `resume`，不要改回 `beginSession`。
- 刷新接着做：`lib/play-session.ts`，`sessionStorage` 的 `fakao:play` / `fakao:play-clock`，故意不同步。退出登录、注销、重置进度都要 `clearPlaySession()`；以后加新的「换账号 / 清数据」入口也要清。接回只试一次（`restored`），接回前不保存。
- 难度：`ContentQuestion.difficulty?: 1|2|3`；没标的用 `logic.ts` 的 `difficultyOf` 估算，界面写「估」。自带资料出题附两道回忆版真题当范例（只有题干和选项，只在服务端），审稿打难度（`levels`）。已有题库都没标难度，重标要花钱，等用户定。
- 坑：`apps/web/lib/decks.ts` 直接 `import` 题库 JSON，Next 没问题，但 `node --test` 要求 `with { type: 'json' }`，所以测试不能导入 `decks.ts`。要测的逻辑写成纯函数放别的文件（比如 `pickStyleSamples` 在 `ingest.ts`），测试自己读 JSON 传进去。
- 坑：`newRun` 生成的战绩带 `kpId: undefined`，存进 JSON 再读出来这个字段就没了，`assert.deepEqual` 会判不相等。测试要和「JSON 往返后的样子」比。
- 坑：项目现在在 `C:\Users\Administrator\Desktop\新建文件夹\fakaoai`（以前是 `Desktop\fakaoai`），挪过来时没带 `node_modules` 和 `.mygw/tasks/` 下的检查脚本（`ui6.mjs`、`prod-check.mjs`、`scan-build.mjs` 等）。依赖用 `npm.cmd ci` 重装过；检查脚本要从原来的位置找回来，找不回来就得重写。这次的构建扫描是在 `%TEMP%` 下临时写的脚本，没留在项目里。
- 这一轮还没在真浏览器里点过计时、举一反三返回、刷新恢复。

## 2026-12-11 逐页体验审查（手机 390×844）

- 用户要求：从用户角度挨个页面、挨个流程过一遍，再从全栈角度修。已过：登录、欢迎、今日、刷题、答题/反馈、错题、我的（记录/计划/收藏/成就/设置/帮助/关于）、套餐、模拟考试、考点精讲、题库与资料、导入、法条库、管理端的非管理员拦截。管理端内页没过（没有管理员账号，别猜密码）。
- 规矩 1 · 分组名跟着题库走：考点带 `group` 才叫「科目」，否则分组其实是档位。刷题页「按科目/按档位练习」、错题页签、「各科/各档掌握度」都按 `deck.kps.some((k) => k.group)` 判断，和 `stageTitleOf` 一致。以后新加按分组展示的地方也要这样判断。
- 规矩 2 · 用户看到的话里不出现运维细节：不写「服务器」「模型密钥」「余额不足」。AI 不可用统一说「AI 暂时用不了」，并说明哪些功能照常；真实原因由 `upstreamMessage` 写进 `console.error('[model] upstream 401/402')`。
- 规矩 3 · 只靠颜色、图标或 `title` 表达的信息，要给读屏补文字：学习日历和「这 7 天」的格子用 `role="img"` + `aria-label`；成就章里加 sr-only 的「已获得 / 还没拿到」；同名按钮（购买、练这一份）的 `aria-label` 里带上对象名。
- 规矩 4 · 点完按钮、按钮被卸载以后要放好焦点：答题页每一步的内容容器是 `tabIndex=-1`，换步时如果焦点掉回 body 就聚焦它；反馈提交后聚焦 `role="status"` 的「收到了」。
- 规矩 5 · 盖住全屏的层（模拟考试 `ExamRun`）要把外面的内容设成 `inert`，否则键盘和读屏会跑到被盖住的导航上；卸载时恢复。确认框是后加进来的节点，不受影响。
- 规矩 6 · 只给按钮用的隐藏 `<input type="file">` 要 `tabIndex={-1}` + `aria-hidden`。
- `examSizes`：和「全部」只差一点的固定档（相差不到 5 道，也不到这一档的 1/4）不单列，免得出现「20 题 / 21 题」这样两个差不多的选项。测试在 `v1b.test.ts`。
- 大于 999 的数字用 `toLocaleString('zh-CN')`。`<title>`：「我的」二级页用 `ME_TITLES`，考点页用考点名（都在 `app.tsx`）。
- 检查方法上的坑：浏览器快照工具不看 CSS，被 `display:none` 隐藏的手机版/电脑版文案它也会列出来，读屏实际不会读，要用计算样式确认；判断「可见」时还要看是否被 `fixed` 层盖住；快照常常在加载完成前截取，要等一两秒再看；点击和读取状态要分两次调用。
- 开发服务器曾经卡死，node 进程占了约 2.6 GB 内存，所有请求超时。处理：结束占用 3000 端口的进程，再 `npm.cmd run dev`。很可能和题库变大有关，见下一条。
- 机构模拟题现在是 18 个考点、22,659 道题（上面 12-10 那节写的是 1137 题），是 `houda-*` 那批改动带进来的，不是这次审查改的。每个考点平均 1,200 多题，考点划分看起来没做完，要和用户确认。
- 构建有两条早就存在的警告：`lib/library.ts:20` 按动态路径 `readFileSync` 读 `data/`，会让构建追踪整个项目。不影响结果，可能让部署包变大；要修就把路径写成静态的，或者给 Turbopack 加忽略注释。
- 测试数据：开发库里有两条反馈，开头是「审查测试」，可以删。测试账号 `audit1211@test.com`，是在默认昵称修好之前建的，所以昵称还是「考生.com」。

## 2026-12-11 机构题接入与题目架构
- 机构题拆成 9 份板块题库 `packages/content/decks/mock/*.json` + `manifest.json`（脚本 `scripts/build-mock-deck.mjs`），旧的 `mock-institutions.json` 已删。22,659 题 / 325 个考点；考点 = 机构标的考点名，group = 大纲科目。细节见 docs/13 第 7 节。
- `lib/decks.ts` 不再 import 大 JSON：只 import 清单，内容按需 `readFileSync` 并缓存。开发服务器内存从 2.6 GB 降到约 360 MB，首页 40ms，刑法题库接口首次 155ms。
- 测试 `packages/content/test/mock.test.ts` 按清单逐份读文件检查（跨题库不重复、科目在大纲里、单考点 < 1000 题）。年份下限改为 2002（厚大收了司考真题）。
- 机构题库的徽标从「待审 · AI 生成」改成「待审」（library.tsx、practice.tsx）：照录不是 AI 写的。
- 用户本地进度里如果存的还是 `mock-institutions`，会走原有的「题库不在了就回退」逻辑。
- 待办：厚大 ZT（历年真题）界面上仍显示「厚大法考 · 模拟题」，这是 docs/13 §5 的规定；要不要区分「机构整理的真题」待定。综合 169 题多是无忧考网早年卷一/卷三练习题，没法定科目。
## 2026-12-11 今日方向 + 按自己记录给建议
- 用户要求：今日页能自由选练习方向（如刑法）；平台要「越用越懂你」。
- 引擎：`nextQuestion(state, deck, scope?)`，scope = 只在这些考点里出题；范围里都掌握了返回 `why: 'scope'`（结束页文案「今天选的这个科目……都掌握了」）。进度仍记在这一轮里。
- `apps/web/lib/focus.ts`：板块=题库，板块内科目按 `stageTitleOf` 分组；每天的选择存本机 `fakao:focus`（最多 60 条，按天）；`suggestBoard` 顺序：错误率≥30%（作答≥10 次）→ 练过但≥5 天没练 → 近 7 天练≥3 天。去掉了「还没开始练」这条（与本人记录无关、会把人从正在练的板块劝走）。每条建议带理由。只用本机已有记录，不新增追踪、不上传。
- 今日页 `FocusPicker`：第一排板块（点了等于换题库），多科目板块（理论法/三国法/商经知）有第二排科目；「为你推荐」也只在选中科目里挑。
- 测试：`apps/web/test/focus.test.ts` + core 1 项，共 109 项全过；typecheck 过。浏览器里点过：三国法→国际私法，出题是国际私法。
- 还没做：AI（DeepSeek）根据这些统计写每日/每周学习建议；建议规则的阈值是拍的，等有真实数据再调。未部署。
- 12-11 部署事故：换版脚本把 `var` 写成 `va`，线上起了空库，账号「不见了」；已从 `/opt/fakao-old-20261211-070607/var` 恢复。以后换版要比对换前换后的用户数。

- 2026-12-11 刷题前的「制定学习计划」页 `#/setup`（`components/setup.tsx`，计算在 `lib/study-setup.ts`，测试 `test/study-setup.test.ts`）：选方向（复用今日页 `FocusPicker`）、刷题顺序（deck/errors/smart，引擎新增 `reorderRound` 只重排这一轮的队列、进度不动）、每天练多少（按考试日期/轻松 1/标准 2/冲刺 4 个考点每天）；每个考点题量按档位过关题数平均 ×1.5 估算。计划存本地 `fakao:setup`，每份题库一份。今日页主按钮在这份题库没计划时先进计划页，主卡片上有一行计划和「调整计划」。测试 114 项全过。未部署。
