// Loaded with `node --import` by `npm test` (package.json). Node can't load
// the runtime module 'cloudflare:workers', so this points it at a stand-in.
import { register } from 'node:module';

register(new URL('./hooks.js', import.meta.url));
