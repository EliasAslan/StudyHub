/**
 * Both changelogs, bundled into the website and the desktop app so each can
 * show what is new in the other too.
 */
import webMarkdown from '../../../CHANGELOG.md?raw';
import appMarkdown from '../../../desktop/companion/CHANGELOG.md?raw';
import { parseChangelog } from './changelog.js';

export const WEB_CHANGELOG = parseChangelog(webMarkdown);
export const APP_CHANGELOG = parseChangelog(appMarkdown);

/** The website's version (package.json), set at build time by Vite. */
// eslint-disable-next-line no-undef
export const WEB_VERSION = typeof __WEB_VERSION__ === 'string' ? __WEB_VERSION__ : WEB_CHANGELOG[0]?.version || '';
