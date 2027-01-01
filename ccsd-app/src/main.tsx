import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/latin-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import '@fontsource/ibm-plex-sans-arabic/latin-700.css';
import '@fontsource-variable/readex-pro/wght.css';
import './style.css';
import { applyLang } from './core/i18n';
import { init } from './core/store';
import { applyTheme } from './ui/theme';
import { App } from './App';

applyLang(); applyTheme();
createRoot(document.getElementById('root')!).render(<App />);
void init();
