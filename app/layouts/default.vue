<script setup lang="ts">
const { user, loaded, ensure, signOut } = useAccount()
const toast = useToast()
const { data: site } = await useFetch('/api/site')
onMounted(ensure)

const menu = computed(() => [
  [{ label: user.value?.email ?? '', type: 'label' as const }],
  [
    { label: '账号设置', icon: 'i-lucide-settings', to: '/settings' },
    ...(user.value?.role === 'admin' ? [{ label: '管理后台', icon: 'i-lucide-shield', to: '/admin' }] : [])
  ],
  [{ label: '退出登录', icon: 'i-lucide-log-out', onSelect: logout }]
])

async function logout() {
  try {
    await signOut()
    await navigateTo('/')
  } catch (error) {
    toast.add({ title: authErrorText(error), color: 'error' })
  }
}
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <header class="sticky top-0 z-20 border-b border-default bg-default">
      <UContainer class="flex h-14 items-center gap-1 sm:gap-2">
        <NuxtLink to="/" class="mr-2 text-lg font-semibold">HershuCV</NuxtLink>
        <UButton to="/templates" variant="ghost" color="neutral" label="模板" />
        <UButton to="/resumes" variant="ghost" color="neutral" label="我的简历" />
        <div class="flex-1" />
        <UDropdownMenu v-if="user" :items="menu">
          <UButton variant="ghost" color="neutral" icon="i-lucide-circle-user" :label="user.name" :ui="{ label: 'hidden max-w-32 truncate sm:inline' }" aria-label="账号菜单" />
        </UDropdownMenu>
        <UButton v-else-if="loaded" to="/login" variant="outline" label="登录" />
      </UContainer>
    </header>
    <p v-if="site?.announcement" class="border-b border-default bg-elevated px-4 py-2 text-center text-sm whitespace-pre-line" role="status">
      {{ site.announcement }}
    </p>
    <main class="flex-1">
      <slot />
    </main>
    <footer class="border-t border-default py-6 text-center text-sm text-muted">
      HershuCV 免费开源 · <a class="underline" href="https://github.com/tianmiao8152/HershuCV" target="_blank" rel="noopener">源代码</a> · <NuxtLink to="/privacy" class="underline">隐私政策</NuxtLink>
    </footer>
  </div>
</template>
