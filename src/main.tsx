import { polyfillCountryFlagEmojis } from 'country-flag-emoji-polyfill';
import flagFontUrl from 'country-flag-emoji-polyfill/dist/TwemojiCountryFlags.woff2?url';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { decodeShare } from './lib/share';
import { initPwa } from './state/pwa';
import { navigate } from './state/router';
import { getState, setUi } from './state/store';

// Flag emoji for systems without them (e.g. Windows), from a locally bundled font.
polyfillCountryFlagEmojis('Twemoji Country Flags', flagFontUrl);

// Apply an explicit theme before the first paint (system theme is handled in CSS).
const theme = getState().settings.theme;
if (theme !== 'system') document.documentElement.classList.add(theme);

// Shared links carry their data in the URL fragment.
function openSharedLink() {
  const shared = decodeShare(window.location.hash);
  if (!shared) return;
  setUi({ shared, converterUtc: shared.utc, lastEntry: null });
  if (!window.location.pathname.startsWith('/converter')) navigate('converter', { replace: true, hash: window.location.hash.slice(1) });
}
openSharedLink();
window.addEventListener('hashchange', openSharedLink);

initPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
