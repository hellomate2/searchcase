import '../styles/fonts.css';
import './landing.css';
import { applyTheme, readTheme, type Theme } from '../ui/theme';
import { legacyAppHash } from './hash';
import { trackPageview, track, type AnalyticsEvent } from '../analytics';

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

// Usage counts: one page view, plus a click count for the two main buttons (see PRIVACY.md).
if (!legacy) trackPageview();
document.querySelectorAll<HTMLElement>('[data-event]').forEach((el) => el.addEventListener('click', () => track(el.dataset.event as AnalyticsEvent)));
