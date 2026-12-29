<script setup lang="ts">
import type { ResumeDocument, ResumeLocale } from '#shared/schemas/resume'
import { basicInfoOf } from '~/utils/resume-files'

definePageMeta({ layout: false })

const token = String(useRoute().params.token)
const { data, error } = await useFetch<{ title: string, document: ResumeDocument }>(`/api/share/${encodeURIComponent(token)}`)
if (error.value || !data.value) {
  throw createError({ statusCode: error.value?.statusCode === 404 ? 404 : 500, statusMessage: 'Not Found', message: error.value?.statusCode === 404 ? '分享链接不存在或已关闭' : '暂时无法打开，请稍后再试', fatal: true })
}

const resume = data.value
const locale = ref<ResumeLocale>(resume.document.locales[0]!)
const assetId = basicInfoOf(resume.document)?.avatarAssetId
const avatarUrl = assetId ? `/api/share/${token}/assets/${assetId}` : undefined
const print = () => window.print()

useHead({ title: resume.title, titleTemplate: null, meta: [{ name: 'robots', content: 'noindex, nofollow' }] })
</script>

<template>
  <div class="min-h-dvh bg-elevated print:bg-white">
    <header class="flex flex-wrap items-center gap-2 fluent-bar border-b border-default px-4 py-3 print:hidden">
      <h1 class="min-w-0 flex-1 truncate text-base font-semibold">
        {{ resume.title }}
      </h1>
      <template v-if="resume.document.locales.length > 1">
        <UButton v-for="item in resume.document.locales" :key="item" size="sm" :color="locale === item ? 'primary' : 'neutral'" :variant="locale === item ? 'solid' : 'ghost'" :label="item === 'zh' ? '中文' : 'English'" :aria-pressed="locale === item" @click="locale = item" />
      </template>
      <UButton size="sm" variant="outline" color="neutral" icon="i-lucide-printer" label="打印" @click="print" />
    </header>
    <main class="p-3 sm:p-6 print:p-0">
      <ResumePreview :document="resume.document" :locale="locale" :avatar-url="avatarUrl" />
    </main>
    <footer class="pb-6 text-center text-xs text-muted print:hidden">
      由 <NuxtLink to="/" class="underline">鹤书简历 HershuCV</NuxtLink> 制作
    </footer>
  </div>
</template>
