<script setup lang="ts">
import type { ResumeDocument } from '#shared/schemas/resume'
import { TEMPLATE_NAMES } from '~/utils/labels'
import { errorText, type CloudResume } from '~/utils/resume-files'

interface Row { id: string, title: string, description: string, tags: string[], published: boolean, sortOrder: number, document: ResumeDocument }

const toast = useToast()
const [{ data, error, refresh }, { data: mine }] = await Promise.all([
  useFetch<{ items: Row[] }>('/api/admin/templates'),
  useFetch<{ items: { id: string, title: string }[] }>('/api/resumes')
])
const sources = computed(() => (mine.value?.items ?? []).map(item => ({ label: item.title, value: item.id })))

const open = ref(false)
const busy = ref(false)
const editing = ref<string>()
const form = reactive({ title: '', description: '', tags: [] as string[], published: false, sortOrder: 0, source: undefined as string | undefined })

function edit(row?: Row) {
  editing.value = row?.id
  Object.assign(form, {
    title: row?.title ?? '',
    description: row?.description ?? '',
    tags: row?.tags ?? [],
    published: row?.published ?? false,
    sortOrder: row?.sortOrder ?? 0,
    source: undefined
  })
  open.value = true
}

async function save() {
  busy.value = true
  try {
    const { source, ...fields } = form
    const document = source ? (await $fetch<{ resume: CloudResume }>(`/api/resumes/${source}`)).resume.document : undefined
    await $fetch(editing.value ? `/api/admin/templates/${editing.value}` : '/api/admin/templates', {
      method: editing.value ? 'PUT' : 'POST',
      body: { ...fields, sortOrder: Math.trunc(Number(fields.sortOrder) || 0), document }
    })
    open.value = false
    toast.add({ title: '模板已保存', color: 'success' })
    await refresh()
  } catch (reason) {
    toast.add({ title: errorText(reason), color: 'error' })
  } finally {
    busy.value = false
  }
}

const removing = shallowRef<Row>()
async function remove() {
  const { id } = removing.value!
  removing.value = undefined
  try {
    await $fetch(`/api/admin/templates/${id}`, { method: 'DELETE' })
    toast.add({ title: '模板已删除', color: 'success' })
  } catch (reason) {
    toast.add({ title: errorText(reason), color: 'error' })
  }
  await refresh()
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center gap-3">
      <p class="flex-1 text-sm text-muted">
        先在“我的简历”中做好内容，再发布为模板。四个自带模板随应用提供，不在此列表中。
      </p>
      <UButton size="sm" icon="i-lucide-plus" label="新建模板" @click="edit()" />
    </div>
    <UAlert v-if="error" color="error" variant="subtle" :title="errorText(error)" />
    <p v-if="data && !data.items.length" class="fluent-card px-6 py-12 text-center text-muted">
      还没有自定义模板
    </p>
    <ul v-if="data?.items.length" class="fluent-card divide-y divide-default px-6 py-2">
      <li v-for="row in data.items" :key="row.id" class="flex flex-wrap items-center gap-3 py-3" data-testid="template-row">
        <div class="min-w-0 flex-1">
          <p class="font-semibold">
            {{ row.title }} <UBadge size="sm" :color="row.published ? 'success' : 'neutral'" variant="subtle" :label="row.published ? '已发布' : '未发布'" />
          </p>
          <p class="text-sm text-muted">
            {{ TEMPLATE_NAMES[row.document.template] }} · 排序 {{ row.sortOrder }}{{ row.tags.length ? ` · ${row.tags.join('、')}` : '' }}
          </p>
        </div>
        <UButton size="sm" variant="outline" color="neutral" label="编辑" @click="edit(row)" />
        <UButton size="sm" variant="ghost" color="error" label="删除" @click="removing = row" />
      </li>
    </ul>

    <UModal v-model:open="open" :title="editing ? '编辑模板' : '新建模板'" description="模板内容对所有访客公开，请勿包含真实个人信息。头像不会带入模板。">
      <template #body>
        <form id="template-form" class="space-y-4" @submit.prevent="save">
          <UFormField :label="editing ? '用我的简历替换内容（可不选）' : '内容来自我的简历'">
            <USelect v-model="form.source" class="w-full" :items="sources" placeholder="选择简历" />
          </UFormField>
          <UFormField label="标题">
            <UInput v-model="form.title" class="w-full" required :maxlength="100" />
          </UFormField>
          <UFormField label="说明">
            <UInput v-model="form.description" class="w-full" :maxlength="300" />
          </UFormField>
          <EditorWords label="标签" :words="form.tags" :max="10" :max-length="20" @update="form.tags = [...new Set($event)]" />
          <UFormField label="排序" help="数字小的在前">
            <UInput v-model="form.sortOrder" type="number" class="w-full" />
          </UFormField>
          <USwitch v-model="form.published" label="发布" />
        </form>
      </template>
      <template #footer>
        <UButton type="submit" form="template-form" label="保存模板" :disabled="!editing && !form.source" :loading="busy" />
      </template>
    </UModal>
    <UModal :open="!!removing" title="删除模板" :description="`“${removing?.title}”删除后无法恢复，已用它创建的简历不受影响。`" @update:open="removing = undefined">
      <template #footer>
        <UButton color="error" label="确认删除" @click="remove" />
        <UButton variant="ghost" color="neutral" label="取消" @click="removing = undefined" />
      </template>
    </UModal>
  </div>
</template>
