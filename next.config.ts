import type { NextConfig } from "next";
import { withPayload } from "@payloadcms/next/withPayload";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/broker-registration/empanelment-form": ["./private/broker/*.pdf"],
  },
  experimental: {
    agentUpgrade: "security",
  },
  async redirects() {
    return [
      {
        source: "/blog/dholera-sir-plots-buyer-guide",
        destination: "/blog/how-to-buy-a-plot-in-dholera-smart-city",
        statusCode: 301,
      },
      {
        source: "/blog/dholera-residential-plot-prices-in-2026-what-buyers-should-compare",
        destination: "/blog/dholera-sir-residential-plot-price-2026",
        statusCode: 301,
      },
      {
        source: "/ridhi-966-1-sco-plots.php",
        destination: "/properties/ridhi-966-1",
        permanent: true,
      },
      {
        source: "/ridhi-249-2-premium-sco-plots.php",
        destination: "/properties/ridhi-249-2",
        permanent: true,
      },
      {
        source: "/sidhi857.php",
        destination: "/properties/sidhi-857",
        permanent: true,
      },
      {
        source: "/properties.php",
        destination: "/properties",
        permanent: true,
      },
      {
        source: "/index.php",
        destination: "/",
        permanent: true,
      },
      {
        source: "/dholera-residential-plot.php",
        destination: "/",
        permanent: true,
      },
    ];
  },
};

export default withPayload(nextConfig);
