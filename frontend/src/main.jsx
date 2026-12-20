// =============================================================
// FILE: frontend/src/main.jsx
// PROJECT: Rotavo Motors
// =============================================================

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import './print.css';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import I18nProvider from './i18n/I18nProvider.jsx';
import LanguageSync from './components/LanguageSync.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <I18nProvider>
        <AuthProvider>
          <LanguageSync />
          <App />
        </AuthProvider>
      </I18nProvider>
    </BrowserRouter>
  </StrictMode>
);

// =============================================================
// END OF FILE: frontend/src/main.jsx
// PROJECT: Rotavo Motors
// =============================================================