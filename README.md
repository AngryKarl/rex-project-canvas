# REX Project Canvas

**总 Agent 建议修改预算，哪些结论要重看？** 在 DeepSeek Harness 里，把目标拆成几张相连的任务卡。确认修改前，画布会先标出受影响的路径。

An unofficial, community-maintained plugin for DeepSeek Harness (DSH). Turn a goal into an editable canvas, draft separate native chats and see which conclusions need another look when an input changes. [English guide](#english-guide)

[下载离线体验页](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.7.0/try.html) · [下载 DSH 插件](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.7.0/rex-project-canvas-0.7.0.tgz) · [校验文件](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.7.0/SHA256SUMS) · [反馈](https://github.com/AngryKarl/rex-project-canvas/issues)

![总 Agent 预览预算验收要求的修改，画布指向综合判断和活动方案](docs/lead.png)

## 让总 Agent 评审一次项目

打开顶部的 **总 Agent**。本地待办会先列出能处理的草稿和变更。点一行直达卡片，点依据提醒进入对应的项目记录。试着把「报名上限 18 人」和「报名上限 12 人」分别记成两条决策，分给同一个节点。总 Agent 会提示核对，取舍由你决定。此规则只比较同一接收节点中同名、同单位的简单数值，排除停用、未分配及依据过期的记录。

1. **预览范围**　默认提供已确认的简报全文（没有确认版时用原始目标）、任务设置、依赖、进度和版本等信息。任务设置可能仍含原目标。只有勾选补充内容，才会附上其他当前已确认成果的前 360 个 UTF-16 代码单元和有效的已分配决策正文。对话记录、项目记忆、草稿及决策理由不会作为独立字段附上。
2. **取得建议**　在 DSH 核对工作区，点「新建 DSH 评审草稿」。由你发送，回答完成后回到总 Agent，点击「读取最新建议」。新建评审会绑定新会话。离线页可直接填写修改建议，或复制预览内容到自己的对话再粘贴回复。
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

从已确认的场地卡选择「据此决策」，记录报名上限和理由，勾选「综合判断」。这项决定会绑定场地版本。场地一旦更新，画布会暂停使用旧决定。进入「记忆与决策」对照前后两版，修订或停用记录，再复核下游成果。带来源的记录只能分给来源节点的下游。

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

本地规则根据中英文目标生成 5–6 张卡片。无法识别的目标会得到一个通用起点。打开「设置」修改任务、成果要求、检查标准和输入。检查标准供人审阅，软件只检查依赖与版本状态。阶段类目标会先分头准备，再在综合节点核对顺序。

## 在 DSH 中使用

**非官方插件，由社区独立开发维护。** 本版以 macOS 上的 DeepSeek Harness Desktop Host **0.2.2-rc.2** 为验证基线。其他版本暂未验证。建议先在体验页熟悉流程。

将发布页的两个附件和 SHA256SUMS 下载至同一目录。先核对摘要，再在装有 dsh 命令的终端中执行以下操作。安装命令会修改本机 desktop 配置。

~~~sh
shasum -a 256 -c SHA256SUMS
dsh plugin --profile desktop add "file:$PWD/rex-project-canvas-0.7.0.tgz" --offline --ignore-scripts
~~~

按宿主提示启用更新。在侧栏打开 **REX Canvas**，确认简报，在可开始的卡片中检查「任务预览」和目标工作区。点击「新建 DSH 草稿」，画布会打开一个原生会话，填入当前简报、任务、交付要求、检查标准和已确认的直接上游内容。

![隔离的 DSH Desktop Host 中，由场地节点准备的未发送草稿](docs/draft.png)

发送前请核对内容、模型、工作区和工具权限。需要模型时由你在 DSH 内发送。回到画布，点击「从对话选取」或手动粘贴，再确认这版。「上次对话」返回该卡最近一次创建的会话。新建草稿不会替换旧会话中的文字。离线体验页提供「复制任务」，不连接 DSH。

卸载前如需清除画布数据，请逐项使用「更多 → 删除本地项目」。然后执行以下命令。DSH 中的原生会话独立保留。

~~~sh
dsh plugin --profile desktop remove @rex/project-canvas
~~~

## 升级与兼容

0.7.0 会沿用同一来源的 0.6 项目。没有新版数据时，会复制可读取的 0.5 项目，保留旧版独立副本。请避免在两个版本或窗口同时编辑。更换设备、页面路径、宿主端口或浏览器可能形成不同的存储区。升级前请另存模板和交付稿。旧会话缺少输入版本时，仍可打开查看，请新建草稿后再使用段落选取。

总 Agent 只在点击「读取最新建议」后检查绑定评审会话的最后一轮。未完成、被中断或格式不符时不回退到旧建议。项目上下文改变后需新建评审。节点在主动点击「从对话选取」时才会读取该绑定会话，列出宿主当前已加载的最近至多 20 条可用完整回答。取消不写入画布。若会话输入已变化，请新建草稿。已摘录的文字会保留原文匹配的来源，改写后无法匹配的段落会失去引用。确认前请自行核对事实，任务输入快照只记录画布准备的内容，无法反映你在 DSH 发送前的编辑。

## 数据边界

- 画布用当前页面来源的 localStorage 保存目标、配置、布局、草稿、版本、项目记录、摘录、输入版本和来源会话及消息编号。存储为明文，同一来源的代码可能读取。更换来源、移动体验页或清除存储都可能影响可见性。使用一个编辑窗口并及时导出。
- 「导出模板」包含**原始目标、名称、所有卡片配置和连线**。修改简报不会清除原始目标。已采纳的新配置会随模板导出。模板不带修改理由、项目记录、成果、会话编号、布局和版本历史。导入会新建项目。分享模板前请逐项检查 JSON。
- Markdown 包含各节点当前已确认的正文，包括你保留的摘录。项目记录与会话编号不单独导出，写进正文的内容会一同交付。两种导出都不能恢复全部历史。删除项目不会删除已下载的文件、旧版存储或 DSH 会话。
- 画布不自动发送消息、执行工具、抓取对话或请求外部模型。进入 DSH 后草稿由宿主管理。请使用可分享的输入，并检查导入的模板及上游内容。详见 [SECURITY.md](SECURITY.md)。

## English guide

Download [try.html](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.7.0/try.html) and open it locally in a recent desktop Chromium browser. Choose **More → English** if needed. The sample runs offline. The UI language switch keeps your project text intact.

1. Click **New project** and try “Plan a community podcast launch. Compare audiences, costs and distribution. Deliver a launch brief.” Local rules produce a starting graph, with a generic fallback. Edit the tasks, review criteria and dependencies.
2. Approve the brief. In DSH, check the workspace, preview the text and choose **Draft in DSH**. You decide when to send. In the offline demo, use **Copy brief** instead.
3. In DSH, use **Select from chat** to append only chosen paragraphs from a completed answer. You can also paste your findings. Approve each result, review the synthesis and export Markdown. Change one input and see dependent cards request a recheck. Unrelated branches stay approved.
4. For the plugin, use the checksum and installation commands above in the directory containing the release assets. Open **REX Canvas** from the DSH sidebar. The tested host is macOS Desktop Host 0.2.2-rc.2. Model execution and costs depend on your DSH configuration.

Open **Project lead** for prioritized next actions and possible decision conflicts. The local check compares distinct values with matching labels and units assigned to the same card. In DSH, preview the review prompt, choose the workspace, create a new draft and send it yourself. **Read latest suggestion** reads only the last turn of the bound review chat. An incomplete or invalid reply cannot revive an earlier proposal.

A review includes the full approved brief or original goal, card settings, links, progress and versions. Opt in to include short excerpts from current approvals and assigned, current decisions. The offline editor accepts a manual change or one JSON reply like the example above. Compare the proposed change and the highlighted path. Apply one task, deliverable or acceptance criterion at a time. The board keeps previous approvals and records the rationale locally. Recheck affected cards before exporting. Applied settings become part of exported templates.

Use **Journal** to save facts or decisions with a rationale. Pick recipients explicitly. A decision based on an approved card can be shared only downstream. If the source version changes, compare the evidence and revise or retire the decision before approving dependent results. **Preview impact** shows possible paths. **Changes** highlights the live review path.

The native picker reads up to 20 recent completed answers from the currently loaded portion of the bound chat on request. Check the original passage in the approved version and reopen its source chat. The host opens the conversation, while passage numbers remain on the board. The offline page supports manual entry.

Version 0.7 reuses 0.6 storage on the same origin. With no newer data, readable 0.5 boards are copied to a separate key. Avoid simultaneous edits in multiple tabs or versions. Earlier native chats require a new draft for excerpt selection.

The canvas stores plain text locally per origin. A template includes the original goal and configured tasks, even after a brief revision. It excludes results and chat IDs. Markdown contains approved content. Neither format is a full backup. Review exports before sharing. Removing a board leaves DSH chats in place.

## Build and test

Use Node.js 24.16+ and npm. The browser test needs Chromium. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to an existing executable to skip the browser install.

~~~sh
npm ci --ignore-scripts
npx playwright install chromium
npm run check
~~~

Outputs are in **out/**. Tests exercise the planner, version handoffs, disabled exports, template isolation and the offline UI. Run **npm run smoke -- --screenshots** to regenerate the offline board and goal images. The DSH screenshots come from a disposable Desktop Host profile. A local scripted adapter supplied fictional answers for the excerpt and revision tests. No paid model was used.

| File | Responsibility |
| --- | --- |
| [planner.ts](src/planner.ts) | Parse goals and validate imported graphs of 3–6 cards |
| [flow.ts](src/flow.ts) | Track versioned approvals, propagate changes and prepare handoffs |
| [Canvas.tsx](src/Canvas.tsx) | Render, navigate, connect and move cards |
| [Records.tsx](src/Records.tsx) | Assign project memories and review the evidence behind decisions |
| [replies.ts](src/replies.ts) and [Excerpts.tsx](src/Excerpts.tsx) | Filter assistant answers, select passages and reopen the original session |
| [agenda.ts](src/agenda.ts) | Prioritize work, changes and decision conflicts |
| [Lead.tsx](src/Lead.tsx), [lead.ts](src/lead.ts) and [proposal.ts](src/proposal.ts) | Preview the review scope, validate one edit and check the project again before applying it |
| [impact.ts](src/impact.ts) | Trace changes and preview downstream paths |
| [client.tsx](src/client.tsx) | Register the DSH panel, create drafts and reopen sessions |
| [App.tsx](src/App.tsx) | Edit projects, review results and handle local persistence |

For a first contribution, share a short fictional goal, the cards you expected, and the change that should cause a recheck. Please use synthetic data in issues and pull requests.

[MIT](LICENSE) · Third-party notices are included in the plugin archive and offline page. DeepSeek Harness is a separate project. This plugin has no official affiliation or endorsement.
