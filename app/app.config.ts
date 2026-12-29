/** 流利设计的组件尺寸在这里设置，材质、阴影和状态在 app/assets/css/fluent.css。 */
const field = {
  slots: { base: 'fluent-input' },
  variants: { size: { sm: { base: 'px-3 py-1.5 text-base/5 md:text-sm/5' }, md: { base: 'px-3 py-2 text-base/5 md:text-sm/5' } } }
}
const flyout = {
  content: 'fluent-flyout ring-0 rounded-lg data-[state=open]:animate-[scale-in_150ms_var(--ease-out)] data-[state=closed]:animate-[scale-out_150ms_var(--ease-out)]',
  group: 'p-2',
  item: 'fluent-flyout-item'
}

export default defineAppConfig({
  icon: {
    // 规范要求线性图标为 1.5px 描边
    customize: (content: string) => content.replace(/stroke-width="[^"]*"/g, 'stroke-width="1.5"')
  },
  ui: {
    colors: { primary: 'fluent', neutral: 'neutral' },
    container: { base: 'px-4 sm:px-6 lg:px-6' },
    button: {
      slots: { base: 'fluent-button font-semibold' },
      variants: {
        size: {
          xs: { base: 'px-2 py-1 text-xs/4' },
          sm: { base: 'px-3 py-1.5 text-sm/5 gap-1.5' },
          md: { base: 'px-6 py-2.5 text-sm/5 gap-2' }
        }
      },
      compoundVariants: [
        { color: 'primary' as const, variant: 'solid' as const, class: 'fluent-accent fluent-accent-primary' },
        { color: 'error' as const, variant: 'solid' as const, class: 'fluent-accent fluent-accent-error' },
        { size: 'xs' as const, square: true, class: 'p-1' },
        { size: 'sm' as const, square: true, class: 'p-2' },
        { size: 'md' as const, square: true, class: 'p-2.5' }
      ]
    },
    input: field,
    textarea: field,
    select: { ...field, slots: { ...field.slots, ...flyout }, variants: { size: { md: { ...field.variants.size.md, item: 'px-3 py-2' } } } },
    dropdownMenu: { slots: flyout, variants: { size: { md: { item: 'px-3 py-2' } } } },
    checkbox: { slots: { base: 'rounded-[2px]' } },
    badge: { slots: { base: 'font-semibold' }, variants: { size: { sm: { base: 'rounded-full px-2 py-0.5 text-xs' }, md: { base: 'rounded-full' } } } },
    modal: { slots: { content: 'fluent-dialog ring-0' }, variants: { overlay: { true: { overlay: 'bg-black/40' } }, fullscreen: { false: { content: 'ring-0' } } } },
    toast: { slots: { root: 'fluent-flyout ring-0' } }
  }
})
