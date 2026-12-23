/**
 * Start-up: load the stored documents from disk first, then hand Study Hub's
 * stores a storage adapter for them, and only then load the stores (they read
 * their data when imported).
 */
import '../../../src/app.css';
import '../../../src/looks.css';
import './companion.css';
import { invoke } from './native.js';
import { setAdapter } from '../../../src/lib/services/storageAdapter.js';
import { createFileAdapter } from './fileStorage.js';

const adapter = await createFileAdapter(invoke);
setAdapter(adapter);

const [{ mount }, { default: Companion }] = await Promise.all([import('svelte'), import('./Companion.svelte')]);
mount(Companion, { target: document.getElementById('app'), props: { adapter } });
