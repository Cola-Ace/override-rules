## Mihomo / Sub-Store 覆写规则

本仓库基于 [powerfullz/override-rules](https://github.com/powerfullz/override-rules)，适用于 Mihomo 和 Sub-Store。脚本根据订阅中的节点生成地区策略组，支持按服务选择出口、国内外 DNS 分流和链式代理。

规则来源包括本仓库的 [ruleset](ruleset/)、[SukkaW/Surge](https://github.com/SukkaW/Surge)、[Cats-Team/AdRules](https://github.com/Cats-Team/AdRules) 和 [Loyalsoldier/v2ray-rules-dat](https://github.com/Loyalsoldier/v2ray-rules-dat)。

### 使用方法

**Clash Party/Sparkle**

1.  复制本仓库的脚本地址 `https://raw.githubusercontent.com/Cola-Ace/override-rules/refs/heads/main/convert.js`，也可以使用 `https://cdn.jsdelivr.net/gh/Cola-Ace/override-rules@main/convert.js`。
2.  打开 Clash Party → 左侧「覆写」→ 粘贴上述链接导入。
3.  打开「订阅管理」→ 目标订阅右上角三个点 → 「编辑信息」→ 选择该覆写脚本 → 保存。
4.  Clash Party 不支持给脚本传入参数，如果需要传入参数，请使用集成的 Substore。

需要注意，Clash Party 在默认设置下还会接管 DNS 和 SNI（域名嗅探），需要手动在设置中关闭「控制 DNS 设置」和「控制域名嗅探」两个选项。

**SubStore**

参考[最速 Substore 订阅管理指南](https://blog.l3zc.com/2025/03/clash-subscription-convert/)。

在脚本链接末尾追加参数即可启用链式代理和 Fake IP。

```
https://raw.githubusercontent.com/Cola-Ace/override-rules/refs/heads/main/convert.js#landing=true&fakeip=true
```

多个参数用 `&` 分隔。例如，`convert.js#grouptype=0&threshold=2` 会为至少有两个可用节点的地区生成手动选择组。

目前支持的参数：

*   `grouptype`：设置地区、IEPL 和低倍率组的模式。用 `0` 手动选择、`1` 自动测速（默认）、`2` 负载均衡（`sticky-sessions`）。
*   `loadbalance`：兼容已有订阅链接。省略 `grouptype` 或取值无效时，`true` 使用负载均衡，`false` 使用自动测速。
*   `landing`：启用落地节点功能（如机场家宽/星链/落地分组，默认 false）
*   `ipv6`：启用 IPv6 支持（默认 false）
*   `full`：生成完整配置（适合纯内核启动，默认 false）
*   `keepalive`：启用 TCP Keep Alive（默认 false）[^fn2]
*   `fakeip`：启用 `fake-ip` 模式（默认 false，使用 `redir-host`）
*   `quic`：允许公网 UDP 443 流量（默认 false，局域网直连优先）
*   `threshold`：生成地区组所需的最少可用节点数（默认 0）。香港和日本的 IEPL 节点单独计数，低倍率节点和启用 `landing` 后的落地节点单独分组。

通过 `$arguments` 传入参数。布尔开关支持 `true`、`false`、`1` 和 `0`，`threshold` 使用整数。地区统计使用脚本执行时可见的 `proxies` 和 `proxy-providers` 中的 `payload`。由内核稍后加载的节点可以在「手动选择」和匹配的已有地区组中使用。

[^fn2]: 无特殊需求不要启用，否则会造成[移动设备异常耗电问题](https://github.com/vernesong/OpenClash/issues/2614)。

**Clash Verge 系**

直接复制需要的 YAML 格式覆写粘贴到覆写规则部分（无法自动更新）。

### 分流与 DNS

香港和日本的普通节点与 IEPL 节点分别成组。节点名中的 `IEPL` 可放在地区标记前后，大小写均可。例如，`IEPL Kowloon 01` 和 `沙田 iepl 02` 进入「香港 IEPL 节点」，`NRT IEPL 01` 和 `IEPL 关西 02` 进入「日本 IEPL 节点」。

规则从上到下匹配。局域网域名和私有 IP 优先直连，其后依次处理公网 UDP 443 开关、广告过滤、直连例外、服务分组和通用 CDN。GeoIP 规则只匹配已有的目标 IP，未命中的流量交给「选择代理」。

| 策略组 | 默认行为 |
| :--- | :--- |
| OpenAI、Claude、Gemini、GitHub Copilot | 跟随「AI」，可为单个服务指定地区。其他海外 AI 服务由「AI」处理。 |
| GitHub、Docker、OneDrive、Microsoft、Google、Apple | 各自跟随「选择代理」。Google Play 国内下载、FCM、微软及苹果国内服务优先直连。 |
| Telegram、Discord、Twitter、Meta | 分组选择出口。Meta 覆盖 Facebook、Instagram 和 WhatsApp。 |
| Pixiv | 默认跟随「选择代理」。可单独选择「日本 IEPL 节点」「香港 IEPL 节点」等可用地区组。 |
| Bilibili | 默认直连。同时有台湾组和任一香港组时，可切换到「台湾节点」及实际生成的「香港节点」「香港 IEPL 节点」。其他情况下可从全部可用地区中选择。 |
| YouTube、Netflix、Disney+、Twitch、Spotify | 服务专属域名优先于通用静态资源规则，视频与图片可跟随对应服务。 |
| Steam、Steam 下载 | 商店和社区跟随「Steam」。下载域名、国内节点和 SteamFix 规则默认直连，可在「Steam 下载」中切换。 |

两种 DNS 模式使用相同的上游策略。局域网域名交给系统 DNS。国内域名、Steam 下载和代理节点域名使用阿里 DNS 与 DNSPod 的直连 DoH。其他域名通过「选择代理」向 Cloudflare 和 Google 发起 DoH 查询，因此海外解析依赖该组的可用出口。

默认使用 `redir-host`。启用 `fakeip=true` 后，局域网、国内域名、网络连通性检测、Steam 下载及常用 NTP 和 STUN 域名返回真实 IP。启用 `full=true` 时，内核还会持久化 Fake IP 映射。

### 关于各 Mihomo 客户端覆盖 GeoIP/GeoSite 下载地址的说明

这覆写规则大量引用了 Loyalsoldier/v2ray-rules-dat，大多数 Mihomo 客户端都会覆写 GeoIP/GeoSite 数据库资源链接，为了获得更好的分流体验，建议手动修改客户端内的覆写设置。以 Mihomo Party 为例，点击侧栏中的「外部资源」，分别将资源链接替换为以下值：

| 项目 | 链接 |
| :--- | :--- |
| GeoIP 数据库 | `https://cdn.jsdelivr.net/gh/Loyalsoldier/v2ray-rules-dat@release/geoip.dat` |
| GeoSite 数据库 | `https://cdn.jsdelivr.net/gh/Loyalsoldier/v2ray-rules-dat@release/geosite.dat` |
| MMDB 数据库 | `https://cdn.jsdelivr.net/gh/Loyalsoldier/geoip@release/Country.mmdb` |
| ASN 数据库 | `https://cdn.jsdelivr.net/gh/Loyalsoldier/geoip@release/GeoLite2-ASN.mmdb` |

### 关于部分特殊代理组的说明

**静态资源**用于通用 CDN 和对象存储域名。可以为这个组选择低倍率节点，以节省订阅流量。已匹配专属策略的资源（如 Spotify 封面、GitHub 下载）跟随对应服务。[^fn1]

[^fn1]: 来源：[我有特别的 Surge 配置和使用技巧](https://blog.skk.moe/post/i-have-my-unique-surge-setup/)

**搜狗输入**：这代理组默认放行，作用是避免搜狗输入法将你输入的每一个字符自动收集并通过`get.sogou.com/q`等域名回传。隐私担忧者可以将其设置为`REJECT`，开启后会影响搜狗输入法账号同步、词库更新、问题反馈，但语音输入等其他功能可以正常使用。

### 关于链式代理的说明

若有链式代理需求，直接在 JS 链接后加 `landing=true` 参数即可（例如：`convert.js#landing=true`）。这样会新增「落地节点」和「前置代理」两个代理组，其中「落地节点」会自动匹配名称包含「家宽」「家庭」「商宽」「落地」「Starlink/星链」等关键词的节点，其他诸如「香港节点」等国家分组会自动剔除这些落地节点。需要被链式代理的落地节点请在你的订阅里为该节点配置 `dialer-proxy: "前置代理"`，示例：

```yaml
proxies:
  - name: '香港 HGC NAT 商宽落地'
    type: ss
    server: example.com
    port: 6666
    cipher: aes-256-gcm
    password: goodpassword
    dialer-proxy: "前置代理"
```

### 关于自动生成的 YAML 格式覆写

除了直接引用 convert.js 动态覆写，你也可以使用仓库中预先生成好的 YAML 格式覆写——它们都放在 yamls/ 目录里，由 GitHub Actions 在每次推送后自动重新生成、覆盖。适用于诸如 Clash Verge 等不支持 JS 覆写的客户端和转换服务。

文件名前缀对应三种分组模式。手动选择使用 `gt-0`，自动测速使用 `lb-0`，负载均衡使用 `lb-1`。

```
config_{gt-0|lb-0|lb-1}_landing-{0|1}_ipv6-{0|1}_full-{0|1}_keepalive-{0|1}_fakeip-{0|1}.yaml
```

示例（开启 full，其余关闭）：

```
https://raw.githubusercontent.com/Cola-Ace/override-rules/refs/heads/main/yamls/config_lb-0_landing-0_ipv6-0_full-1_keepalive-0_fakeip-0.yaml
```

静态 YAML 通过 `yaml_generator/fake_proxies.json` 预设常用地区组，`quic` 和 `threshold` 使用默认值。需要根据实际订阅动态生成地区组或自定义这两个参数时，请使用 JS 覆写。

### 本地生成 YAML 文件

```shell
pnpm install
pnpm run generate
```
