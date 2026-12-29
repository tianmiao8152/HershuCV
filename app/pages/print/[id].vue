<script setup lang="ts">
import type { ResumeLocale } from '#shared/schemas/resume'
import { errorText, loadResume, type LoadedResume } from '~/utils/resume-files'

definePageMeta({ layout: false })

const route = useRoute()
const id = String(route.params.id)
const { ensure } = useAccount()
const resume = shallowRef<LoadedResume>()
const failure = ref('')
const { url: avatarUrl, settled } = useAvatarUrl(id, () => resume.value?.document)
const locale = computed<ResumeLocale>(() => {
  const locales = resume.value?.document.locales ?? ['zh']
  const wanted = route.query.locale as ResumeLocale
  return locales.includes(wanted) ? wanted : locales[0]!
})
const unsupported = ref(false)
const ready = ref(false)
let printed = false

// 浏览器用页面标题作为 PDF 的默认文件名
// 浏览器用页面标题作为 PDF 的默认文件名，因此不加站点名
useHead({ title: () => resume.value?.title ?? '打印简历', titleTemplate: null })

onMounted(async () => {
  unsupported.value = /MicroMessenger/i.test(navigator.userAgent)
  try {
    const user = await ensure()
    resume.value = await loadResume(id, user?.id)
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 401) return navigateTo({ path: '/login', query: { redirect: route.fullPath } })
    failure.value = errorText(error, '无法打开这份简历')
  }
})

function print() {
  window.print()
}

/** 字体、头像和分页全部就绪后才打印。 */
function onPaginated() {
  ready.value = true
  if (route.query.auto !== '1' || printed || unsupported.value) return
  printed = true
  // 等标题写入页面后再打开打印窗口
  setTimeout(print, 100)
}
</script>

<template>
  <div class="min-h-dvh bg-elevated print:bg-white">
    <div class="flex flex-wrap items-center justify-center gap-3 border-b border-default bg-default p-3 text-sm print:hidden">
      <template v-if="unsupported">
        <span role="alert">微信内无法打印，请点右上角“在浏览器打开”，或改用电脑上的 Chrome / Edge。</span>
      </template>
      <template v-else>
        <UButton label="打印 / 存为 PDF" icon="i-lucide-printer" :disabled="!ready" @click="print" />
        <span class="text-muted">在打印窗口的“目标打印机”中选择“另存为 PDF”，边距选“默认”，并勾选“背景图形”。</span>
      </template>
    </div>
    <p v-if="failure" class="p-10 text-center print:hidden" role="alert">
      {{ failure }}
    </p>
    <div v-else-if="resume && settled" class="p-4 print:p-0">
      <ResumePreview :document="resume.document" :locale="locale" :avatar-url="avatarUrl" @paginated="onPaginated" />
    </div>
  </div>
</template>
