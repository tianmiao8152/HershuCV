<script setup lang="ts">
import '@fontsource-variable/noto-sans-sc/index.css'
import '~/assets/css/resume.css'
import type { ResumeDocument, ResumeLocale, ResumeStyleOverride } from '#shared/schemas/resume'
import { buildFlows, effectiveStyle, styleVariables } from '~/utils/resume-blocks'
import { fitOnePage, layoutPages, type FitResult, type ResumePage } from '~/utils/resume-layout'

const props = withDefaults(defineProps<{
  document: ResumeDocument
  locale: ResumeLocale
  avatarUrl?: string
  scale?: number
  /** 尚未应用的样式（智能一页预览） */
  previewStyle?: ResumeStyleOverride
  /** 只显示前几页，用于缩略图 */
  maxPages?: number
}>(), { scale: 1, avatarUrl: undefined, previewStyle: undefined, maxPages: undefined })

const emit = defineEmits<{ paginated: [pages: number] }>()

const measure = useTemplateRef<HTMLElement>('measure')
const flows = computed(() => buildFlows(props.document, props.locale))
const style = computed(() => ({ ...effectiveStyle(props.document, props.locale), ...props.previewStyle }))
const variables = computed(() => styleVariables(style.value))
const sheetClass = computed(() => ['rz-sheet', `rz-${props.document.template}`])
const flowNames = computed(() => props.document.template === 'creative' ? ['side', 'main'] as const : ['main'] as const)
const pages = shallowRef<ResumePage[]>([])
const mounted = ref(false)
const ready = ref(false)
const shownPages = computed(() => props.maxPages ? pages.value.slice(0, props.maxPages) : pages.value)

let disposed = false
let round = 0

/** 内容、样式或头像变化后重新分页。 */
async function refresh() {
  const current = ++round
  await nextTick()
  if (disposed || !measure.value) return
  // 先按已加载的字体给出结果，避免输入时停顿
  relayout()
  await Promise.all([
    // 字体按字符分片，明确加载当前文字用到的分片后再测量
    document.fonts.load('400 14px "Noto Sans SC Variable"', measure.value.textContent || ' ').catch(() => undefined),
    ...[...measure.value.querySelectorAll('img')].map(image => image.decode().catch(() => undefined))
  ])
  await document.fonts.ready
  if (disposed || current !== round || !measure.value) return
  relayout()
  await nextTick()
  if (disposed || current !== round) return
  ready.value = true
  emit('paginated', pages.value.length)
}

function relayout() {
  pages.value = layoutPages(measure.value!, flows.value, style.value)
}

watch([flows, style, () => props.avatarUrl], () => {
  ready.value = false
  void refresh()
})
onMounted(() => {
  mounted.value = true
  void refresh()
})
onBeforeUnmount(() => {
  disposed = true
})

defineExpose({
  fit: (): FitResult => fitOnePage(measure.value!, effectiveStyle(props.document, props.locale))
})
</script>

<template>
  <div class="rz-root" :lang="locale === 'zh' ? 'zh-CN' : 'en'" :data-ready="ready || undefined">
    <!-- 服务端渲染时直接显示，进入浏览器后只用于测量 -->
    <div
      ref="measure"
      :class="[...sheetClass, mounted ? 'rz-measure' : 'rz-flowing']"
      :style="variables"
      :aria-hidden="mounted || undefined"
      :inert="mounted || undefined"
    >
      <div v-for="flow in flowNames" :key="flow" :class="['rz-column', `rz-${flow}`]" :data-flow="flow">
        <ResumeBlock v-for="block in flows[flow]" :key="block.key" :block="block" :locale="locale" :avatar-url="avatarUrl" />
      </div>
    </div>
    <div class="rz-pages" :style="{ zoom: scale }">
      <section v-for="(page, number) in shownPages" :key="number" :class="sheetClass" :style="variables" data-testid="resume-page">
        <div v-for="flow in flowNames" :key="flow" :class="['rz-column', `rz-${flow}`]">
          <ResumeBlock v-for="block in page[flow]" :key="block.key" :block="block" :locale="locale" :avatar-url="avatarUrl" />
        </div>
      </section>
    </div>
  </div>
</template>
