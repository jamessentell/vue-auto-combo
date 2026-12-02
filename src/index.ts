import type { App } from 'vue'
import AutoCombo from './AutoCombo.vue'

export { AutoCombo }
export type { AutoComboInstance, AutoComboOption, AutoComboProps, AutoComboValue } from './AutoCombo.vue'

export default {
  install(app: App) {
    app.component('AutoCombo', AutoCombo)
  },
}
