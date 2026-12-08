export interface OutputSettings {
  /** url-test 测试地址（各客户端映射到对应字段） */
  urlTestUrl: string
  /** 测试间隔（秒） */
  urlTestInterval: number
  /** DNS 服务器（逗号分隔；Clash nameserver / QuanX [dns] server / 其余 dns-server） */
  dnsServer: string
}

export type OutputSettingsInput = Partial<OutputSettings>
