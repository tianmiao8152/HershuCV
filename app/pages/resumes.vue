<script setup lang="ts">
import type { ResumeTemplate } from '#shared/schemas/resume'
import { createEmptyDocument } from '#shared/utils/resume'
import { deleteBackup, deleteDraft, listDrafts, type Draft } from '~/utils/drafts'
import { formatTime, TEMPLATE_NAMES } from '~/utils/labels'
import { duplicateResume, errorText, exportJson, importJson, loadResume } from '~/utils/resume-files'

interface CloudItem { id: string, title: string, template: ResumeTemplate, updatedAt: string, shareEnabled: boolean | null }

useHead({ title: '我的简历' })
const toast = useToast()
const { user, ensure } = useAccount()
const { create, creating } = useNewResume()
const cloud = ref<CloudItem[]>([])
const drafts = ref<Draft[]>([])
const loading = ref(true)
const failure = ref('')

async function refresh() {
  failure.value = ''
  try {
    drafts.value = await listDrafts()
  } catch {
    failure.value = '浏览器禁止本地存储，未登录时无法保存简历。请关闭无痕模式或登录后使用。'
  }
  if (user.value) {
    try {
      cloud.value = (await $fetch<{ items: CloudItem[] }>('/api/resumes')).items
    } catch (error) {
      failure.value = errorText(error, '无法读取账号中的简历，请稍后再试')
    }
  }
}

const PROMPT_KEY = 'hershucv-import-asked'
onMounted(async () => {
  await ensure()
  await refresh()
  loading.value = false
  // 登录后询问一次，不自动导入
  if (user.value && drafts.value.length && sessionStorage.getItem(PROMPT_KEY) !== user.value.id) openImport()
})

async function run(action: () => Promise<unknown>, success?: string) {
  try {
    await action()
    if (success) toast.add({ title: success, color: 'success' })
  } catch (error) {
    toast.add({ title: errorText(error), color: 'error' })
  }
  await refresh()
}

// ---------- 本地草稿导入账号 ----------
const importing = ref(false)
const importBusy = ref(false)
const chosen = ref<string[]>([])
function openImport() {
  chosen.value = drafts.value.map(draft => draft.id)
  importing.value = true
}
watch(importing, (value) => {
  if (!value && user.value) sessionStorage.setItem(PROMPT_KEY, user.value.id)
})
function toggle(id: string, value: boolean) {
  chosen.value = value ? [...chosen.value, id] : chosen.value.filter(item => item !== id)
}
async function importDrafts() {
  importBusy.value = true
  const failed: string[] = []
  for (const draft of drafts.value.filter(item => chosen.value.includes(item.id))) {
    try {
      await duplicateResume(draft.id, true, draft.title, draft)
      // 确认存入账号后才删除本机的一份
      await deleteDraft(draft.id)
    } catch (error) {
      failed.push(errorText(error))
    }
  }
  importBusy.value = false
  importing.value = false
  await refresh()
  toast.add(failed.length
    ? { title: `${failed.length} 份未能导入，仍保留在本机`, description: failed[0], color: 'error' }
    : { title: '已导入账号', color: 'success' })
}

const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) await run(() => importJson(file, !!user.value), '已导入')
}

const removing = shallowRef<{ id: string, title: string, local: boolean }>()
async function confirmRemove() {
  const target = removing.value!
  removing.value = undefined
  await run(async () => {
    if (target.local) return deleteDraft(target.id)
    await $fetch(`/api/resumes/${target.id}`, { method: 'DELETE' })
    await deleteBackup(target.id).catch(() => undefined)
  }, '已删除')
}

const sharing = ref(false)
const shareId = ref('')
function share(id: string) {
  shareId.value = id
  sharing.value = true
}

const menu = (item: { id: string, title: string }, local: boolean) => [[
  { label: '打印 / 存为 PDF', icon: 'i-lucide-printer', to: `/print/${item.id}`, target: '_blank' },
  { label: '导出 JSON 备份', icon: 'i-lucide-download', onSelect: () => run(async () => exportJson(item.id, await loadResume(item.id, user.value?.id))) },
  { label: '复制一份', icon: 'i-lucide-copy', onSelect: () => run(async () => duplicateResume(item.id, !local, `${item.title} 副本`, await loadResume(item.id, user.value?.id)), '已复制') }
], [
  { label: '删除', icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { removing.value = { ...item, local } } }
]]

const groups = computed(() => [
  ...(user.value ? [{ key: 'cloud', title: '账号中的简历', local: false, items: cloud.value }] : []),
  ...(!user.value || drafts.value.length
    ? [{ key: 'local', title: '本机草稿', local: true, items: drafts.value.map(draft => ({ ...draft, template: draft.document.template, shareEnabled: null })) }]
    : [])
])
</script>

<template>
  <UContainer class="py-8 lg:py-12">
    <div class="flex flex-wrap items-center gap-3">
      <h1 class="w-full text-heading sm:w-auto sm:flex-1">
        我的简历
      </h1>
      <input ref="fileInput" type="file" accept="application/json,.json" class="hidden" data-testid="import-file" @change="onFile">
      <UButton size="sm" variant="outline" color="neutral" label="导入 JSON" @click="fileInput?.click()" />
      <UButton size="sm" variant="outline" color="neutral" to="/templates" label="从模板新建" />
      <UButton size="sm" icon="i-lucide-plus" label="新建空白简历" :loading="creating" @click="create('未命名简历', createEmptyDocument())" />
    </div>
    <UAlert v-if="failure" class="mt-4" color="error" variant="subtle" :title="failure" />
    <UAlert v-if="!loading && !user" class="mt-4" color="neutral" variant="subtle" title="当前未登录，简历只保存在这个浏览器中" description="清除浏览器数据会丢失草稿。登录后可以存入账号，并在其他设备继续编辑。">
      <template #actions>
        <UButton size="sm" to="/login" label="登录" />
      </template>
    </UAlert>

    <p v-if="loading" class="py-16 text-center text-muted">
      正在读取…
    </p>
    <section v-for="group in groups" v-else :key="group.key" class="mt-8" :aria-label="group.title">
      <div class="mb-3 flex items-center gap-3">
        <h2 class="text-xl font-semibold">
          {{ group.title }}
        </h2>
        <UButton v-if="group.local && user" size="xs" variant="outline" label="导入到账号" @click="openImport" />
      </div>
      <p v-if="!group.items.length" class="fluent-card px-6 py-12 text-center text-muted">
        还没有简历，可以新建空白简历或从模板开始。
      </p>
      <ul class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <li v-for="item in group.items" :key="item.id" class="fluent-card fluent-card-hover p-6" data-testid="resume-card">
          <div class="flex items-start gap-2">
            <NuxtLink :to="`/editor/${item.id}`" class="min-w-0 flex-1 truncate text-base font-semibold hover:underline">{{ item.title }}</NuxtLink>
            <UBadge v-if="item.shareEnabled" size="sm" variant="subtle" label="分享中" />
          </div>
          <p class="mt-1 text-sm text-muted">
            {{ TEMPLATE_NAMES[item.template] }} · {{ formatTime(item.updatedAt) }}
          </p>
          <div class="mt-4 flex gap-2">
            <UButton size="sm" variant="soft" :to="`/editor/${item.id}`" label="编辑" />
            <UButton v-if="!group.local" size="sm" variant="ghost" color="neutral" label="分享" @click="share(item.id)" />
            <div class="flex-1" />
            <UDropdownMenu :items="menu(item, group.local)">
              <UButton size="sm" variant="ghost" color="neutral" icon="i-lucide-ellipsis" :aria-label="`${item.title}：更多操作`" />
            </UDropdownMenu>
          </div>
        </li>
      </ul>
    </section>

    <UModal v-model:open="importing" title="把本机草稿导入账号？" description="账号中已有的简历不会被覆盖。导入成功后，本机的草稿会移除。">
      <template #body>
        <div class="space-y-3">
          <UCheckbox v-for="draft in drafts" :key="draft.id" :label="draft.title" :description="formatTime(draft.updatedAt)" :model-value="chosen.includes(draft.id)" @update:model-value="toggle(draft.id, !!$event)" />
        </div>
      </template>
      <template #footer>
        <UButton label="导入" :disabled="!chosen.length" :loading="importBusy" @click="importDrafts" />
        <UButton variant="ghost" color="neutral" label="暂不导入" @click="importing = false" />
      </template>
    </UModal>
    <UModal :open="!!removing" title="删除简历" :description="`“${removing?.title}”删除后无法恢复，分享链接也会失效。`" @update:open="removing = undefined">
      <template #footer>
        <UButton color="error" label="确认删除" @click="confirmRemove" />
        <UButton variant="ghost" color="neutral" label="取消" @click="removing = undefined" />
      </template>
    </UModal>
    <ResumeShare v-if="shareId" :key="shareId" v-model:open="sharing" :resume-id="shareId" @changed="refresh" />
  </UContainer>
</template>
