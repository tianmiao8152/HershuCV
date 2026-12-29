<script setup lang="ts">
const renderedAt = useState('rendered-at', () => new Date().toISOString())
</script>

<template>
  <main>
    <h1>HershuCV</h1>
    <p>M0 技术验证 · 服务端渲染于 <time>{{ renderedAt }}</time></p>
    <NuxtLink to="/m0/print">分页打印样例</NuxtLink>
  </main>
</template>
