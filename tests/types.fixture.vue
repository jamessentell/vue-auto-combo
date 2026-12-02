<!-- Type-level checks only, run by `vue-tsc --noEmit`; never mounted. -->
<script setup lang="ts">
import { ref } from 'vue'
import AutoCombo from '../src/AutoCombo.vue'
import type { AutoComboInstance, AutoComboProps } from '../src/index'

const fruits = ['Apple', 'Banana']
const countries = [
  { value: 'us', label: 'United States', code: 'USA' },
  { value: 'fr', label: 'France', code: 'FRA' },
]
const mixed = ['Other', { value: 'fr', label: 'France' }]
const value = ref<string | null>(null)

const combo = ref<AutoComboInstance | null>(null)
const valid: boolean | undefined = combo.value?.validate()
combo.value?.focus()

// Bare AutoComboProps keeps its pre-0.2.0 meaning: string options.
const bare: AutoComboProps = { options: fruits }
bare.options.map((o) => o.toUpperCase())
</script>

<template>
  <AutoCombo v-model="value" :options="fruits" :filter="(l, q, o) => o.startsWith(q)" />
  <AutoCombo v-model="value" :options="countries" :filter="(l, q, o) => o.code === q" />
  <AutoCombo v-model="value" :options="mixed" />
  <!-- @vue-expect-error an option needs a `label` -->
  <AutoCombo v-model="value" :options="[{ value: 'us' }]" />
  <AutoCombo ref="combo" v-model="value" :options="fruits" />
</template>
