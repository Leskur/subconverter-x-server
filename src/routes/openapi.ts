import { VERSION } from '../utils/version.js'

export function getOpenApiSpec(serverUrl: string): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'subconverter-x API',
      version: VERSION,
      description: '订阅转换服务 API 文档',
    },
    servers: [{ url: serverUrl }],
    tags: [
      { name: '订阅转换', description: '订阅链接转换与输出' },
      { name: '系统', description: '健康检查、版本与管理元信息' },
      { name: '规则', description: '自定义规则与规则集管理' },
      { name: '输出设置', description: '跨客户端通用输出默认值' },
    ],
    paths: {
      '/sub': {
        get: {
          tags: ['订阅转换'],
          summary: '订阅转换',
          description:
            '获取订阅链接并转换为目标客户端格式。若无法识别客户端类型且未传 target，后端将原样透传订阅链接内容（text/plain）。\n\n' +
            '**target 与输出格式**\n' +
            '- `clash` / `mihomo` / `clash.meta` / `shadowrocket`：Clash YAML（`application/yaml`；Shadowrocket 家屏订阅）\n' +
            '- `surge`：Surge INI（`text/plain`）\n' +
            '- `surfboard` / `loon` / `quanx`：各客户端 INI（`text/plain`）\n\n' +
            'Clash 输出保留源节点完整字段，支持纯 proxy-providers 配置。完整配置透传或翻译源分组和源规则，本地规则与 DNS/测速不覆盖。节点列表才合成 PROXY/AUTO 与本地规则。输出前校验本地引用与静态循环；不替代 Mihomo 协议校验。',
          parameters: [
            {
              name: 'url',
              in: 'query',
              required: true,
              description: '订阅链接',
              schema: { type: 'string' },
            },
            {
              name: 'target',
              in: 'query',
              required: false,
              description:
                '强制指定目标客户端，优先级高于 User-Agent 自动检测。别名：`mihomo`、`clash.meta`、`shadowrocket`、`quantumult` 等见 docs/api.md。',
              schema: {
                type: 'string',
                enum: ['clash', 'surge', 'surfboard', 'loon', 'quanx'],
              },
            },
            {
              name: 'ua',
              in: 'query',
              required: false,
              description:
                '拉取订阅链接时使用的 User-Agent，优先级高于入站 User-Agent。未传则原样转发客户端入站 UA。',
              schema: { type: 'string' },
            },
            {
              name: 'filename',
              in: 'query',
              required: false,
              description:
                '订阅显示名（与 `title` 同义）。写入 Profile-Title / Content-Disposition；未传时用上游订阅域名。',
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              headers: {
                'Profile-Title': {
                  description: '订阅显示名。默认取上游订阅完整域名（去 www.）；可用 filename/title 覆盖。',
                  schema: { type: 'string' },
                },
                'Content-Disposition': {
                  description: 'attachment 文件名，供 Surfboard 等客户端作为订阅名回退。',
                  schema: { type: 'string' },
                },
                'profile-update-interval': {
                  description: '仅 Clash 转换响应：订阅更新间隔提示，整数小时，向上取整且最少 1 小时；由支持该响应头的客户端处理。',
                  schema: { type: 'integer', minimum: 1 },
                },
              },
              description:
                '转换后的配置内容。Content-Type 取决于目标客户端：Clash 为 YAML，Surge / Surfboard / Loon / QuanX 为 INI；透传时为订阅链接原文（text/plain）。',
              content: {
                'application/yaml': {
                  schema: { type: 'string' },
                  example: 'proxies:\n  - name: example\n    type: ss\n    ...',
                },
                'text/plain': {
                  schema: { type: 'string' },
                  example: '[General]\nloglevel = notify\n\n[Proxy]\n...',
                },
              },
            },
            '400': {
              description: '错误信息',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
            '405': {
              description: '方法不允许',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      '/health': {
        get: {
          tags: ['系统'],
          summary: '健康检查',
          description: '检查服务是否正常运行',
          responses: {
            '200': {
              description: '服务正常',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      service: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/version': {
        get: {
          tags: ['系统'],
          summary: '版本信息',
          responses: {
            '200': {
              description: '版本号',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { version: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      '/api/admin/meta': {
        get: {
          tags: ['系统'],
          summary: '管理元信息',
          description: '获取服务名称、版本、认证状态',
          responses: {
            '200': {
              description: '元信息',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      service: { type: 'string' },
                      version: { type: 'string' },
                      authEnabled: { type: 'boolean' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/rules': {
        get: {
          tags: ['规则'],
          summary: '获取自定义规则',
          responses: {
            '200': {
              description: '当前规则配置',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      rules: { type: 'array', items: { type: 'string' } },
                      rulesMerge: {
                        type: 'string',
                        enum: ['replace', 'prepend', 'append'],
                      },
                    },
                  },
                },
              },
            },
            '404': {
              description: '规则未找到',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
        put: {
          tags: ['规则'],
          summary: '保存自定义规则',
          description: '需要认证（Bearer token：ADMIN_TOKEN 或首次启动自动生成的 token）',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    rules: {
                      type: 'array',
                      items: { type: 'string' },
                      description: '规则列表',
                    },
                    rulesMerge: {
                      type: 'string',
                      enum: ['replace', 'prepend', 'append'],
                      description: '合并模式',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: '保存后的规则配置',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      rules: { type: 'array', items: { type: 'string' } },
                      rulesMerge: { type: 'string' },
                    },
                  },
                },
              },
            },
            '401': {
              description: '未授权',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      '/api/rules/default': {
        get: {
          tags: ['规则'],
          summary: '获取默认规则',
          responses: {
            '200': {
              description: '默认规则配置',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      rules: { type: 'array', items: { type: 'string' } },
                      rulesMerge: { type: 'string' },
                    },
                  },
                },
              },
            },
            '404': {
              description: '默认规则未找到',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      '/api/rules/reset': {
        post: {
          tags: ['规则'],
          summary: '重置规则为默认',
          description: '需要认证（Bearer token：ADMIN_TOKEN 或首次启动自动生成的 token）',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': {
              description: '重置后的规则配置',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      rules: { type: 'array', items: { type: 'string' } },
                      rulesMerge: { type: 'string' },
                    },
                  },
                },
              },
            },
            '401': {
              description: '未授权',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
            '404': {
              description: '默认规则未找到',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      '/api/rulesets': {
        get: {
          tags: ['规则'],
          summary: '获取所有自定义规则集',
          responses: {
            '200': {
              description: '规则集列表',
              content: {
                'application/json': {
                  schema: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        name: { type: 'string' },
                        rules: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              type: { type: 'string' },
                              content: { type: 'string' },
                              policy: { type: 'string' },
                            },
                          },
                        },
                        createdAt: { type: 'number' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        put: {
          tags: ['规则'],
          summary: '保存自定义规则集列表（整体替换）',
          description: '需要认证（Bearer token：ADMIN_TOKEN 或首次启动自动生成的 token）',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      name: { type: 'string' },
                      rules: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            type: { type: 'string' },
                            content: { type: 'string' },
                            policy: { type: 'string' },
                          },
                        },
                      },
                      createdAt: { type: 'number' },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: '保存后的规则集列表',
              content: {
                'application/json': {
                  schema: {
                    type: 'array',
                    items: { type: 'object' },
                  },
                },
              },
            },
            '401': {
              description: '未授权',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      '/api/output-settings': {
        get: {
          tags: ['输出设置'],
          summary: '获取通用输出设置',
          responses: {
            '200': {
              description: '当前通用输出设置',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      urlTestUrl: { type: 'string' },
                      urlTestInterval: { type: 'number' },
                      skipProxy: { type: 'string' },
                      dnsServer: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
        put: {
          tags: ['输出设置'],
          summary: '保存通用输出设置',
          description: '需要认证。仅持久化提交的字段并保留之前保存的字段；Clash 源配置只覆盖明确保存的字段，重置后恢复源设置优先。未支持的字段在对应客户端输出中会自动忽略。',
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    urlTestUrl: { type: 'string' },
                    urlTestInterval: { type: 'number', minimum: 60 },
                    skipProxy: { type: 'string' },
                    dnsServer: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: '保存后的设置',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
            '401': {
              description: '未授权',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { error: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      '/api/output-settings/default': {
        get: {
          tags: ['输出设置'],
          summary: '获取默认通用输出设置',
          responses: {
            '200': {
              description: '内置默认值',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
      '/api/output-settings/reset': {
        post: {
          tags: ['输出设置'],
          summary: '重置通用输出设置为默认值',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': {
              description: '重置后的默认设置',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description:
            'PUT/POST 请求需携带 Authorization: Bearer <token>。token 来自环境变量 ADMIN_TOKEN，或首次启动自动生成（控制台会打印）。',
        },
      },
    },
  }
}

export function getDocsHtml(serverUrl: string): string {
  const spec = getOpenApiSpec(serverUrl)
  const specJson = JSON.stringify(spec)
  const escapedSpec = specJson
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>subconverter-x API 文档</title>
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>📦</text></svg>" />
</head>
<body>
  <div id="app" data-spec="${escapedSpec}"></div>
  <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.25.43/dist/browser/standalone.min.js"></script>
</body>
</html>`
}
