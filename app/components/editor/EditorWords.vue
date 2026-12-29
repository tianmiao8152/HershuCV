<script setup lang="ts">
/** 用逗号或顿号分隔的词语列表。 */
const props = defineProps<{ label: string, words: string[], max: number, maxLength: number, help?: string }>()
const emit = defineEmits<{ update: [words: string[]] }>()

const split = (value: string) => value.split(/[,，、;；\n]/).map(word => word.trim().slice(0, props.maxLength)).filter(Boolean).slice(0, props.max)
const text = ref('')

watch(() => props.words, (words) => {
  // 保留正在输入的分隔符，只有内容确实变化时才更新输入框
  if (split(text.value).join('\n') !== words.filter(Boolean).join('\n')) text.value = words.filter(Boolean).join('，')
}, { immediate: true, deep: true })

function update(value: string) {
  text.value = value
  emit('update', split(value))
}
</script>

<template>
  <UFormField :label="label" :help="help">
    <UInput :model-value="text" class="w-full" placeholder="用逗号分隔" @update:model-value="update(String($event ?? ''))" />
  </UFormField>
</template>
