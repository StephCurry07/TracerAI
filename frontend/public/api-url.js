/*
 * Where the API lives, decided when the page loads instead of when it was built.
 *
 * `VITE_API_URL` is inlined into the bundle by the build, so a static host that
 * publishes a prebuilt `dist` folder cannot set it: the value was fixed before
 * the upload. This file is copied verbatim into `dist`, so it can be edited
 * after the build — or replaced on the host — and the same bundle points at a
 * different backend without a rebuild.
 *
 * Precedence, highest first:
 *
 *   1. window.__TRACER_API_URL__  (this file)
 *   2. VITE_API_URL               (inlined at build time)
 *   3. ''                         (relative /api, correct behind the dev proxy)
 *
 * An empty value is the normal state: nothing to change for local development
 * or for a deployment that already baked the URL into the bundle.
 */

// window.__TRACER_API_URL__ = 'https://tracerai-api.onrender.com';
