<script setup lang="ts">
import type { ResumeDocument } from '#shared/schemas/resume'
import { SAMPLE_TEMPLATES } from '#shared/utils/sample-templates'

interface TemplateCard { id: string, title: string, description: string, tags: string[], document: ResumeDocument }

const { create, creating } = useNewResume()
const { data, error } = await useFetch<{ items: TemplateCard[] }>('/api/templates')
const items = computed<TemplateCard[]>(() => [...data.value?.items ?? [], ...SAMPLE_TEMPLATES])
const tags = computed(() => [...new Set(items.value.flatMap(item => item.tags))])
const tag = ref('')
const shown = computed(() => tag.value ? items.value.filter(item => item.tags.includes(tag.value)) : items.value)

useHead({ title: '简历模板' })
</script>

<template>
  <UContainer class="py-8 lg:py-12">
    <h1 class="text-heading">
      简历模板
    </h1>
    <div class="mt-4 flex flex-wrap gap-2" role="group" aria-label="按标签筛选">
      <UButton size="sm" :color="tag ? 'neutral' : 'primary'" :variant="tag ? 'outline' : 'solid'" label="全部" :aria-pressed="!tag" @click="tag = ''" />
      <UButton v-for="item in tags" :key="item" size="sm" :color="tag === item ? 'primary' : 'neutral'" :variant="tag === item ? 'solid' : 'outline'" :label="item" :aria-pressed="tag === item" @click="tag = item" />
    </div>
    <p v-if="error" class="mt-4 text-sm text-error" role="alert">
      部分模板暂时无法读取，以下为自带模板。
    </p>
    <ul class="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <li v-for="item in shown" :key="item.id" class="fluent-card fluent-card-hover flex flex-col overflow-hidden">
        <div class="h-96 overflow-hidden border-b border-default bg-elevated p-3" aria-hidden="true" inert>
          <ResumePreview :document="item.document" :locale="item.document.locales[0]!" :max-pages="1" />
        </div>
        <div class="flex flex-1 flex-col gap-2 p-6">
          <h2 class="text-xl font-semibold">
            {{ item.title }}
          </h2>
          <p class="flex-1 text-sm text-muted">
            {{ item.description }}
          </p>
          <UButton block label="使用这个模板" :aria-label="`使用模板：${item.title}`" :disabled="creating" @click="create(item.title, item.document)" />
        </div>
      </li>
    </ul>
  </UContainer>
</template>
