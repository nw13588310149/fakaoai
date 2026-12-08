# 项目记忆库

这是给 AI 看的长期记忆：每次开工前它会先读这里，做完事会往下面追加。你也可以直接改。不要写密钥、密码。

## 项目是什么

法考 AI 学习助手（暂定代号「法考消盲 / LawMaster AI」）：以「消灭考点」为核心的刷题工具，做错当场给考点总结和思维导图，掌握的考点不再出现，考点按 ABCDE 分层，手机和电脑都能用。

计划用 Next.js + TypeScript + Tailwind，后期加 PostgreSQL（见 `docs/02-产品设计与技术架构方案.md`）。开发以 `docs/04-架构方案-第二版.md` 为准（01、02 是最初的记录，03 是联网核实）。

现状（2026-12-08）：有刷题引擎 `packages/core`、内容包 `packages/content`（内容格式、校验、样本题库 `decks/civil-general.json`）和网页雏形 `apps/web`（Next.js 16，手机和电脑共用一套响应式界面：刷题闭环、急救卡、隔天抽查、进度存浏览器本地、AI 追问）。在项目根目录先 `npm install`，再 `npm test`（33 项）、`npm run typecheck`、`npm run trial`（构建并启动内部试用，打印手机该打开的地址）。怎么跑、做了什么、没做什么见 `docs/04` 第 12 节。已经是 git 仓库；本机没配 git 的姓名和邮箱，仓库里用的是占位身份 `fakao-local`。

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
- 2026-12-08 改了界面要用真浏览器点一遍：先用 `HOST=127.0.0.1` 跑 `npm run trial`，再 `node .mygw/tasks/browser.mjs e2e`（整条流程，116 处核对）和 `node .mygw/tasks/browser.mjs shots`（各界面 390 和 1440 宽的截图，存 `.mygw/tasks/shots/`）。界面上的文字改了，脚本里按文字找按钮的地方要跟着改。
- 2026-12-08 AI 追问的密钥写在 `apps/web/.env.local`（不进版本库，配置项见 `.env.example`），只在服务端用；不要写进代码、文档、记忆库和提交信息。给模型的材料由服务端按题号从题库取（`apps/web/lib/tutor.ts`），浏览器端组件只引入它的类型。模型接口的写法以 DeepSeek 官方文档为准（追问要传 `thinking: {type: "disabled"}`）。要真的调用模型来测，跑 `browser.mjs e2e` 前设 `E2E_TUTOR=1`。

## 做过的事

- （日期）做了什么、结果怎样
- 2026-12-08 队员接手项目：读了 `docs/01-市场与竞品调研报告.md` 和 `docs/02-产品设计与技术架构方案.md`，只填了这份记忆库，别的文件没动，等派活。
- 2026-12-08 联网核实了 01、02 两份文档，写成 `docs/03-文档审视与优化建议-联网核实版.md`（含 15 条改动建议）。01、02 没改，等用户选哪些条目要改进去。要点：ABCDE 分级是觉晓的体系；四个「结构性机会」都已有竞品在做；DeepSeek 现在的模型是 deepseek-flash / deepseek-v4-pro；Next.js 最新 16.5.1。
- 2026-12-08 用户说「按你的想法，开始做架构」。写了 `docs/04-架构方案-第二版.md`；实现了 `packages/core`（按选项归因、掌握判定、蒙对不算、回马枪、隔天抽查、按错误次数再来一轮、题库校验），14 项测试全过；01、02 开头加了更新说明，01 改正了三处数字。下一步：内容格式和样本题库、网页雏形。等用户定：谁审内容、样本选哪科、域名和营业主体。
- 2026-12-08 用户说「继续刚才的项目」。做了 `packages/content`：内容格式、`validateContent`、`publishable`、`reviewStats`、导图工具，8 项测试，连引擎共 22 项全过。按法条起草了民法典总则编样本：7 个考点 21 道题，全部标待审，档位是临时填的（没有考频统计），条文原文取自最高人民法院网。样本科目用户没定，是按 `docs/04` 的建议先做的。`docs/04` 第 3、4、5、10、11 节跟着改了。没做类型检查（没装 TypeScript，只跑了测试）。下一步：网页雏形 `apps/web`，要装依赖，等用户点头。
- 2026-12-08 用户要找可以拿来改的开源框架，要同时支持 PC 和手机。查了 GitHub（原始结果在 `.mygw/tasks/web/` 的 `gr1.txt`、`gr2.txt`、`glic1.txt`、`glic2.txt`、`gf2.txt`、`gf3.txt`）。结论：没有许可证合适又玩法对口的成品。建议用 Next.js + Tailwind + shadcn/ui 做响应式网页，页面结构借 MIT 的 `sanidhyy/duolingo-clone`（要换掉它的 Clerk、Stripe、Neon），规则用自己的引擎；本地优先和 FSRS 的做法参考 MIT 的 `designfuchen/word-atlas`；上架 App 用 Capacitor，小程序用 Taro，都只换界面。不能用：`mindskip/xzs`、`cuixueshe/earthworm`、`lingdojo/kana-dojo`、`ankitects/anki`（AGPL），`CaviraOSS/PageLM`（禁商用），`kesixin/dati`（没有许可证）。调研还没写成 docs 文档。等用户定：「手机端」指手机网页、微信小程序还是上架的 App。
- 2026-12-08 用户说「由你决定，开始构建」。先 `git init` 提交了基线，再做了 `apps/web` 网页雏形：首页、答题、答对反馈、答错急救卡（导图标红）、一局结束、清零和再来一轮、隔天抽查、本地进度、审核闸门、键盘操作、`npm run trial`。验证：28 项测试、类型检查、构建都过；用本机 Chrome 无界面模式把整条流程点了一遍，116 处核对全过；看了 390 和 1440 宽的截图。`docs/04` 加了第 12 节。没做：AI 追问（要模型密钥）、真实手机和微信里的测试、账号、报错按钮。
- 2026-12-08 用户给了 DeepSeek 密钥，说「直接帮我接好并完善」。接通了 AI 追问：服务端接口 `apps/web/app/api/tutor/route.ts`（流式、每人每天 30 次、用量和问答记到 `apps/web/var/tutor-log.jsonl`）、提示词和计算 `lib/tutor.ts`、界面 `components/tutor.tsx`。验证：33 项测试、类型检查、构建都过；用真实模型问了三问（答对并写了条文号、能接着上文答、无关的问题会拒绝），三次共约 0.002 元；整条流程 116 处核对全过。`docs/04` 第 12 节更新了。还缺：模型备案号没核实、没开内容安全审核、真机没测。密钥是用户在对话里直接发的，已提醒他可以考虑换一个。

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
- 2026-12-08 PowerShell 5.1 里 `命令 | Select-Object -First N` 取够 N 行就会把前面的命令掐掉，跑得久的脚本会被中途结束；要看开头就先存进变量再取。
- 2026-12-08 用户会在我干活时把窗口切到别的目录，之后相对路径就指到别处，文件工具也够不到这个项目（报「路径越界」）。收到切换目录的消息后先 `Get-Location` 确认。用户没切回来又继续派这个项目的活时，我是在当时的绑定目录里写好文件，再用一个只认本项目目录的小脚本同步过来的。
