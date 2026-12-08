# subconverter-x-server

轻量的订阅转换中间层。拉取订阅链接、解析多种协议，按客户端类型输出对应格式。

**协议**：VLESS（Reality）、VMess、Shadowsocks、Trojan、Hysteria2  
**输出格式**：Clash/Mihomo/Shadowrocket（YAML）· Surge（INI）· Surfboard（INI）· Loon（INI）· Quantumult X（INI）

## 快速开始

```bash
npm install
npm run dev      # 监听 :15500
```

生产：`npm run build && node dist/main.cjs`

测试：`npm test`

## 一键安装（Linux）

```bash
curl -fsSL https://raw.githubusercontent.com/Leskur/subconverter-x-server/main/install.sh | sudo bash
```

安装为 systemd **系统服务**（`/usr/local/bin` + `/etc/systemd/system`）。

```bash
systemctl status subconverter-x
journalctl -u subconverter-x -f
```

卸载（会询问是否删除用户配置）：

```bash
curl -fsSL https://raw.githubusercontent.com/Leskur/subconverter-x-server/main/uninstall.sh | sudo bash
```

## 使用

```bash
# 自动识别客户端（依赖 User-Agent）
curl "http://localhost:15500/sub?url=https://example.com/sub"

# 强制指定目标客户端
curl "http://localhost:15500/sub?url=https://example.com/sub&target=clash"
curl "http://localhost:15500/sub?url=https://example.com/sub&target=surge"

# 自定义拉取订阅时的 User-Agent
curl "http://localhost:15500/sub?url=https://example.com/sub&target=clash&ua=clash-verge/v2.5.1"
```

`target` 可选值：`clash` · `surge` · `surfboard` · `loon` · `quanx`。  
不传时按 `User-Agent` 自动识别；无法识别时原样透传订阅链接内容。  
`ua` 可选：指定拉取订阅链接时的 User-Agent。

## Clash / Mihomo 配置

- Clash YAML → Clash 输出保留原始节点字段，包括传输层、TLS、插件和新协议选项；不通过跨客户端节点模型重建。
- 支持仅含 `proxy-providers` 的配置，保留 `use`、`include-all` 等动态分组。远程 Provider 由客户端加载。
- 完整 Clash 配置走透传或翻译：分组、规则、DNS、测速都用源配置。本地规则和输出设置不会盖上去。订阅更新间隔写在响应头或 `#!MANAGED-CONFIG` 里。
- 节点链接列表，以及未提供分组和规则的节点/Provider YAML，走合成：补 `PROXY` / `AUTO`、已保存或默认规则、DNS 和测速。绕过列表用固定缺省，不作为本地偏好。
- 翻译时 `MATCH` 写成 `FINAL`，Surfboard 测速 URL 的 `https://` 改成 `http://`。源没有 DNS 时，INI 的 `dns-server` 用格式缺省。
- 输出前检查本地节点、分组、Provider、规则策略和子规则引用，以及静态代理/分组和子规则循环。协议参数及远程 Provider 内容仍由 Mihomo 校验。
- 订阅更新间隔通过 `profile-update-interval` HTTP 响应头提供（整数小时，向上取整，最少 1 小时），由支持该响应头的客户端处理，不再写入 `profile.auto-update-interval`。

## 文档

- 交互式 API 文档：启动后访问 `/docs`
- API 详述与示例：[`docs/api.md`](docs/api.md)
- 发版检查清单：[`docs/release.md`](docs/release.md)

## 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `PORT` | `15500` | 监听端口 |
| `CORS_ORIGIN` | `*` | 分离部署时的 CORS 来源 |
| `ADMIN_TOKEN` | （无） | 管理接口 token；不设则自动生成 |

## License

MIT
