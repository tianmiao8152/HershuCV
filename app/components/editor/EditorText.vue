<script setup lang="ts">
import type { ResumeLocale } from '#shared/schemas/resume'

/** 双语文字输入：只编辑当前语言，缺少译文时提示另一种语言的内容。 */
const props = withDefaults(defineProps<{
  label: string
  value: { zh: string, en: string }
  locale: ResumeLocale
  markdown?: boolean
  maxlength?: number
}>(), { maxlength: 200 })

const value = toRef(props, 'value')
const other = computed(() => value.value[props.locale === 'zh' ? 'en' : 'zh'].trim())
const missing = computed(() => !value.value[props.locale].trim() && !!other.value)
const box = useTemplateRef<{ textareaRef: HTMLTextAreaElement }>('box')

/** 在选中文字两侧或行首插入 Markdown 标记。 */
async function insert(kind: 'bold' | 'list' | 'link') {
  const area = box.value?.textareaRef
  if (!area) return
  const { selectionStart: start, selectionEnd: end } = area
  const text = value.value[props.locale]
  const selected = text.slice(start, end)
  let from = start
  let replacement: string
  if (kind === 'list') {
    from = text.lastIndexOf('\n', start - 1) + 1
    replacement = text.slice(from, end).split('\n').map(line => line.startsWith('- ') ? line : `- ${line}`).join('\n')
  } else {
    replacement = kind === 'bold' ? `**${selected || '文字'}**` : `[${selected || '文字'}](https://)`
  }
  value.value[props.locale] = text.slice(0, from) + replacement + text.slice(end)
  await nextTick()
  area.focus()
  area.setSelectionRange(from + replacement.length, from + replacement.length)
}
</script>

<template>
  <UFormField :label="label" :help="missing ? `缺少${locale === 'zh' ? '中文' : '英文'}，导出时不显示` : undefined" :ui="{ help: 'text-warning' }">
    <template v-if="markdown" #hint>
      <span class="flex">
        <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-bold" aria-label="加粗" @click="insert('bold')" />
        <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-list" aria-label="列表" @click="insert('list')" />
        <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-link" aria-label="链接" @click="insert('link')" />
      </span>
    </template>
    <UTextarea
      v-if="markdown"
      ref="box"
      v-model="value[locale]"
      class="w-full"
      autoresize
      :rows="4"
      :maxrows="16"
      :maxlength="maxlength"
      :placeholder="other.slice(0, 120) || '支持 Markdown'"
    />
    <UInput v-else v-model="value[locale]" class="w-full" :maxlength="maxlength" :placeholder="other" />
  </UFormField>
</template>
