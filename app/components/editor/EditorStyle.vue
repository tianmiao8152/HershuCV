<script setup lang="ts">
import { RESUME_TEMPLATES, type ResumeDocument, type ResumeLocale, type ResumeStyle } from '#shared/schemas/resume'
import { TEMPLATE_NAMES } from '~/utils/labels'
import { effectiveStyle } from '~/utils/resume-blocks'

const props = defineProps<{ document: ResumeDocument, locale: ResumeLocale }>()
const document = toRef(props, 'document')
const style = computed(() => effectiveStyle(document.value, props.locale))
const overridden = computed(() => Object.keys(document.value.styleOverrides?.[props.locale] ?? {}).length > 0)

/** 当前语言有独立设置的项目只改当前语言，其余为中英文共用。 */
function set<K extends keyof ResumeStyle>(key: K, value: ResumeStyle[K]) {
  const override = document.value.styleOverrides?.[props.locale]
  if (override && key in override) (override as Partial<ResumeStyle>)[key] = value
  else document.value.style[key] = value
}

const COLORS = ['#1677ff', '#0f766e', '#15803d', '#b45309', '#be123c', '#7c3aed', '#374151']
type NumberKey = { [K in keyof ResumeStyle]: ResumeStyle[K] extends number ? K : never }[keyof ResumeStyle]
const sliders = computed(() => ([
  { key: 'fontSize', label: '正文字号', min: 9, max: 20, step: 0.5, unit: 'px' },
  { key: 'headingFontSize', label: '标题字号', min: 11, max: 28, step: 0.5, unit: 'px' },
  { key: 'lineHeight', label: '行高', min: 1.1, max: 2.2, step: 0.05, unit: '' },
  { key: 'moduleGap', label: '模块间距', min: 4, max: 64, step: 1, unit: 'px' },
  { key: 'marginTop', label: '上边距', min: 12, max: 80, step: 1, unit: 'px' },
  { key: 'marginRight', label: '右边距', min: 12, max: 80, step: 1, unit: 'px' },
  { key: 'marginBottom', label: '下边距', min: 12, max: 80, step: 1, unit: 'px' },
  { key: 'marginLeft', label: '左边距', min: 12, max: 80, step: 1, unit: 'px' },
  { key: 'avatarScale', label: '头像大小', min: 0.5, max: 2, step: 0.05, unit: '×' },
  ...(document.value.template === 'creative' ? [{ key: 'sidebarWidth', label: '侧边栏宽度', min: 20, max: 45, step: 1, unit: '%' }] : [])
] as { key: NumberKey, label: string, min: number, max: number, step: number, unit: string }[]))

function toggleLocale(locale: ResumeLocale, enabled: boolean) {
  document.value.locales = (['zh', 'en'] as const).filter(item => item === locale ? enabled : document.value.locales.includes(item))
}

function clearOverrides() {
  const { [props.locale]: _removed, ...rest } = document.value.styleOverrides ?? {}
  if (Object.keys(rest).length) document.value.styleOverrides = rest
  else delete document.value.styleOverrides
}
</script>

<template>
  <div class="space-y-6">
    <fieldset>
      <legend class="mb-2 text-sm font-semibold">
        版式
      </legend>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <UButton
          v-for="template in RESUME_TEMPLATES"
          :key="template"
          block
          size="sm"
          :color="document.template === template ? 'primary' : 'neutral'"
          :variant="document.template === template ? 'solid' : 'outline'"
          :label="TEMPLATE_NAMES[template]"
          :aria-pressed="document.template === template"
          @click="document.template = template"
        />
      </div>
    </fieldset>

    <fieldset>
      <legend class="mb-2 text-sm font-semibold">
        简历语言
      </legend>
      <div class="flex gap-6">
        <UCheckbox
          v-for="item in (['zh', 'en'] as const)"
          :key="item"
          :label="item === 'zh' ? '中文' : 'English'"
          :model-value="document.locales.includes(item)"
          :disabled="document.locales.length === 1 && document.locales.includes(item)"
          @update:model-value="toggleLocale(item, !!$event)"
        />
      </div>
    </fieldset>

    <UAlert v-if="overridden" color="neutral" variant="subtle" :title="`${locale === 'zh' ? '中文' : '英文'}版有独立样式`" description="由智能一页写入，只影响当前语言。">
      <template #actions>
        <UButton size="xs" variant="outline" color="neutral" label="恢复为共用样式" @click="clearOverrides" />
      </template>
    </UAlert>

    <fieldset>
      <legend class="mb-2 text-sm font-semibold">
        主题色
      </legend>
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-for="color in COLORS"
          :key="color"
          type="button"
          class="size-8 rounded-full border-2 ring-inset"
          :class="style.themeColor === color ? 'border-white ring-2 ring-offset-0 ring-(--fluent-blue)' : 'border-white'"
          :style="{ backgroundColor: color }"
          :aria-label="`主题色 ${color}`"
          :aria-pressed="style.themeColor === color"
          @click="set('themeColor', color)"
        />
        <input type="color" class="h-8 w-12 cursor-pointer" aria-label="自定义主题色" :value="style.themeColor" @input="set('themeColor', ($event.target as HTMLInputElement).value)">
      </div>
    </fieldset>
    <label v-if="document.template === 'creative'" class="flex items-center gap-3 text-sm font-semibold">
      侧边栏颜色
      <input type="color" class="h-8 w-12 cursor-pointer" :value="style.sidebarColor" @input="set('sidebarColor', ($event.target as HTMLInputElement).value)">
    </label>

    <div class="grid gap-x-8 gap-y-6 sm:grid-cols-2">
      <div v-for="item in sliders" :key="item.key">
        <div class="mb-2 flex justify-between text-sm">
          <span>{{ item.label }}</span><span class="tabular-nums text-muted">{{ style[item.key] }}{{ item.unit }}</span>
        </div>
        <USlider :model-value="style[item.key]" :min="item.min" :max="item.max" :step="item.step" :aria-label="item.label" @update:model-value="set(item.key, Number($event))" />
      </div>
    </div>
    <USwitch :model-value="style.divider" label="条目分割线" @update:model-value="set('divider', $event)" />
  </div>
</template>
