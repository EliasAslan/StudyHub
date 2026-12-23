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

const app = mount(App, { target: document.getElementById('app') });

export default app;
