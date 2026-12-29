<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const text = computed(() => /[\u4E00-\u9FFF]/.test(props.error.message)
  ? props.error.message
  : props.error.statusCode === 404 ? '页面不存在' : '页面出错了，请稍后再试')
</script>

<template>
  <div class="fluent-glow min-h-dvh px-4 py-24">
    <div class="fluent-card mx-auto max-w-md space-y-4 p-6 text-center">
      <h1 class="text-heading">
        {{ text }}
      </h1>
      <UButton label="返回首页" @click="clearError({ redirect: '/' })" />
    </div>
  </div>
</template>
