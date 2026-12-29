<script setup lang="ts">
import type { ResumeDocument, ResumeLocale, ResumeStyleOverride } from '#shared/schemas/resume'

/** 按容器宽度缩放的简历预览。 */
defineProps<{
  document: ResumeDocument
  locale: ResumeLocale
  avatarUrl?: string
  previewStyle?: ResumeStyleOverride
  maxPages?: number
}>()
const emit = defineEmits<{ paginated: [pages: number] }>()

const PAPER_WIDTH = 210 / 25.4 * 96
const box = useTemplateRef<HTMLElement>('box')
const paper = useTemplateRef('paper')
const scale = ref(1)
let observer: ResizeObserver | undefined

onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    // 手机上切到“编辑”时容器宽度为 0，保留原比例
    if (entry!.contentRect.width) scale.value = Math.min(1, entry!.contentRect.width / PAPER_WIDTH)
  })
  observer.observe(box.value!)
})
onBeforeUnmount(() => observer?.disconnect())

defineExpose({ fit: () => paper.value!.fit() })
</script>

<template>
  <div ref="box" class="flex w-full justify-center overflow-x-clip print:block print:overflow-visible">
    <ResumePaper
      ref="paper"
      :document="document"
      :locale="locale"
      :avatar-url="avatarUrl"
      :preview-style="previewStyle"
      :max-pages="maxPages"
      :scale="scale"
      @paginated="emit('paginated', $event)"
    />
  </div>
</template>
