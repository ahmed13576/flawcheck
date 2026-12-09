import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/report/pdf": ["./assets/report-fonts/FlawCheckUnicode-Regular.ttf", "./assets/report-fonts/OFL.txt"],
  },
};

export default nextConfig;
