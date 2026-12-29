<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
useHead({ title: '管理后台' })
const { isLoading } = useLoadingIndicator()
const links = [
  { label: '看板', to: '/admin' },
  { label: '用户', to: '/admin/users' },
  { label: '模板', to: '/admin/templates' },
  { label: '系统设置', to: '/admin/settings' }
]
</script>

<template>
  <UContainer class="py-8 lg:py-12">
    <h1 class="text-heading">
      管理后台
    </h1>
    <div class="mt-6 grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-8">
      <nav aria-label="管理后台" class="flex gap-1 overflow-x-auto p-1 lg:flex-col">
        <NuxtLink v-for="link in links" :key="link.to" :to="link.to" class="fluent-nav-item shrink-0 px-4 py-2">{{ link.label }}</NuxtLink>
      </nav>
      <p v-if="isLoading" class="flex items-center justify-center gap-2 py-16 text-muted" role="status">
        <UIcon name="i-lucide-loader-circle" class="animate-spin" />正在读取…
      </p>
      <div v-show="!isLoading" class="min-w-0">
        <NuxtPage />
      </div>
    </div>
  </UContainer>
</template>
