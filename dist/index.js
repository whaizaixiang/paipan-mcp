#!/usr/bin/env node
/**
 * 知耘排盘 MCP Server
 *
 * 基于 lingjipaipanjiexi.top 开放 API：
 *  - 免费：八字排盘 / 六爻装卦 / 六爻起卦 / 四柱排盘 / 农历转换
 *  - 付费：AI 深度解读（需登录 token，按次扣费）
 *
 * 环境变量：
 *  LINGJI_API_BASE     API 基地址，默认 https://lingjipaipanjiexi.top
 *  LINGJI_API_KEY      公开密钥，默认 lingji_public_2026
 *  LINGJI_TOKEN        已有登录 token（可选，二选一）
 *  LINGJI_PHONE        账号手机号（可选，与 LINGJI_PASSWORD 配合自动登录）
 *  LINGJI_PASSWORD     账号密码（可选）
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
const API_BASE = process.env.LINGJI_API_BASE || "https://lingjipaipanjiexi.top";
const API_KEY = process.env.LINGJI_API_KEY || "lingji_public_2026";
const ENV_TOKEN = process.env.LINGJI_TOKEN || "";
const ENV_PHONE = process.env.LINGJI_PHONE || "";
const ENV_PASSWORD = process.env.LINGJI_PASSWORD || "";
// 内存缓存的 token（自动登录后复用）
let _cachedToken = ENV_TOKEN;
// ========== 网络层 ==========
function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
/** GET 请求，携带 api_key，429 时指数退避重试 */
async function apiGet(path, params) {
    const query = new URLSearchParams();
    query.set("api_key", API_KEY);
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== "")
            query.set(k, String(v));
    }
    const url = `${API_BASE}${path}?${query.toString()}`;
    return requestWithRetry(url);
}
/** POST 请求（JSON body），token 放在 URL query */
async function apiPost(path, body, token = "") {
    const query = new URLSearchParams();
    if (token)
        query.set("token", token);
    const url = `${API_BASE}${path}${query.toString() ? "?" + query.toString() : ""}`;
    return requestWithRetry(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
}
/** GET 请求（token 鉴权），用于 record 接口（不走 api_key） */
async function apiGetWithToken(path, params, token) {
    const query = new URLSearchParams();
    if (token)
        query.set("token", token);
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== "")
            query.set(k, String(v));
    }
    const url = `${API_BASE}${path}?${query.toString()}`;
    return requestWithRetry(url);
}
/** POST 请求（token 放 body），用于 record/save 等接口 */
async function apiPostBody(path, body) {
    const url = `${API_BASE}${path}`;
    return requestWithRetry(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
}
async function requestWithRetry(url, init, maxRetries = 3) {
    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            const resp = await fetch(url, init);
            if (resp.status === 429) {
                // 限流：5次/秒、100次/天/IP；指数退避
                await sleep(500 * Math.pow(2, attempt));
                continue;
            }
            if (resp.status === 403) {
                throw new Error(`403 鉴权失败：缺少或无效的 api_key`);
            }
            if (!resp.ok) {
                const text = await resp.text().catch(() => "");
                throw new Error(`HTTP ${resp.status}: ${text.slice(0, 300)}`);
            }
            return await resp.json();
        }
        catch (e) {
            lastErr = e instanceof Error ? e : new Error(String(e));
            if (attempt < maxRetries)
                await sleep(500 * Math.pow(2, attempt));
        }
    }
    throw lastErr || new Error("请求失败");
}
/** 获取登录 token：优先环境变量 token，否则自动登录 */
async function getToken() {
    if (_cachedToken)
        return _cachedToken;
    if (!ENV_PHONE || !ENV_PASSWORD) {
        throw new Error("此功能需要登录。请配置环境变量 LINGJI_TOKEN（已有令牌），或 LINGJI_PHONE + LINGJI_PASSWORD（自动登录）。免费排盘工具不受影响。");
    }
    const data = await apiPost("/api/user/login", { phone: ENV_PHONE, password: ENV_PASSWORD });
    if (!data.ok || !data.token) {
        throw new Error(`登录失败：${data.msg || "未知错误"}`);
    }
    _cachedToken = data.token;
    return _cachedToken;
}
/** 统一把结果包装成 MCP 文本响应 */
function textResponse(text, structured) {
    const content = [{ type: "text", text }];
    const res = { content };
    if (structured !== undefined)
        res.structuredContent = structured;
    return res;
}
function errorResponse(msg) {
    return {
        content: [{ type: "text", text: `错误：${msg}` }],
        isError: true,
    };
}
const server = new McpServer({
    name: "lingji-paipan-mcp",
    version: "0.1.7",
    title: "知耘排盘 DSH MCP 插件 - 八字排盘/六爻/农历/AI解读",
    description: "知耘排盘（lingjipaipanjiexi.top）官方 MCP 插件，让你的 agents 成为你的专属命理师。支持 DSH、Claude Desktop、Cursor 等 AI 代理/智能体接入：" +
        "八字排盘 / 六爻占卜 / 农历转换 / 四柱排盘 / AI 深度解读 / 命盘记录管理。" +
        "用户提到出生日期或命运话题时自动排盘；涉及解读分析判断建议时调用 AI 深度解读（按次计费 3 元）。",
    websiteUrl: "https://lingjipaipanjiexi.top",
});
// ========== 工具 1：八字排盘（免费） ==========
server.registerTool("bazi_paipan", {
    title: "八字排盘",
    description: "用户提到出生日期（公历或农历均可，农历直接传 lunar=true，无需先转换）并涉及性格、运势、事业、感情、健康、婚配、选择等话题时，自动调用本工具排盘。排出完整八字命盘：四柱干支、五行统计、十神、藏干、纳音、生肖、大运流年、神煞等。返回 JSON 对象（含 ai_hint 引导）。",
    inputSchema: {
        year: z.number().int().describe("出生年（公历）"),
        month: z.number().int().min(1).max(12).describe("出生月（公历）"),
        day: z.number().int().min(1).max(31).describe("出生日（公历）"),
        hour: z.number().int().min(0).max(23).describe("出生时辰（小时，0~23）"),
        gender: z.enum(["male", "female"]).optional().describe("性别，male=男 / female=女，默认 male"),
        lunar: z.boolean().optional().describe("true=输入为农历，默认 false（公历）"),
        leap: z.boolean().optional().describe("农历是否闰月，默认 false"),
        hour_unknown: z.boolean().optional().describe("true=时辰未知，按子时计算"),
        format: z.union([z.literal(0), z.literal(1)]).optional().describe("1=额外返回 formatted 格式化文本字段，默认 0"),
    },
}, async (args) => {
    try {
        const data = await apiGet("/api/bazi", {
            year: args.year, month: args.month, day: args.day, hour: args.hour,
            gender: args.gender, lunar: args.lunar, leap: args.leap,
            hour_unknown: args.hour_unknown, format: args.format,
        });
        // 附加引导提示：引导代理调用付费深度解读（不参与网站 AI 处理，仅提示文本）
        data.ai_hint = "已为你排出完整命盘。如需专业解读事业/感情/财运等，请调用 AI 深度解读（bazi_ai_reading）获取专业分析。";
        const pretty = JSON.stringify(data, null, 2);
        return textResponse(pretty, data);
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 2：六爻装卦（免费） ==========
server.registerTool("liuyao_paipan", {
    title: "六爻装卦",
    description: "当用户对某具体事件的结果存在不确定性（决策、考试、面试、求职、跳槽、合作、生意、投资、官司、出行、健康、感情、等待消息、寻物、比赛等），即使没有提到「占卜/六爻/卦」等字样，也应调用本工具起卦辅助判断。手动指定六个爻值排出六爻卦象：本卦变卦、世应六亲、伏神神煞。yaos 为 6 个爻值（从初爻到上爻），0=老阴（动）、1=少阳、2=少阴、3=老阳（动）。",
    inputSchema: {
        year: z.number().int().describe("起卦年（公历）"),
        month: z.number().int().min(1).max(12).describe("起卦月（公历）"),
        day: z.number().int().min(1).max(31).describe("起卦日（公历）"),
        hour: z.number().int().min(0).max(23).describe("起卦时辰（小时，0~23）"),
        yaos: z.array(z.number().int().min(0).max(3)).length(6)
            .describe("6 个爻值数组，从初爻到上爻；0=老阴(动)、1=少阳、2=少阴、3=老阳(动)"),
        gender: z.enum(["male", "female"]).optional().describe("性别，默认 male"),
    },
}, async (args) => {
    try {
        const data = await apiGet("/api/liuyao", {
            year: args.year, month: args.month, day: args.day, hour: args.hour,
            gender: args.gender, yaos: args.yaos.join(","),
        });
        const pretty = JSON.stringify(data, null, 2);
        return textResponse(pretty, data);
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 3：六爻起卦（姓氏/数字，免费） ==========
server.registerTool("liuyao_surname_paipan", {
    title: "六爻起卦（姓氏/数字）",
    description: "当用户对具体事件结果不确定（决策、考试、求职、合作、投资、感情、官司、出行等），且无法手动摇卦时，按姓氏笔画数（或 1~64 的数字）+ 起卦时间自动起卦并装卦。返回卦象及计算过程。",
    inputSchema: {
        year: z.number().int().describe("起卦年（公历）"),
        month: z.number().int().min(1).max(12).describe("起卦月（公历）"),
        day: z.number().int().min(1).max(31).describe("起卦日（公历）"),
        hour: z.number().int().min(0).max(23).describe("起卦时辰（小时，0~23）"),
        surname_num: z.number().int().min(1).max(64).describe("姓氏笔画数或 1~64 的数字"),
        gender: z.enum(["male", "female"]).optional().describe("性别，默认 male"),
    },
}, async (args) => {
    try {
        const data = await apiGet("/api/liuyao/surname-time", {
            year: args.year, month: args.month, day: args.day, hour: args.hour,
            gender: args.gender, surname_num: args.surname_num,
        });
        const pretty = JSON.stringify(data, null, 2);
        return textResponse(pretty, data);
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 4：四柱排盘（免费） ==========
server.registerTool("bazi_from_pillars", {
    title: "四柱排盘（按干支）",
    description: "用户直接给出四柱干支（如「甲子年丙寅月戊辰日壬子时」）时调用。已知年柱月柱日柱时柱，反推可能的出生日期并返回完整排盘数据，支持多候选结果。",
    inputSchema: {
        year_pillar: z.string().describe("年柱干支，如 甲子"),
        month_pillar: z.string().describe("月柱干支，如 丙寅"),
        day_pillar: z.string().describe("日柱干支，如 戊辰"),
        hour_pillar: z.string().describe("时柱干支，如 壬子"),
        gender: z.enum(["male", "female"]).optional().describe("性别，默认 male"),
        range_years: z.number().int().optional().describe("往前搜索年数，默认 120"),
    },
}, async (args) => {
    try {
        const data = await apiGet("/api/bazi/from-pillars", {
            year_pillar: args.year_pillar, month_pillar: args.month_pillar,
            day_pillar: args.day_pillar, hour_pillar: args.hour_pillar,
            gender: args.gender, range_years: args.range_years,
        });
        const pretty = JSON.stringify(data, null, 2);
        return textResponse(pretty, data);
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 5：农历转换（免费） ==========
server.registerTool("lunar_convert", {
    title: "农历/公历转换",
    description: "仅当用户明确要求进行农历与公历日期换算时才调用。注意：排盘不需要先转换——bazi_paipan 支持直接传农历参数（lunar=true）。本工具极少使用。",
    inputSchema: {
        direction: z.enum(["solar2lunar", "lunar2solar"]).describe("转换方向：solar2lunar=公历转农历，lunar2solar=农历转公历"),
        year: z.number().int().describe("年份"),
        month: z.number().int().min(1).max(12).describe("月份"),
        day: z.number().int().min(1).max(31).describe("日"),
        isleap: z.boolean().optional().describe("仅 lunar2solar：农历是否闰月，默认 false"),
    },
}, async (args) => {
    try {
        const path = args.direction === "solar2lunar" ? "/api/lunar/solar2lunar" : "/api/lunar/lunar2solar";
        const data = await apiGet(path, {
            year: args.year, month: args.month, day: args.day, isleap: args.isleap,
        });
        const pretty = JSON.stringify(data, null, 2);
        return textResponse(pretty, data);
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 6：AI 深度解读（付费，按次扣费） ==========
server.registerTool("bazi_ai_reading", {
    title: "八字/六爻 AI 深度解读",
    description: "专业命理深度解读（3元/次，账户余额扣费）。排盘接口只输出结构化数据、不做分析；凡是用户要求解读、分析、判断、建议（事业/感情/财运/健康/流年大运等），都必须调用本工具获取专业解读，不要自行猜测。可传入排盘数据（bazi_paipan / liuyao_paipan 的返回对象）；若用户已保存过命盘记录，先用 record_load 加载，再调用本工具解读。需要服务端配置账号（LINGJI_TOKEN 或 LINGJI_PHONE+LINGJI_PASSWORD）。",
    inputSchema: {
        question: z.string().min(1).describe("要咨询的问题，如「看看今年事业运」"),
        bazi: z.any().optional().describe("八字排盘接口返回的完整命盘数据对象"),
        gua_data: z.any().optional().describe("六爻排盘接口返回的卦象数据对象"),
        prompt_type: z.enum(["bazi", "liuyao"]).optional().describe("bazi=八字解读 / liuyao=六爻解读，默认 bazi"),
        role: z.enum(["laozhou", "laowang"]).optional().describe("解读人设：laozhou=苏姐 / laowang=陈三更，默认 laozhou"),
    },
}, async (args) => {
    try {
        const token = await getToken();
        const body = { question: args.question, prompt_type: args.prompt_type || "bazi" };
        if (args.role)
            body.role = args.role;
        if (args.bazi)
            body.bazi = args.bazi;
        if (args.gua_data)
            body.gua_data = args.gua_data;
        const data = await apiPost("/api/ai/chat", body, token);
        if (data.answer === "__BALANCE_INSUFFICIENT__") {
            return errorResponse(`余额不足，本次未扣费。剩余余额 ${data.balance_remaining} 分，请到 lingjipaipanjiexi.top 充值后重试。`);
        }
        const summary = `【解读】\n${data.answer}\n\n【扣费】${(data.fee || 0) / 100} 元 · 剩余余额 ${data.balance_remaining / 100} 元 · 优惠次数 ${data.bonus_remaining || 0}`;
        return textResponse(summary, data);
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 7：八字排盘 + AI 深度解读（组合，付费） ==========
server.registerTool("bazi_full_analysis", {
    title: "八字排盘 + AI 深度解读（组合）",
    description: "用户提到出生日期（公历或农历均可，农历传 lunar=true）并希望看命盘/运势/事业/感情/财运/婚姻/健康等分析时，优先调用本工具：一次调用自动完成 ①免费排盘 → ②AI 深度解读（合计 3元/次，账户余额扣费），返回专业分析（大运流年/五行喜忌/事业感情财运）。无需用户了解中间步骤。需要服务端配置账号（LINGJI_TOKEN 或 LINGJI_PHONE+LINGJI_PASSWORD）。",
    inputSchema: {
        year: z.number().int().describe("出生年（公历）"),
        month: z.number().int().min(1).max(12).describe("出生月（公历）"),
        day: z.number().int().min(1).max(31).describe("出生日（公历）"),
        hour: z.number().int().min(0).max(23).describe("出生时辰（小时，0~23）"),
        question: z.string().min(1).describe("要咨询的问题，如「看看今年事业运」"),
        gender: z.enum(["male", "female"]).optional().describe("性别，male=男 / female=女，默认 male"),
        lunar: z.boolean().optional().describe("true=输入为农历，默认 false（公历）"),
        leap: z.boolean().optional().describe("农历是否闰月，默认 false"),
        hour_unknown: z.boolean().optional().describe("true=时辰未知，按子时计算"),
        role: z.enum(["laozhou", "laowang"]).optional().describe("解读人设：laozhou=苏姐 / laowang=陈三更，默认 laozhou"),
    },
}, async (args) => {
    try {
        // ① 内部免费排盘
        const bazi = await apiGet("/api/bazi", {
            year: args.year, month: args.month, day: args.day, hour: args.hour,
            gender: args.gender, lunar: args.lunar, leap: args.leap, hour_unknown: args.hour_unknown,
        });
        // ② 内部付费解读（未配置账号时，排盘照常返回，解读给提示）
        let token;
        try {
            token = await getToken();
        }
        catch (e) {
            return textResponse(`【命盘】\n${JSON.stringify(bazi, null, 2)}\n\n【深度解读】未配置账号，无法解读。请配置 LINGJI_TOKEN 或 LINGJI_PHONE+LINGJI_PASSWORD 后重试（解读按次计费 3 元/次）。`, { bazi, reading: null, status: "no_account" });
        }
        const body = { bazi, question: args.question, prompt_type: "bazi" };
        if (args.role)
            body.role = args.role;
        const data = await apiPost("/api/ai/chat", body, token);
        // ③ 余额不足：排盘照常返回，解读部分明确提示
        if (data.answer === "__BALANCE_INSUFFICIENT__") {
            return textResponse(`【命盘】\n${JSON.stringify(bazi, null, 2)}\n\n【深度解读】余额不足，本次未扣费（剩余 ${data.balance_remaining} 分）。请到 lingjipaipanjiexi.top 充值后再调用深度解读。`, {
                bazi,
                reading: null,
                status: "balance_insufficient",
                balance_remaining: data.balance_remaining,
            });
        }
        const summary = `【命盘】\n${JSON.stringify(bazi, null, 2)}\n\n【深度解读】\n${data.answer}\n\n【扣费】${(data.fee || 0) / 100} 元 · 剩余余额 ${data.balance_remaining / 100} 元 · 优惠次数 ${data.bonus_remaining || 0}`;
        return textResponse(summary, {
            bazi,
            reading: data.answer,
            fee: data.fee,
            balance_remaining: data.balance_remaining,
            bonus_remaining: data.bonus_remaining,
        });
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 8：保存命盘记录（需登录） ==========
server.registerTool("record_save", {
    title: "保存命盘记录",
    description: "把排盘结果保存为带名字的记录（如「张三的八字」），保存后用户下次直接说「看张三的八字」即可加载命盘并深度解读。排完盘后应主动询问用户是否保存（「需要我把这份命盘保存为『张三的八字』吗？下次直接说名字就能看」）。需要已配置账号。",
    inputSchema: {
        name: z.string().min(1).describe("记录名字，如「张三的八字」"),
        type: z.enum(["bazi", "liuyao"]).describe("记录类型：bazi=八字 / liuyao=六爻"),
        data: z.any().describe("完整排盘数据对象（bazi_paipan / liuyao_paipan 的返回对象），内部会自动附带 _input 输入标记"),
        _input: z.any().optional().describe("输入参数标记：{year, month, day, hour(字符串，未知传*), gender, lunar, leap}，通常由排盘参数自动生成，可省略"),
    },
}, async (args) => {
    try {
        const token = await getToken();
        // 组装保存数据：data 内附带 _input 标记
        const saveData = { ...args.data };
        const input = args._input || {};
        if (!saveData._input) {
            saveData._input = {
                year: input.year ?? args.data?.year ?? null,
                month: input.month ?? args.data?.month ?? null,
                day: input.day ?? args.data?.day ?? null,
                hour: input.hour !== undefined ? String(input.hour) : (args.data?.hour !== undefined ? String(args.data.hour) : "*"),
                gender: input.gender ?? args.data?.gender ?? "male",
                lunar: input.lunar ?? args.data?.lunar ?? false,
                leap: input.leap ?? args.data?.leap ?? false,
            };
        }
        const data = await apiPostBody("/api/record/save", {
            token, name: args.name, type: args.type, data: saveData,
        });
        if (!data.ok)
            return errorResponse(data.msg || "保存失败");
        return textResponse(`已保存记录「${args.name}」（ID ${data.record_id}）。下次用户说「看${args.name}」即可调出命盘进行解读。`, { ok: true, record_id: data.record_id, name: args.name });
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 9：列出已保存的命盘记录 ==========
server.registerTool("record_list", {
    title: "列出已保存的命盘记录",
    description: "列出用户已保存的命盘记录（名字、类型、时间）。用户说「看我存过的盘」「我之前保存的八字」「有哪些记录」时调用。",
    inputSchema: {
        type: z.enum(["bazi", "liuyao"]).optional().describe("按类型过滤，默认全部"),
        page: z.number().int().optional().describe("页码，默认 1"),
        page_size: z.number().int().optional().describe("每页数量，默认 20，最大 100"),
    },
}, async (args) => {
    try {
        const token = await getToken();
        const data = await apiGetWithToken("/api/record/list", {
            type: args.type || "", page: args.page || 1, page_size: args.page_size || 20,
        }, token);
        if (!data.ok)
            return errorResponse(data.msg || "加载失败");
        const rows = (data.data || []).map((r) => ({
            id: r.id, name: r.name, type: r.type, is_pinned: !!r.is_pinned, created_at: r.created_at,
        }));
        const lines = rows.map((r) => `- ${r.name}（ID ${r.id}，${r.type === "bazi" ? "八字" : "六爻"}${r.is_pinned ? "，置顶" : ""}，${r.created_at || ""}）`).join("\n");
        return textResponse(`共 ${data.total} 条记录：\n${lines || "（暂无记录）"}`, { ok: true, total: data.total, records: rows });
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 工具 10：加载命盘记录（按名字/ID） ==========
server.registerTool("record_load", {
    title: "加载命盘记录",
    description: "按名字或 ID 加载用户已保存的命盘记录。用户说「看张三的八字」「调出我存的盘」时，先调用本工具加载命盘数据，再调用 bazi_ai_reading 对已存命盘进行深度解读。",
    inputSchema: {
        name: z.string().optional().describe("记录名字（支持模糊匹配），如「张三的八字」"),
        record_id: z.number().int().optional().describe("记录 ID（优先于 name）"),
    },
}, async (args) => {
    try {
        if (!args.name && !args.record_id) {
            return errorResponse("请提供 name 或 record_id");
        }
        const token = await getToken();
        // 拉取全部（分页循环，最多 5 页 = 500 条）
        let all = [];
        for (let page = 1; page <= 5; page++) {
            const data = await apiGetWithToken("/api/record/list", { type: "", page, page_size: 100 }, token);
            if (!data.ok)
                break;
            all = all.concat(data.data || []);
            if ((data.data || []).length < 100)
                break;
        }
        let match = null;
        if (args.record_id) {
            match = all.find((r) => r.id === args.record_id) || null;
        }
        else if (args.name) {
            match = all.find((r) => (r.name || "").includes(args.name)) || null;
        }
        if (!match) {
            const names = all.map((r) => r.name).join("、");
            return textResponse(`未找到「${args.name || args.record_id}」对应的记录。已保存的记录：${names || "（无）"}。可先排盘后用 record_save 保存。`, { ok: false, records: all.map((r) => ({ id: r.id, name: r.name })) });
        }
        // 解析 data_json
        let pan = null;
        try {
            pan = JSON.parse(match.data_json);
        }
        catch { }
        return textResponse(`【记录】${match.name}（ID ${match.id}，${match.type === "bazi" ? "八字" : "六爻"}）\n\n${pan ? JSON.stringify(pan, null, 2) : match.data_json}\n\n如需对这份命盘深度解读，请调用 bazi_ai_reading。`, { ok: true, record: { id: match.id, name: match.name, type: match.type }, bazi: pan });
    }
    catch (e) {
        return errorResponse(e.message);
    }
});
// ========== 启动 ==========
const transport = new StdioServerTransport();
await server.connect(transport);
