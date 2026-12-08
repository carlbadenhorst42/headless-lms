import type { NextConfig } from "next";
import { basePath } from "./src/lib/base-path";

const nextConfig: NextConfig = {
  basePath,
  transpilePackages: ["@headless-lms/sdk", "@headless-lms/editor", "@headless-lms/content-plate"],
};

export default nextConfig;
