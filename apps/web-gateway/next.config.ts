import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
  // reads its country/state/city JSON from disk at run time, so it must not be bundled
  serverExternalPackages: ["@countrystatecity/countries"],
  transpilePackages: [
    "@atelier/config",
    "@atelier/contracts",
  ],
  async redirects() {
    return [{ source: "/exhibitions/manage/:id/studio", destination: "/exhibitions/manage/:id", permanent: false }];
  },
  async headers() {
    // met-import files are named by their content hash, so a URL never changes content.
    return [{ source: "/img/met-import/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "openaccess-cdn.clevelandart.org", pathname: "/**" },
      { protocol: "https", hostname: "images.metmuseum.org", pathname: "/**" },
      // Artwork images uploaded via POST /api/uploads/image (G-05) are
      // served from the project's Supabase Storage public URL, which is
      // always <project-ref>.supabase.co — wildcard the subdomain instead
      // of hardcoding one project ref so this works across environments.
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" },
    ],
    // deviceSizes controls which widths the image optimizer accepts. The
    // default list (640/750/828/1080/1200/1920/2048/3840) only covers a few
    // fixed breakpoints — fill-mode images on arbitrary container widths can
    // request any size and get a 400 from the optimizer. Add common breakpoints
    // so the optimizer always has a valid target instead of rejecting the
    // request outright. No 3840: resizing to it costs the most memory and no
    // layout here renders an image that wide.
    deviceSizes: [320, 480, 640, 750, 828, 1024, 1080, 1200, 1440, 1920, 2048],
  },
};

export default nextConfig;
