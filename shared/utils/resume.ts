import {
  BUILTIN_MODULE_TITLES,
  DEFAULT_STYLE,
  type ModuleType,
  type ResumeDocument,
  type ResumeLocale,
  type ResumeModule,
  type ResumeTemplate
} from '../schemas/resume'

export function randomId(prefix: string): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  const suffix = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${prefix}_${suffix}`
}

export function builtinTitle(type: ModuleType) {
  return { ...BUILTIN_MODULE_TITLES[type] }
}

function emptyModule<T extends ModuleType>(type: T, item: Record<string, unknown>): ResumeModule {
  return { id: type, type, title: builtinTitle(type), visible: true, items: [item] } as unknown as ResumeModule
}

/** 新建空白简历时的默认文档：常用模块各一个空条目，方便直接填写。 */
export function createEmptyDocument(template: ResumeTemplate = 'simple'): ResumeDocument {
  const text = () => ({ zh: '', en: '' })
  return {
    schemaVersion: 1,
    template,
    locales: ['zh', 'en'],
    modules: [
      emptyModule('basic', {
        id: randomId('item'),
        name: text(),
        headline: text(),
        phone: '',
        email: '',
        location: text(),
        website: '',
        links: [],
        avatarAssetId: null
      }),
      emptyModule('education', {
        id: randomId('item'),
        visible: true,
        school: text(),
        major: text(),
        degree: text(),
        description: text()
      }),
      emptyModule('work', {
        id: randomId('item'),
        visible: true,
        organization: text(),
        role: text(),
        description: text(),
        tags: []
      }),
      emptyModule('project', {
        id: randomId('item'),
        visible: true,
        organization: text(),
        role: text(),
        description: text(),
        tags: []
      }),
      emptyModule('skills', {
        id: randomId('item'),
        visible: true,
        category: text(),
        keywords: [],
        description: text()
      }),
      emptyModule('summary', {
        id: randomId('item'),
        visible: true,
        heading: text(),
        content: text()
      })
    ],
    style: { ...DEFAULT_STYLE }
  }
}

/** 把未选中语言的文字清空（结构不变），连同该语言的样式一起移除。 */
export function keepDocumentLocales(document: ResumeDocument, locales: readonly ResumeLocale[]): ResumeDocument {
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip)
    if (!value || typeof value !== 'object') return value
    const entries = Object.entries(value)
    const localized = entries.length === 2 && entries.every(([key, text]) => (key === 'zh' || key === 'en') && typeof text === 'string')
    return Object.fromEntries(entries.map(([key, item]) => [
      key,
      localized ? (locales.includes(key as ResumeLocale) ? item : '') : strip(item)
    ]))
  }
  const { styleOverrides, ...rest } = document
  const overrides = Object.fromEntries(Object.entries(styleOverrides ?? {}).filter(([key]) => locales.includes(key as ResumeLocale)))
  return {
    ...rest,
    locales: [...locales],
    modules: strip(document.modules) as ResumeModule[],
    ...(Object.keys(overrides).length && { styleOverrides: overrides })
  }
}

/** 移除用户设为隐藏的模块和条目。 */
export function keepVisibleContent(document: ResumeDocument): ResumeDocument {
  return {
    ...document,
    modules: document.modules.filter(module => module.visible).map(module => (module.type === 'basic'
      ? module
      : { ...module, items: (module.items as { visible: boolean }[]).filter(item => item.visible) }) as ResumeModule)
  }
}

/** 隐藏联系方式：清空基本信息的电话、邮箱、所在地、网站和链接，其余内容保留。 */
export function hideDocumentContact(document: ResumeDocument): ResumeDocument {
  return {
    ...document,
    modules: document.modules.map((module) => {
      if (module.type !== 'basic') return module
      return {
        ...module,
        items: module.items.map(item => ({ ...item, phone: '', email: '', website: '', location: { zh: '', en: '' }, links: [] }))
      }
    })
  }
}
