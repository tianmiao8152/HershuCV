<script setup lang="ts">
import type { ResumeLocale } from '#shared/schemas/resume'
import { duplicateResume, errorText, exportJson } from '~/utils/resume-files'
import { effectiveStyle } from '~/utils/resume-blocks'
import type { FitResult } from '~/utils/resume-layout'

definePageMeta({ layout: false })

const route = useRoute()
const toast = useToast()
const id = String(route.params.id)
const { user, ensure } = useAccount()
const editor = useResumeEditor(id, computed(() => user.value?.id))
const { title, document, status, message, savedAt, restored, conflict, local } = editor
const { url: avatarUrl } = useAvatarUrl(id, () => document.value)

const failure = ref('')
const locale = ref<ResumeLocale>('zh')
const selected = ref('style')
/** 手机上在编辑与预览之间切换 */
const view = ref<'edit' | 'preview'>('edit')
const pages = ref(0)
const sharing = ref(false)
const preview = useTemplateRef('preview')

useHead({ title: () => title.value || '编辑简历' })

onMounted(async () => {
  await ensure()
  try {
    await editor.load()
    locale.value = document.value!.locales[0]!
    selected.value = document.value!.modules[0]?.id ?? 'style'
    if (restored.value && !conflict.value) toast.add({ title: '已恢复上次未保存的修改' })
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 401) return navigateTo({ path: '/login', query: { redirect: route.fullPath } })
    failure.value = errorText(error, '无法打开这份简历')
  }
})

const module = computed(() => document.value?.modules.find(item => item.id === selected.value))
watch(() => document.value?.locales, (locales) => {
  if (locales && !locales.includes(locale.value)) locale.value = locales[0]!
})

const STATUS = { saved: '已保存', dirty: '有未保存的修改', saving: '正在保存…', invalid: '未保存', error: '保存失败', conflict: '等待处理冲突' }
const statusText = computed(() => status.value === 'saved' && savedAt.value
  ? `已保存${local ? '到本机' : ''} ${savedAt.value.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
  : STATUS[status.value])

async function saveNow() {
  if (await editor.save()) toast.add({ title: local ? '已保存到本机' : '已保存', color: 'success' })
}
function onKey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void saveNow()
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

/** 先打开窗口再保存，否则会被浏览器当作弹窗拦截。 */
async function print(target: ResumeLocale) {
  const page = window.open('', '_blank')
  await editor.save()
  const url = `/print/${id}?locale=${target}&auto=1`
  if (page) page.location.href = url
  else await navigateTo(url)
}

async function download() {
  try {
    await exportJson(id, { title: title.value, document: document.value! })
  } catch (error) {
    toast.add({ title: errorText(error), color: 'error' })
  }
}

const exportMenu = computed(() => [
  (document.value?.locales ?? []).map(item => ({
    label: item === 'zh' ? '打印 / 存为 PDF（中文）' : '打印 / 存为 PDF（英文）',
    icon: 'i-lucide-printer',
    onSelect: () => print(item)
  })),
  [{ label: '导出 JSON 备份', icon: 'i-lucide-download', onSelect: download }]
])

const uploading = ref(false)
/** 把本地草稿存入账号，本地副本保留，由用户在列表中删除。 */
async function saveToCloud() {
  await editor.save()
  if (!user.value) return navigateTo({ path: '/login', query: { redirect: route.fullPath } })
  uploading.value = true
  try {
    const created = await duplicateResume(id, true, title.value, { title: title.value, document: document.value! })
    toast.add({ title: '已保存到账号，本机草稿仍保留', color: 'success' })
    await navigateTo(`/editor/${created}`)
  } catch (error) {
    toast.add({ title: errorText(error), color: 'error' })
  } finally {
    uploading.value = false
  }
}

// ---------- 智能一页 ----------
const fitResult = shallowRef<FitResult>()
const beforeFit = shallowRef<{ locale: ResumeLocale, overrides: string }>()

function fit() {
  const result = preview.value!.fit()
  if (result.fits && !Object.keys(result.overrides).length) {
    toast.add({ title: '内容已经在一页以内' })
    return
  }
  fitResult.value = result
  view.value = 'preview'
}
function applyFit() {
  const current = document.value!
  beforeFit.value = { locale: locale.value, overrides: JSON.stringify(current.styleOverrides?.[locale.value] ?? null) }
  current.styleOverrides = { ...current.styleOverrides, [locale.value]: { ...current.styleOverrides?.[locale.value], ...fitResult.value!.overrides } }
  fitResult.value = undefined
}
function undoFit() {
  const { locale: target, overrides } = beforeFit.value!
  const { [target]: _removed, ...rest } = document.value!.styleOverrides ?? {}
  const previous = JSON.parse(overrides)
  const next = previous ? { ...rest, [target]: previous } : rest
  if (Object.keys(next).length) document.value!.styleOverrides = next
  else delete document.value!.styleOverrides
  beforeFit.value = undefined
}
// 压缩结果按当时的内容计算，内容或语言变化后不再适用
watch([() => document.value?.modules, () => document.value?.style, () => document.value?.template, locale], () => {
  fitResult.value = undefined
}, { deep: true })

// ---------- 冲突 ----------
const resolving = ref(false)
async function resolve(choice: 'mine' | 'theirs' | 'copy') {
  resolving.value = true
  try {
    const copyId = await editor.resolveConflict(choice)
    if (copyId) toast.add({ title: '当前内容已另存为新简历', actions: [{ label: '打开', onClick: () => { location.href = `/editor/${copyId}` } }] })
    if (document.value && !document.value.modules.some(item => item.id === selected.value)) selected.value = 'style'
  } catch (error) {
    toast.add({ title: errorText(error), color: 'error' })
  } finally {
    resolving.value = false
  }
}
</script>

<template>
  <div v-if="failure" class="fluent-card mx-auto mt-24 max-w-md space-y-4 p-6 text-center">
    <p>{{ failure }}</p>
    <UButton to="/resumes" label="返回我的简历" />
  </div>
  <p v-else-if="!document" class="py-24 text-center text-muted">
    正在打开…
  </p>
  <div v-else class="flex h-dvh flex-col">
    <header class="flex flex-wrap items-center gap-2 fluent-bar border-b border-default px-3 py-2">
      <UButton to="/resumes" size="sm" variant="ghost" color="neutral" icon="i-lucide-arrow-left" aria-label="返回我的简历" />
      <UInput v-model="title" size="sm" class="w-36 sm:w-56" :maxlength="100" aria-label="简历标题" placeholder="未命名简历" />
      <span class="text-xs text-muted" :class="{ 'text-error': status === 'error' || status === 'invalid' }" role="status" data-testid="save-status">{{ statusText }}</span>
      <div class="flex-1" />
      <div v-if="document.locales.length > 1" class="flex rounded-[2px] border border-default bg-default p-0.5" role="group" aria-label="编辑语言">
        <UButton v-for="item in document.locales" :key="item" size="xs" :color="locale === item ? 'primary' : 'neutral'" :variant="locale === item ? 'solid' : 'ghost'" :label="item === 'zh' ? '中文' : 'English'" :aria-pressed="locale === item" @click="locale = item" />
      </div>
      <UButton size="sm" variant="outline" color="neutral" icon="i-lucide-fold-vertical" label="智能一页" :disabled="!!fitResult || !pages" @click="fit" />
      <UButton v-if="local" size="sm" variant="outline" icon="i-lucide-cloud-upload" :label="user ? '存入账号' : '登录并存入账号'" :loading="uploading" @click="saveToCloud" />
      <UButton v-else size="sm" variant="outline" color="neutral" icon="i-lucide-share-2" label="分享" @click="sharing = true" />
      <UButton size="sm" variant="outline" color="neutral" label="保存" @click="saveNow" />
      <UDropdownMenu :items="exportMenu">
        <UButton size="sm" label="导出" trailing-icon="i-lucide-chevron-down" />
      </UDropdownMenu>
    </header>
    <p v-if="message" class="border-b border-default bg-error/10 px-4 py-2 text-sm text-error" role="alert">
      {{ message }}
    </p>

    <div class="flex border-b border-default p-1 lg:hidden" role="group" aria-label="视图">
      <UButton block class="flex-1" size="sm" :color="view === 'edit' ? 'primary' : 'neutral'" :variant="view === 'edit' ? 'soft' : 'ghost'" label="编辑" :aria-pressed="view === 'edit'" @click="view = 'edit'" />
      <UButton block class="flex-1" size="sm" :color="view === 'preview' ? 'primary' : 'neutral'" :variant="view === 'preview' ? 'soft' : 'ghost'" label="预览" :aria-pressed="view === 'preview'" @click="view = 'preview'" />
    </div>

    <div class="flex min-h-0 flex-1">
      <div class="min-h-0 w-full flex-col overflow-y-auto lg:flex lg:w-[46%] lg:max-w-2xl lg:flex-row lg:overflow-hidden" :class="view === 'edit' ? 'block' : 'hidden'">
        <EditorModuleList v-model:selected="selected" :document="document" :locale="locale" class="shrink-0 border-b border-default p-3 lg:w-48 lg:overflow-y-auto lg:border-r lg:border-b-0" />
        <div class="fluent-bar min-w-0 flex-1 p-4 lg:overflow-y-auto lg:p-6">
          <EditorStyle v-if="selected === 'style' || !module" :document="document" :locale="locale" />
          <EditorModule v-else :key="module.id" :resume-id="id" :module="module" :locale="locale" :avatar-url="avatarUrl" />
        </div>
      </div>

      <section class="min-h-0 min-w-0 flex-1 overflow-y-auto bg-elevated p-3 sm:p-6 lg:block" :class="view === 'preview' ? 'block' : 'hidden'" aria-label="预览">
        <div class="mb-3 flex min-h-8 flex-wrap items-center gap-2 text-sm" data-testid="preview-bar">
          <template v-if="fitResult">
            <span>{{ fitResult.fits ? '预览：已压缩到一页' : `已压缩到最小仍超出约 ${fitResult.overflowLines} 行，建议精简内容` }}</span>
            <UButton size="xs" label="应用" @click="applyFit" />
            <UButton size="xs" variant="outline" color="neutral" label="取消" @click="fitResult = undefined" />
          </template>
          <template v-else>
            <span class="text-muted">共 {{ pages }} 页 · 正文 {{ effectiveStyle(document, locale).fontSize }}px</span>
            <UButton v-if="beforeFit" size="xs" variant="outline" color="neutral" icon="i-lucide-undo-2" label="撤销智能一页" @click="undoFit" />
          </template>
        </div>
        <ResumePreview ref="preview" :document="document" :locale="locale" :avatar-url="avatarUrl" :preview-style="fitResult?.overrides" @paginated="pages = $event" />
      </section>
    </div>

    <ResumeShare v-if="!local" v-model:open="sharing" :resume-id="id" />
    <UModal :open="!!conflict" :dismissible="false" :close="false" title="这份简历在其他位置被修改过" description="请选择如何处理，选择之前不会覆盖任何一份。">
      <template #body>
        <div class="space-y-2">
          <UButton block variant="outline" label="保留当前页面的内容，覆盖另一份" :loading="resolving" @click="resolve('mine')" />
          <UButton block variant="outline" label="使用另一份，放弃当前页面的修改" :loading="resolving" @click="resolve('theirs')" />
          <UButton block label="两份都保留：当前内容另存为新简历" :loading="resolving" @click="resolve('copy')" />
        </div>
      </template>
    </UModal>
  </div>
</template>
