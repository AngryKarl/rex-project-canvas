# REX Project Canvas

**在 DSH 里和总 Agent 直接聊，回到画布确认每一步。** 把目标拆成任务卡，按需分配资料和工具。条件有变，只复核受影响的结论。

An independent community plugin for DeepSeek Harness (DSH). Chat with your project lead in DSH, turn a goal into connected tasks and see which decisions to revisit when something changes. [English guide](#english-guide)

**公开版 0.14.2**　[下载离线体验页](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.14.2/try.html) · [下载 DSH 插件](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.14.2/rex-project-canvas-0.14.2.tgz) · [校验文件](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.14.2/SHA256SUMS) · [反馈](https://github.com/AngryKarl/rex-project-canvas/issues)

**30 秒演示** · [下载 MP4](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.10.1/rex-project-canvas-30s.mp4) · 1080p 60 fps · 5.3 MB　使用隔离的 DSH 原生界面、虚构项目和模拟回复剪辑。

https://github.com/user-attachments/assets/9d3ed9da-ac45-4f52-9124-f3ba50e96bb4

<details>
<summary>查看项目画布 · Canvas screenshot</summary>

![书店读书会项目的场地、预算、报名风险并行推进，汇合为一份活动方案](docs/lead.png)

</details>

[Download the 30-second demo](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.10.1/rex-project-canvas-30s.mp4). Edited from a sandboxed DSH session with a fictional project and scripted replies.

## 0.14.2 新能力与跨 Agent 交接

0.14.2 面向 **DeepSeek Harness `0.3.0-rc.2` 及 `0.4.x`**（`engines.dsh: ">=0.3.0-rc.2 <0.5.0"`），已在真实 macOS DSH `0.4.0-rc.1` 隔离环境中完成端到端实测：通过 `ctx.tools.setRoot` 彻底隔离 DSH 0.4+ 的 `cua_run_code` 等 Agent 自有工具，对齐工具守卫与冷会话读取契约，并强化画布与 DSH 原生对话之间的双向联动与自由编排能力：

- **画布实时状态联动**：通过 DSH 原生会话状态流（`useSessionStatus`），未确认卡片顶栏实时显示「运行中 / 等待确认 / 新回复 / 异常」徽章，单击卡片后的单按钮浮条同步切换为「查看运行中对话 / 前往对话确认 / 收取新回复」。
- **原生对话 Session 面板一键返回**：在 DSH 原生对话右侧 Session 面板中，REX 关联会话（任务节点、修订、总 Agent、评审、编排）自动展示所属项目、节点角色与验收标准，并提供 **「返回 REX 画布」** 一键直达原项目节点；非 REX 对话自动隐藏、零打扰。
- **弹性 3–12 节点 DAG 与画布直觉**：支持 `+ 节点` 自由增删与断开依赖；已确认卡片在画布上直接展示结论摘要；顶部统一为 `[总 Agent | 协作]` 组合入口；「从对话选取」支持多段全选并自动标记已选段落防重复；导出区分「仅导出交付稿」与完整归档。
- **分级 Agent 能力模式**：卡片默认使用只读纯文本预设（`REX Canvas`），按需可选四则计算器（`REX Canvas Calculator`）或经人工显式授权后使用 DSH 原生工作区 Agent。

确认简报后点底部「3 项可并行」，任选一条分支进入。卡片显示还差哪些输入。**点连线**可以查看交接内容、回到来源或打开接收节点。虚线表示仍在等待，绿色箭头表示输入已就绪，对勾表示接收方上次确认时采用了这版。连线上的版本号标出变化。

例如场地从 30 座改为 18 座，点「场地 → 综合判断」对照两版。若成果包含 DSH 原生对话摘录，点「对话来源」回看那一版的来源。「仅依赖」连线只约束先后顺序，不传正文。并行就绪不会自动发送消息。按 Esc 回到原视图。

单击卡片后，左右键沿连线前后走，上下键切换同层分支。Enter 打开，Esc 返回，Shift 加方向键移动卡片。触控板双指平移，捏合缩放。从节点新建 DSH 草稿后，回到同一项目时可接着处理该节点。回复仍需主动选取。

点连线看一次交接，点顶部 **项目记录** 看整个项目。两处使用同一组版本、引用和项目记录。

| 视图 | 从哪里开始 |
| --- | --- |
| 信息 | 点「摘录资料」，粘贴消息或选择 UTF-8 的 TXT、MD、CSV、TSV 文件，按行预览后存入指定节点的草稿。也可以在节点中直接点「摘录」。 |
| 成果 | 从确认版沿「采用」查看当时的上游，沿「用于」查看下游。历史页只读，点「当前任务」继续工作。确认记录反映画布中的输入，无法证明模型在对话里实际读过什么。 |
| 记忆 | 决定可关联具体依据和接收节点。依据有变时先暂停相关决定，其他约定继续有效。有待复核的记录时会优先打开这一页。 |

点 **带给总 Agent**，预览这条连线或项目里发生的变化。默认只提供节点名称、版本、状态和一个待决问题。可以单独勾选允许传递的已确认成果节选，每项最多取开头 360 个字符。名称和正文都可能复述敏感信息，请先核对。原对话已有草稿时保留原文，可手动复制。接收范围变化时需要新会话，新会话可在同一范围内继续用。填入和复制均不自动发送。离线页仅支持预览和复制。

## 从一句目标开始

试试「为社区播客评估试播可行性，首期仅招募夜班通勤者，渠道不投付费广告，交付试播立项建议。」

1. 点 **新项目** 输入目标，再点 **总 Agent 编排** 查看编排范围。只想在本机试一遍时，选「预览本地拆解」。这条路径使用固定规则，无需模型。
2. 使用 DSH 时，先选工作区，再点「新建 DSH 编排草稿」。检查后亲自发送。回复完成后，回到 **继续编排 → 读取最新方案**。这里只读取编排会话的最新一轮。也可粘贴回复。缺失节点、循环依赖或非原文记忆会被拒绝。
3. 展开节点，调整分工、交付物和验收要求。记忆默认不勾选。确认原文与接收者后点「确认创建」，随后在画布上调整连线。默认向各节点提供简报。创建后可以按节点收窄范围。请勿把保密内容放进共享目标。
4. 确认简报，分别处理就绪的分支。若新简报不再包含已选摘录，总 Agent 会提醒你复核。请从新版简报逐字摘录后保存，或停用旧记忆。即使只改接收者，摘录与依据仍会关联。系统核对连续原文和数字边界，仍需人工检查否定、限定条件和任务设置。
5. 点 **总 Agent** 进入这个项目的 DSH 原生对话。首次按需选择工作区，开场摘要可改可删，发送由你决定。回到画布再点同一按钮，继续原对话。

**待办** 负责查看进度、定位问题和正式评审。点标题旁的复制图标，把最新进度粘贴给总 Agent。摘要只取项目和节点名称、进度与状态，名称也可能包含原目标或资料。画布不会把后续变化自动写进对话，也不会从日常聊天自动修改项目。离线版保留待办和复制功能。

![在标准 DSH 对话中询问总 Agent，读书会这周先做什么](docs/chat.png)

### 给一个节点设置能力

双击「成本」节点，进入 **设置 → Agent 能力**。试着用两段录音各 18 分钟和 12 分钟、每分钟 2.5 元、整单减 5 元的虚构报价做一次复核。

1. 勾选「允许四则计算」和「成本复核」。在任务中写明调用计算器核算总额。四种内置 Skill 可以组合，点开便能看到加入任务的文字。程序不加载个人技能文件。
2. 在「传给 Agent 的资料」里选择要带入的目标、直接上游正文和已分配记录。取消某条输入会一并隐藏以它为依据的记录。依赖仍需确认。任务文字和其他成果可能复述这些信息，请展开「任务预览」核对。
3. 将上限设为 120，必备标题填「核算」，必填词填「元」，禁用词填「保底」。保存后新建 DSH 草稿。核算结果应为 70 元。试着删掉「元」，画布会阻止确认，待办会列出问题。补齐后仍需亲自确认。
4. 每次确认都留存当时的设置和输入版本。更改设置后需要复核相关成果，旧会话可追溯，重新选取回复请新建草稿。总 Agent 能建议修改任务、成果要求或确认标准，工具权限和验收规则由你控制。

标题须独占一行且各出现一次，可用 Markdown 井号标题。字符数按去除首尾空白后的 Unicode 码点计算，包含内部空白。词语按 NFKC 规范化，忽略大小写、空白与格式控制符，按连续子串匹配。自动验收检查形式，数字真实性、逻辑和依据仍由人判断。尤其要查验模型有没有把必填词当作尾注，或直接拼在一起。

### 修订一份成果

1. 在正文旁点 **修订**。失败项已带入，可以补一句意见。预览后点 **在 DSH 修订**，核对工作区，在独立对话里发送。节点原有的对话保持不变。
2. 从画布或待办回到这张卡，点 **查看修订 → 读取修订**。并排看两稿，窄窗上下看。可回对话继续改，也可保留原稿。离线时复制任务并粘贴修订稿。
3. **采用修订** 只替换草稿。在编辑、再次发起修订或确认前可以撤回。**确认这版** 才生成供下游使用的新版本。

资料范围有变化、旧稿来源不明时，默认不附原稿。手动勾选前先查验旧稿。候选只在当前视图暂存。原生对话中出现更新后，请重新读取再比较。

![核对试销成本口径，对照原稿和修订稿后决定是否采用](docs/revision.png)

### DSH 会话权限

编排、总 Agent 对话与评审、默认任务使用 **REX Canvas** 文本预设。授权计算的节点新建对话时使用 **REX Canvas Calculator**，只开放本包的 `rex_calculate`。两种预设都会屏蔽继承的工具。画布在创建时核验预设，无法确认时停止填入草稿。旧会话保留原设置。发送前核对预设和工作区，切换模式后重新检查。普通会话的默认模式保持不变。

升级后请新建会话。算式写在回复里并不能证明模型使用了工具，可在 DSH「轨迹」里核对独立的工具行和参数。若宿主提示需要重启，请先保留工作。

如果更新后无法新建草稿，请在 **插件 → @rex/project-canvas** 核对画布和两个 Agent 预设共三个组件是否都在运行。若预设尚未启用，保存画布后只关闭并重新启用这个插件，再回到 REX Canvas 新建草稿。

## 让总 Agent 评审一次项目

打开顶部的 **待办**。这里会先列出能处理的草稿和变更。点一行直达卡片，点依据提醒进入对应的项目记录。试着把「报名上限 18 人」和「报名上限 12 人」分别记成两条决策，分给同一个节点。总 Agent 会提示核对，取舍由你决定。此规则只比较同一接收节点中同名、同单位的简单数值，排除停用、未分配及依据过期的记录。

1. **预览范围**　展开「项目评审」。默认提供已确认的简报全文（没有确认版时用原始目标）、任务设置、依赖、进度和版本等信息。任务设置可能仍含原目标。只有勾选补充内容，才会附上其他当前已确认成果的前 360 个 UTF-16 代码单元和有效的已分配决策正文。对话记录、项目记忆、草稿及决策理由不会作为独立字段附上。
2. **取得建议**　在 DSH 核对工作区，点「新建 DSH 评审草稿」。由你发送，回答完成后回到待办，点击「读取最新建议」。新建评审会绑定新会话。离线页可直接填写修改建议，或复制预览内容到自己的对话再粘贴回复。
3. **看清影响再确认**　对照修改前后内容、理由和画布上的影响路径。每次只能改一张卡的任务、交付内容或验收要求。点「暂不修改」保留原样。确认后可在画布左上角撤销配置，修改记录保留。涉及的成果需要重新复核，其他分支沿用原版本。

在离线示例完成第一次交付后，进入「手动提议或粘贴回复」，试着粘贴下面的回答。预算、综合判断和活动方案需要重审，场地和报名风险仍可沿用。

```json
{
  "card": "work-2",
  "field": "check",
  "value": "单列固定与浮动费用，核对总额。",
  "reason": "预算需要可追溯的验算。"
}
```

模型可能返回无法解析的内容。请让它只回复一个对象，其中 field 的值为 task、deliverable 或 check。无需修改时可返回 `{"ok":true}`。总 Agent 不会自动执行工具、替你确认成果或重新发送任务。

## 三个动作，留下决策依据

**从对话选取**　回到画布，打开刚才的卡片，点击「从对话选取」。按段落或列表项勾选需要的内容，追加到草稿。检查后再确认。展开「已确认版本 → 对话摘录」能看到当时选取的原文，并打开原会话。重新绑定另一场对话后，旧版本仍指向原会话。原生入口定位到会话，段落编号在画布中显示。

![从 DSH 的两段回答中选取一段，保留手写草稿](docs/excerpts.png)

**记忆与决策**　把项目约束存为「记忆」，把决定和理由存为「决策」。默认只在本项目留存，勾选接收节点后才会写进对应的任务预览。每次修订或停用都保留历史，已确认版本可查看当时收到的记录。

**变更影响**　试着把场地由 18 人改为 12 人。点击「变更影响」沿连线检查直接和间接影响。也能在改动前打开某张卡片，点「预览影响」查看潜在路径。预览不改动版本。

从已确认的场地卡选择「据此决策」，记录报名上限和理由，勾选「综合判断」。这项决定会绑定场地版本。场地一旦更新，画布会暂停使用旧决定。进入「项目记录 → 记忆」对照前后两版，修订或停用记录，再复核下游成果。带来源的记录只能分给来源节点的下游。

![在项目记录中对照场地 v1 和 v2，修订有版本依据的决定](docs/decision.png)

![场地变更后，综合判断和活动方案需要复核](docs/impact.png)

## 试一次临时换场地

下载上面的 **try.html**，用新版桌面 Chrome 或 Edge 打开。页面自带示例，无需安装插件或填写密钥。以下数字均为虚构。

1. 点底部「下一步」，确认书店读书会简报。场地、预算和报名风险三个节点可以分别处理。
2. 打开场地卡，填入「店内可坐 30 人」，确认。为预算和报名风险分别填入「上限 600 元」「预计 26 人」。按下一步完成综合判断和活动方案，导出 Markdown。
3. 把场地改为「店内只剩 18 个座位」。两张下游卡会显示「需复核」，预算和报名风险保留原版。确认新的场地信息后，重新审阅综合判断和活动方案，才能再次导出。
4. 如果预算也取决于场地，把场地卡右侧的连接点拖到预算卡左侧，或在预算卡的「设置」中勾选场地。画布只沿你声明的依赖关系追踪变化。

单击选中，双击打开，点空白处收起。拖动卡片调整布局。左上角可撤销布局和配置修改。每次确认另存版本，展开「已确认版本」可回看当时引用的上游版本。

![新项目按场地、预算、报名风险拆成三条分支](docs/board.png)

## 换个目标

点击「新项目」，试试「比较三家物流商的时效、价格和服务，输出选型建议」或「研究独立开发者的痛点和付费意愿，交付产品立项备忘录」。

![在新项目对话框里输入一条供应商比选目标](docs/goal.png)

本地规则根据中英文目标生成 5–6 张卡片。无法识别的目标会得到一个通用起点。打开「设置」修改任务、成果要求、检查标准和输入。检查标准供人审阅，自动验收项需在 Agent 能力里单独设置。阶段类目标会先分头准备，再在综合节点核对顺序。

## 在 DSH 中使用

**非官方插件，由社区独立开发维护。** 本版适配 DeepSeek Harness **`0.3.0-rc.2` 及 `0.4.x`**（`engines.dsh: ">=0.3.0-rc.2 <0.5.0"`），已在 macOS 隔离的 DSH `0.3.0-rc.2` 与 **`0.4.0-rc.1`** 环境中均完成端到端实测验证。建议先在体验页熟悉流程。

将发布页的两个附件和 SHA256SUMS 下载至同一目录。先核对摘要，再在装有 dsh 命令的终端中执行以下操作。安装命令会修改本机 desktop 配置。

~~~sh
shasum -a 256 -c SHA256SUMS
dsh plugin --profile desktop add "file:$PWD/rex-project-canvas-0.14.2.tgz" --offline --ignore-scripts
~~~

按宿主提示启用更新。在侧栏打开 **REX Canvas**，确认简报，在可开始的卡片中检查「任务预览」和目标工作区。点击「新建 DSH 草稿」，画布会打开一个原生会话，填入任务、交付要求、检查标准以及允许传入的目标、记录和已确认的上游内容。

![隔离的 DSH Desktop Host 中，由场地节点准备的未发送草稿](docs/draft.png)

发送前请核对内容、模型、工作区和工具权限。需要模型时由你在 DSH 内发送。回到画布，点击「从对话选取」或手动粘贴，再确认这版。「上次对话」返回该卡最近一次创建的会话。新建草稿不会替换旧会话中的文字。离线体验页提供「复制任务」，不连接 DSH。

卸载前如需清除画布数据，请逐项使用「更多 → 删除本地项目」。然后执行以下命令。DSH 中的原生会话独立保留。

~~~sh
dsh plugin --profile desktop remove @rex/project-canvas
~~~

## 升级与兼容

0.10.1 沿用同一来源的 0.6 至 0.9 项目。请避免用旧版覆盖含有新版设置的项目。没有新版数据时，会复制可读取的 0.5 项目，保留旧版独立副本。请避免在两个版本或窗口同时编辑。更换设备、页面路径、宿主端口或浏览器可能形成不同的存储区。升级前请另存模板和交付稿。旧会话缺少输入版本时，仍可打开查看，请新建草稿后再使用段落选取。

在待办中点击「读取最新建议」才会检查绑定评审会话的最后一轮。未完成、被中断或格式不符时不回退到旧建议。项目上下文改变后需新建评审。节点在主动点击「从对话选取」时才会读取该绑定会话，列出宿主当前已加载的最近至多 20 条可用完整回答。取消不写入画布。若会话输入已变化，请新建草稿。已摘录的文字会保留原文匹配的来源，改写后无法匹配的段落会失去引用。确认前请自行核对事实，任务输入快照只记录画布准备的内容，无法反映你在 DSH 发送前的编辑。

## 数据边界

- 本地摘录限 1 MiB，CSV 和 TSV 按物理行截取，跨行字段需要自行核对。保存所选原文、来源名、行号和完整输入的 SHA-256 摘要。请另存原件。节点草稿最多 12,000 字符，改写后可能失去原文引用。简报按目标范围共享。其他节点的草稿可在修订时主动带入，交接以确认版为准。
- 画布用当前页面来源的 localStorage 保存目标、配置、布局、草稿、版本、项目记录、摘录、输入版本和来源会话及消息编号。存储为明文，同一来源的代码可能读取。更换来源、移动体验页或清除存储都可能影响可见性。使用一个编辑窗口并及时导出。
- 「导出模板」包含**原始目标、名称、各卡任务、成果要求、确认标准和连线**。修改简报不会清除原始目标。已采纳的新配置会随模板导出。模板不带本地能力设置、工具授权、自动验收项、修改理由、项目记录、成果、会话编号、布局和版本历史。导入会新建项目。分享模板前请逐项检查 JSON。
- Markdown 包含各节点当前已确认的正文，包括对某些节点隐藏的上游原文和你保留的摘录。项目记录与会话编号不单独导出，写进正文的内容会一同交付。两种导出都不能恢复全部历史。删除项目不会删除已下载的文件、旧版存储或 DSH 会话。
- 画布不自动发送消息、执行工具、抓取对话或请求外部模型。进入 DSH 后草稿由宿主管理。请使用可分享的输入，并检查导入的模板及上游内容。详见 [SECURITY.md](SECURITY.md)。

## English guide

**What's new in 0.14.2.** Live-verified on isolated macOS **DeepSeek Harness `0.4.0-rc.1`** and `0.3.0-rc.2` (`engines.dsh: ">=0.3.0-rc.2 <0.5.0"`). Installs a scoped root tool registry via `ctx.tools.setRoot` so DSH 0.4+ agent-scoped tools (such as `cua_run_code`) are completely excluded from `rex-canvas` and `rex-canvas-calc`, alongside preset-switch cleanup, host-independent `rex_calculate`, and cold-session conversation facet retention. Live DSH session status (`running`, `waiting-user`, `unread`, `failed`) appears directly on active canvas cards and adapts the contextual single-action pill. Inside any REX-linked DSH native chat, the Session Panel shows the card's project, role, deliverable and review criteria with a one-click **Return to REX Canvas** button (hidden on non-REX chats). Supports flexible 3–12 card DAGs (`+ Card`, remove card, unlink dependencies), approved-result canvas previews, unified `[Project lead | Tasks]` header controls, multi-paragraph select-all with duplicate guards, deliverable-only Markdown export, and explicit opt-in native workspace Agent mode alongside the default text-only and calculator presets.

**Handoffs.** Choose any ready branch from the bottom bar. Click a card and use left/right to follow its links or up/down to switch branches. Enter opens, Esc returns, and Shift with arrows moves cards. Use two fingers to pan and pinch to zoom. Select a connector to compare versions, view results and check the assigned memories for this handoff. Follow **Chat source** to the exact approval. Dependency-only links carry no text. Escape restores the previous view.

**Records.** Capture selected lines of a pasted message or UTF-8 TXT, MD, CSV or TSV file up to 1 MiB. Review the draft on its destination card. From a read-only result, follow the input and recipient links to their saved versions. Use **Current task** to return to editing. Revise or retire decisions when their evidence changes.

**Brief lead.** Preview one change or the current project changes. Check names and optionally select approved excerpts before preparing a native draft. Existing text is preserved. A change of access boundaries can require a separate conversation. Offline, copy the preview manually.

**Project lead.** In DSH, open **Project lead** for the project's native chat. Pick a workspace when needed. The first draft is an editable progress snapshot. Subsequent visits reopen that chat without changing unsent text. Use the copy icon in **Tasks** to share updated progress manually. Chat and formal review are separate. Offline, use **Tasks** without a host connection.

**Revisions.** Choose **Revise** beside a draft. Review the failed checks and optional feedback, then send the draft in a separate DSH chat. Reopen the card, choose **Review → Read revision**, and compare both texts. **Use revision** replaces only the draft. Undo before editing it, starting another revision or approving it. Approval is a separate action. Older drafts with uncertain scope are excluded unless explicitly selected.

**Planning.** Start a new project, enter a goal and select **Plan with lead**. Preview the rule-based local plan or choose a workspace, prepare a DSH planning draft, send it yourself and return to **Resume plan → Read latest plan**. Edit responsibilities, outputs and checks before creating the canvas. Memories are optional quotes from the shared goal. Assign them explicitly. If a quote disappears from the approved brief, review or retire it before using the affected cards. Planning and lead chats use the text-only REX Canvas preset. After upgrading, confirm all three plugin components are running. If the preset is inactive, save changes and toggle only this plugin off and back on. Start a fresh draft.

Open a card and choose **Settings → Agent capabilities**. Combine up to four built-in prompt methods, narrow the goal, direct inputs and journal scope, and set a length limit, standalone headings, required phrases or excluded phrases. Approval and export require passing the configured checks. People still verify the facts. Enabling arithmetic selects **REX Canvas Calculator** for the next native draft. Existing chats retain their original permissions. Verify tool calls in the native trace. A formula in a response does not establish that the calculator ran. A changed configuration requires rechecking affected versions.

Download [try.html](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.14.2/try.html) and open it locally in a recent desktop Chromium browser. Choose **More → English** if needed. The sample runs offline. The UI language switch keeps your project text intact.

1. Click **New project** and try “Plan a community podcast launch. Compare audiences, costs and distribution. Deliver a launch brief.” Local rules produce a starting graph, with a generic fallback. Edit the tasks, review criteria and dependencies.
2. Approve the brief. In DSH, check the workspace, preview the text and choose **Draft in DSH**. You decide when to send. In the offline demo, use **Copy brief** instead.
3. In DSH, use **Select from chat** to append only chosen paragraphs from a completed answer. You can also paste your findings. Approve each result, review the synthesis and export Markdown. Change one input and see dependent cards request a recheck. Unrelated branches stay approved.
4. For the plugin, use the checksum and installation commands above in the directory containing the release assets. Open **REX Canvas** from the DSH sidebar. Live-verified on isolated macOS DSH `0.4.0-rc.1` and `0.3.0-rc.2`. Model execution and costs depend on your DSH configuration.

Open **Tasks** for prioritized next actions and possible decision conflicts. The local check compares distinct values with matching labels and units assigned to the same card. In DSH, preview the review prompt, choose the workspace, create a new draft and send it yourself. **Read latest suggestion** reads only the last turn of the bound review chat. An incomplete or invalid reply cannot revive an earlier proposal.

A review includes the full approved brief or original goal, card settings, links, progress and versions. Opt in to include short excerpts from current approvals and assigned, current decisions. The offline editor accepts a manual change or one JSON reply like the example above. Compare the proposed change and the highlighted path. Apply one task, deliverable or acceptance criterion at a time. The board keeps previous approvals and records the rationale locally. Recheck affected cards before exporting. Applied settings become part of exported templates.

Use **Records → Memory** to save facts or decisions with a rationale. Pick recipients explicitly. A decision based on an approved card can be shared only downstream. If the source version changes, compare the evidence and revise or retire the decision before approving dependent results. **Preview impact** shows possible paths. **Changes** highlights the live review path.

The native picker reads up to 20 recent completed answers from the currently loaded portion of the bound chat on request. Check the original passage in the approved version and reopen its source chat. The host opens the conversation, while passage numbers remain on the board. The offline page supports manual entry.

Version 0.10 reuses 0.6 through 0.9 storage on the same origin. With no newer data, readable 0.5 boards are copied to a separate key. Avoid simultaneous edits in multiple tabs or versions. Earlier native chats require a new draft for excerpt selection.

The canvas stores plain text locally per origin. A template includes the original goal and configured tasks, even after a brief revision. It excludes tool permissions, methods, input filters, automatic checks, results and chat IDs. Markdown contains approved content. Neither format is a full backup. Review exports before sharing. Removing a board leaves DSH chats in place.

## Build and test

Use Node.js 24.16+ and npm. The browser test needs Chromium. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to an existing executable to skip the browser install.

~~~sh
npm ci --ignore-scripts
npx playwright install chromium
npm run check
~~~

Outputs are in **out/**. Tests exercise the planner, version handoffs, disabled exports, template isolation and the offline UI. Run **npm run smoke -- --screenshots** to regenerate the offline board and goal images. The DSH screenshots come from a disposable Desktop Host profile. A local scripted adapter supplied fictional answers for the chat, excerpt and revision examples. Those automated tests use no paid model.

| File | Responsibility |
| --- | --- |
| [planner.ts](src/planner.ts) | Parse goals and validate imported graphs of 3–12 cards |
| [capabilities.ts](src/capabilities.ts) | Validate node settings, compile methods and test acceptance rules |
| [calculator-preset.ts](src/calculator-preset.ts) | Register the calculator with its own content-addressed guard on host upgrades |
| [calculate.ts](src/calculate.ts) | Evaluate bounded decimal arithmetic with exact fractions |
| [flow.ts](src/flow.ts) | Track versioned approvals, propagate changes, manage 3–12 card DAGs and prepare handoffs |
| [Canvas.tsx](src/Canvas.tsx) and [canvasAction.ts](src/canvasAction.ts) | Render parallel branches, live session badges, contextual single-action pill, interactive edges and viewport |
| [NodePanel.tsx](src/NodePanel.tsx) | Card inspection drawer, scoped input preview, DSH draft creation and version approval |
| [sessionLink.ts](src/sessionLink.ts) | Classify DSH live session states and resolve linked REX cards for the Session Panel |
| [handoffs.ts](src/handoffs.ts) and [HandoffView.tsx](src/HandoffView.tsx) | Compare approved inputs, respect scope and locate original excerpts |
| [Records.tsx](src/Records.tsx) | Assign project memories and review the evidence behind decisions |
| [history.ts](src/history.ts) and [ProjectHistory.tsx](src/ProjectHistory.tsx) | Index source excerpts and link results to immutable input and recipient versions |
| [sourceCapture.ts](src/sourceCapture.ts) and [SourceCapture.tsx](src/SourceCapture.tsx) | Preview and save locally selected lines with a source digest |
| [changeBrief.ts](src/changeBrief.ts) and [ChangeBrief.tsx](src/ChangeBrief.tsx) | Prepare a scoped change preview and check the lead conversation boundary |
| [replies.ts](src/replies.ts) and [Excerpts.tsx](src/Excerpts.tsx) | Filter assistant answers, select passages and reopen the original session |
| [agenda.ts](src/agenda.ts) | Prioritize work, changes and decision conflicts |
| [Lead.tsx](src/Lead.tsx), [lead.ts](src/lead.ts) and [proposal.ts](src/proposal.ts) | Preview the review scope, validate one edit and check the project again before applying it |
| [revision.ts](src/revision.ts) and [Revision.tsx](src/Revision.tsx) | Compare drafts, track sources and undo a revision before approval |
| [impact.ts](src/impact.ts) | Trace changes and preview downstream paths |
| [PlanningView.tsx](src/PlanningView.tsx) and [orchestrate.ts](src/orchestrate.ts) | Edit a proposed plan and select goal excerpts before creating a board |
| [preset.ts](src/preset.ts) and [guard.ts](src/guard.ts) | Check the session preset and restrict tool use within that preset |
| [client.tsx](src/client.tsx) | Register the DSH panel, Session Panel section, live status bridge, draft creation and one-click canvas return |
| [App.tsx](src/App.tsx) | Edit projects, review results and handle local persistence |

For a first contribution, share a short fictional goal, the cards you expected, and the change that should cause a recheck. Please use synthetic data in issues and pull requests.

[MIT](LICENSE) · Third-party notices are included in the plugin archive and offline page. DeepSeek Harness is a separate project. This plugin has no official affiliation or endorsement.
