import { createApp } from '../backend/src/server.js';

const app = createApp();

export default function handler(req, res) {
  if (typeof req.url === 'string') {
    req.url = req.url.replace(/^\/api(?=\/|$)/, '') || '/';
  }
  return app(req, res);
}
