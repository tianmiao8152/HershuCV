<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import type { ResumeLocale, ResumeModule } from '#shared/schemas/resume'
import { createItem, randomId } from '#shared/utils/resume'

const props = defineProps<{ resumeId: string, module: ResumeModule, locale: ResumeLocale, avatarUrl?: string }>()
const module = toRef(props, 'module')
const toast = useToast()

type Item = Exclude<ResumeModule, { type: 'basic' }>['items'][number]
const items = computed({
  get: () => module.value.items as Item[],
  set: (value) => {
    module.value.items = value as never
  }
})
/** 收起的条目 */
const collapsed = reactive(new Set<string>())

function titleOf(item: Item): string {
  const value = 'school' in item ? item.school : 'organization' in item ? item.organization : 'issuer' in item ? item.title : 'category' in item ? item.category : item.heading
  return value[props.locale] || value.zh || value.en || '未填写'
}

function move(index: number, step: number) {
  const next = [...items.value]
  next.splice(index + step, 0, next.splice(index, 1)[0]!)
  items.value = next
}

function duplicate(index: number) {
  const copy: Item = JSON.parse(JSON.stringify(items.value[index]))
  copy.id = randomId('item')
  items.value = items.value.toSpliced(index + 1, 0, copy)
}

function remove(index: number) {
  const removed = items.value[index]!
  items.value = items.value.toSpliced(index, 1)
  const target = module.value
  toast.add({
    title: `已删除“${titleOf(removed)}”`,
    actions: [{
      label: '撤销',
      onClick: () => {
        target.items = (target.items as Item[]).toSpliced(index, 0, removed) as never
      }
    }]
  })
}
</script>

<template>
  <EditorBasic v-if="module.type === 'basic' && module.items[0]" :resume-id="resumeId" :info="module.items[0]" :locale="locale" :avatar-url="avatarUrl" />
  <div v-else class="space-y-4">
    <EditorText label="模块标题" :value="module.title" :locale="locale" :maxlength="100" />
    <VueDraggable v-model="items" :animation="150" handle=".item-handle" class="space-y-3">
      <section v-for="(item, index) in items" :key="item.id" class="rounded-lg border border-default bg-default" data-testid="item">
        <div class="flex items-center gap-1 px-2 py-1.5">
          <UIcon name="i-lucide-grip-vertical" class="item-handle size-4 shrink-0 cursor-grab text-muted" />
          <button type="button" class="min-w-0 flex-1 truncate py-1 text-left text-sm font-medium" :class="{ 'text-muted line-through': !item.visible }" :aria-expanded="!collapsed.has(item.id)" @click="collapsed.has(item.id) ? collapsed.delete(item.id) : collapsed.add(item.id)">
            {{ titleOf(item) }}
          </button>
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-arrow-up" aria-label="上移条目" :disabled="index === 0" @click="move(index, -1)" />
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-arrow-down" aria-label="下移条目" :disabled="index === items.length - 1" @click="move(index, 1)" />
          <UButton size="xs" variant="ghost" color="neutral" :icon="item.visible ? 'i-lucide-eye' : 'i-lucide-eye-off'" :aria-label="item.visible ? '隐藏条目' : '显示条目'" @click="item.visible = !item.visible" />
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-copy" aria-label="复制条目" @click="duplicate(index)" />
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-trash-2" aria-label="删除条目" @click="remove(index)" />
        </div>
        <div v-if="!collapsed.has(item.id)" class="border-t border-default p-3">
          <EditorItem :type="module.type" :item="item" :locale="locale" />
        </div>
      </section>
    </VueDraggable>
    <UButton v-if="items.length < 100" variant="outline" icon="i-lucide-plus" label="添加条目" @click="items = [...items, createItem(module.type) as Item]" />
  </div>
</template>
