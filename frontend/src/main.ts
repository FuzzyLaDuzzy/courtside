import '@fontsource-variable/inter'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800.css'
import '@fontsource/barlow-condensed/800-italic.css'
import './styles/main.css'

import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { installBackHandler } from './back'
import { trackMorphClicks } from './lib/morph'
import { pruneSaved } from './lib/savedData'
import { openTappedAlerts } from './push'
import { setupPwa } from './pwa'
import { router } from './router'

createApp(App).use(createPinia()).use(router).mount('#app')
installBackHandler(router)
trackMorphClicks()
void setupPwa()
void openTappedAlerts((game) => router.push({ name: 'game', params: { id: game } }))
setTimeout(pruneSaved, 5_000) // copies saved by older versions of the app
