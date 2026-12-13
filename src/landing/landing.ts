import '../styles/fonts.css';
import './landing.css';
import { applyTheme, readTheme, type Theme } from '../ui/theme';
import { legacyAppHash } from './hash';

const legacy = legacyAppHash(location.hash);
if (legacy) location.replace('./app/' + legacy);

let theme: Theme = readTheme();
applyTheme(theme, false);
const btn = document.getElementById('theme-toggle');
const sync = () => btn?.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
sync();
btn?.addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  applyTheme(theme, true);
  sync();
});
