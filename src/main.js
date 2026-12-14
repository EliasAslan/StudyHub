import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { watchForUpdates } from './lib/services/appUpdate.js';

watchForUpdates();

const app = mount(App, { target: document.getElementById('app') });

export default app;
