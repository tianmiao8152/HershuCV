<script setup lang="ts">
/** 年或年月。只在格式正确时写回，输入过程中的半截内容不影响保存。 */
const props = defineProps<{ label: string, allowPresent?: boolean }>()
const model = defineModel<string | undefined>()

const PATTERN = /^\d{4}(-(0[1-9]|1[0-2]))?$/
const text = ref('')
const invalid = ref(false)
const present = computed({
  get: () => model.value === 'present',
  set: (value: boolean) => {
    model.value = value ? 'present' : undefined
  }
})

watch(model, (value) => {
  const next = value === 'present' ? '' : value ?? ''
  if (normalize(text.value) !== next) {
    text.value = next
    invalid.value = false
  }
}, { immediate: true })

/** 2024.9、2024/09 等常见写法统一为 2024-09 */
function normalize(value: string) {
  const match = /^(\d{4})[-./年](\d{1,2})月?$/.exec(value.trim())
  return match ? `${match[1]}-${match[2]!.padStart(2, '0')}` : value.trim()
}

function update(value: string) {
  text.value = value
  const next = normalize(value)
  if (!next) model.value = undefined
  else if (PATTERN.test(next)) model.value = next
  if (!next || PATTERN.test(next)) invalid.value = false
}

function finish() {
  const next = normalize(text.value)
  invalid.value = !!next && !PATTERN.test(next)
  if (!invalid.value) text.value = next
}
</script>

<template>
  <div class="flex items-start gap-3">
    <UFormField :label="props.label" class="min-w-0 flex-1" :error="invalid ? '请填写年份或年月，如 2024-09' : undefined">
      <UInput :model-value="text" class="w-full" placeholder="2024-09" :disabled="present" :maxlength="10" @update:model-value="update(String($event ?? ''))" @blur="finish" />
    </UFormField>
    <!-- 放在表单项之外，否则会与输入框共用同一个 id -->
    <UCheckbox v-if="allowPresent" v-model="present" label="至今" class="mt-7.5" />
  </div>
</template>
