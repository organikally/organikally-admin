// Lets `node --test` run the TypeScript in src/ without a build step or a test
// framework dependency. Needs Node 22.18 or newer (type stripping is on by default):
//   PATH="$HOME/.nvm/versions/node/v24.11.0/bin:$PATH" npm test
// The hook below only teaches Node what the bundler normally does for us: the "@/"
// alias for src/, imports written without a file extension, and screens written in JSX.
import { register } from 'node:module';

register('./alias-hooks.mjs', import.meta.url);
