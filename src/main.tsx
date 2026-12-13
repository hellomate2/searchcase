import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './index.css';
import './styles/system.css';
import App from './App';
import { applyTheme, readTheme } from './ui/theme';
import { trackPageview } from './analytics';

applyTheme(readTheme());
trackPageview();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
