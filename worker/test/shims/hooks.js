// Module resolve hook, registered by register.js.
const SHIMS = { 'cloudflare:workers': new URL('./cloudflare-workers.js', import.meta.url).href };

export async function resolve(specifier, context, nextResolve) {
  if (Object.hasOwn(SHIMS, specifier)) return { url: SHIMS[specifier], shortCircuit: true };
  return nextResolve(specifier, context);
}
