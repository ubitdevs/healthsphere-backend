/**
 * Allowed browser origins, shared by the HTTP API and the WebSocket gateway.
 * Supports local dev, FRONTEND_URL, comma-separated CORS_ORIGINS, Vercel, Netlify, and GitHub Pages.
 */
const envOrigins = [
  process.env.FRONTEND_URL,
  ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : []),
]
  .map((o) => o?.trim().replace(/\/$/, ''))
  .filter((o): o is string => Boolean(o));

export const CORS_ORIGINS: (string | RegExp)[] = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://ubitdevs.github.io',
  ...envOrigins,
  /^https:\/\/healthsphere-frontend[a-z0-9-]*\.vercel\.app$/,
  /^https:\/\/[a-z0-9-]+\.netlify\.app$/,
];
