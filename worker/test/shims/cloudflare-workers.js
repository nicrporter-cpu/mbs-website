// Stand-in for the Workers runtime module 'cloudflare:workers' when the tests
// run in Node. Only what src/ imports from it.
export class DurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}
