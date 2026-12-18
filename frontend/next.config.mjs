/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone', // Enable standalone output for Docker
  distDir: process.env.NEXT_DIST_DIR || '.next',
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
    NEXT_PUBLIC_FEEDBACK_EMAIL: process.env.NEXT_PUBLIC_FEEDBACK_EMAIL,
    NEXT_PUBLIC_AGENT_DOWNLOAD_URL: process.env.NEXT_PUBLIC_AGENT_DOWNLOAD_URL,
    // Derived at build/start time from the server opt-in. Keeping this
    // explicit avoids exposing the application catalog when the flag is off.
    NEXT_PUBLIC_APPLICATIONS_ENABLED: process.env.APPLICATIONS_ENABLED === 'true' ? 'true' : 'false',
  },
  webpack: (config, { dev }) => {
    // The unminified PDF.js bundle shadows the Webpack runtime in dev eval chunks.
    // Match only the package entry so the local worker URL stays untouched.
    if (dev) config.resolve.alias["pdfjs-dist$"] = "pdfjs-dist/build/pdf.min.mjs";
    config.resolve.alias.canvas = false;
    config.resolve.alias.encoding = false;
    return config;
  },
};

export default nextConfig;
