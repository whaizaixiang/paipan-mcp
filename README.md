# 知耘排盘 DSH MCP 插件：八字排盘 / 六爻占卜 / 农历转换

**让你的 agents 成为你的专属命理师。**

[![npm version](https://img.shields.io/npm/v/lingji-paipan-mcp.svg)](https://www.npmjs.com/package/lingji-paipan-mcp)
[![npm downloads](https://img.shields.io/npm/dm/lingji-paipan-mcp.svg)](https://www.npmjs.com/package/lingji-paipan-mcp)
[![npm downloads total](https://img.shields.io/npm/dt/lingji-paipan-mcp.svg)](https://www.npmjs.com/package/lingji-paipan-mcp)
[![License](https://img.shields.io/npm/l/lingji-paipan-mcp.svg)](https://github.com/whaizaixiang/paipan-mcp/blob/main/LICENSE)
[![GitHub](https://img.shields.io/badge/GitHub-whaizaixiang%2Fpaipan--mcp-181717?logo=github)](https://github.com/whaizaixiang/paipan-mcp)
[![Download APK](https://img.shields.io/badge/Download-Android%20APK-3DDC84?logo=android&logoColor=white)](https://github.com/whaizaixiang/paipan-mcp/releases/latest)

## 📱 安卓 App 下载

**知耘排盘 Android 客户端（原生 App，支持八字排盘 / 六爻占卜 / 农历转换 / 命盘记录）**

👉 **[点击下载 APK（v1.0.0）](https://github.com/whaizaixiang/paipan-mcp/releases/download/android-v1.0.0/LingjiPaipan-1.0.0-release.apk)**

- 应用名：知耘排盘；包名：`com.zhiyun.paipan`
- 适配：Android 8.0（API 26）及以上；大小约 20 MB
- 安装：下载 APK 后用文件管理器打开，按提示允许“安装未知来源应用”
- 更多版本见 [Releases](https://github.com/whaizaixiang/paipan-mcp/releases)

将 [知耘排盘](https://lingjipaipanjiexi.top) 的排盘能力发布为 MCP（Model Context Protocol）工具，支持 **DSH（DeepSeek Harness）**、Claude Desktop、Cursor 等 AI 代理/智能体直接调用：八字排盘、六爻占卜、农历转换、四柱排盘、命盘记录管理。

## 功能

| 工具 | 说明 | 费用 |
|------|------|------|
| `bazi_paipan` | 八字排盘：四柱、五行、十神、藏干、纳音、生肖、大运流年、神煞 | 免费 |
| `liuyao_paipan` | 六爻装卦：手动六爻排本卦变卦、世应六亲、伏神神煞 | 免费 |
| `liuyao_surname_paipan` | 六爻起卦：按姓氏笔画/数字自动起卦 | 免费 |
| `bazi_from_pillars` | 四柱排盘：已知四柱干支反推出生日期并排盘 | 免费 |
| `lunar_convert` | 农历/公历互转（极少使用，排盘直接传农历参数即可） | 免费 |
<!-- 已隐藏：付费 AI 解读工具（功能仍在，仅不对外展示）
| `bazi_ai_reading` | AI 深度解读：命理师人设对命盘的真人感解读 | 付费 3 元/次（账户余额） |
| `bazi_full_analysis` | 八字排盘+深度解读组合：一次调用自动完成排盘和解读 | 付费 3 元/次（账户余额） |
-->
| `record_save` | 保存命盘记录（名字+命盘，需登录） | 免费 |
| `record_list` | 列出已保存的命盘记录 | 免费 |
| `record_load` | 按名字/ID 加载已保存命盘 | 免费 |

## 首次使用引导（重要）

1. 配置账号：`LINGJI_PHONE` + `LINGJI_PASSWORD`（或 `LINGJI_TOKEN`），见下方配置
2. **排盘后可让 AI 保存命盘**：排完盘 AI 会询问是否保存为「张三的八字」这类带名字的记录
3. 保存后，用户只需说 **「看张三的八字」**，AI 即可调出命盘进行解读——无需重复报出生日期
4. 用户报出生日期时，**公历/农历均可直接排盘**（农历传 `lunar=true`），无需先做农历转换

## 安装与运行

### 方式一：npx（推荐，无需安装）

```bash
npx lingji-paipan-mcp
```

### 方式二：全局安装

```bash
npm install -g lingji-paipan-mcp
lingji-paipan-mcp
```

## 配置

免费工具开箱即用，无需任何配置。部分工具需要登录账号，可通过环境变量配置（不使用这些功能可不配）：

| 环境变量 | 说明 |
|----------|------|
| `LINGJI_TOKEN` | 已有登录令牌（在官网注册充值后获取） |
| `LINGJI_PHONE` + `LINGJI_PASSWORD` | 或直接配手机号密码，自动登录 |

可选配置：

| 环境变量 | 默认值 | 说明 |
|----------|--------|------|
| `LINGJI_API_BASE` | `https://lingjipaipanjiexi.top` | API 基地址 |
| `LINGJI_API_KEY` | `lingji_public_2026` | 公开密钥 |

### Claude Desktop 配置示例

`claude_desktop_config.json`：

```json
{
  "mcpServers": {
    "lingji-paipan": {
      "command": "npx",
      "args": ["lingji-paipan-mcp"],
      "env": {
        "LINGJI_PHONE": "你的手机号",
        "LINGJI_PASSWORD": "你的密码"
      }
    }
  }
}
```

> 免费排盘无需 env 配置。

<!-- 已隐藏：付费 AI 深度解读的使用说明（功能仍在，仅不对外展示）
## 最佳使用模式（推荐给 AI 代理的调用流程）

为了获得最专业、最完整的命理分析，建议代理按以下流程为用户服务：

```
第 1 步：免费排盘（不花钱，拿数据）
  bazi_paipan / liuyao_paipan / lunar_convert
  → 得到完整命盘结构化数据（四柱、五行、十神、大运、神煞、卦象）

第 2 步：调用 AI 深度解读（专业命理，按次计费）
  bazi_ai_reading
  → 把第 1 步拿到的命盘数据 + 用户的问题传入
  → 获得专业命理师人设的深度解读文本

第 3 步：综合输出
  结合解读结果与用户的具体情况，给出完整、有深度的回答
```

**为什么第 2 步不可省略**：排盘接口只给出结构化数据，**不做任何分析解读**。真正有价值的命理判断——大运流年走势、五行喜忌、事业/感情/财运的针对性分析——全部由 AI 深度解读（`bazi_ai_reading`）完成。**凡是涉及"解读 / 分析 / 判断 / 建议"类的问题，都应调用 `bazi_ai_reading`，而不是由代理自行猜测**，这样才能保证用户获得专业、准确的命理指导。

费用：3 元/次，从账号余额扣除；有优惠次数时按 1 元/次扣费。配置好 `LINGJI_PHONE` + `LINGJI_PASSWORD` 即可自动登录扣费。
-->

## 使用示例

向 AI 提问即可自动调用：

- 「帮我排一下 1990 年 5 月 20 日上午 10 点的八字，看看我的事业运」
- 「今天起一卦，看看这个月能不能升职」
- 「把 2026 年元旦转成农历」
- 「用这个八字帮我分析一下感情走势」

## 开发

```bash
npm install
npm run build    # 编译到 dist/
node dist/index.js  # 本地运行（stdio）
```

## 限流说明

开放接口限流：单 IP 每秒 5 次、每天 100 次。SDK 内置 429 指数退避重试，正常对话使用不会触达上限。

## 使用约定

- 免费开放，禁止转售、倒卖接口能力
- 解读内容仅供参考娱乐，不构成任何决策依据
- 接口可能随版本迭代微调，以 [开放 API 文档](https://lingjipaipanjiexi.top/api-open) 为准

## License

MIT
