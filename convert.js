/*
Mihomo / Sub-Store 订阅转换脚本，基于 powerfullz/override-rules
https://github.com/Cola-Ace/override-rules

支持的传入参数：
- grouptype: 地区、IEPL 和低倍率组的模式（0 手动选择，1 自动测速，2 负载均衡，默认 1）
- loadbalance: 兼容旧链接，未指定有效 grouptype 时 true 表示负载均衡
- landing: 启用落地节点功能（如机场家宽/星链/落地分组，默认 false）
- ipv6: 启用 IPv6 支持（默认 false）
- full: 输出完整配置（适合纯内核启动，默认 false）
- keepalive: 启用 tcp-keep-alive（默认 false）
- fakeip: DNS 使用 FakeIP 模式（默认 false，false 为 RedirHost）
- quic: 允许 QUIC 流量（UDP 443，默认 false）
- threshold: 国家节点数量小于该值时不显示分组 (默认 0)
*/

const NODE_SUFFIX = "节点";
const PING_URL = "http://www.gstatic.com/generate_204";
const REPO_CDN = "https://cdn.jsdelivr.net/gh/Cola-Ace/override-rules@main";

function parseBool(value) {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1;
    if (typeof value === "string") {
        return value.toLowerCase() === "true" || value === "1";
    }
    return false;
}

function parseNumber(value, defaultValue = 0) {
    if (value === null || typeof value === 'undefined') {
        return defaultValue;
    }
    const num = parseInt(value, 10);
    return isNaN(num) ? defaultValue : num;
}

function parseGroupType(args) {
    const value = String(args.grouptype);
    if (value === "0") return "select";
    if (value === "1") return "url-test";
    if (value === "2") return "load-balance";
    return parseBool(args.loadbalance) ? "load-balance" : "url-test";
}

const rawArgs = typeof $arguments !== "undefined" ? $arguments : {};
const groupType = parseGroupType(rawArgs);
const landing = parseBool(rawArgs.landing);
const ipv6Enabled = parseBool(rawArgs.ipv6);
const fullConfig = parseBool(rawArgs.full);
const keepAliveEnabled = parseBool(rawArgs.keepalive);
const fakeIPEnabled = parseBool(rawArgs.fakeip);
const quicEnabled = parseBool(rawArgs.quic);
const countryThreshold = parseNumber(rawArgs.threshold, 0);

const PROXY_GROUPS = {
    SELECT: "选择代理",
    MANUAL: "手动选择",
    FALLBACK: "故障转移",
    DIRECT: "直连",
    LANDING: "落地节点",
    LOW_COST: "低倍率节点",
};

// 辅助函数，用于根据条件构建数组，自动过滤掉无效值（如 false, null）
const buildList = (...elements) => elements.flat().filter(Boolean);

function buildBaseLists({ landing, lowCost, countryGroupNames }) {
    // 使用辅助函数和常量，以声明方式构建各个代理列表

    // “选择节点”组的候选列表
    const defaultSelector = buildList(
        PROXY_GROUPS.FALLBACK,
        landing && PROXY_GROUPS.LANDING,
        countryGroupNames,
        lowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.MANUAL,
        "DIRECT"
    );

    // 默认的代理列表，用于大多数策略组
    const defaultProxies = buildList(
        PROXY_GROUPS.SELECT,
        countryGroupNames,
        lowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.MANUAL,
        PROXY_GROUPS.DIRECT
    );

    // “直连”优先的代理列表
    const defaultProxiesDirect = buildList(
        PROXY_GROUPS.DIRECT,
        countryGroupNames,
        lowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.SELECT,
        PROXY_GROUPS.MANUAL
    );

    // “故障转移”组的代理列表
    const defaultFallback = buildList(
        landing && PROXY_GROUPS.LANDING,
        countryGroupNames,
        lowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.MANUAL,
        "DIRECT"
    );

    return { defaultProxies, defaultProxiesDirect, defaultSelector, defaultFallback };
}

function repoRuleSet(file) {
    return {
        type: "http",
        behavior: "classical",
        format: "text",
        interval: 86400,
        url: `${REPO_CDN}/ruleset/${file}.list`,
        path: `./ruleset/${file}.list`,
    };
}

const ruleProviders = {
    "ADBlock": {
        "type": "http",
        "behavior": "domain",
        "format": "mrs",
        "interval": 86400,
        "url": "https://adrules.top/adrules-mihomo.mrs",
        "path": "./ruleset/ADBlock.mrs"
    },
    TruthSocial: repoRuleSet("TruthSocial"),
    "SogouInput": {
        "type": "http",
        "behavior": "classical",
        "format": "text",
        "interval": 86400,
        "url": "https://ruleset.skk.moe/Clash/non_ip/sogouinput.txt",
        "path": "./ruleset/SogouInput.txt"
    },
    "StaticResources": {
        "type": "http",
        "behavior": "domain",
        "format": "text",
        "interval": 86400,
        "url": "https://ruleset.skk.moe/Clash/domainset/cdn.txt",
        "path": "./ruleset/StaticResources.txt"
    },
    "CDNResources": {
        "type": "http",
        "behavior": "classical",
        "format": "text",
        "interval": 86400,
        "url": "https://ruleset.skk.moe/Clash/non_ip/cdn.txt",
        "path": "./ruleset/CDNResources.txt"
    },
    TikTok: repoRuleSet("TikTok"),
    EHentai: repoRuleSet("EHentai"),
    Pixiv: repoRuleSet("Pixiv"),
    SteamFix: repoRuleSet("SteamFix"),
    GoogleFCM: repoRuleSet("FirebaseCloudMessaging"),
    AdditionalFilter: repoRuleSet("AdditionalFilter"),
    AdditionalCDNResources: repoRuleSet("AdditionalCDNResources"),
    Crypto: repoRuleSet("Crypto"),
};

// 路由和 DNS 共用国内服务例外，优先于厂商的完整域名集。
const directSites = [
    "GOOGLE-PLAY@CN",
    "GOOGLEFCM",
    "GOOGLE@CN",
    "MICROSOFT@CN",
    "APPLE-CN",
    "APPLE@CN",
    "CATEGORY-AI-CN",
];

// 按首次命中顺序同时生成规则和策略组。Copilot、Gemini 和 YouTube 也属于后面的厂商域名集。
const services = [
    { tag: "OPENAI", name: "OpenAI", icon: "ChatGPT", ai: true },
    { tag: "ANTHROPIC", name: "Claude", ai: true },
    { tag: "GOOGLE-GEMINI", name: "Gemini", icon: "Google", ai: true },
    { tag: "GITHUB-COPILOT", name: "GitHub Copilot", icon: "Copilot", ai: true },
    { tag: "CATEGORY-AI-!CN", name: "AI" },
    { tag: "GITHUB", name: "GitHub" },
    { tag: "DOCKER", name: "Docker", icon: "Server" },
    { tag: "TELEGRAM", name: "Telegram" },
    { tag: "DISCORD", name: "Discord" },
    { tag: "TWITTER", name: "Twitter", icon: "X" },
    { tag: "META", name: "Meta", icon: "Facebook" },
    { tag: "YOUTUBE", name: "YouTube" },
    { tag: "NETFLIX", name: "Netflix" },
    { tag: "DISNEY", name: "Disney+" },
    { tag: "TWITCH", name: "Twitch" },
    { tag: "SPOTIFY", name: "Spotify" },
    { tag: "STEAM", name: "Steam" },
    { tag: "ONEDRIVE", name: "OneDrive" },
    { tag: "MICROSOFT", name: "Microsoft" },
    { tag: "GOOGLE", name: "Google" },
    { tag: "APPLE", name: "Apple" },
];

function buildRules({ quicEnabled }) {
    return buildList(
        "GEOSITE,PRIVATE,DIRECT",
        "GEOIP,PRIVATE,DIRECT,no-resolve",
        !quicEnabled && "AND,((DST-PORT,443),(NETWORK,UDP)),REJECT",
        "RULE-SET,ADBlock,广告拦截",
        "RULE-SET,AdditionalFilter,广告拦截",
        "RULE-SET,SogouInput,搜狗输入法",
        "RULE-SET,SteamFix,Steam 下载",
        "DOMAIN-SUFFIX,steamcontent.com,Steam 下载",
        "GEOSITE,STEAM@CN,Steam 下载",
        `RULE-SET,GoogleFCM,${PROXY_GROUPS.DIRECT}`,
        directSites.map(tag => `GEOSITE,${tag},${PROXY_GROUPS.DIRECT}`),
        "RULE-SET,TruthSocial,Truth Social",
        "RULE-SET,Crypto,Crypto",
        "RULE-SET,EHentai,E-Hentai",
        "RULE-SET,Pixiv,Pixiv",
        "GEOSITE,PIXIV,Pixiv",
        "RULE-SET,TikTok,TikTok",
        "GEOSITE,TIKTOK,TikTok",
        "GEOSITE,BAHAMUT,Bahamut",
        "GEOSITE,BILIBILI,Bilibili",
        "GEOSITE,PIKPAK,PikPak",
        services.map(({ tag, name }) => `GEOSITE,${tag},${name}`),
        "RULE-SET,StaticResources,静态资源",
        "RULE-SET,CDNResources,静态资源",
        "RULE-SET,AdditionalCDNResources,静态资源",
        `GEOSITE,GFW,${PROXY_GROUPS.SELECT}`,
        `GEOSITE,CN,${PROXY_GROUPS.DIRECT}`,
        "GEOIP,NETFLIX,Netflix,no-resolve",
        "GEOIP,TELEGRAM,Telegram,no-resolve",
        "GEOIP,TWITTER,Twitter,no-resolve",
        "GEOIP,FACEBOOK,Meta,no-resolve",
        `GEOIP,CN,${PROXY_GROUPS.DIRECT},no-resolve`,
        "DST-PORT,22,SSH(22端口)",
        `MATCH,${PROXY_GROUPS.SELECT}`,
    );
}

const snifferConfig = {
    "sniff": {
        "TLS": {
            "ports": [443, 8443],
        },
        "HTTP": {
            "ports": [80, 8080, 8880],
        },
        "QUIC": {
            "ports": [443, 8443],
        }
    },
    "override-destination": false,
    "enable": true,
    "force-dns-mapping": true,
    "skip-domain": [
        "Mijia Cloud",
        "dlg.io.mi.com",
        "+.push.apple.com"
    ]
};

function buildDnsConfig() {
    const domestic = [
        "https://223.5.5.5/dns-query",
        "https://1.12.12.12/dns-query",
    ];
    const overseas = [
        `https://1.1.1.1/dns-query#${PROXY_GROUPS.SELECT}`,
        `https://8.8.8.8/dns-query#${PROXY_GROUPS.SELECT}`,
    ];
    const domesticSites = ["steam@cn", ...directSites.map(tag => tag.toLowerCase())];
    const config = {
        "enable": true,
        "ipv6": ipv6Enabled,
        "enhanced-mode": fakeIPEnabled ? "fake-ip" : "redir-host",
        "cache-algorithm": "arc",
        "prefer-h3": false,
        // 节点域名必须能在代理建立前解析。
        "default-nameserver": domestic,
        "proxy-server-nameserver": domestic,
        "proxy-server-nameserver-policy": { "geosite:private": "system" },
        "direct-nameserver": domestic,
        "direct-nameserver-follow-policy": true,
        "nameserver": overseas,
        "nameserver-policy": {
            "geosite:private": "system",
            "rule-set:SteamFix": domestic,
            "+.steamcontent.com": domestic,
            [`geosite:${domesticSites.join(",")}`]: domestic,
            "geosite:gfw,category-ai-!cn": overseas,
            "geosite:cn": domestic,
        },
    };

    if (fakeIPEnabled) {
        config["fake-ip-filter"] = [
            "geosite:private",
            "geosite:connectivity-check",
            "geosite:cn",
            ...domesticSites.map(tag => `geosite:${tag}`),
            "rule-set:SteamFix",
            "+.steamcontent.com",
            ...snifferConfig["skip-domain"],
            "dig.io.mi.com",
            "localhost.ptlogin2.qq.com",
            "+.icloud.com",
            "+.pool.ntp.org",
            "time.*.com",
            "time.*.gov",
            "+.stun.*.*",
            "+.stun.*.*.*",
        ];
    }

    return config;
}

const geoxURL = {
    "geoip": "https://cdn.jsdelivr.net/gh/Loyalsoldier/v2ray-rules-dat@release/geoip.dat",
    "geosite": "https://cdn.jsdelivr.net/gh/Loyalsoldier/v2ray-rules-dat@release/geosite.dat",
    "mmdb": "https://cdn.jsdelivr.net/gh/Loyalsoldier/geoip@release/Country.mmdb",
    "asn": "https://cdn.jsdelivr.net/gh/Loyalsoldier/geoip@release/GeoLite2-ASN.mmdb"
};

const lowCostPattern = "(?:^|[^0-9.])0\\.[0-5]|低倍率|省流|大流量|实验性";
const landingPattern = "家宽|家庭|商宽|商业宽带|星链|Starlink|落地";

// 缩写可紧邻编号或 IEPL，但不能命中 Singapore 中的 IN 等单词片段。
function regionPattern(code, names) {
    return `${names}|(?:^|[^a-z]|IEPL)(?:${code})(?:$|[^a-z]|IEPL)`;
}

const countriesMeta = {
    "香港": {
        pattern: regionPattern("HK|HKG", "港|Hong ?Kong|九龙|Kowloon|新界|沙田|荃湾|葵涌|🇭🇰"),
        iepl: true,
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Hong_Kong.png"
    },
    "澳门": {
        pattern: regionPattern("MO", "澳门|Macau|🇲🇴"),
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Macao.png"
    },
    "台湾": {
        pattern: regionPattern("TW|TWN|TPE|ROC", "台|新北|彰化|Taiwan|🇹🇼|🇼🇸"),
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Taiwan.png"
    },
    "新加坡": {
        pattern: regionPattern("SG|SGP|SIN", "新加坡|坡|狮城|Singapore|🇸🇬"),
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Singapore.png"
    },
    "日本": {
        pattern: regionPattern("JP|JPN|NRT|HND|KIX|TYO|OSA", "日本|川日|东京|大阪|泉日|埼玉|沪日|深日|关西|Kansai|Japan|🇯🇵"),
        iepl: true,
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Japan.png"
    },
    "韩国": {
        pattern: regionPattern("KR|KOR|ICN", "Korea|首尔|春川|Chuncheon|韩|韓|🇰🇷"),
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Korea.png"
    },
    "美国": {
        pattern: regionPattern(
            "US|USA|JFK|EWR|IAD|ATL|ORD|MIA|NYC|LAX|SFO|SEA|DFW|SJC",
            "美|波特兰|达拉斯|俄勒冈|凤凰城|费利蒙|硅谷|拉斯维加斯|洛杉矶|圣何塞|圣克拉拉|西雅图|芝加哥|纽约|亚特兰大|迈阿密|华盛顿|United ?States|America|🇺🇸",
        ),
        excludePattern: "美属|亚美尼亚|圣多美|普林西比",
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/United_States.png"
    },
    "加拿大": {
        pattern: regionPattern("CA|CAN|YVR|YYZ|YUL", "加拿大|渥太华|温哥华|卡尔加里|蒙特利尔|Montreal|Canada|🇨🇦"),
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Canada.png"
    },
    "英国": {
        pattern: regionPattern("UK|GBR|LHR|MAN", "英国|United Kingdom|伦敦|London|曼彻斯特|Manchester|Britain|England|🇬🇧"),
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/United_Kingdom.png"
    },
    "澳大利亚": {
        pattern: regionPattern("AU|AUS", "澳洲|澳大利亚|Australia|🇦🇺"),
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Australia.png"
    },
    "德国": {
        pattern: regionPattern("DE|DEU|MUC", "德国|德|柏林|法兰克福|慕尼黑|Munich|Germany|🇩🇪"),
        excludePattern: "瓜德罗普",
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Germany.png"
    },
    "法国": {
        pattern: regionPattern("FR|FRA|CDG|MRS", "法国|法|巴黎|马赛|Marseille|France|🇫🇷"),
        excludePattern: "法兰克福|法属|布基纳法索|法罗",
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/France.png"
    },
    "俄罗斯": {
        pattern: regionPattern("RU", "俄罗斯|俄|Russia|🇷🇺"),
        excludePattern: "俄勒冈|埃塞俄比亚|白俄罗斯",
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Russia.png"
    },
    "泰国": {
        pattern: regionPattern("TH", "泰国|泰|Thailand|🇹🇭"),
        excludePattern: "巴泰",
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Thailand.png"
    },
    "印度": {
        pattern: regionPattern("IN", "印度|India|🇮🇳"),
        excludePattern: "印度洋",
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/India.png"
    },
    "马来西亚": {
        pattern: regionPattern("MY", "马来西亚|马来|Malaysia|🇲🇾"),
        icon: "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Malaysia.png"
    },
};

function ieplGroupName(country) {
    return `${country} IEPL ${NODE_SUFFIX}`;
}

function nodeGroupOptions(type) {
    if (type === "select") return { type };
    const options = { type, url: PING_URL, interval: 60 };
    if (type === "load-balance") {
        return { ...options, strategy: "sticky-sessions" };
    }
    return { ...options, tolerance: 20, lazy: false };
}

function buildCountryProxyGroups(proxies) {
    const exclude = landing ? `${lowCostPattern}|${landingPattern}` : lowCostPattern;
    const filters = [];
    for (const [country, { pattern, icon, iepl, excludePattern }] of Object.entries(countriesMeta)) {
        const regionExclude = excludePattern ? `${exclude}|${excludePattern}` : exclude;
        filters.push({
            name: `${country}${NODE_SUFFIX}`,
            icon,
            include: new RegExp(pattern, "i"),
            exclude: new RegExp(iepl ? `${regionExclude}|IEPL` : regionExclude, "i"),
        });
        if (iepl) {
            filters.push({
                name: ieplGroupName(country),
                icon,
                include: new RegExp(`^(?=.*IEPL).*(?:${pattern})`, "i"),
                exclude: new RegExp(regionExclude, "i"),
            });
        }
    }

    // 沿用订阅中的地区出现顺序，阈值仅统计实际能进入该组的节点。
    const counts = new Map();
    for (const { name } of proxies) {
        for (const filter of filters) {
            if (filter.include.test(name) && !filter.exclude.test(name)) {
                counts.set(filter, (counts.get(filter) || 0) + 1);
            }
        }
    }

    const groups = [];
    for (const [{ name, icon, include, exclude }, count] of counts) {
        if (count < countryThreshold) continue;
        groups.push({
            name,
            icon,
            "include-all": true,
            "filter": `(?i)${include.source}`,
            "exclude-filter": `(?i)${exclude.source}`,
            ...nodeGroupOptions(groupType),
        });
    }

    return groups;
}

function buildProxyGroups({
    landing,
    countryGroupNames,
    countryProxyGroups,
    lowCost,
    defaultProxies,
    defaultProxiesDirect,
    defaultSelector,
    defaultFallback
}) {
    // 查看是否有特定地区的节点
    const hasTW = countryGroupNames.includes("台湾节点");
    const hongKongGroups = ["香港节点", ieplGroupName("香港")].filter(name => countryGroupNames.includes(name));
    const hasUS = countryGroupNames.includes("美国节点");
    const aiProxies = ["AI", ...defaultProxies];

    return [
        {
            "name": PROXY_GROUPS.SELECT,
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Proxy.png",
            "type": "select",
            "proxies": defaultSelector
        },
        {
            "name": PROXY_GROUPS.MANUAL,
            "icon": "https://cdn.jsdelivr.net/gh/shindgewongxj/WHATSINStash@master/icon/select.png",
            "include-all": true,
            "type": "select"
        },
        (landing) ? {
            "name": "前置代理",
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Area.png",
            "type": "select",
            "include-all": true,
            "exclude-filter": `(?i)${landingPattern}`,
            // 手动选择和故障转移都可能指回落地节点。
            "proxies": buildList(countryGroupNames, lowCost && PROXY_GROUPS.LOW_COST, "DIRECT"),
        } : null,
        (landing) ? {
            "name": PROXY_GROUPS.LANDING,
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Airport.png",
            "type": "select",
            "include-all": true,
            "filter": `(?i)${landingPattern}`,
        } : null,
        {
            "name": PROXY_GROUPS.FALLBACK,
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Bypass.png",
            "type": "fallback",
            "url": PING_URL,
            "proxies": defaultFallback,
            "interval": 180,
            "tolerance": 20,
            "lazy": false
        },
        {
            "name": "静态资源",
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Cloudflare.png",
            "type": "select",
            "proxies": defaultProxies,
        },
        ...services.map(({ name, icon = name, ai }) => ({
            name,
            icon: `https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/${icon}.png`,
            type: "select",
            proxies: ai ? aiProxies : defaultProxies,
        })),
        {
            "name": "Steam 下载",
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Download.png",
            "type": "select",
            "proxies": defaultProxiesDirect,
        },
        {
            "name": "Bilibili",
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/bilibili.png",
            "type": "select",
            "proxies": hasTW && hongKongGroups.length
                ? [PROXY_GROUPS.DIRECT, "台湾节点", ...hongKongGroups]
                : defaultProxiesDirect,
        },
        {
            "name": "TikTok",
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/TikTok.png",
            "type": "select",
            "proxies": defaultProxies
        },
        {
            "name": "E-Hentai",
            "icon": `${REPO_CDN}/icons/Ehentai.png`,
            "type": "select",
            "proxies": defaultProxies
        },
        {
            "name": "Pixiv",
            "icon": `${REPO_CDN}/icons/Pixiv.png`,
            "type": "select",
            "proxies": defaultProxies
        },
        {
            "name": "PikPak",
            "icon": `${REPO_CDN}/icons/PikPak.png`,
            "type": "select",
            "proxies": defaultProxies
        },
        {
            "name": "Truth Social",
            "icon": `${REPO_CDN}/icons/TruthSocial.png`,
            "type": "select",
            "proxies": (hasUS) ? ["美国节点", PROXY_GROUPS.SELECT, PROXY_GROUPS.MANUAL] : defaultProxies
        },
        {
            "name": "Bahamut",
            "icon": "https://cdn.jsdmirror.com/gh/Koolson/Qure@master/IconSet/Color/Bahamut.png",
            "type": "select",
            "proxies": (hasTW) ? ["台湾节点", PROXY_GROUPS.SELECT, PROXY_GROUPS.MANUAL, PROXY_GROUPS.DIRECT] : defaultProxies
        },
        {
            "name": "Crypto",
            "icon": "https://cdn.jsdmirror.com/gh/Koolson/Qure@master/IconSet/Color/Cryptocurrency_3.png",
            "type": "select",
            "proxies": defaultProxies
        },
        {
            "name": "SSH(22端口)",
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Server.png",
            "type": "select",
            "proxies": defaultProxies
        },
        {
            "name": "搜狗输入法",
            "icon": `${REPO_CDN}/icons/Sougou.png`,
            "type": "select",
            "proxies": [
                PROXY_GROUPS.DIRECT, "REJECT"
            ]
        },
        {
            "name": PROXY_GROUPS.DIRECT,
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Direct.png",
            "type": "select",
            "proxies": [
                "DIRECT", PROXY_GROUPS.SELECT
            ]
        },
        {
            "name": "广告拦截",
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/AdBlack.png",
            "type": "select",
            "proxies": [
                "REJECT", "REJECT-DROP",  PROXY_GROUPS.DIRECT
            ]
        },
        (lowCost) ? {
            "name": PROXY_GROUPS.LOW_COST,
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Lab.png",
            ...nodeGroupOptions(groupType),
            "include-all": true,
            "filter": `(?i)${lowCostPattern}`,
            ...(landing && { "exclude-filter": `(?i)${landingPattern}` }),
        } : null,
        ...countryProxyGroups
    ].filter(Boolean); // 过滤掉 null 值
}

function main(config) {
    const resultConfig = { proxies: config.proxies };
    if (config["proxy-providers"]) resultConfig["proxy-providers"] = config["proxy-providers"];
    // 解析地区与低倍率信息
    const providers = Object.values(config["proxy-providers"] || {});
    const proxies = buildList(config.proxies, ...providers.map(provider => provider.payload));
    const countryProxyGroups = buildCountryProxyGroups(proxies);
    const countryGroupNames = countryProxyGroups.map(group => group.name);
    const lowCostRegex = new RegExp(lowCostPattern, "i");
    const landingRegex = new RegExp(landingPattern, "i");
    const lowCost = proxies.some(({ name }) =>
        lowCostRegex.test(name) && !(landing && landingRegex.test(name)),
    );

    // 构建基础数组
    const {
        defaultProxies,
        defaultProxiesDirect,
        defaultSelector,
        defaultFallback
    } = buildBaseLists({ landing, lowCost, countryGroupNames });

    // 生成代理组
    const proxyGroups = buildProxyGroups({
        landing,
        countryGroupNames,
        countryProxyGroups,
        lowCost,
        defaultProxies,
        defaultProxiesDirect,
        defaultSelector,
        defaultFallback
    });
    
    // 完整书写 Global 代理组以确保兼容性
    const globalProxies = proxyGroups.map(item => item.name);  
    proxyGroups.push(
        {
            "name": "GLOBAL",
            "icon": "https://cdn.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Global.png",
            "include-all": true,
            "type": "select",
            "proxies": globalProxies
        }
    );

    const finalRules = buildRules({ quicEnabled });

    if (fullConfig) Object.assign(resultConfig, {
        "mixed-port": 7890,
        "redir-port": 7892,
        "tproxy-port": 7893,
        "routing-mark": 7894,
        "allow-lan": true,
        "ipv6": ipv6Enabled,
        "mode": "rule",
        "unified-delay": true,
        "tcp-concurrent": true,
        "find-process-mode": "strict",
        "log-level": "info",
        "geodata-loader": "memconservative",
        "external-controller": ":9999",
        "disable-keep-alive": !keepAliveEnabled,
        "profile": {
            "store-selected": true,
            "store-fake-ip": fakeIPEnabled,
        }
    });

    Object.assign(resultConfig, {
        "proxy-groups": proxyGroups,
        "rule-providers": ruleProviders,
        "rules": finalRules,
        "sniffer": snifferConfig,
        "dns": buildDnsConfig(),
        "geodata-mode": true,
        "geox-url": geoxURL,
    });

    return resultConfig;
}
