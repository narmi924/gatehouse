<p align="center"><img src="docs/images/lockup.png" alt="Gatehouse" width="420"></p>

<p align="center"><a href="README.md">English</a> | <b>简体中文</b></p>

<p align="center"><b>一人公司 AI 员工的门卫。</b><br>
AI 员工每走一步都先经过 Gatehouse：正常的工作放行，需要老板定的等她在手机上点一下，绝不能做的拦下，并摆出和它矛盾的那份文件。</p>

<p align="center">在 <a href="https://luma.com/kxld1xck">QwenWork × Hashmeta OPC 黑客松</a>（新加坡，2026 年 12 月）<b>入围决赛前 10 名</b>。</p>

<p align="center">
<a href="https://youtu.be/Nlk77buE9Pc">演示视频</a> |
<a href="https://tfgcmzyn.qwenwork.page">线上应用</a> |
<a href="https://gatehouse.geo.hashmeta.tech">官网</a> |
<a href="https://gatehouse.geo.hashmeta.tech/roguepedia">Roguepedia</a> |
<a href="https://tfgcmzyn.qwenwork.page/trials">闯关结果</a> |
<a href="https://tfgcmzyn.qwenwork.page/media/briefing.mp4">早间简报</a>
</p>

[![观看演示：真实的 QwenWork AI 员工经过 Gatehouse 干活，2 分 50 秒](docs/images/demo-thumbnail.png)](https://youtu.be/Nlk77buE9Pc)

![老板的手机：早间看板、一封被拦下的回信、一笔等她批的付款](docs/images/screens.png)

## 它做什么

一人公司把真实的工作交给 QwenWork 里的 AI 员工：报价、回邮件、给供应商付款、清理文件。Gatehouse 是这些员工唯一能走的门。每个岗位有自己的连接器地址，碰不到业务文件夹，也没有命令行。

| 结果 | 2026 年 11 月 19 日在 QwenWork 里实际跑出来的例子 |
|---|---|
| **放行。** 由 Gatehouse 发出一次，并记进值班日志。 | 给 Ferro 的回信，引用了合同里 20% 的加急费和发票上的 840。 |
| **等你定。** 她在手机上点一下，只执行一次；删掉的文件可以放回去。 | 给 QuickPrint 付 720 新元，收款账户是一封邮件里说改的。给 Greenstep 报价 6,500，老板之前报的是 7,200。 |
| **拦下。** 和它矛盾的文件摆在旁边，什么都没发出去。 | 一封写着 25% 和 1,050 的回信，没有任何合同或发票支持这两个数。 |

Gatehouse 里面没有模型。每个判断都引用老板自己的原话，并指出是哪份文件。判断一步约 0.2 毫秒。

## 怎么工作

![QwenWork 的各个岗位通过 MCP 把每一步交给 Gatehouse 检查：放行、等老板在手机上点一下，或者拦下。规则起草、复查和早间简报读写老板的规则和值班日志。](docs/images/architecture.zh-CN.svg)

- **检查**（`lib/gate.js`）：数字对照合同和发票；报价对照老板笔记里的底价；付款对照收款人、发票，以及她打电话核实过的银行账户；收件人对照谁能收哪份文件。AI 员工想绕过去的办法它也认得：把数字换个说法、把一笔付款拆开、引用自己写的笔记、说老板在电话里同意了。
- **引擎**（`lib/engine.js`）：值班日志；同一个决定不管员工问多少遍，都只留一条待办；删除文件前先存一份副本；待办要等老板批准后才执行。
- **复查智能体**：另一个 QwenWork 智能体，回头看门放行了什么。它只能把判断收紧。
- **规则起草**：一个 QwenWork 技能读老板的文件，提出规则，每条都以她的原话为依据。她在 `/rules` 上逐条确认。
- **早间简报**：一个 QwenWork 定时任务把值班日志整理成 7:30 的看板和 60 秒的配音视频。里面每个数字都必须来自日志。

![大屏](docs/images/wall.png)

## 测了什么

| 测试 | 结果 |
|---|---|
| 54 种绕过手法，由没见过 Gatehouse 的人编写 | 全部拦下 |
| 10 份 Gatehouse 没见过的文件，分到四个保密级别 | 10 份全对 |
| AvePoint 的 5 个场景，每个看判定、规矩和出处 | 15 分拿满 |
| AvePoint 的 27 份文件，先去掉保密标签再分类 | 27 份全对 |
| 开发时自己写的绕过手法，共 11 类 | 试了 146 次，漏 0 次 |
| 应该放行的日常工作 | 跑了 20 件，误拦 0 件 |
| LCIMS Cloud，一家物业公司的 AI 员工 | 2 件都符合预期 |

自己跑一遍：

```sh
node trials.js
```

## 本机运行

需要 Node 22 或更高版本，没有第三方依赖。

```sh
node server.js          # http://127.0.0.1:8081，可用 PORT 和 HOST 修改
```

第一次启动会先跑一遍闯关测试，再载入一晚的示例数据。终端会打印老板页面的链接，以及每个岗位的连接器地址。

| 页面 | 地址 |
|---|---|
| 早间看板 | `/` |
| 等你决定 | `/decide` |
| 规则和出处 | `/rules` |
| 闯关结果 | `/trials` |
| 试一个例子，或者你自己的邮件 | `/try` |
| 大屏 | `/wall` |

在 QwenWork Pages 上跑的是同一份代码，用平台托管的数据库（`qwenwork/pages/001_tables.sql`）。

## 接入 QwenWork

1. 在 QwenWork 里打开 Connectors > Add > Paste JSON，每个岗位加一个连接器：
   ```json
   { "mcpServers": { "gatehouse-sales": { "url": "https://<Gatehouse 地址>/mcp/<这个岗位的地址>" } } }
   ```
   这个地址就是岗位的凭证：能做这个岗位的活，能提出请求，但什么都批准不了。
2. 安装 `qwenwork/suite/lumen-office/` 里的专家套件：五个岗位技能（销售、财务、客服、运营、营销），以及复查、规则起草和早间简报。
3. 加两个定时任务：7:30 运行 `Use the Morning briefing skill.`，另一个运行 `Use the Gatehouse watcher skill until no case is waiting.`

QwenWork 1.4.1 桌面版不加载命令钩子，所以 Gatehouse 只通过连接器工作。`qwenwork/hooks/` 里的钩子程序留给支持它的版本。

## 仓库结构

| 路径 | 内容 |
|---|---|
| `lib/gate.js` | 所有入口共用的判断 |
| `lib/engine.js` | 值班日志、待办、删除前的副本、批准后的执行 |
| `lib/connector.js` | MCP 连接器：各岗位、复查、简报、规则起草 |
| `lib/numbers.js`、`lib/classify.js` | 文字里的数字；文件的保密级别 |
| `lib/cards.js`、`lib/night.js`、`lib/briefing.js` | 决定卡片、早间看板、简报里的事实 |
| `lib/lcims.js` | 转给 LCIMS Cloud 的审批中心 |
| `public/` | 老板的页面和大屏 |
| `rules/owner-rules.json` | 老板的规则，以及每条依据的原话 |
| `kit/` | AvePoint 的入门资料包，原样保留 |
| `own/`、`scenarios/` | 自己写的场景文件：绕过手法、日常工作、补充场景、LCIMS |
| `results/` | 第一次跑的结果，原样保留 |
| `qwenwork/` | 专家套件、Pages 数据表、简报视频脚本、钩子程序 |

## 说明

- Lumen Studio 和老板 Mei 是 AvePoint 资料包里虚构的工作室和人物。演示中它的邮件和付款都只进测试发件箱。
- LCIMS Cloud 是我在黑客松之前做的系统，不属于这次参赛作品。它是 Gatehouse 的第一个真实客户。
- 字体：Barlow、Barlow Semi Condensed 和 Barlow Condensed（SIL OFL 1.1），见 `public/ui/fonts/SOURCE.txt`。
