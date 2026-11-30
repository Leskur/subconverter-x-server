# subconverter-x API 文档

## 目录

- [订阅转换](#订阅转换)
- [健康检查](#健康检查)
- [管理元信息](#管理元信息)
- [自定义规则](#自定义规则)
- [自定义规则集](#自定义规则集)
- [通用输出设置](#通用输出设置)
- [认证](#认证)
- [支持的客户端](#支持的客户端)
- [客户端 × 协议能力](#客户端--协议能力)
- [支持的代理类型](#支持的代理类型)
- [环境变量](#环境变量)

---

## 订阅转换

### `GET /sub`

获取订阅链接并转换为目标客户端格式。

**Query 参数**

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `url` | string | 是 | 订阅链接 |
| `target` | string | 否 | 强制指定**输出客户端**（决定返回 Clash/Surge/… 哪种格式），优先级高于 User-Agent 自动检测 |
| `ua` | string | 否 | 拉取订阅链接时使用的 User-Agent（覆盖入站 UA；部分机场按 UA 返回不同内容） |
| `filename` / `title` | string | 否 | 订阅显示名；写入 `Profile-Title` 与 `Content-Disposition`。未传时默认取上游订阅 URL 的域名（如 `jmssub.net`；去 `www.`；IP 上游则为 `subscription`） |

**请求头**

| Header | 说明 |
|---|---|
| `User-Agent` | ① 未传 `target` 时用于自动检测输出客户端；② 未传 `ua` 时原样转发拉取订阅链接 |

**`target` 可选值**

| 值 | 客户端 |
|---|---|
| `clash` / `mihomo` / `clash.meta` / `meta` / `shadowrocket` / `shadow-rocket` | Clash / Clash Meta / Mihomo；Shadowrocket 家屏订阅也映射到此 |
| `surge` | Surge（Surge INI）；若要用 Surge 风格 Config，请显式指定 |
| `surfboard` | Surfboard |
| `loon` | Loon |
| `quanx` / `quantumult` / `quantumult x` | Quantumult X |

**响应**

- **200**：转换后的配置内容，`Content-Type` 取决于目标格式
  - Clash：`application/yaml; charset=utf-8`
  - Surge / Surfboard / Loon / QuanX：`text/plain; charset=utf-8`
- **400**：错误信息（JSON）
- **405**：方法不允许

**示例**

```bash
# 自动检测客户端（通过 UA）
curl -H "User-Agent: ClashMetaForAndroid/2.11.29.Meta" \
  "http://localhost:15500/sub?url=https://example.com/sub"

# 强制指定目标为 clash
curl "http://localhost:15500/sub?url=https://example.com/sub&target=clash"

# 强制指定目标为 surfboard
curl "http://localhost:15500/sub?url=https://example.com/sub&target=surfboard"

# 自定义拉取订阅时的 User-Agent
curl "http://localhost:15500/sub?url=https://example.com/sub&target=clash&ua=clash-verge/v2.5.1"
```

**行为说明**

- 若无法识别输出客户端（未传 `target` 且 UA 无法匹配），后端将**原样透传**订阅链接内容（不转换）
- 拉取上游使用 `ua` 或入站 UA；解析失败时不会自动切换 UA 重试
- Clash YAML → Clash 输出直接保留原始节点对象，避免 TLS、gRPC、WebSocket、Reality、插件等高级字段丢失；其他客户端仍使用各自的节点转换模型
- 支持纯 `proxy-providers` 的 Clash 配置；服务端不展开远程 Provider，由 Clash/Mihomo 客户端加载。该类配置没有可转换的本地节点时，不能输出为其他客户端格式
- 完整 Clash 源配置默认保留分组、规则、DNS 和测速参数；不会向已有源分组注入 `AUTO` 或全部节点，也不会用内置默认值覆盖上游设置
- 已保存的 `rules.yaml` 按合并模式处理源规则；`output-settings.yaml` 只覆盖明确保存的字段。旧文件里已有的字段仍视为显式覆盖
- URI/Base64 节点列表，以及未提供 `proxy-groups` 和 `rules` 的节点/Provider YAML，补充默认模板、分组和规则；Provider 默认组通过 `use` 引入对应集合
- Clash 输出前检查节点/分组重名、静态引用缺失、Provider/规则集合/子规则引用和静态引用循环；发现问题返回 400。该检查不替代 Mihomo 协议参数校验，也不加载远程集合
- 输出前按客户端能力表过滤不支持的协议；`raw`（未知类型）仅在 Clash 输出中保留

**Clash 更新间隔**

Clash 转换响应使用 `profile-update-interval` 响应头提示订阅更新间隔，单位为整数小时（由秒向上取整，至少 1 小时）。`auto` 对应 `12`。是否自动更新取决于客户端是否支持该响应头及其本地设置。不会再向 YAML 写入非 Mihomo 内核配置项 `profile.auto-update-interval`。

---

## 健康检查

### `GET /health`

**响应**

```json
{
  "ok": true,
  "service": "subconverter-x"
}
```

---

## 管理元信息

### `GET /api/admin/meta`

**响应**

```json
{
  "service": "subconverter-x",
  "version": "0.0.1",
  "authEnabled": true
}
```

- `authEnabled`：当前是否启用了管理鉴权（环境变量 `ADMIN_TOKEN` 或自动生成的 token）

---

## 自定义规则

### `GET /api/rules`

获取当前自定义规则配置。

**响应**

```json
{
  "rules": [
    "DOMAIN-SUFFIX,google.com,PROXY",
    "GEOIP,CN,DIRECT",
    "MATCH,PROXY"
  ],
  "rulesMerge": "replace"
}
```

- `rulesMerge`：规则合并模式
  - `replace`：替换上游规则
  - `prepend`：插入到上游规则之前
  - `append`：追加到上游规则之后；合并后的 `MATCH` 规则放到末尾

Clash 完整配置在没有 `rules.yaml` 时保留源规则，`GET /api/rules` 返回的内置默认值不会自动覆盖它。保存后开始按上述模式覆盖；`POST /api/rules/reset` 删除覆盖配置，恢复源规则优先。节点列表没有分流配置时使用内置默认规则。

---

### `PUT /api/rules`

保存自定义规则配置。**需要认证**。

**请求体**

```json
{
  "rules": [
    "DOMAIN-SUFFIX,google.com,PROXY",
    "GEOIP,CN,DIRECT"
  ],
  "rulesMerge": "replace"
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `rules` | string[] | 否 | 规则列表 |
| `rulesMerge` | string | 否 | 合并模式：`replace` / `prepend` / `append` |

**响应**

```json
{
  "rules": [...],
  "rulesMerge": "replace"
}
```

---

## 自定义规则集

自定义规则集是管理端的**预设库**：前端插入规则时会把条目内联进 `/api/rules`，**不参与** `/sub` 转换管道。  
转换时仍会展开规则行里的远端引用 `rule-set:<url>,<policy>`（见 `expandRulesetRefs`）。

### `GET /api/rulesets`

获取所有自定义规则集。

**响应**

```json
[
  {
    "id": "rule-001",
    "name": "广告拦截",
    "rules": [
      { "type": "DOMAIN-SUFFIX", "content": "doubleclick.net", "policy": "REJECT" }
    ],
    "createdAt": 1719024000000
  }
]
```

---

### `PUT /api/rulesets`

保存自定义规则集列表（整体替换）。**需要认证**。

**请求体**

```json
[
  {
    "id": "rule-001",
    "name": "广告拦截",
    "rules": [
      { "type": "DOMAIN-SUFFIX", "content": "doubleclick.net", "policy": "REJECT" }
    ],
    "createdAt": 1719024000000
  }
]
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 规则集唯一标识 |
| `name` | string | 是 | 规则集名称 |
| `rules` | object[] | 是 | 规则列表 |
| `rules[].type` | string | 是 | 规则类型，如 `DOMAIN-SUFFIX`、`IP-CIDR` 等 |
| `rules[].content` | string | 是 | 规则内容 |
| `rules[].policy` | string | 是 | 策略，如 `PROXY`、`DIRECT`、`REJECT` |
| `createdAt` | number | 是 | 创建时间戳（毫秒） |

**响应**：同请求体，返回保存后的完整列表。

---

## 通用输出设置

跨客户端共享的输出默认值，存储在 `output-settings.yaml`。  
未支持该字段的客户端会自动忽略。订阅自动更新间隔仍使用 `/api/subscription`。

对于 Clash 源配置，仅文件中明确保存的字段覆盖上游值；未保存的字段保留源设置。部分更新只持久化已提交的字段，并保留之前已保存的字段，不会把其他内置默认值一起写成覆盖项。旧版本生成的文件中已有的字段继续视为显式设置。`GET` 仍返回包含内置默认值的完整设置供管理界面展示，`POST /api/output-settings/reset` 清除覆盖项。

### `GET /api/output-settings`

获取当前设置。

**响应示例**

```json
{
  "urlTestUrl": "http://cp.cloudflare.com/generate_204",
  "urlTestInterval": 300,
  "skipProxy": "127.0.0.1, 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, localhost, *.local",
  "dnsServer": "223.5.5.5, 119.29.29.29"
}
```

| 字段 | 说明 | 主要生效客户端 |
|---|---|---|
| `urlTestUrl` | AUTO 组测速地址 | Clash / Surge / Surfboard / Loon / QuanX |
| `urlTestInterval` | 测速间隔（秒，≥60） | 同上 |
| `skipProxy` | 绕过列表（Surge/Surfboard/Loon: skip-proxy；QuanX: excluded_routes，仅 CIDR） | Surge / Surfboard / Loon / QuanX |
| `dnsServer` | DNS 服务器（默认阿里 + 腾讯） | Clash nameserver / QuanX `[dns]` / 其余 `dns-server` |

### `PUT /api/output-settings`

部分更新设置。**需要认证**。

### `GET /api/output-settings/default`

获取内置默认值。

### `POST /api/output-settings/reset`

删除用户配置并恢复默认。**需要认证**。

---

## 认证

管理写接口（`PUT` / `POST`，如规则、规则集、订阅设置、输出设置）需要：

```
Authorization: Bearer <token>
```

Token 来源：

1. 环境变量 `ADMIN_TOKEN`（优先）
2. 未设置时，首次启动自动生成，写入应用数据目录的 `config.yaml`，并在控制台打印

`GET /api/admin/meta` 的 `authEnabled` 表示当前是否已启用上述鉴权。

---

## 支持的客户端

| ClientType | 输出格式 | 说明 |
|---|---|---|
| `clash` | YAML | Clash / Clash Meta / Mihomo；`shadowrocket` / `shadow-rocket` 别名映射到此（家屏订阅） |
| `surge` | INI | Surge 配置格式 |
| `surfboard` | INI | Surfboard（Surge 风格 `[Proxy]`，含 VLESS） |
| `loon` | INI | Loon |
| `quanx` | INI | Quantumult X |

---

## 客户端 × 协议能力

以 `src/core/capabilities.ts` 为准；不在表中的协议会在输出前过滤。

| ClientType | shadowsocks | vmess | trojan | hysteria2 | vless | raw |
|---|---|---|---|---|---|---|
| `clash` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `surge` | ✓ | ✓ | ✓ | ✓ | | |
| `surfboard` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `loon` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `quanx` | ✓ | ✓ | ✓ | ✓ | ✓ | |

> `surge` 不含 VLESS：商店版仍为 Surge 5，手册标注 VLESS 需 iOS 6.0+ / Mac 6.12+。Shadowrocket 家屏订阅走 `clash` YAML；若需要 Surge 风格 Config，请显式 `target=surge`。

---

## 支持的代理类型

| ProxyType | 说明 |
|---|---|
| `vless` | VLESS |
| `shadowsocks` | Shadowsocks / SS |
| `trojan` | Trojan |
| `vmess` | VMess |
| `hysteria2` | Hysteria2（含 `hy2` 别名） |
| `raw` | 未知类型原样透传（仅 Clash 输出保留） |

---

## 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `15500` | 服务监听端口 |
| `CORS_ORIGIN` | `*` | CORS 允许来源 |
| `ADMIN_TOKEN` | （无） | 管理接口 token；不设则首次启动自动生成 |
