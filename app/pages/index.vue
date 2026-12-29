<script setup lang="ts">
const renderedAt = useState('rendered-at', () => new Date().toISOString())
</script>

<template>
  <UContainer class="py-10">
    <div class="space-y-4">
      <h1 class="text-2xl font-semibold">
        HershuCV
      </h1>
      <p class="text-muted">
        开源简历生成器 · 服务端渲染于 <time>{{ renderedAt }}</time>
      </p>
      <div class="flex gap-3">
        <UButton to="/m0/print" label="分页打印样例" />
      </div>
    </div>
  </UContainer>
</template>
