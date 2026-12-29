<script setup lang="ts">
import { formatTime } from '~/utils/labels'
import { errorText } from '~/utils/resume-files'

interface Row { id: string, name: string, email: string, emailVerified: boolean, role: 'user' | 'admin', disabled: boolean, createdAt: string, resumes: number }

const toast = useToast()
const { user } = useAccount()
const input = ref('')
const q = ref('')
const page = ref(1)
const { data, error, refresh } = await useFetch<{ items: Row[], total: number, pageSize: number }>('/api/admin/users', { query: { q, page } })

function search() {
  page.value = 1
  q.value = input.value.trim()
}

const pending = shallowRef<{ row: Row, change: { role?: Row['role'], disabled?: boolean }, title: string, text: string }>()
function ask(row: Row, change: { role?: Row['role'], disabled?: boolean }) {
  const [title, text] = change.disabled !== undefined
    ? change.disabled ? ['禁用账号', '该用户会立即退出登录，且无法再登录。已开启的分享链接不受影响。'] : ['启用账号', '该用户可以重新登录。']
    : change.role === 'admin' ? ['设为管理员', '该用户将可以管理用户、模板和系统设置。'] : ['取消管理员', '该用户将无法再进入管理后台。']
  pending.value = { row, change, title: title!, text: text! }
}
async function apply() {
  const { row, change } = pending.value!
  pending.value = undefined
  try {
    await $fetch(`/api/admin/users/${encodeURIComponent(row.id)}`, { method: 'PATCH', body: change })
    toast.add({ title: '已更新', color: 'success' })
  } catch (reason) {
    toast.add({ title: errorText(reason), color: 'error' })
  }
  await refresh()
}
</script>

<template>
  <div class="space-y-4">
    <form class="flex max-w-md gap-2" @submit.prevent="search">
      <UInput v-model="input" class="flex-1" placeholder="搜索邮箱或昵称" aria-label="搜索邮箱或昵称" />
      <UButton type="submit" variant="outline" label="搜索" />
    </form>
    <UAlert v-if="error" color="error" variant="subtle" :title="errorText(error)" />
    <div class="overflow-x-auto">
      <table class="w-full min-w-3xl text-sm">
        <thead>
          <tr class="border-b border-default text-left">
            <th class="py-2">
              用户
            </th><th>状态</th><th>简历数</th><th>注册时间</th><th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in data?.items" :key="row.id" class="border-b border-default" data-testid="user-row">
            <td class="py-2">
              {{ row.name }}<br><span class="text-muted">{{ row.email }}</span>
            </td>
            <td class="space-x-1">
              <UBadge v-if="row.role === 'admin'" size="sm" variant="subtle" label="管理员" />
              <UBadge v-if="row.disabled" size="sm" color="error" variant="subtle" label="已禁用" />
              <UBadge v-if="!row.emailVerified" size="sm" color="neutral" variant="subtle" label="邮箱未验证" />
            </td>
            <td class="tabular-nums">
              {{ row.resumes }}
            </td>
            <td>{{ formatTime(row.createdAt) }}</td>
            <td class="text-right">
              <template v-if="row.id !== user?.id">
                <UButton size="xs" variant="ghost" color="neutral" :label="row.role === 'admin' ? '取消管理员' : '设为管理员'" @click="ask(row, { role: row.role === 'admin' ? 'user' : 'admin' })" />
                <UButton size="xs" variant="ghost" :color="row.disabled ? 'neutral' : 'error'" :label="row.disabled ? '启用' : '禁用'" @click="ask(row, { disabled: !row.disabled })" />
              </template>
              <span v-else class="text-muted">当前账号</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="data && !data.items.length" class="py-8 text-center text-muted">
      没有符合条件的用户
    </p>
    <UPagination v-if="data && data.total > data.pageSize" v-model:page="page" :total="data.total" :items-per-page="data.pageSize" />
    <UModal :open="!!pending" :title="`${pending?.title}：${pending?.row.email}`" :description="pending?.text" @update:open="pending = undefined">
      <template #footer>
        <UButton label="确认" @click="apply" />
        <UButton variant="ghost" color="neutral" label="取消" @click="pending = undefined" />
      </template>
    </UModal>
  </div>
</template>
