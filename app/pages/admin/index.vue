<script setup lang="ts">
import { errorText } from '~/utils/resume-files'

interface Stats {
  users: number
  disabledUsers: number
  resumes: number
  activeShares: number
  templates: number
  files: number
  fileBytes: number
  trend: { day: string, users: number, resumes: number }[]
}
const { data, error } = await useFetch<Stats>('/api/admin/stats')
const cards = computed(() => data.value
  ? [
      ['用户', data.value.users, `${data.value.disabledUsers} 个已禁用`],
      ['云端简历', data.value.resumes, ''],
      ['开启中的分享', data.value.activeShares, ''],
      ['已发布模板', data.value.templates, '不含自带模板'],
      ['图片', data.value.files, `${(data.value.fileBytes / 1024 / 1024).toFixed(1)} MB`]
    ]
  : [])
</script>

<template>
  <UAlert v-if="error" color="error" variant="subtle" :title="errorText(error)" />
  <div v-else-if="data" class="space-y-8">
    <dl class="grid grid-cols-2 gap-4 md:grid-cols-3">
      <div v-for="[label, value, note] in cards" :key="label" class="fluent-card p-6">
        <dt class="text-sm text-muted">
          {{ label }}
        </dt>
        <dd class="mt-1 text-heading tabular-nums">
          {{ value }}
        </dd>
        <dd class="text-xs text-muted">
          {{ note }}
        </dd>
      </div>
    </dl>
    <section class="fluent-card p-6">
      <h2 class="mb-3 text-xl font-semibold">
        最近 14 天新增（UTC 日期）
      </h2>
      <div class="overflow-x-auto">
        <table class="fluent-table max-w-lg">
          <thead>
            <tr>
              <th>
                日期
              </th><th>用户</th><th>简历</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in data.trend.toReversed()" :key="row.day" class="tabular-nums">
              <td>
                {{ row.day }}
              </td><td>{{ row.users }}</td><td>{{ row.resumes }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
