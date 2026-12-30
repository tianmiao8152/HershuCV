<script setup lang="ts">
import { clearBackups } from '~/utils/drafts'
import { downloadBlob, errorText } from '~/utils/resume-files'

definePageMeta({ middleware: 'auth' })
useHead({ title: '账号设置' })

const toast = useToast()
const { user, refresh } = useAccount()
const name = ref(user.value?.name ?? '')
const password = reactive({ current: '', next: '', confirm: '' })
const confirmField = useTemplateRef('confirmField')
const hasPassword = ref(true)
const deleting = ref(false)
const confirmText = ref('')
const deletePassword = ref('')
const busy = ref('')

onMounted(async () => {
  const accounts = await $fetch<{ providerId: string }[]>('/api/auth/list-accounts').catch(() => undefined)
  if (accounts) hasPassword.value = accounts.some(account => account.providerId === 'credential')
})

/** 左侧导航；没有密码的账号不显示“修改密码” */
const sections = computed(() => [
  { id: 'profile', label: '个人资料' },
  ...(hasPassword.value ? [{ id: 'password', label: '修改密码' }] : []),
  { id: 'export', label: '导出个人数据' },
  { id: 'delete', label: '注销账号' }
])

async function run(key: string, action: () => Promise<unknown>, success: string, describe: (error: unknown) => string = authErrorText) {
  busy.value = key
  try {
    await action()
    toast.add({ title: success, color: 'success' })
    return true
  } catch (error) {
    toast.add({ title: describe(error), color: 'error' })
    return false
  } finally {
    busy.value = ''
  }
}

const saveName = () => run('name', async () => {
  await $fetch('/api/auth/update-user', { method: 'POST', body: { name: name.value.trim() } })
  await refresh()
}, '昵称已保存')

const savePassword = () => confirmField.value?.validate() && run('password', async () => {
  await $fetch('/api/auth/change-password', { method: 'POST', body: { currentPassword: password.current, newPassword: password.next, revokeOtherSessions: true } })
  password.current = password.next = password.confirm = ''
}, '密码已修改，其他设备需要重新登录')

const exportData = () => run('export', async () => {
  downloadBlob(await $fetch<Blob>('/api/me/export', { responseType: 'blob' }), 'hershucv-data.json')
}, '已开始下载', errorText)

async function deleteAccount() {
  const done = await run('delete', async () => {
    await $fetch('/api/auth/delete-user', { method: 'POST', body: hasPassword.value ? { password: deletePassword.value } : {} })
    await clearBackups().catch(() => undefined)
  }, '账号已注销')
  if (!done) return
  user.value = null
  await navigateTo('/')
}
</script>

<template>
  <UContainer class="py-8 lg:py-12">
    <h1 class="text-heading">
      账号设置
    </h1>
    <div class="mt-6 grid gap-8 lg:grid-cols-[280px_minmax(0,640px)]">
      <nav class="hidden lg:block" aria-label="设置分类">
        <div class="sticky top-24 space-y-1">
          <a v-for="item in sections" :key="item.id" :href="`#${item.id}`" class="fluent-nav-item block px-4 py-2">{{ item.label }}</a>
        </div>
      </nav>
      <div class="space-y-6">
        <form id="profile" class="fluent-card scroll-mt-24 space-y-4 p-6" @submit.prevent="saveName">
          <h2 class="text-xl font-semibold">
            个人资料
          </h2>
          <p class="text-sm text-muted">
            登录邮箱：{{ user?.email }}
          </p>
          <UFormField label="昵称">
            <UInput v-model="name" class="w-full" required :maxlength="50" />
          </UFormField>
          <UButton type="submit" label="保存昵称" :disabled="!name.trim()" :loading="busy === 'name'" />
        </form>

        <form v-if="hasPassword" id="password" class="fluent-card scroll-mt-24 space-y-4 p-6" @submit.prevent="savePassword">
          <h2 class="text-xl font-semibold">
            修改密码
          </h2>
          <UFormField label="当前密码">
            <UInput v-model="password.current" type="password" class="w-full" autocomplete="current-password" required />
          </UFormField>
          <UFormField label="新密码" help="至少 8 位">
            <UInput v-model="password.next" type="password" class="w-full" autocomplete="new-password" required :minlength="8" :maxlength="128" />
          </UFormField>
          <PasswordConfirmField ref="confirmField" v-model="password.confirm" :password="password.next" label="重复新密码" />
          <UButton type="submit" label="修改密码" :loading="busy === 'password'" />
        </form>

        <section id="export" class="fluent-card scroll-mt-24 space-y-3 p-6">
          <h2 class="text-xl font-semibold">
            导出个人数据
          </h2>
          <p class="text-sm text-muted">
            下载账号资料、全部简历和分享设置。
          </p>
          <UButton variant="outline" label="下载数据" :loading="busy === 'export'" @click="exportData" />
        </section>

        <section id="delete" class="fluent-card scroll-mt-24 space-y-3 p-6">
          <h2 class="text-xl font-semibold">
            注销账号
          </h2>
          <p class="text-sm text-muted">
            立即删除账号、全部简历、分享链接和头像，无法恢复。本机草稿不受影响。
          </p>
          <UButton color="error" variant="outline" label="注销账号" @click="deleting = true" />
        </section>
      </div>
    </div>

    <UModal v-model:open="deleting" title="注销账号" description="账号和全部云端内容将被永久删除。">
      <template #body>
        <div class="space-y-4">
          <UFormField label="输入“注销”以确认">
            <UInput v-model="confirmText" class="w-full" />
          </UFormField>
          <UFormField v-if="hasPassword" label="密码">
            <UInput v-model="deletePassword" type="password" class="w-full" autocomplete="current-password" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <UButton color="error" label="永久注销" :disabled="confirmText !== '注销' || (hasPassword && !deletePassword)" :loading="busy === 'delete'" @click="deleteAccount" />
        <UButton variant="ghost" color="neutral" label="取消" @click="deleting = false" />
      </template>
    </UModal>
  </UContainer>
</template>
