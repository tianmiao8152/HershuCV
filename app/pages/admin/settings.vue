<script setup lang="ts">
import type { SiteSettings } from '#shared/schemas/admin'
import { formatTime } from '~/utils/labels'
import { errorText } from '~/utils/resume-files'

interface Audit { id: string, action: string, targetId: string | null, detail: Record<string, unknown>, createdAt: string, admin: string | null }

const toast = useToast()
const [{ data, error }, { data: audit, refresh: refreshAudit }] = await Promise.all([
  useFetch<{ settings: SiteSettings, registrationLocked: boolean }>('/api/admin/settings'),
  useFetch<{ items: Audit[] }>('/api/admin/audit')
])
const form = reactive<SiteSettings>({ allowRegistration: false, announcement: '', ...data.value?.settings })
const busy = ref(false)

const ACTIONS: Record<string, string> = {
  'user.update': '修改用户',
  'template.create': '新建模板',
  'template.update': '修改模板',
  'template.delete': '删除模板',
  'settings.update': '修改系统设置'
}

async function save() {
  busy.value = true
  try {
    await $fetch('/api/admin/settings', { method: 'PUT', body: form })
    toast.add({ title: '设置已保存', color: 'success' })
    await Promise.all([refreshAudit(), refreshNuxtData()])
  } catch (reason) {
    toast.add({ title: errorText(reason), color: 'error' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-10">
    <UAlert v-if="error" color="error" variant="subtle" :title="errorText(error)" />
    <form v-else class="max-w-xl space-y-5" @submit.prevent="save">
      <USwitch v-model="form.allowRegistration" label="开放注册" :disabled="data?.registrationLocked" :description="data?.registrationLocked ? '已由环境变量 AUTH_ALLOW_REGISTRATION 关闭，此处无法开启。管理员邮箱不受限制。' : '默认关闭。关闭时只有管理员邮箱可以注册，邮箱和第三方登录都受限制；已有账号不受影响。'" />
      <UFormField label="公告" help="显示在页面顶部，留空则不显示。">
        <UTextarea v-model="form.announcement" class="w-full" :rows="3" :maxlength="500" />
      </UFormField>
      <UButton type="submit" label="保存设置" :loading="busy" />
    </form>
    <section>
      <h2 class="mb-3 font-medium">
        最近 50 条操作记录
      </h2>
      <p v-if="!audit?.items.length" class="text-sm text-muted">
        暂无记录
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-2xl text-sm">
          <thead>
            <tr class="border-b border-default text-left">
              <th class="py-2">
                时间
              </th><th>管理员</th><th>操作</th><th>详情</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in audit.items" :key="row.id" class="border-b border-default align-top">
              <td class="py-1.5 whitespace-nowrap">
                {{ formatTime(row.createdAt) }}
              </td><td>{{ row.admin ?? '已注销' }}</td><td>{{ ACTIONS[row.action] ?? row.action }}</td>
              <td class="break-all text-muted">
                {{ row.targetId }} {{ JSON.stringify(row.detail) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
