<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import { BUILTIN_MODULE_TITLES, MODULE_TYPES, type ModuleType, type ResumeDocument, type ResumeLocale, type ResumeModule } from '#shared/schemas/resume'
import { createModule } from '#shared/utils/resume'

/** 模块标签：选择、拖拽排序、显示隐藏、添加删除。 */
const props = defineProps<{ document: ResumeDocument, locale: ResumeLocale }>()
const selected = defineModel<string>('selected', { required: true })
const document = toRef(props, 'document')
const toast = useToast()

const titleOf = (module: ResumeModule) => module.title[props.locale] || BUILTIN_MODULE_TITLES[module.type][props.locale]

const addable = computed(() => MODULE_TYPES
  .filter(type => type === 'custom' || !document.value.modules.some(module => module.type === type))
  .map(type => ({ label: BUILTIN_MODULE_TITLES[type][props.locale], onSelect: () => add(type) })))

function add(type: ModuleType) {
  const module = createModule(type)
  if (type === 'basic') document.value.modules.unshift(module)
  else document.value.modules.push(module)
  selected.value = module.id
}

function move(index: number, step: number) {
  const modules = document.value.modules
  modules.splice(index + step, 0, modules.splice(index, 1)[0]!)
}

function remove(index: number) {
  const owner = document.value
  const [removed] = owner.modules.splice(index, 1)
  if (selected.value === removed!.id) selected.value = owner.modules[Math.max(0, index - 1)]?.id ?? 'style'
  toast.add({
    title: `已删除“${titleOf(removed!)}”`,
    actions: [{
      label: '撤销',
      onClick: () => {
        if (!owner.modules.some(module => module.id === removed!.id)) owner.modules.splice(index, 0, removed!)
      }
    }]
  })
}

const actions = (module: ResumeModule, index: number) => [[
  { label: '上移', icon: 'i-lucide-arrow-up', disabled: index === 0, onSelect: () => move(index, -1) },
  { label: '下移', icon: 'i-lucide-arrow-down', disabled: index === document.value.modules.length - 1, onSelect: () => move(index, 1) },
  { label: module.visible ? '隐藏' : '显示', icon: module.visible ? 'i-lucide-eye-off' : 'i-lucide-eye', onSelect: () => { module.visible = !module.visible } }
], [
  { label: '删除模块', icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => remove(index) }
]]
</script>

<template>
  <nav aria-label="简历模块" class="space-y-1">
    <button
      type="button"
      class="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-elevated"
      :class="{ 'bg-elevated font-medium text-primary': selected === 'style' }"
      :aria-current="selected === 'style' || undefined"
      @click="selected = 'style'"
    >
      <UIcon name="i-lucide-palette" class="size-4" />版式与样式
    </button>
    <VueDraggable v-model="document.modules" :animation="150" handle=".module-handle">
      <div
        v-for="(module, index) in document.modules"
        :key="module.id"
        class="group flex items-center rounded-md hover:bg-elevated"
        :class="{ 'bg-elevated': selected === module.id }"
        data-testid="module"
      >
        <UIcon name="i-lucide-grip-vertical" class="module-handle ml-1 size-4 shrink-0 cursor-grab text-muted" />
        <button
          type="button"
          class="min-w-0 flex-1 truncate px-2 py-2 text-left text-sm"
          :class="{ 'font-medium text-primary': selected === module.id, 'text-muted line-through': !module.visible }"
          :aria-current="selected === module.id || undefined"
          @click="selected = module.id"
        >
          {{ titleOf(module) }}
        </button>
        <UDropdownMenu :items="actions(module, index)">
          <UButton size="xs" variant="ghost" color="neutral" icon="i-lucide-ellipsis" :aria-label="`${titleOf(module)}：更多操作`" />
        </UDropdownMenu>
      </div>
    </VueDraggable>
    <UDropdownMenu v-if="document.modules.length < 30" :items="addable">
      <UButton block variant="outline" size="sm" icon="i-lucide-plus" label="添加模块" class="mt-2" />
    </UDropdownMenu>
  </nav>
</template>
