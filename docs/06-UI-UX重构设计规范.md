# 06 · UI / UX 重构设计规范（0.4「朱砂 · 墨」）

> 2026-12-08。这份文档是 0.4 版界面的唯一设计依据，也是多人（多 agent）分工改页面时共用的合同。
> 引擎（`packages/core`）、内容格式（`packages/content`）、`apps/web/lib/*` 的计算与存储 **一律不动**；只重做 `apps/web/components/*`、`app/globals.css`，以及少量路由 / 外壳逻辑。

---

## 1. 为什么重做（诊断）

| 问题 | 现状（0.3） | 后果 |
|---|---|---|
| 气质错位 | 多邻国式的厚阴影 3D 按钮、饱和渐变横幅、彩色站牌 | 目标用户是 22–35 岁、压力很大的成年考生，界面像儿童游戏，不「专业」，也不「可信」——而法律内容恰恰最需要可信 |
| 信息密度低 | 蜿蜒的闯关路径，74 个考点要滚好几屏 | 考生没法一眼看到「还剩多少、哪里弱」；地图成了装饰 |
| 首页没有重点 | 一张渐变大卡 + 提醒 + 地图，主任务不突出 | 打开 App 3 秒内说不清「我现在该做什么」 |
| 答错后太长 | 题 → 解析 → 考点卡 → AI 追问，全部纵向堆叠 | 手机上要滚 3 屏才到「继续」，「错了当场看懂」的核心价值被稀释 |
| 视觉一致性差 | 靛蓝、紫、琥珀、橙、粉、青混用，每个页面各用各的 | 品牌无记忆点 |
| 无暗色 | 只有亮色 | 夜里刷题（最主要的使用时段）刺眼 |

## 2. 设计主张

1. **专业、克制、可信**：像一本装帧精良的律考教材 + 一个好用的效率工具，而不是游戏。
2. **一眼看到「还剩多少」**：全产品的主角是「剩余考点数」这一个数字，所有页面围绕它。
3. **错了当场看懂**：答错后的屏幕只留三件事——你错在哪、这个考点是什么、继续。
4. **激励要体面**：奖励用「印章」「金色」「细腻动效」，不用卡通彩虹。答错不惩罚、不喧闹。
5. **同一套语言，亮 / 暗两套皮**：所有颜色走语义 token，页面代码里不写具体色值。

品牌隐喻：**朱砂印章**。「消灭考点」= 盖章。品牌标识是一枚圆角方章「消」；掌握一个考点时盖下一个朱红「消灭」章；清零时盖「清零」大章。

## 3. 设计 Token（`app/globals.css` 里定义，Tailwind 直接用）

### 3.1 颜色（语义 token → Tailwind 工具类）

| Token | 亮色 | 暗色 | 用途 |
|---|---|---|---|
| `paper` | `#F6F4EF` | `#0E1015` | 页面底色（微暖的纸色） |
| `surface` | `#FFFFFF` | `#171A22` | 卡片、弹层、输入框 |
| `sunken` | `#EEEBE4` | `#0B0D11` | 下沉区：进度条轨道、代码块、禁用 |
| `line` / `line-strong` | `#E5E1D7` / `#D2CDBF` | `#272C39` / `#363D4F` | 分割线、描边 |
| `ink` / `ink-2` / `ink-3` | `#1A1D26` / `#4B5162` / `#868C9C` | `#ECEEF4` / `#B0B6C6` / `#7D8498` | 主文字 / 次文字 / 弱文字 |
| `brand` / `brand-soft` / `brand-ink` / `brand-fg` | `#2B3F8C` / `#E9EDFA` / `#25367A` / `#FFFFFF` | `#8FA3FF` / `#1D2442` / `#B8C4FF` / `#0E1015` | 主按钮、选中态、链接；soft = 浅底；ink = 浅底上的字；fg = 实心 brand 上的字 |
| `ok` / `ok-soft` / `ok-ink` | `#13805D` / `#E3F3EC` / `#0E6648` | `#3DD6A0` / `#12302A` / `#7BE8C1` | 答对、已消灭 |
| `bad` / `bad-soft` / `bad-ink` | `#CF3B3B` / `#FBE9E8` / `#A52B2B` | `#FF7A7A` / `#37191B` / `#FFA8A8` | 答错、报错、危险操作；**朱砂印章也用它** |
| `warn` / `warn-soft` / `warn-ink` | `#B7791F` / `#FBF1DC` / `#8A5A12` | `#F0B54A` / `#33290F` / `#F6CF86` | 蒙对、提醒、抽查、待审标记 |
| `gold` / `gold-soft` / `gold-ink` | `#C99A2E` / `#FAF0D6` / `#8A6410` | `#F2C14E` / `#352B10` / `#F6D98B` | 星星、成就、连续天数、等级 |

规则：

- **语义不混用**：绿 = 对 / 已消灭；红 = 错 / 危险；黄褐 = 蒙 / 提醒 / 待审；金 = 奖励；靛蓝 = 主操作与「进行中」。
- 页面里 **不写** `bg-indigo-600`、`text-slate-500`、`#xxxxxx` 这类具体色。只用上表 token：`bg-surface text-ink border-line bg-brand text-brand-fg bg-ok-soft text-ok-ink …`。
- 带透明度的写法照常可用：`bg-brand/10`、`ring-bad/30`。

### 3.2 字体与字号

只用系统字体（国内打开不卡）。

| 角色 | 类 | 说明 |
|---|---|---|
| 大数字（还剩 N） | `text-6xl font-semibold tabular-nums tracking-tight` | 全产品最大的字，每屏最多一处 |
| 页面标题 | `text-2xl font-semibold tracking-tight` | `PageTitle` |
| 卡片标题 | `text-base font-semibold` | |
| 正文 | `text-[15px] leading-7` | 题干用 `text-[17px] leading-8 font-medium` |
| 辅助 | `text-[13px] leading-5 text-ink-2` | |
| 微标 | `text-xs text-ink-3` | |

数字一律 `tabular-nums`。字重只用 400 / 500 / 600，**不用 800/900**（印章字除外，印章用衬线 `.seal-glyph`）。

### 3.3 形状、间距、阴影、动效

- 圆角：控件 `rounded-xl`(12) · 卡片 `rounded-2xl`(16) · 弹层 `rounded-3xl`(24)。
- 间距走 4 的倍数；卡片内边距 `p-5`（桌面 `sm:p-6`）；卡片之间 `gap-4`。
- 阴影只有一种：`shadow-card`（极淡）；**不要**「下沉 3px 的实色边」。卡片靠 `border border-line` + 轻阴影区分层级。
- 点击反馈：`active:scale-[0.98]`，120 ms。
- 动效曲线：`cubic-bezier(.2,.8,.2,1)`；时长 160–320 ms；只在「有事发生」时出现（答对 / 消灭 / 升级 / 弹层）。`prefers-reduced-motion` 下全部静止。
- 焦点环：`focus-visible:outline-2 outline-offset-2 outline-brand`（`ui.tsx` 里的组件已内置）。
- 暗色：跟随系统（`prefers-color-scheme`），不提供手动开关。

## 4. 信息架构（IA）

底部 / 侧栏 **5 个入口**（原来 4 个）：

| 入口 | 路由 | 职责 |
|---|---|---|
| 今天 | `#/` | 指挥台：还剩多少 · 现在该做什么（一个主按钮）· 各科战况 · 今日目标 |
| 考点 | `#/kps`、`#/kps/<分组>`、`#/kp/<id>` | 「考点方阵」：全部考点一屏可见，按科目 / 档位分组，可搜索、可筛选，点开看考点卡 |
| 复习 | `#/review` | 到期抽查 · 最该补的考点 · 错题本 |
| 资料 | `#/library`、`#/import`、`#/law` | 题库切换 · 导入我的资料 · 法条库 · 考试信息 |
| 我的 | `#/me` | 等级、成就、统计、设置、备份 |

- 取消「蜿蜒闯关地图」，由「考点方阵」取代：同样的「一关一个考点」，但密度高 5 倍，且可搜索、可筛选。
- 刷题 / 抽查 / 结算 / 清零 **整屏沉浸**，不显示导航。
- `Route` 的 `kps` 增加可选的 `group`（分组名）：`#/kps/刑法`。

## 5. 关键界面的交互设计

### 5.1 今天
```
┌ 问候 · 距考试 N 天                      [题库 ▾] ┐
├ 今日任务（深色 Hero 卡）──────────────────────────┤
│ 第 2 轮 · 已消灭 18/74                              │
│ 还剩 56 个考点        ← 全页最大数字                │
│ ▓▓▓▓▓░░░░ 已消灭 / 进行中 / 待回马枪 / 未开始      │
│ [ ▶ 继续闯关 ]  这一局 8 题 · 约 5 分钟   ◔ 今日 40/60 │
├ 接下来 ───────────────────────────────────────────┤
│ ⏰ 3 个考点该抽查了            [开始抽查]            │
│ 最该补：表见代理（错 3 次） [练这一关] ×3            │
├ 各科战况 ──────────────────────────────────────────┤
│ 刑法 ▓▓▓▓░░ 12/23  >                                │
└────────────────────────────────────────────────────┘
```
桌面 ≥ lg：左 7 栏（Hero + 接下来）、右 5 栏（各科战况 + 连续 / 等级 / 星星）。

### 5.2 考点（方阵）
- 顶部：标题 + 视图切换 `方阵 | 列表` + 搜索框；下一行：状态筛选 chips（全部 / 没消灭 / 已消灭 / 错过的）。
- 分组（科目；没有科目就按档位）折叠面板，面板头：名称 + 分段进度条 + `已消灭/总数`；默认展开「还有没消灭考点」的第一组。
- **方阵视图**：每个考点是一张小卡（标题两行 + 左侧状态色条 + 右下星星），`grid-cols-2 md:grid-cols-3 xl:grid-cols-4`。状态色：未开始=描边灰、进行中=brand、答错=bad、已消灭=ok、不练=虚线灰。
- **列表视图**：同一数据的紧凑行。
- 点一个考点：桌面右侧常驻详情面板；手机进入 `#/kp/<id>` 全页（带返回）。

### 5.3 答题（占满整屏）
- 顶栏：`✕` · 一局进度分段条（细、圆角；对 ok / 蒙 warn / 错 bad / 当前 brand）· `⚑ 报错`。
- 次行：左「还剩 N 个考点」，右 连对 chip + 本局经验 chip（弱化、不抢眼）。
- 题卡：题型徽标 + 出处徽标；题干 `17px/32px`；选项为整行卡片，左侧字母章，选中 = brand 描边 + brand-soft 底。
- 底栏（固定）：`没把握` 次按钮 + `有把握，提交` 主按钮（宽）。提示一行小字。桌面：数字键选，回车提交。
- **交卷后**（同一屏就地变化，不跳页）：
  - 选项锁定并逐项给「为什么」；
  - 答错：题卡轻抖 + 红色描边；下方出现 **考点卡**（Tabs：`结论 · 导图 · 原文`），导图里错的那一支标红；
  - 手机：「问 AI」是底栏左侧的图标按钮，点开底部抽屉；桌面：AI 面板在右栏考点卡下方常驻；
  - 底部结果条（取代原来的大块彩色条）：左图标 + 一行标题 + 一行说明；右 `继续` 主按钮；经验值 chip 弹出。
  - 消灭考点：全屏盖「消灭」朱砂章（1.2 s）+ 克制的金 / 绿彩纸。

### 5.4 结算 / 清零
- 结算：奖章（圆）+ 标题 + 一句话；3 个数字 tile；经验条（数字滚动 + 升级标记）；连续天数周历；新成就；两个按钮。
- 清零：整屏庆祝，盖「清零」大章 + 彩纸；错过的考点清单；「再来一轮」选项（范围 + 跳过档位）。

### 5.5 欢迎页
- 品牌章 + 一句话价值主张；三条「怎么玩」；每日目标三选一；**考试日期（可选）**；主按钮「开始」。

## 6. 组件合同（`components/ui.tsx`）

所有页面只通过这些组件和 token 搭建，**不要再造 Button / Card / Badge**。

```ts
cx(...parts)                         // 拼 class
<Button variant size …/>             // primary | secondary | ghost | danger | success | warning ； sm | md | lg
buttonClass(variant, size, extra)    // 链接要做成按钮时用
<IconButton label icon …/>           // 圆形图标按钮（必须传 label，给读屏用）
<Badge tone>                         // tone: neutral | brand | ok | bad | warn | gold   （旧名 slate/indigo/emerald/rose/amber/violet 仍可用，会映射）
<Card accent? pad? className?>       // accent: none | brand | warn | ok | bad ； pad=false 去掉内边距
<Page wide? withBar? width?>         // 页面容器；width: 'narrow'(672) | 'normal'(896) | 'wide'(1152)
<PageTitle title sub action />
<SectionTitle title action />        // 区块小标题
<ActionBar wide? tone?>              // 贴底操作条；tone: plain | right | wrong | guess
<ProgressBar done total tone thick/>
<SegBar parts={[{value, tone}]} height? /> // 分段进度条，tone: ok | brand | bad | warn | gold | muted
<Ring done total tone size stroke>{children}</Ring>
<Dialog title onClose wide?>         // 手机底部抽屉 / 桌面居中弹窗
<Empty title action>{说明}</Empty>
<Chip active onClick>                // 筛选胶囊
<Segmented label value options onChange/>  // 几选一
<Tabs label value tabs onChange/>    // 页内标签（带 aria）；tabs: {id, label, badge?}[]
<Toggle label hint checked onChange/>
<Notice tone title?>{内容}</Notice>  // tone: info | warn | bad | ok ；行内提示条
<Seal size? />                       // 品牌章「消」
<Skeleton className />               // 骨架屏
<Stat label value hint? tone? />     // 统计小块
inputClass                           // 输入框 / 文本域的统一 class 串
<Icon name className />              // 24 格线条图标；solid 的是实心
```

`fx.tsx`：`Confetti`、`CountUp`、`Stars`、`GainChips`、`Combo`、`BadgeMedal`、`SealStamp`（全屏盖章）。

## 7. 分工与边界（给多 agent 用）

| 谁 | 文件 |
|---|---|
| 外壳 / 设计系统 / 首页 / 答题 / 路由胶水 | `app/globals.css`、`components/{ui,fx,mindmap,question,shell,home,play,app}.tsx`、`lib/route.ts`、`test/{app,law}.test.ts` 里和 `tabOf` 相关的断言 |
| 考点页 | `components/kps.tsx` |
| 复习 / 我的 / AI 追问 | `components/{review,me,tutor}.tsx` |
| 资料 / 法条 / 导入 | `components/{library,law,import-wizard,tier-skip}.tsx` |

**硬规矩**（沿用 `.mygw/MEMORY.md`）：

1. 带 `'use client'` 的组件只能 `import type` 引入 `lib/decks.ts`、`lib/library.ts`、`lib/tutor.ts`，不能引入它们的代码，也不能直接引入题库 JSON。
2. 组件的 **props 签名不要改**（`app.tsx` 按旧签名传参），除非本规范明确写了。要加 prop 必须是可选的。
3. 保留已有的 `data-*` 属性（`data-cta`、`data-option`、`data-continue`、`data-kp-row`、`data-practice` …），端到端脚本靠它们找元素。
4. 文案保持原有语义；不要写「保证」「一定」这类承诺。AI 生成内容必须带「AI 生成」标识。
5. 只用 token 颜色；亮 / 暗两套都要看得过去。
6. 做完跑 `npm.cmd run typecheck`，必须零错误。
