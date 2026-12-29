<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
useHead({ title: '管理后台 · HershuCV' })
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
    <NuxtPage />
  </UContainer>
</template>
