import { config as configureZod } from 'zod'
import { zhCN } from 'zod/locales'
import { BUILTIN_MODULE_TITLES, resumeDocumentSchema, type ResumeDocument } from '#shared/schemas/resume'
import { deleteBackup, DraftConflict, getBackup, getDraft, isLocalId, saveBackup, saveDraft } from '~/utils/drafts'
import { duplicateResume, errorText, safeTitle, type CloudResume, type LoadedResume } from '~/utils/resume-files'
import { stableStringify } from '~/utils/stable-stringify'

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'invalid' | 'error' | 'conflict'

const LOCAL_DELAY = 200
const CLOUD_DELAY = 1000
const RETRY_DELAY = 10_000

/**
 * 编辑状态与保存。本地草稿写入 IndexedDB；云端简历先在本机备份，再携带 revision 提交，
 * 版本不一致时停下来由用户选择，不会静默覆盖。
 */
export function useResumeEditor(id: string, userId: Ref<string | undefined>) {
  configureZod(zhCN())
  const local = isLocalId(id)
  const title = ref('')
  const document = ref<ResumeDocument>()
  const status = ref<SaveStatus>('saved')
  const message = ref('')
  const savedAt = ref<Date>()
  const restored = ref(false)
  /** 其他位置保存的内容；有值时等待用户选择 */
  const conflict = shallowRef<LoadedResume & { version: number }>()

  /** 云端为 revision，本地为上次修改时间 */
  let version = 0
  let saved = ''
  let timer: ReturnType<typeof setTimeout> | undefined
  let backupTimer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | undefined
  let disposed = false
  let loading = false

  const snapshotOf = (value: LoadedResume) => stableStringify([safeTitle(value.title), value.document])
  const snapshot = () => snapshotOf({ title: title.value, document: document.value! })

  function apply(value: LoadedResume) {
    title.value = value.title
    document.value = JSON.parse(JSON.stringify(value.document))
  }

  /** 加载期间不响应内容变化，否则会误删或改写尚未读取的本机备份。 */
  async function load() {
    loading = true
    try {
      await read()
      // 等监听器处理完加载引起的变化
      await nextTick()
    } finally {
      loading = false
    }
    // 从备份恢复的修改继续提交
    changed()
  }

  async function read() {
    if (local) {
      const draft = await getDraft(id)
      if (!draft) throw new Error('这份草稿不存在，可能保存在其他浏览器中')
      apply(draft)
      version = draft.updatedAt
      saved = snapshot()
      savedAt.value = new Date(draft.updatedAt)
      return
    }
    const { resume } = await $fetch<{ resume: CloudResume }>(`/api/resumes/${id}`)
    apply(resume)
    version = resume.revision
    saved = snapshot()
    savedAt.value = new Date(resume.updatedAt)
    const backup = await getBackup(id).catch(() => undefined)
    if (!backup || backup.userId !== userId.value) return
    if (snapshotOf(backup) === saved) {
      await deleteBackup(id)
      return
    }
    apply(backup)
    restored.value = true
    if (backup.revision !== resume.revision) {
      // 保留备份所依据的版本号，用户选择之前再次刷新仍能识别冲突
      version = backup.revision
      conflict.value = { title: resume.title, document: resume.document, version: resume.revision }
      status.value = 'conflict'
    }
  }

  async function backup() {
    clearTimeout(backupTimer)
    backupTimer = undefined
    if (local || !userId.value || !document.value) return
    await saveBackup({ id, userId: userId.value, revision: version, title: title.value, document: document.value }).catch(() => undefined)
  }

  function changed() {
    if (!document.value || disposed || loading) return
    if (snapshot() === saved && !running && !conflict.value) {
      clearTimeout(timer)
      clearTimeout(backupTimer)
      backupTimer = undefined
      status.value = 'saved'
      message.value = ''
      if (!local) void deleteBackup(id).catch(() => undefined)
      return
    }
    backupTimer ??= setTimeout(backup, LOCAL_DELAY)
    if (conflict.value) return
    if (status.value !== 'saving') status.value = 'dirty'
    schedule(local ? LOCAL_DELAY : CLOUD_DELAY)
  }

  function schedule(delay: number) {
    clearTimeout(timer)
    timer = setTimeout(save, delay)
  }

  /** 立即保存，直到没有未保存的修改；返回是否成功。 */
  async function save(): Promise<boolean> {
    clearTimeout(timer)
    if (running) await running
    if (!document.value || conflict.value) return false
    if (snapshot() !== saved) {
      running = commit().finally(() => {
        running = undefined
      })
      await running
      // 保存期间又有新输入
      if (status.value === 'saved' && snapshot() !== saved) return save()
    }
    return status.value === 'saved'
  }

  async function commit() {
    const sent = snapshot()
    const payload = { title: safeTitle(title.value), document: document.value! }
    status.value = 'saving'
    try {
      if (local) {
        version = await saveDraft(id, payload.title, payload.document, version)
        savedAt.value = new Date(version)
      } else {
        const checked = resumeDocumentSchema.safeParse(payload.document)
        if (!checked.success) {
          await backup()
          status.value = 'invalid'
          message.value = describeIssue(checked.error.issues[0]!, payload.document)
          return
        }
        const { resume } = await $fetch<{ resume: CloudResume }>(`/api/resumes/${id}`, {
          method: 'PUT',
          body: { ...payload, revision: version },
          retry: 0
        })
        version = resume.revision
        savedAt.value = new Date(resume.updatedAt)
        if (snapshot() === sent) {
          clearTimeout(backupTimer)
          backupTimer = undefined
          await deleteBackup(id).catch(() => undefined)
        } else {
          await backup()
        }
      }
      saved = sent
      status.value = 'saved'
      message.value = ''
    } catch (error) {
      await handleFailure(error, sent)
    }
  }

  async function handleFailure(error: unknown, sent: string) {
    const { statusCode, data } = error as { statusCode?: number, data?: { data?: { current?: CloudResume } } }
    const current = error instanceof DraftConflict
      ? { title: error.current.title, document: error.current.document, version: error.current.updatedAt }
      : data?.data?.current && { title: data.data.current.title, document: data.data.current.document, version: data.data.current.revision }
    if (current) {
      // 上次请求其实已成功，只是没有收到响应
      if (snapshotOf(current) === sent) {
        version = current.version
        saved = sent
        savedAt.value = new Date()
        status.value = 'saved'
        if (!local) await deleteBackup(id).catch(() => undefined)
        return
      }
      await backup()
      conflict.value = current
      status.value = 'conflict'
      return
    }
    await backup()
    status.value = 'error'
    if (statusCode === 401) {
      message.value = '登录已过期，修改已保存在本机，请重新登录'
    } else {
      message.value = local ? '无法写入浏览器存储，请导出 JSON 备份' : errorText(error)
      if (!disposed && (!statusCode || statusCode >= 500)) schedule(RETRY_DELAY)
    }
  }

  /** mine：保留当前内容；theirs：使用其他位置的内容；copy：当前内容另存，返回新 ID。 */
  async function resolveConflict(choice: 'mine' | 'theirs' | 'copy'): Promise<string | undefined> {
    const other = conflict.value
    if (!other) return
    let copyId: string | undefined
    if (choice === 'copy') {
      copyId = await duplicateResume(id, !local, `${safeTitle(title.value).slice(0, 90)}（冲突副本）`, { title: title.value, document: document.value! })
    }
    version = other.version
    saved = snapshotOf(other)
    conflict.value = undefined
    restored.value = false
    if (choice === 'mine') {
      status.value = 'dirty'
      await save()
    } else {
      apply(other)
      status.value = 'saved'
      if (!local) await deleteBackup(id).catch(() => undefined)
    }
    return copyId
  }

  /** 离开页面前尽量写入本机。 */
  function flush() {
    if (!document.value || snapshot() === saved || conflict.value) return
    if (local) void save()
    else void backup()
  }
  const onVisibility = () => {
    if (window.document.visibilityState === 'hidden') flush()
  }
  const onOnline = () => {
    if (status.value === 'error') void save()
  }

  watch([title, document], changed, { deep: true })
  onMounted(() => {
    window.addEventListener('pagehide', flush)
    window.addEventListener('online', onOnline)
    window.document.addEventListener('visibilitychange', onVisibility)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', flush)
    window.removeEventListener('online', onOnline)
    window.document.removeEventListener('visibilitychange', onVisibility)
    flush()
    if (!local) void save()
    disposed = true
    clearTimeout(timer)
  })

  return { local, title, document, status, message, savedAt, restored, conflict, load, save, resolveConflict }
}

function describeIssue(issue: { path: PropertyKey[], message: string }, document: ResumeDocument): string {
  const module = issue.path[0] === 'modules' ? document.modules[Number(issue.path[1])] : undefined
  const place = module ? module.title.zh || BUILTIN_MODULE_TITLES[module.type].zh : issue.path[0] === 'style' ? '样式' : '内容'
  return `“${place}”中有内容格式不正确：${issue.message}`
}
