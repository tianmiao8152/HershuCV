<script setup lang="ts">
import { BRAND } from '#shared/brand'

const { user, loaded, ensure, signOut } = useAccount()
const toast = useToast()
const route = useRoute()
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
    <header class="fluent-bar sticky top-0 z-20 border-b border-default">
      <UContainer class="flex h-16 items-center gap-1 sm:gap-2">
        <NuxtLink to="/" class="mr-1 flex shrink-0 items-center gap-2 text-xl font-semibold sm:mr-3" :aria-label="`${BRAND.name} 首页`">
          <img src="/favicon.svg" alt="" width="28" height="28">
          <span class="hidden min-[26rem]:inline">{{ BRAND.shortName }}<span class="ml-2 hidden text-base font-normal text-muted md:inline">HershuCV</span></span>
        </NuxtLink>
        <UButton to="/templates" size="sm" variant="ghost" color="neutral" label="模板" />
        <UButton to="/resumes" size="sm" variant="ghost" color="neutral" label="我的简历" />
        <div class="flex-1" />
        <UDropdownMenu v-if="user" :items="menu">
          <UButton size="sm" variant="ghost" color="neutral" icon="i-lucide-circle-user" :label="user.name" :ui="{ label: 'hidden max-w-32 truncate sm:inline' }" aria-label="账号菜单" />
        </UDropdownMenu>
        <UButton v-else-if="loaded" to="/login" size="sm" variant="outline" label="登录" />
      </UContainer>
    </header>
    <p v-if="site?.announcement" class="border-b border-default bg-default px-4 py-2 text-center text-sm whitespace-pre-line" role="status">
      {{ site.announcement }}
    </p>
    <main class="flex-1" :data-clarity-unmask="isAnalyticsPage(route.path) || undefined">
      <slot />
    </main>
    <footer class="border-t border-default px-4 py-8 text-center text-sm text-muted">
      <p class="mb-2">
        {{ BRAND.name }} · {{ BRAND.slogan }}
      </p>
      免费开源 · <a class="underline" :href="BRAND.repository" target="_blank" rel="noopener">源代码</a> · <NuxtLink to="/privacy" class="underline">隐私政策</NuxtLink>
    </footer>
  </div>
</template>
