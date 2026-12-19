"use client";

import React from "react";
import { HeroGatewaySection } from "@/components/landing/hero-gateway-section";
import { SelfHostBenchmarks } from "@/components/landing/self-host-benchmarks";
import { OpenSourceToolsBand } from "@/components/landing/open-source-tools-band";
import { ScrollPipeline } from "@/components/scroll-pipeline";

export function NotchHeroBooks() {
  return (
    <div className="min-h-screen bg-[#000000] text-[#F5F5F5] font-sans antialiased overflow-x-clip">
      <HeroGatewaySection />
      <SelfHostBenchmarks />
      <OpenSourceToolsBand />
      <ScrollPipeline />
    </div>
  );
}

export default NotchHeroBooks;
