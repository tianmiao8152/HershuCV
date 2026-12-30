<script setup lang="ts">
/** 重复输入新密码。提交前调用 validate()，不一致时显示提示并把焦点移到输入框。 */
const props = defineProps<{ password: string, label: string }>()
const value = defineModel<string>({ required: true })
const input = useTemplateRef<{ inputRef?: HTMLInputElement | null }>('input')

// 离开输入框或提交后才提示，避免刚开始输入就报错；清空后重新开始
const checked = ref(false)
watch(value, (next) => { if (!next) checked.value = false })
const error = computed(() => checked.value && value.value !== props.password ? '两次输入的密码不一致' : undefined)

function validate() {
  checked.value = true
  if (!error.value) return true
  input.value?.inputRef?.focus()
  return false
}
defineExpose({ validate })
</script>

<template>
  <!-- 始终保留一行说明，出现错误时按钮不会移动 -->
  <UFormField :label="label" help="再输入一次，避免输错" :error="error">
    <UInput ref="input" v-model="value" class="w-full" type="password" autocomplete="new-password" :maxlength="128" required @blur="checked = !!value" />
  </UFormField>
</template>
