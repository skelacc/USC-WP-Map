import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { keepFeedbackUsable } from './lib/feedback'
import { initInstallPrompt } from './lib/install'
import { initTheme } from './lib/theme'

// früh lauschen: Chrome meldet das Installieren-Angebot oft vor dem ersten Rendern
initInstallPrompt(window)
initTheme()
keepFeedbackUsable(document.body)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
