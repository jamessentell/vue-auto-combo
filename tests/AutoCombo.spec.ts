import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AutoCombo from '../src/AutoCombo.vue'
import autoComboSource from '../src/AutoCombo.vue?raw'

const FRUITS = ['Apple', 'Apricot', 'Banana', 'Blueberry', 'Cherry', 'Grape']

/**
 * Mounts AutoCombo with v-model wired up, so `update:modelValue` emissions
 * flow back into the `modelValue` prop like they would in a real app.
 */
function mountCombo(props: Record<string, unknown> = {}, slots: Record<string, string> = {}) {
  const wrapper = mount(AutoCombo, {
    props: {
      options: FRUITS,
      // Render the panel in place by default so `wrapper.find` reaches it; the
      // production default teleports it to <body>, out of the wrapper subtree.
      // Teleport behavior is covered in section 13.
      appendTo: 'self',
      ...props,
      'onUpdate:modelValue': async (value: string | string[] | null) => {
        await wrapper.setProps({ modelValue: value })
      },
    },
    slots,
    attachTo: document.body,
  })
  return wrapper
}

function input(wrapper: ReturnType<typeof mountCombo>) {
  return wrapper.find('input')
}

async function type(wrapper: ReturnType<typeof mountCombo>, text: string) {
  await input(wrapper).setValue(text)
}

async function key(wrapper: ReturnType<typeof mountCombo>, k: string) {
  await input(wrapper).trigger('keydown', { key: k })
}

function optionTexts(wrapper: ReturnType<typeof mountCombo>) {
  return wrapper.findAll('.ac-option').map((o) => o.text().replace(/✓$/, '').trim())
}

describe('1. core autocomplete behavior', () => {
  it('R1.1/R1.3 filters options with case-insensitive substring matching as the user types', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ap')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)
    expect(optionTexts(wrapper)).toEqual(['Apple', 'Apricot', 'Grape'])
    wrapper.unmount()
  })

  it('R1.4 supports a custom filter function', async () => {
    const wrapper = mountCombo({
      filter: (option: string, q: string) => option.toLowerCase().startsWith(q.toLowerCase()),
    })
    await type(wrapper, 'ap')
    expect(optionTexts(wrapper)).toEqual(['Apple', 'Apricot'])
    wrapper.unmount()
  })

  it('R1.5 highlights the matched portion of each suggestion', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'err')
    const marks = wrapper.findAll('.ac-match')
    expect(marks.length).toBeGreaterThan(0)
    expect(marks[0].text()).toBe('err')
    wrapper.unmount()
  })

  it('R1.6 shows a configurable no-results message when nothing matches', async () => {
    const wrapper = mountCombo({ noResultsText: 'Nothing here' })
    await type(wrapper, 'zzz')
    expect(wrapper.findAll('.ac-option')).toHaveLength(0)
    expect(wrapper.find('.ac-empty').text()).toBe('Nothing here')
    wrapper.unmount()
  })

  it('R1.9 showNoResults=false hides the message and the dropdown panel when nothing matches', async () => {
    const wrapper = mountCombo({ showNoResults: false })
    await type(wrapper, 'zzz')
    expect(wrapper.find('.ac-empty').exists()).toBe(false)
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('[role="status"]').text()).toBe('')

    // The panel comes back as soon as something matches again.
    await type(wrapper, 'ap')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
    expect(optionTexts(wrapper)).toEqual(['Apple', 'Apricot', 'Grape'])
    wrapper.unmount()
  })

  it('R1.9 showNoResults defaults to true and keeps the current empty-state behavior', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'zzz')
    expect(wrapper.find('.ac-empty').isVisible()).toBe(true)
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
    wrapper.unmount()
  })

  it('R1.7 opens on focus/typing and closes on outside mousedown', async () => {
    const wrapper = mountCombo()
    await input(wrapper).trigger('focus')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)
    expect(wrapper.emitted('open')).toHaveLength(1)

    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  it('R1.8 marks selected options and toggles them off on click in multi-select', async () => {
    const wrapper = mountCombo({ multiple: true, modelValue: ['Apple'] })
    await input(wrapper).trigger('focus')
    const apple = wrapper.findAll('.ac-option')[0]
    expect(apple.attributes('aria-selected')).toBe('true')
    expect(apple.classes()).toContain('ac-option--selected')

    await apple.trigger('click')
    expect(wrapper.props('modelValue')).toEqual([])
    expect(wrapper.emitted('remove')).toEqual([['Apple']])
    wrapper.unmount()
  })

  it('normalizes duplicate option labels before rendering list items', async () => {
    const wrapper = mountCombo({ options: ['Apple', 'Apple', 'Banana', 'Banana'] })
    await input(wrapper).trigger('focus')
    expect(optionTexts(wrapper)).toEqual(['Apple', 'Banana'])
    expect(new Set(wrapper.findAll('[role="option"]').map((o) => o.attributes('id'))).size).toBe(2)
    wrapper.unmount()
  })
})

describe('2. selection modes', () => {
  it('R2.1 single-select commits a string, fills the input, and closes the dropdown', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ban')
    await wrapper.find('.ac-option').trigger('click')
    expect(wrapper.props('modelValue')).toBe('Banana')
    expect(input(wrapper).element.value).toBe('Banana')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    expect(wrapper.emitted('select')).toEqual([['Banana']])
    wrapper.unmount()
  })

  it('R2.2 multi-select accumulates values, clears the query, and stays open', async () => {
    const wrapper = mountCombo({ multiple: true, modelValue: [] })
    await type(wrapper, 'ap')
    await wrapper.find('.ac-option').trigger('click')
    expect(wrapper.props('modelValue')).toEqual(['Apple'])
    expect(input(wrapper).element.value).toBe('')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)

    await type(wrapper, 'cher')
    await wrapper.find('.ac-option').trigger('click')
    expect(wrapper.props('modelValue')).toEqual(['Apple', 'Cherry'])
    wrapper.unmount()
  })

  it('R2.3 never stores duplicate values', async () => {
    const wrapper = mountCombo({ multiple: true, modelValue: ['Apple'] })
    await type(wrapper, 'apple')
    // Clicking the already-selected option toggles it off rather than duplicating.
    await wrapper.find('.ac-option').trigger('click')
    expect(wrapper.props('modelValue')).toEqual([])
    wrapper.unmount()
  })

  it('R2.4 respects maxSelections', async () => {
    const wrapper = mountCombo({ multiple: true, modelValue: ['Apple', 'Banana'], maxSelections: 2 })
    await type(wrapper, 'cher')
    await wrapper.find('.ac-option').trigger('click')
    expect(wrapper.props('modelValue')).toEqual(['Apple', 'Banana'])
    wrapper.unmount()
  })

  it('R2.5 emptying a committed single-select and blurring clears the model', async () => {
    const wrapper = mountCombo({ modelValue: 'Apple' })
    await type(wrapper, '')
    await input(wrapper).trigger('blur')
    expect(wrapper.props('modelValue')).toBeNull()
    wrapper.unmount()
  })
})

describe('3. chip display', () => {
  it('R3.1/R3.5 renders selected values as chips with labelled remove buttons', async () => {
    const wrapper = mountCombo({ multiple: true, chips: true, modelValue: ['Apple', 'Cherry'] })
    const chips = wrapper.findAll('.ac-chip')
    expect(chips.map((c) => c.find('.ac-chip__text').text())).toEqual(['Apple', 'Cherry'])
    expect(chips[0].find('button').attributes('aria-label')).toBe('Remove Apple')
    wrapper.unmount()
  })

  it('R3.2 removes a value when its chip button is clicked', async () => {
    const wrapper = mountCombo({ multiple: true, chips: true, modelValue: ['Apple', 'Cherry'] })
    await wrapper.find('.ac-chip__remove').trigger('click')
    expect(wrapper.props('modelValue')).toEqual(['Cherry'])
    expect(wrapper.emitted('remove')).toEqual([['Apple']])
    wrapper.unmount()
  })

  it('R3.3/R5.6 Backspace in an empty input removes the last chip', async () => {
    const wrapper = mountCombo({ multiple: true, chips: true, modelValue: ['Apple', 'Cherry'] })
    await key(wrapper, 'Backspace')
    expect(wrapper.props('modelValue')).toEqual(['Apple'])

    // With text in the input, Backspace must not touch the selection.
    await type(wrapper, 'x')
    await key(wrapper, 'Backspace')
    expect(wrapper.props('modelValue')).toEqual(['Apple'])
    wrapper.unmount()
  })

  it('R3.4 chips=false renders a comma-separated summary instead', async () => {
    const wrapper = mountCombo({ multiple: true, chips: false, modelValue: ['Apple', 'Cherry'] })
    expect(wrapper.findAll('.ac-chip')).toHaveLength(0)
    expect(wrapper.find('.ac-summary').text()).toBe('Apple, Cherry')
    wrapper.unmount()
  })
})

describe('4. free text vs. strict mode', () => {
  it('R4.1 strict mode refuses to commit text that is not an option', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'Dragonfruit')
    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toBeNull()

    await input(wrapper).trigger('blur')
    expect(input(wrapper).element.value).toBe('')
    wrapper.unmount()
  })

  it('R4.2 free-text mode offers an Add option and commits arbitrary text', async () => {
    const wrapper = mountCombo({ freeText: true })
    await type(wrapper, 'Dragonfruit')
    const create = wrapper.find('.ac-option--create')
    expect(create.text()).toBe('Add "Dragonfruit"')

    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toBe('Dragonfruit')
    wrapper.unmount()
  })

  it('R4.3 free-text commit of an exact (case-insensitive) match selects the existing option', async () => {
    const wrapper = mountCombo({ freeText: true, filter: () => false })
    await type(wrapper, 'apple')
    // No create row for exact matches, and Enter resolves to the canonical option.
    expect(wrapper.find('.ac-option--create').exists()).toBe(false)
    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toBe('Apple')
    expect(wrapper.emitted('create')).toBeUndefined()
    wrapper.unmount()
  })

  it('R4.5 createOption=false hides the Add row but keeps Enter-based free text', async () => {
    const wrapper = mountCombo({ freeText: true, createOption: false })
    await type(wrapper, 'Dragonfruit')
    expect(wrapper.find('.ac-option--create').exists()).toBe(false)
    expect(wrapper.find('.ac-empty').exists()).toBe(true)

    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toBe('Dragonfruit')
    expect(wrapper.emitted('create')).toEqual([['Dragonfruit']])
    wrapper.unmount()
  })

  it('R4.5 createOption=false still commits the highlighted option while matches exist', async () => {
    const wrapper = mountCombo({ freeText: true, createOption: false })
    await type(wrapper, 'app')
    expect(wrapper.find('.ac-option--create').exists()).toBe(false)
    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toBe('Apple')
    expect(wrapper.emitted('create')).toBeUndefined()
    wrapper.unmount()
  })

  it('R4.4 emits create when a novel free-text value is committed', async () => {
    const wrapper = mountCombo({ freeText: true, multiple: true, modelValue: [] })
    await type(wrapper, 'Dragonfruit')
    await key(wrapper, 'Enter')
    expect(wrapper.emitted('create')).toEqual([['Dragonfruit']])
    expect(wrapper.props('modelValue')).toEqual(['Dragonfruit'])
    wrapper.unmount()
  })

  it('does not emit create when a novel free-text value is blocked by maxSelections', async () => {
    const wrapper = mountCombo({
      freeText: true,
      multiple: true,
      modelValue: ['Apple'],
      maxSelections: 1,
    })
    await type(wrapper, 'Dragonfruit')
    expect(wrapper.find('.ac-option--create').exists()).toBe(false)
    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toEqual(['Apple'])
    expect(wrapper.emitted('create')).toBeUndefined()
    wrapper.unmount()
  })

  it('does not toggle off an already-selected exact match hidden by a custom filter', async () => {
    const wrapper = mountCombo({
      freeText: true,
      multiple: true,
      modelValue: ['Apple'],
      filter: () => false,
    })
    await type(wrapper, 'apple')
    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toEqual(['Apple'])
    expect(wrapper.emitted('remove')).toBeUndefined()
    expect(wrapper.emitted('create')).toBeUndefined()
    wrapper.unmount()
  })
})

describe('5. keyboard interaction', () => {
  it('R5.1 ArrowDown/ArrowUp navigate with wrap-around', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ap') // Apple, Apricot, Grape
    const active = () => wrapper.find('.ac-option--active').text()
    expect(active()).toContain('Apple')

    await key(wrapper, 'ArrowDown')
    expect(active()).toContain('Apricot')
    await key(wrapper, 'ArrowDown')
    expect(active()).toContain('Grape')
    await key(wrapper, 'ArrowDown')
    expect(active()).toContain('Apple') // wrapped
    await key(wrapper, 'ArrowUp')
    expect(active()).toContain('Grape') // wrapped back
    wrapper.unmount()
  })

  it('R5.2 Enter commits the active option and prevents form submission', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ap')
    await key(wrapper, 'ArrowDown')
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true })
    input(wrapper).element.dispatchEvent(event)
    await wrapper.vm.$nextTick()
    expect(event.defaultPrevented).toBe(true)
    expect(wrapper.props('modelValue')).toBe('Apricot')
    wrapper.unmount()
  })

  it('R5.3 Escape closes the dropdown first, then clears the search text', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ap')
    await key(wrapper, 'Escape')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    expect(input(wrapper).element.value).toBe('ap')

    await key(wrapper, 'Escape')
    expect(input(wrapper).element.value).toBe('')
    wrapper.unmount()
  })

  it('R5.4 Home and End jump to the first and last option', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ap')
    await key(wrapper, 'End')
    expect(wrapper.find('.ac-option--active').text()).toContain('Grape')
    await key(wrapper, 'Home')
    expect(wrapper.find('.ac-option--active').text()).toContain('Apple')
    wrapper.unmount()
  })

  it('R5.5 Tab closes the dropdown', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ap')
    await key(wrapper, 'Tab')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    wrapper.unmount()
  })

  it('R5.7 the first match is auto-highlighted whenever the filtered list changes', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ap')
    await key(wrapper, 'End')
    await type(wrapper, 'apr')
    expect(wrapper.find('.ac-option--active').text()).toContain('Apricot')
    wrapper.unmount()
  })
})

describe('6. accessibility', () => {
  it('R6.1/R6.2 exposes the combobox and listbox roles with the right wiring', async () => {
    const wrapper = mountCombo({ multiple: true, modelValue: ['Apple'] })
    const combo = input(wrapper)
    expect(combo.attributes('role')).toBe('combobox')
    expect(combo.attributes('aria-autocomplete')).toBe('list')
    expect(combo.attributes('aria-expanded')).toBe('false')

    await combo.trigger('focus')
    expect(combo.attributes('aria-expanded')).toBe('true')
    const listbox = wrapper.find('[role="listbox"]')
    expect(combo.attributes('aria-controls')).toBe(listbox.attributes('id'))
    expect(listbox.attributes('aria-multiselectable')).toBe('true')

    const options = wrapper.findAll('[role="option"]')
    expect(options.length).toBe(FRUITS.length)
    expect(options[0].attributes('aria-selected')).toBe('true')
    expect(options[1].attributes('aria-selected')).toBe('false')
    wrapper.unmount()
  })

  it('R6.3 aria-activedescendant tracks the highlighted option', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'ap')
    await key(wrapper, 'ArrowDown')
    const activeId = wrapper.find('.ac-option--active').attributes('id')
    expect(input(wrapper).attributes('aria-activedescendant')).toBe(activeId)
    wrapper.unmount()
  })

  it('R6.4 renders a visible label wired to the input, or aria-label when hidden', () => {
    const visible = mountCombo({ label: 'Fruit' })
    const labelEl = visible.find('label')
    expect(labelEl.text()).toBe('Fruit')
    expect(labelEl.attributes('for')).toBe(input(visible).attributes('id'))
    expect(input(visible).attributes('aria-label')).toBeUndefined()
    visible.unmount()

    const hidden = mountCombo({ label: 'Fruit', hideLabel: true })
    expect(hidden.find('label').exists()).toBe(false)
    expect(input(hidden).attributes('aria-label')).toBe('Fruit')
    hidden.unmount()
  })

  it('provides an accessible input name when no visible label is rendered', () => {
    const named = mountCombo({ ariaLabel: 'Choose fruit' })
    expect(named.find('label').exists()).toBe(false)
    expect(input(named).attributes('aria-label')).toBe('Choose fruit')
    named.unmount()

    const placeholderFallback = mountCombo({ placeholder: 'Search fruit' })
    expect(input(placeholderFallback).attributes('aria-label')).toBe('Search fruit')
    placeholderFallback.unmount()

    const defaultFallback = mountCombo()
    expect(input(defaultFallback).attributes('aria-label')).toBe('Autocomplete')
    defaultFallback.unmount()
  })

  it('describes selected multi-select values to assistive technology', () => {
    const wrapper = mountCombo({
      multiple: true,
      modelValue: ['Apple', 'Cherry'],
      label: 'Fruit',
    })
    const descriptionIds = input(wrapper).attributes('aria-describedby')?.split(' ') ?? []
    const selectedDescription = wrapper.find('.ac-sr-only')

    expect(selectedDescription.text()).toBe('Selected: Apple, Cherry')
    expect(descriptionIds).toContain(selectedDescription.attributes('id'))
    wrapper.unmount()
  })

  it('announces result counts and empty states through a polite status region', async () => {
    const wrapper = mountCombo({ label: 'Fruit' })
    const status = () => wrapper.find('[role="status"]')

    await type(wrapper, 'ap')
    expect(status().attributes('aria-live')).toBe('polite')
    expect(status().text()).toBe('3 suggestions available.')
    expect(input(wrapper).attributes('aria-describedby')?.split(' ')).toContain(
      status().attributes('id'),
    )

    await type(wrapper, 'zzz')
    expect(status().text()).toBe('No matching options')
    wrapper.unmount()
  })

  it('uses a larger chip remove target for pointer and touch users', () => {
    expect(autoComboSource).toMatch(/\.ac-chip__remove\s*{[^}]*width:\s*24px;/s)
    expect(autoComboSource).toMatch(/\.ac-chip__remove\s*{[^}]*height:\s*24px;/s)
  })
})

describe('7. general API and states', () => {
  it('R7.2 disabled blocks the input, the dropdown, and chip removal', async () => {
    const wrapper = mountCombo({ multiple: true, modelValue: ['Apple'], disabled: true })
    expect(input(wrapper).attributes('disabled')).toBeDefined()

    await key(wrapper, 'ArrowDown')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)

    await wrapper.find('.ac-chip__remove').trigger('click')
    expect(wrapper.props('modelValue')).toEqual(['Apple'])
    wrapper.unmount()
  })

  it('R7.2 closes the dropdown when disabled becomes true', async () => {
    const wrapper = mountCombo()
    await input(wrapper).trigger('focus')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)

    await wrapper.setProps({ disabled: true })
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    expect(input(wrapper).attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('R7.3 hides the placeholder once multi-select values exist', async () => {
    const wrapper = mountCombo({ multiple: true, modelValue: [], placeholder: 'Pick fruit…' })
    expect(input(wrapper).attributes('placeholder')).toBe('Pick fruit…')
    await wrapper.setProps({ modelValue: ['Apple'] })
    expect(input(wrapper).attributes('placeholder')).toBe('')
    wrapper.unmount()
  })

  it('R7.4 the clear button empties the selection', async () => {
    const wrapper = mountCombo({ multiple: true, modelValue: ['Apple', 'Cherry'] })
    await wrapper.find('.ac-clear').trigger('click')
    expect(wrapper.props('modelValue')).toEqual([])

    const single = mountCombo({ modelValue: 'Apple' })
    await single.find('.ac-clear').trigger('click')
    expect(single.props('modelValue')).toBeNull()
    expect(input(single).element.value).toBe('')
    single.unmount()
    wrapper.unmount()
  })

  it('R7.4 clearable=false hides the clear button', () => {
    const wrapper = mountCombo({ modelValue: 'Apple', clearable: false })
    expect(wrapper.find('.ac-clear').exists()).toBe(false)
    wrapper.unmount()
  })

  it('R7.5 emits search as the query changes', async () => {
    const wrapper = mountCombo()
    await type(wrapper, 'a')
    await type(wrapper, 'ap')
    expect(wrapper.emitted('search')).toEqual([['a'], ['ap']])
    wrapper.unmount()
  })

  it('R7.6 openOnFocus=false keeps the dropdown closed until typing or arrows', async () => {
    const wrapper = mountCombo({ openOnFocus: false })
    await input(wrapper).trigger('focus')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)

    await key(wrapper, 'ArrowDown')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)
    wrapper.unmount()
  })

  it('R7.7 removes its document listener on unmount', async () => {
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    const wrapper = mountCombo()
    wrapper.unmount()
    expect(removeSpy.mock.calls.some(([type]) => type === 'mousedown')).toBe(true)
    removeSpy.mockRestore()
  })

  it('R7.1 reflects external model changes (fully controlled)', async () => {
    const wrapper = mountCombo({ modelValue: 'Apple' })
    expect(input(wrapper).element.value).toBe('Apple')
    await wrapper.setProps({ modelValue: 'Cherry' })
    expect(input(wrapper).element.value).toBe('Cherry')
    wrapper.unmount()
  })
})

describe('8. validation', () => {
  const required = (value: string | string[] | null) =>
    (Array.isArray(value) ? value.length > 0 : !!value) || 'Required'

  it('R8.2 runs rules on blur and shows the failing message with error styling', async () => {
    const wrapper = mountCombo({ rules: [required] })
    expect(wrapper.find('.ac-error').exists()).toBe(false)
    expect(input(wrapper).attributes('aria-invalid')).toBeUndefined()

    await input(wrapper).trigger('focus')
    await input(wrapper).trigger('blur')
    const error = wrapper.find('.ac-error')
    expect(error.text()).toBe('Required')
    expect(error.attributes('role')).toBe('alert')
    expect(wrapper.classes()).toContain('auto-combo--error')
    expect(input(wrapper).attributes('aria-invalid')).toBe('true')
    wrapper.unmount()
  })

  it('R8.3 wires the error message into aria-describedby', async () => {
    const wrapper = mountCombo({ rules: [required] })
    await input(wrapper).trigger('focus')
    await input(wrapper).trigger('blur')
    const error = wrapper.find('.ac-error')
    expect(input(wrapper).attributes('aria-describedby')?.split(' ')).toContain(
      error.attributes('id'),
    )
    wrapper.unmount()
  })

  it('R8.2 revalidates on model change and clears the message once valid', async () => {
    const wrapper = mountCombo({ rules: [required] })
    await input(wrapper).trigger('focus')
    await input(wrapper).trigger('blur')
    expect(wrapper.find('.ac-error').text()).toBe('Required')

    await input(wrapper).trigger('focus')
    await type(wrapper, 'ban')
    await wrapper.find('.ac-option').trigger('click')
    expect(wrapper.props('modelValue')).toBe('Banana')
    expect(wrapper.find('.ac-error').exists()).toBe(false)
    expect(input(wrapper).attributes('aria-invalid')).toBeUndefined()
    wrapper.unmount()
  })

  it('R8.1 shows the first failing rule when several are given', async () => {
    const wrapper = mountCombo({
      multiple: true,
      modelValue: ['Apple'],
      rules: [
        (v: string[] | null) => (v?.length ?? 0) > 0 || 'Required',
        (v: string[] | null) => (v?.length ?? 0) >= 2 || 'Pick at least 2',
        () => 'Never reached because rules stop at the first failure',
      ],
    })
    await type(wrapper, 'cher')
    await wrapper.find('.ac-option').trigger('click')
    // ['Apple', 'Cherry'] passes the first two rules; third still fails.
    expect(wrapper.find('.ac-error').text()).toBe(
      'Never reached because rules stop at the first failure',
    )

    await wrapper.find('.ac-clear').trigger('click')
    expect(wrapper.find('.ac-error').text()).toBe('Required')
    wrapper.unmount()
  })

  it('R8.4 exposes validate() and emits a validation event on every run', async () => {
    const wrapper = mountCombo({ rules: [required] })
    const vm = wrapper.vm as unknown as { validate: () => boolean }
    expect(vm.validate()).toBe(false)
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.ac-error').text()).toBe('Required')
    expect(wrapper.emitted('validation')?.at(-1)).toEqual([false, 'Required'])

    await type(wrapper, 'ban')
    await wrapper.find('.ac-option').trigger('click')
    expect(vm.validate()).toBe(true)
    expect(wrapper.emitted('validation')?.at(-1)).toEqual([true, null])
    wrapper.unmount()
  })
})

describe('9. prefix / suffix slots', () => {
  it('R9.1 renders prefix content at the front of the control and suffix after the input', () => {
    const wrapper = mountCombo(
      { multiple: true, modelValue: ['Apple'] },
      {
        prefix: '<svg data-testid="search-icon" />',
        suffix: '<span data-testid="hint">?</span>',
      },
    )
    const control = wrapper.find('.ac-control')
    expect(control.find('.ac-prefix [data-testid="search-icon"]').exists()).toBe(true)
    expect(control.find('.ac-suffix [data-testid="hint"]').exists()).toBe(true)
    // Prefix comes before the chips/input; suffix after the input.
    expect(control.element.firstElementChild?.classList.contains('ac-prefix')).toBe(true)
    wrapper.unmount()
  })

  it('R9.2 clicking non-interactive prefix content focuses the input and opens the dropdown', async () => {
    const wrapper = mountCombo({}, { prefix: '<span data-testid="icon">*</span>' })
    await wrapper.find('[data-testid="icon"]').trigger('mousedown')
    expect(document.activeElement).toBe(input(wrapper).element)
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)
    wrapper.unmount()
  })

  it('R9.3 an icon button in the prefix slot keeps its native behavior', async () => {
    const wrapper = mountCombo(
      {},
      { prefix: '<button type="button" data-testid="icon-btn">@</button>' },
    )
    await wrapper.find('[data-testid="icon-btn"]').trigger('mousedown')
    // Focus is not redirected into the input and the dropdown is not forced open.
    expect(document.activeElement).not.toBe(input(wrapper).element)
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    wrapper.unmount()
  })

  it('R9.3 moving focus to a slot button does not close the dropdown or wipe the text', async () => {
    const wrapper = mountCombo(
      {},
      { suffix: '<button type="button" data-testid="icon-btn">@</button>' },
    )
    await type(wrapper, 'ap')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)

    const button = wrapper.find('[data-testid="icon-btn"]').element as HTMLButtonElement
    await input(wrapper).trigger('blur', { relatedTarget: button })
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(true)
    expect(input(wrapper).element.value).toBe('ap')
    wrapper.unmount()
  })
})

describe('10. loading state', () => {
  it('R10.1 shows an aria-hidden spinner in the control while loading', async () => {
    const wrapper = mountCombo({ loading: true })
    const spinner = wrapper.find('.ac-control .ac-spinner')
    expect(spinner.exists()).toBe(true)
    expect(spinner.attributes('aria-hidden')).toBe('true')

    await wrapper.setProps({ loading: false })
    expect(wrapper.find('.ac-control .ac-spinner').exists()).toBe(false)
    wrapper.unmount()
  })

  it('R10.2 loading is purely visual: filtering, empty state, and announcements are unchanged', async () => {
    const wrapper = mountCombo({ loading: true })
    await type(wrapper, 'ap')
    expect(optionTexts(wrapper)).toEqual(['Apple', 'Apricot', 'Grape'])
    expect(wrapper.find('[role="status"]').text()).toBe('3 suggestions available.')

    await type(wrapper, 'zzz')
    expect(wrapper.find('.ac-empty').text()).toBe('No matching options')
    expect(wrapper.find('[role="listbox"]').attributes('aria-busy')).toBeUndefined()
    wrapper.unmount()
  })

  it('R10.2 with showNoResults=false the panel still hides while loading and nothing matches', async () => {
    const wrapper = mountCombo({ loading: true, showNoResults: false })
    await type(wrapper, 'zzz')
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })
})

describe('11. character counter', () => {
  it('R11.1 is hidden by default and shows the query length when enabled', async () => {
    const hidden = mountCombo()
    await type(hidden, 'ap')
    expect(hidden.find('.ac-counter').exists()).toBe(false)
    hidden.unmount()

    const wrapper = mountCombo({ showCounter: true })
    expect(wrapper.find('.ac-counter').text()).toBe('0')
    await type(wrapper, 'ap')
    expect(wrapper.find('.ac-counter').text()).toBe('2')
    wrapper.unmount()
  })

  it('R11.1/R11.2 shows <n> / <max> and forwards maxlength to the input', async () => {
    const wrapper = mountCombo({ showCounter: true, maxlength: 10 })
    expect(input(wrapper).attributes('maxlength')).toBe('10')
    await type(wrapper, 'apple')
    expect(wrapper.find('.ac-counter').text()).toBe('5 / 10')
    wrapper.unmount()
  })

  it('R11.3 marks the counter when the limit is reached and stays presentational', async () => {
    const wrapper = mountCombo({ showCounter: true, maxlength: 5 })
    await type(wrapper, 'appl')
    expect(wrapper.find('.ac-counter').classes()).not.toContain('ac-counter--limit')

    await type(wrapper, 'apple')
    const counter = wrapper.find('.ac-counter')
    expect(counter.text()).toBe('5 / 5')
    expect(counter.classes()).toContain('ac-counter--limit')
    expect(counter.attributes('aria-hidden')).toBe('true')
    wrapper.unmount()
  })
})

describe('12. dropdown placement (R1.10)', () => {
  // jsdom does no layout, so fake the control's box, the panel's height, and
  // the viewport height. That gives updatePlacement the same numbers a real
  // browser would feed it, without needing an actual modal on screen.
  function stubGeometry(
    wrapper: ReturnType<typeof mountCombo>,
    opts: { controlTop: number; controlBottom: number; viewport?: number; panelHeight?: number },
  ) {
    const { controlTop, controlBottom, viewport = 600, panelHeight = 260 } = opts
    const control = wrapper.find('.ac-control').element
    control.getBoundingClientRect = () =>
      ({
        top: controlTop,
        bottom: controlBottom,
        left: 0,
        right: 200,
        width: 200,
        height: controlBottom - controlTop,
        x: 0,
        y: controlTop,
        toJSON: () => ({}),
      }) as DOMRect
    const list = wrapper.find('.ac-listbox').element
    // Placement measures the panel's intrinsic height via scrollHeight.
    Object.defineProperty(list, 'scrollHeight', { value: panelHeight, configurable: true })
    window.innerHeight = viewport
  }

  it('flips the dropdown above the control when the list does not fit below', async () => {
    const wrapper = mountCombo()
    // Control pinned 10px from the bottom of a 600px viewport: the 260px panel
    // can't fit below but has ~560px of room above.
    stubGeometry(wrapper, { controlTop: 560, controlBottom: 590 })
    await input(wrapper).trigger('focus')
    await wrapper.vm.$nextTick()

    const listbox = wrapper.find('[role="listbox"]')
    expect(listbox.isVisible()).toBe(true)
    expect(listbox.classes()).toContain('ac-listbox--top')
    wrapper.unmount()
  })

  it('keeps the dropdown below the control when there is room below', async () => {
    const wrapper = mountCombo()
    // Control near the top: plenty of space below for the panel.
    stubGeometry(wrapper, { controlTop: 20, controlBottom: 50 })
    await input(wrapper).trigger('focus')
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[role="listbox"]').classes()).not.toContain('ac-listbox--top')
    wrapper.unmount()
  })

  it('recomputes placement while open when the container scrolls', async () => {
    const wrapper = mountCombo()
    stubGeometry(wrapper, { controlTop: 20, controlBottom: 50 })
    await input(wrapper).trigger('focus')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="listbox"]').classes()).not.toContain('ac-listbox--top')

    // Scroll the control down to the bottom edge; the open panel must flip up.
    const control = wrapper.find('.ac-control').element
    control.getBoundingClientRect = () =>
      ({
        top: 560,
        bottom: 590,
        left: 0,
        right: 200,
        width: 200,
        height: 30,
        x: 0,
        y: 560,
        toJSON: () => ({}),
      }) as DOMRect
    window.dispatchEvent(new Event('scroll'))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('[role="listbox"]').classes()).toContain('ac-listbox--top')
    wrapper.unmount()
  })

  it('resets to opening below the next time it opens', async () => {
    const wrapper = mountCombo()
    stubGeometry(wrapper, { controlTop: 560, controlBottom: 590 })
    await input(wrapper).trigger('focus')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="listbox"]').classes()).toContain('ac-listbox--top')

    await key(wrapper, 'Escape') // close
    expect(wrapper.find('[role="listbox"]').isVisible()).toBe(false)
    // Now there is room below again before it reopens.
    stubGeometry(wrapper, { controlTop: 20, controlBottom: 50 })
    await key(wrapper, 'ArrowDown') // reopen
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="listbox"]').classes()).not.toContain('ac-listbox--top')
    wrapper.unmount()
  })

  it('sizes the panel to the available space via --ac-available-height (R1.11)', async () => {
    const wrapper = mountCombo()
    // Control 50px from the top of a 600px viewport, natural list height 900px.
    // Space below = 600 - 8(margin) - 80(controlBottom) - 4(gap) = 508px.
    stubGeometry(wrapper, { controlTop: 50, controlBottom: 80, viewport: 600, panelHeight: 900 })
    await input(wrapper).trigger('focus')
    await wrapper.vm.$nextTick()

    const listbox = wrapper.find('[role="listbox"]').element as HTMLElement
    expect(listbox.style.getPropertyValue('--ac-available-height')).toBe('508px')
    wrapper.unmount()
  })
})

describe('13. dropdown teleport, size-to-fit & appendTo (R1.11)', () => {
  // Teleported to <body>, the panel lives outside the wrapper subtree.
  const bodyListbox = () => document.querySelector('.ac-listbox') as HTMLElement | null
  const bodyOptions = () =>
    Array.from(document.querySelectorAll('.ac-listbox .ac-option')) as HTMLElement[]

  async function settle(wrapper: ReturnType<typeof mountCombo>) {
    await wrapper.vm.$nextTick()
    await wrapper.vm.$nextTick()
  }

  /** Fake the control box, panel intrinsic height, and viewport for the teleported panel. */
  function stub(
    wrapper: ReturnType<typeof mountCombo>,
    opts: { top: number; bottom: number; viewport?: number; natural?: number },
  ) {
    const { top, bottom, viewport = 600, natural = 260 } = opts
    const control = wrapper.find('.ac-control').element
    control.getBoundingClientRect = () =>
      ({ top, bottom, left: 40, right: 240, width: 200, height: bottom - top, x: 40, y: top, toJSON: () => ({}) }) as DOMRect
    const list = bodyListbox()!
    Object.defineProperty(list, 'scrollHeight', { value: natural, configurable: true })
    window.innerHeight = viewport
  }

  it('teleports the panel to <body> by default, outside the component root', async () => {
    const wrapper = mountCombo({ appendTo: 'body' })
    await settle(wrapper)
    await input(wrapper).trigger('focus')
    await settle(wrapper)

    const list = bodyListbox()
    expect(list).toBeTruthy()
    expect(list!.parentElement).toBe(document.body)
    expect(wrapper.element.contains(list)).toBe(false)
    expect(list!.classList.contains('ac-listbox--floating')).toBe(true)
    wrapper.unmount()
  })

  it('pins the floating panel to the control and sizes it to the viewport', async () => {
    const wrapper = mountCombo({ appendTo: 'body' })
    await settle(wrapper)
    await input(wrapper).trigger('focus')
    stub(wrapper, { top: 560, bottom: 590, viewport: 600, natural: 400 })
    window.dispatchEvent(new Event('scroll')) // recompute with the stubbed geometry
    await settle(wrapper)

    const list = bodyListbox()!
    // No room below (control at 590 of 600) → flips up; available = spaceAbove
    // = 560 - 8(margin) - 4(gap) = 548px.
    expect(list.style.getPropertyValue('--ac-available-height')).toBe('548px')
    expect(list.style.position).toBe('absolute')
    // Rendered height = min(natural 400, cap 260, available 548) = 260, so
    // top = controlTop(560) - 260 - gap(4) = 296px.
    expect(parseFloat(list.style.top)).toBeCloseTo(296, 0)
    expect(list.style.width).toBe('200px')
    wrapper.unmount()
  })

  it('declares the size-to-fit and z-index rules in CSS', () => {
    expect(autoComboSource).toMatch(/max-height:\s*min\(var\(--ac-listbox-max-height/)
    expect(autoComboSource).toMatch(/\.ac-listbox--floating\s*{[^}]*z-index:\s*var\(--ac-listbox-z/s)
  })

  it('forwards the theme onto the teleported panel so it stays styled', async () => {
    const wrapper = mountCombo({ appendTo: 'body' })
    await settle(wrapper)
    await input(wrapper).trigger('focus')
    await settle(wrapper)

    // Teleported out of the themed root, the panel carries the resolved theme
    // (at minimum the text color) as inline style so it isn't rendered unstyled.
    expect(bodyListbox()!.style.color).not.toBe('')

    // The source forwards the full set of --ac-* theme variables.
    expect(autoComboSource).toMatch(/const THEME_VARS = \[[^\]]*'--ac-bg'[^\]]*'--ac-shadow'/s)
    wrapper.unmount()
  })

  it('still selects a teleported option on click (outside-click guard honors the panel)', async () => {
    const wrapper = mountCombo({ appendTo: 'body' })
    await settle(wrapper)
    await type(wrapper, 'ban')
    await settle(wrapper)

    const [option] = bodyOptions()
    expect(option.textContent).toContain('Banana')
    // mousedown bubbles to the document-level outside-click handler; it must not
    // close the panel before the click selects.
    option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    option.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle(wrapper)

    expect(wrapper.props('modelValue')).toBe('Banana')
    wrapper.unmount()
  })

  it('appendTo:"self" keeps the panel inside the component subtree', async () => {
    const wrapper = mountCombo({ appendTo: 'self' })
    await settle(wrapper)
    await input(wrapper).trigger('focus')
    await settle(wrapper)

    const list = wrapper.find('.ac-listbox')
    expect(list.exists()).toBe(true)
    expect(list.classes()).not.toContain('ac-listbox--floating')
    wrapper.unmount()
  })
})

describe('14. key-value options (R13)', () => {
  const COUNTRIES = [
    { value: 'us', label: 'United States' },
    { value: 'gb', label: 'United Kingdom' },
    { value: 'fr', label: 'France' },
  ]

  it('R13.1 renders labels and puts the value in the model and events', async () => {
    const wrapper = mountCombo({ options: COUNTRIES })
    await type(wrapper, 'fra')
    expect(optionTexts(wrapper)).toEqual(['France'])
    await wrapper.find('.ac-option').trigger('click')
    expect(wrapper.props('modelValue')).toBe('fr')
    expect(wrapper.emitted('select')?.at(-1)).toEqual(['fr'])
    wrapper.unmount()
  })

  it('R13.1 de-duplicates options by value, first wins', async () => {
    const wrapper = mountCombo({
      options: [...COUNTRIES, { value: 'us', label: 'USA' }],
    })
    await input(wrapper).trigger('focus')
    expect(optionTexts(wrapper)).toEqual(['United States', 'United Kingdom', 'France'])
    wrapper.unmount()
  })

  it('R13.3/R1.4 filters and highlights on the label; custom filter gets the original option', async () => {
    const wrapper = mountCombo({ options: COUNTRIES })
    await type(wrapper, 'us')
    expect(optionTexts(wrapper)).toEqual([])
    await type(wrapper, 'king')
    expect(optionTexts(wrapper)).toEqual(['United Kingdom'])
    expect(wrapper.find('.ac-match').text()).toBe('King')
    wrapper.unmount()

    const filter = vi.fn(
      (label: string, q: string, option: { value: string; label: string }) => option.value === q,
    )
    const custom = mountCombo({ options: COUNTRIES, filter })
    await type(custom, 'gb')
    expect(optionTexts(custom)).toEqual(['United Kingdom'])
    expect(filter.mock.calls.find(([label]) => label === 'United Kingdom')?.[2]).toBe(COUNTRIES[1])
    custom.unmount()
  })

  it('R1.2/R13.1 accepts mixed string and object options; filter gets each original element', async () => {
    const options = ['Other', { value: 'fr', label: 'France', code: 'FRA' }]
    const filter = vi.fn((_label: string, _q: string, _option: unknown) => true)
    const wrapper = mountCombo({ options, filter })
    await type(wrapper, 'x')
    expect(optionTexts(wrapper)).toEqual(['Other', 'France'])
    expect(filter.mock.calls.map((call) => call[2])).toEqual(options)
    expect(filter.mock.calls[1][2]).toBe(options[1])
    await wrapper.findAll('.ac-option')[1].trigger('click')
    expect(wrapper.props('modelValue')).toBe('fr')
    wrapper.unmount()
  })

  it('R13.2/R13.3 chips, summary, and aria text show labels; selection is by value', async () => {
    const wrapper = mountCombo({ options: COUNTRIES, multiple: true, modelValue: ['us', 'fr'] })
    expect(wrapper.findAll('.ac-chip__text').map((c) => c.text())).toEqual(['United States', 'France'])
    expect(wrapper.find('.ac-chip__remove').attributes('aria-label')).toBe('Remove United States')
    expect(wrapper.find('.ac-sr-only').text()).toBe('Selected: United States, France')
    await input(wrapper).trigger('focus')
    expect(wrapper.findAll('.ac-option').map((o) => o.attributes('aria-selected'))).toEqual(['true', 'false', 'true'])
    await wrapper.find('.ac-chip__remove').trigger('click')
    expect(wrapper.props('modelValue')).toEqual(['fr'])
    expect(wrapper.emitted('remove')?.at(-1)).toEqual(['us'])
    wrapper.unmount()

    const summary = mountCombo({ options: COUNTRIES, multiple: true, chips: false, modelValue: ['gb', 'fr'] })
    expect(summary.find('.ac-summary').text()).toBe('United Kingdom, France')
    summary.unmount()
  })

  it('R13.4 single-select input shows the label, incl. external changes and late options', async () => {
    const wrapper = mountCombo({ options: COUNTRIES, modelValue: 'us' })
    expect(input(wrapper).element.value).toBe('United States')
    await input(wrapper).trigger('focus')
    expect(optionTexts(wrapper)).toHaveLength(3)
    await wrapper.setProps({ modelValue: 'gb' })
    expect(input(wrapper).element.value).toBe('United Kingdom')
    await wrapper.setProps({ modelValue: 'de' })
    expect(input(wrapper).element.value).toBe('de')
    await wrapper.setProps({ options: [...COUNTRIES, { value: 'de', label: 'Germany' }] })
    expect(input(wrapper).element.value).toBe('Germany')
    wrapper.unmount()
  })

  it('R13.5 free text matching a label selects that option; other text is created', async () => {
    const wrapper = mountCombo({ options: COUNTRIES, freeText: true, createOption: false })
    await type(wrapper, 'france')
    await key(wrapper, 'Escape')
    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toBe('fr')
    expect(input(wrapper).element.value).toBe('France')
    expect(wrapper.emitted('create')).toBeUndefined()

    await type(wrapper, 'Spain')
    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toBe('Spain')
    expect(wrapper.emitted('create')?.at(-1)).toEqual(['Spain'])
    expect(input(wrapper).element.value).toBe('Spain')

    // An existing key typed as text selects that option; nothing is created.
    await type(wrapper, 'gb')
    await key(wrapper, 'Enter')
    expect(wrapper.props('modelValue')).toBe('gb')
    expect(input(wrapper).element.value).toBe('United Kingdom')
    expect(wrapper.emitted('create')).toHaveLength(1)
    wrapper.unmount()
  })

  it('R13.2 rules receive values', async () => {
    const rule = vi.fn(() => true as const)
    const wrapper = mountCombo({ options: COUNTRIES, rules: [rule] })
    await type(wrapper, 'fra')
    await wrapper.find('.ac-option').trigger('click')
    expect(rule).toHaveBeenLastCalledWith('fr')
    wrapper.unmount()
  })
})
