import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './app.css';
import './looks.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { watchForUpdates } from './lib/services/appUpdate.js';

watchForUpdates();

const target = document.getElementById('app');

// The page where Claude, ChatGPT and others ask for access (see api/oauth.js).
// OAuth sends its request in the query, so it cannot be a hash route.
if (location.pathname === '/connect') {
  import('./lib/views/Connect.svelte').then((view) => mount(view.default, { target }));
} else {
  mount(App, { target });
}
