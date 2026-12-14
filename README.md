# REX Project Canvas

**一次改动，哪些结论要重看？** 在 DeepSeek Harness 里用画布串起多段对话。每张卡都有交付要求，每次确认都留下版本。上游一变，沿线标出需要复核的成果。

An unofficial, community-maintained plugin for DeepSeek Harness (DSH). Turn a goal into an editable canvas, draft separate native chats and see which conclusions need another look when an input changes. [English guide](#english-guide)

[下载离线体验页](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.5.0/try.html) · [下载 DSH 插件](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.5.0/rex-project-canvas-0.5.0.tgz) · [校验文件](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.5.0/SHA256SUMS) · [反馈](https://github.com/AngryKarl/rex-project-canvas/issues)

![书店读书会的项目简报分出场地、预算、报名风险三条支线，再汇入综合判断和活动方案](docs/board.png)

## 试一次临时换场地

下载上面的 **try.html**，用新版桌面 Chrome 或 Edge 打开。页面自带示例，无需安装插件或填写密钥。以下数字均为虚构。

1. 点底部「下一步」，确认书店读书会简报。场地、预算和报名风险三个节点可以分别处理。
2. 打开场地卡，填入「店内可坐 30 人」，确认。为预算和报名风险分别填入「上限 600 元」「预计 26 人」。按下一步完成综合判断和活动方案，导出 Markdown。
3. 把场地改为「店内只剩 18 个座位」。两张下游卡会显示「需复核」，预算和报名风险保留原版。确认新的场地信息后，重新审阅综合判断和活动方案，才能再次导出。
4. 如果预算也取决于场地，把场地卡右侧的连接点拖到预算卡左侧，或在预算卡的「设置」中勾选场地。画布只沿你声明的依赖关系追踪变化。

单击选中，双击打开，点空白处收起。拖动卡片调整布局。左上角可撤销布局和配置修改。每次确认另存版本，展开「已确认版本」可回看当时引用的上游版本。

## 换个目标

点击「新项目」，试试「比较三家物流商的时效、价格和服务，输出选型建议」或「研究独立开发者的痛点和付费意愿，交付产品立项备忘录」。

![在新项目对话框里输入一条供应商比选目标](docs/goal.png)

本地规则根据中英文目标生成 5–6 张卡片。无法识别的目标会得到一个通用起点。打开「设置」修改任务、成果要求、检查标准和输入。检查标准供人审阅，软件只检查依赖与版本状态。阶段类目标会先分头准备，再在综合节点核对顺序。

## 在 DSH 中使用

**非官方插件，由社区独立开发维护。** 首发包以 macOS 上的 DeepSeek Harness Desktop Host **0.2.2-rc.2** 为验证基线。其他版本暂未验证。建议先在体验页熟悉流程。

将发布页的两个附件和 SHA256SUMS 下载至同一目录。先核对摘要，再在装有 dsh 命令的终端中执行以下操作。安装命令会修改本机 desktop 配置。

~~~sh
shasum -a 256 -c SHA256SUMS
dsh plugin --profile desktop add "file:$PWD/rex-project-canvas-0.5.0.tgz" --offline --ignore-scripts
~~~

按宿主提示启用更新。在侧栏打开 **REX Canvas**，确认简报，在可开始的卡片中检查「任务预览」和目标工作区。点击「新建 DSH 草稿」，画布会打开一个原生会话，填入当前简报、任务、交付要求、检查标准和已确认的直接上游内容。

![隔离的 DSH Desktop Host 中，由场地节点准备的未发送草稿](docs/draft.png)

发送前请核对内容、模型、工作区和工具权限。需要模型时由你在 DSH 内发送。回到画布，将选定的结果粘贴进卡片并确认。「上次对话」返回该卡最近一次创建的会话。新建草稿不会替换旧会话中的文字。离线体验页提供「复制任务」，不连接 DSH。

卸载前如需清除画布数据，请逐项使用「更多 → 删除本地项目」。然后执行以下命令。DSH 中的原生会话独立保留。

~~~sh
dsh plugin --profile desktop remove @rex/project-canvas
~~~

## 数据边界

- 画布用当前页面来源的 localStorage 保存目标、配置、布局、草稿、版本和最近会话编号。存储为明文，同一来源的代码可能读取。更换来源、移动体验页或清除存储都可能影响可见性。使用一个编辑窗口并及时导出。
- 「导出模板」包含**原始目标、名称、所有卡片配置和连线**。修改简报不会清除原始目标。模板不带成果、会话编号、布局和版本历史。导入会新建项目。分享模板前请逐项检查 JSON。
- Markdown 包含各节点当前已确认的正文，适合交付。两种导出都不能恢复全部历史。删除项目不会删除已下载的文件或 DSH 会话。
- 画布不自动发送消息、执行工具、抓取对话或请求外部模型。进入 DSH 后草稿由宿主管理。请使用可分享的输入，并检查导入的模板及上游内容。详见 [SECURITY.md](SECURITY.md)。

## English guide

Download [try.html](https://github.com/AngryKarl/rex-project-canvas/releases/download/v0.5.0/try.html) and open it locally in a recent desktop Chromium browser. Choose **More → English** if needed. The sample runs offline. The UI language switch keeps your project text intact.

1. Click **New project** and try “Plan a community podcast launch. Compare audiences, costs and distribution. Deliver a launch brief.” Local rules produce a starting graph, with a generic fallback. Edit the tasks, review criteria and dependencies.
2. Approve the brief. In DSH, check the workspace, preview the text and choose **Draft in DSH**. You decide when to send. In the offline demo, use **Copy brief** instead.
3. Paste back your findings. Approve each result, review the synthesis and export Markdown. Change one input and see dependent cards request a recheck. Unrelated branches stay approved.
4. For the plugin, use the checksum and installation commands above in the directory containing the release assets. Open **REX Canvas** from the DSH sidebar. The tested host is macOS Desktop Host 0.2.2-rc.2. Model execution and costs depend on your DSH configuration.

The canvas stores plain text locally per origin. A template includes the original goal and configured tasks, even after a brief revision. It excludes results and chat IDs. Markdown contains approved content. Neither format is a full backup. Review exports before sharing. Removing a board leaves DSH chats in place.

## Build and test

Use Node.js 24.16+ and npm. The browser test needs Chromium. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to an existing executable to skip the browser install.

~~~sh
npm ci --ignore-scripts
npx playwright install chromium
npm run check
~~~

Outputs are in **out/**. Tests exercise the planner, version handoffs, disabled exports, template isolation and the offline UI. Run **npm run smoke -- --screenshots** to regenerate the first two images. The DSH screenshot comes from a separate disposable Desktop Host profile with synthetic input and no model call.

| File | Responsibility |
| --- | --- |
| [planner.ts](src/planner.ts) | Parse goals and validate imported graphs of 3–6 cards |
| [flow.ts](src/flow.ts) | Track versioned approvals, propagate changes and prepare handoffs |
| [Canvas.tsx](src/Canvas.tsx) | Render, navigate, connect and move cards |
| [client.tsx](src/client.tsx) | Register the DSH panel, create drafts and reopen sessions |
| [App.tsx](src/App.tsx) | Edit projects, review results and handle local persistence |

For a first contribution, share a short fictional goal, the cards you expected, and the change that should cause a recheck. Please use synthetic data in issues and pull requests.

[MIT](LICENSE) · Third-party notices are included in the plugin archive and offline page. DeepSeek Harness is a separate project. This plugin has no official affiliation or endorsement.
