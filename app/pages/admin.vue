<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
useHead({ title: '管理后台 · HershuCV' })
const { isLoading } = useLoadingIndicator()
const links = [
  { label: '看板', to: '/admin', exact: true },
  { label: '用户', to: '/admin/users' },
  { label: '模板', to: '/admin/templates' },
  { label: '系统设置', to: '/admin/settings' }
]
</script>

<template>
  <UContainer class="py-8">
    <h1 class="text-2xl font-semibold">
      管理后台
    </h1>
    <UNavigationMenu :items="links" class="my-4 border-b border-default" />
    <p v-if="isLoading" class="flex items-center justify-center gap-2 py-16 text-muted" role="status">
      <UIcon name="i-lucide-loader-circle" class="animate-spin" />正在读取…
    </p>
    <div v-show="!isLoading">
      <NuxtPage />
    </div>
  </UContainer>
</template>
