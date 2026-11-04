import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/inter'
import './styles/base.css'
import './styles/components.css'
import './styles/app.css'
import App from './App'
import { KaloProvider } from './lib/store'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <KaloProvider>
        <App />
      </KaloProvider>
    </BrowserRouter>
  </StrictMode>,
)
