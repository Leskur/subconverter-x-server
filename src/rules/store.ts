import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parse, stringify } from 'yaml'
import type { RulesConfig, RulesInput } from './types.js'
import { RULE_GEOIP_CN_DIRECT, RULE_MATCH_PROXY } from '../core/constants.js'
import { appDataDir } from '../utils/paths.js'

function userRulesPath(): string {
  return join(appDataDir(), 'rules.yaml')
}

const DEFAULT_RULES_YAML = `rules:
  - ${RULE_GEOIP_CN_DIRECT}
  - ${RULE_MATCH_PROXY}
`

function defaultRules(): RulesConfig {
  return normalizeRules(parse(DEFAULT_RULES_YAML))
}

function normalizeRules(raw: unknown): RulesConfig {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const rules = Array.isArray(record.rules)
    ? record.rules.map((rule) => String(rule).trim()).filter(Boolean)
    : []

  return { rules }
}

export class FileRulesStore {
  constructor(
    private readonly userPath = userRulesPath(),
  ) {}

  async get(): Promise<RulesConfig> {
    return (await this.getOverride()) ?? defaultRules()
  }

  async getOverride(): Promise<RulesConfig | null> {
    try {
      const content = await readFile(this.userPath, 'utf8')
      return normalizeRules(parse(content))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    return null
  }

  async getDefault(): Promise<RulesConfig> {
    return defaultRules()
  }

  async save(input: RulesInput): Promise<RulesConfig> {
    const existing = await this.get()
    const config: RulesConfig = {
      rules: input.rules ?? existing.rules,
    }

    await mkdir(dirname(this.userPath), { recursive: true })
    await writeFile(this.userPath, stringify({ rules: config.rules }), 'utf8')
    return config
  }

  async reset(): Promise<RulesConfig> {
    try {
      await unlink(this.userPath)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    return this.getDefault()
  }
}

export const rulesStore = new FileRulesStore()
