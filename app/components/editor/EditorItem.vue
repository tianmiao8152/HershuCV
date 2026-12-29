<script setup lang="ts">
import type { ModuleType, ResumeLocale, ResumeModule } from '#shared/schemas/resume'

type Item = Exclude<ResumeModule, { type: 'basic' }>['items'][number]
const props = defineProps<{ type: ModuleType, item: Item, locale: ResumeLocale }>()
const item = toRef(props, 'item')

const EXPERIENCE_LABELS: Partial<Record<ModuleType, [string, string]>> = {
  campus: ['组织或活动', '担任职务'],
  project: ['项目名称', '担任角色'],
  research: ['课题名称', '担任角色']
}
const experience = computed(() => EXPERIENCE_LABELS[props.type] ?? ['公司名称', '职位'])

function updateKeywords(words: string[]) {
  if ('keywords' in item.value) item.value.keywords = mergeKeywords(item.value.keywords, words, props.locale).slice(0, 50)
}
</script>

<template>
  <div class="space-y-4">
    <template v-if="'school' in item">
      <EditorText label="学校" :value="item.school" :locale="locale" />
      <div class="grid gap-4 sm:grid-cols-2">
        <EditorText label="专业" :value="item.major" :locale="locale" />
        <EditorText label="学历" :value="item.degree" :locale="locale" :maxlength="100" />
        <EditorDate v-model="item.startDate" label="开始时间" />
        <EditorDate v-model="item.endDate" label="结束时间" allow-present />
      </div>
      <EditorText label="说明" :value="item.description" :locale="locale" markdown :maxlength="20000" />
    </template>
    <template v-else-if="'organization' in item">
      <div class="grid gap-4 sm:grid-cols-2">
        <EditorText :label="experience[0]!" :value="item.organization" :locale="locale" />
        <EditorText :label="experience[1]!" :value="item.role" :locale="locale" />
        <EditorDate v-model="item.startDate" label="开始时间" />
        <EditorDate v-model="item.endDate" label="结束时间" allow-present />
      </div>
      <EditorWords label="标签（中英文共用）" :words="item.tags" :max="20" :max-length="40" @update="item.tags = [...new Set($event)]" />
      <EditorText label="内容" :value="item.description" :locale="locale" markdown :maxlength="20000" />
    </template>
    <template v-else-if="'issuer' in item">
      <EditorText label="名称" :value="item.title" :locale="locale" />
      <div class="grid gap-4 sm:grid-cols-2">
        <EditorText label="颁发机构" :value="item.issuer" :locale="locale" />
        <EditorDate v-model="item.date" label="时间" />
      </div>
      <EditorText label="说明" :value="item.description" :locale="locale" markdown :maxlength="20000" />
    </template>
    <template v-else-if="'category' in item">
      <EditorText label="技能分类" :value="item.category" :locale="locale" :maxlength="100" />
      <EditorWords
        label="技能"
        :words="item.keywords.map(word => word[locale])"
        :max="50"
        :max-length="80"
        :help="item.keywords.some(word => !word[locale]) ? `有技能缺少${locale === 'zh' ? '中文' : '英文'}：${item.keywords.filter(word => !word[locale]).map(word => word.zh || word.en).join('、')}` : undefined"
        @update="updateKeywords"
      />
      <EditorText label="说明" :value="item.description" :locale="locale" markdown :maxlength="4000" />
    </template>
    <template v-else>
      <EditorText label="小标题（可不填）" :value="item.heading" :locale="locale" />
      <EditorText label="内容" :value="item.content" :locale="locale" markdown :maxlength="20000" />
    </template>
  </div>
</template>
