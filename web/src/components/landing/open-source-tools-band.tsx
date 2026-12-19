"use client";

import React, { useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  Smartphone,
} from "lucide-react";
import {
  SiCloudflarepages,
  SiDocker,
  SiGithub,
  SiJavascript,
} from "react-icons/si";
import { inkDoubleRibbon } from "@/lib/art/line-art/paths";
import { SMOOTH_EASE } from "@/components/landing/hero-gateway-circuit-svg";

const B2_TOP = inkDoubleRibbon(
  [
    [154, 80],
    [208, 42],
    [262, 42],
  ],
  5.6,
  1.15,
  [0.35, 0.85],
  18
);

const B2_BOT = inkDoubleRibbon(
  [
    [154, 80],
    [208, 118],
    [262, 118],
  ],
  5.6,
  1.15,
  [0.35, 0.85],
  18
);

const PP_IN = inkDoubleRibbon(
  [
    [124, 80],
    [166, 80],
  ],
  5.6,
  1.15,
  [0.35, 0.85],
  12
);

const PP_TOP = inkDoubleRibbon(
  [
    [254, 80],
    [276, 30],
    [298, 30],
  ],
  5.2,
  1.1,
  [0.35, 0.85],
  16
);

const PP_MID = inkDoubleRibbon(
  [
    [254, 80],
    [298, 80],
  ],
  5.2,
  1.1,
  [0.35, 0.85],
  12
);

const PP_BOT = inkDoubleRibbon(
  [
    [254, 80],
    [276, 130],
    [298, 130],
  ],
  5.2,
  1.1,
  [0.35, 0.85],
  16
);

function Ribbon({
  ribbon,
  reducedMotion,
  inView,
  accent = false,
  delay = 0,
}: {
  ribbon: ReturnType<typeof inkDoubleRibbon>;
  reducedMotion: boolean;
  inView: boolean;
  accent?: boolean;
  delay?: number;
}) {
  return (
    <g>
      <path d={ribbon.body} fill="#111114" stroke="none" />
      <path
        d={ribbon.leftStroke}
        fill="none"
        stroke="#262626"
        strokeWidth="1"
        strokeLinecap="round"
      />
      <path
        d={ribbon.rightStroke}
        fill="none"
        stroke="#262626"
        strokeWidth="1"
        strokeLinecap="round"
      />
      <motion.path
        d={ribbon.centerLine}
        fill="none"
        stroke={accent ? "#7950EE" : "#525252"}
        strokeWidth={accent ? 1.4 : 1.15}
        strokeLinecap="round"
        initial={reducedMotion ? false : { pathLength: 0 }}
        animate={{ pathLength: reducedMotion || inView ? 1 : 0 }}
        transition={{
          duration: reducedMotion ? 0 : 0.5,
          delay: reducedMotion || !inView ? 0 : delay,
          ease: SMOOTH_EASE,
        }}
      />
    </g>
  );
}

function BestOf2WorkflowSVG() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <div ref={ref} className="w-full select-none py-2">
      <svg
        viewBox="0 0 460 160"
        className="block w-full h-auto overflow-visible"
        role="img"
        aria-label="bestof2 splits any JavaScript app into static frontend CDN and serverless Lambda or Docker backend in one command"
      >
        <Ribbon ribbon={B2_TOP} reducedMotion={reducedMotion} inView={inView} accent delay={0.05} />
        <Ribbon ribbon={B2_BOT} reducedMotion={reducedMotion} inView={inView} delay={0.12} />

        <circle cx={154} cy={80} r={2.5} fill="#7950EE" />
        <circle cx={262} cy={42} r={2.5} fill="#7950EE" />
        <circle cx={262} cy={118} r={2.5} fill="#525252" />

        {/* Left: Any JS App */}
        <rect
          x={8}
          y={42}
          width={146}
          height={76}
          rx={12}
          fill="#0A0A0C"
          stroke="#262626"
          strokeWidth={1.15}
        />
        <rect
          x={20}
          y={60}
          width={38}
          height={38}
          rx={9}
          fill="#141418"
          stroke="#262626"
          strokeWidth={1}
        />
        <g transform="translate(30, 70)">
          <SiJavascript size={18} color="#F7DF1E" aria-hidden="true" />
        </g>
        <text
          x={68}
          y={76}
          fontSize={12.5}
          fontWeight={500}
          fill="#F5F5F5"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          Any JS App
        </text>
        <text
          x={68}
          y={93}
          fontSize={10.5}
          fill="#737373"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          Zero adapters
        </text>

        {/* Right Top: Static Frontend CDN */}
        <rect
          x={262}
          y={18}
          width={190}
          height={48}
          rx={10}
          fill="#0A0A0C"
          stroke="#262626"
          strokeWidth={1.1}
        />
        <rect
          x={272}
          y={27}
          width={30}
          height={30}
          rx={7}
          fill="#141418"
          stroke="#262626"
          strokeWidth={1}
        />
        <g transform="translate(279.5, 34.5)">
          <SiCloudflarepages size={15} color="#F38020" aria-hidden="true" />
        </g>
        <text
          x={312}
          y={40}
          fontSize={12}
          fontWeight={500}
          fill="#F5F5F5"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          Edge Static CDN
        </text>
        <text
          x={312}
          y={54}
          fontSize={10}
          fill="#737373"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          Frontend · $0 egress
        </text>

        {/* Right Bottom: Lambda / Docker Backend */}
        <rect
          x={262}
          y={94}
          width={190}
          height={48}
          rx={10}
          fill="#0A0A0C"
          stroke="#262626"
          strokeWidth={1.1}
        />
        <rect
          x={272}
          y={103}
          width={30}
          height={30}
          rx={7}
          fill="#141418"
          stroke="#262626"
          strokeWidth={1}
        />
        <g transform="translate(279.5, 110.5)">
          <SiDocker size={15} color="#60A5FA" aria-hidden="true" />
        </g>
        <text
          x={312}
          y={116}
          fontSize={12}
          fontWeight={500}
          fill="#F5F5F5"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          Lambda / Docker
        </text>
        <text
          x={312}
          y={130}
          fontSize={10}
          fill="#737373"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          Backend · Auto-routed
        </text>
      </svg>
    </div>
  );
}

function PaperplaneWorkflowSVG() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const reducedMotion = Boolean(useReducedMotion());

  return (
    <div ref={ref} className="w-full select-none py-2">
      <svg
        viewBox="0 0 460 160"
        className="block w-full h-auto overflow-visible"
        role="img"
        aria-label="Paperplane sends and verifies Email SES, WhatsApp, and SMS OTPs funded economically with your own AWS credits"
      >
        <Ribbon ribbon={PP_IN} reducedMotion={reducedMotion} inView={inView} accent delay={0.04} />
        <Ribbon ribbon={PP_TOP} reducedMotion={reducedMotion} inView={inView} delay={0.1} />
        <Ribbon ribbon={PP_MID} reducedMotion={reducedMotion} inView={inView} accent delay={0.14} />
        <Ribbon ribbon={PP_BOT} reducedMotion={reducedMotion} inView={inView} delay={0.18} />

        <circle cx={124} cy={80} r={2.5} fill="#7950EE" />
        <circle cx={166} cy={80} r={2.5} fill="#7950EE" />
        <circle cx={254} cy={80} r={2.5} fill="#7950EE" />
        <circle cx={298} cy={30} r={2.5} fill="#525252" />
        <circle cx={298} cy={80} r={2.5} fill="#7950EE" />
        <circle cx={298} cy={130} r={2.5} fill="#525252" />

        {/* Left: Send & Verify API */}
        <rect
          x={8}
          y={50}
          width={116}
          height={60}
          rx={10}
          fill="#0A0A0C"
          stroke="#262626"
          strokeWidth={1.1}
        />
        <text
          x={66}
          y={76}
          textAnchor="middle"
          fontSize={11.5}
          fontWeight={500}
          fill="#F5F5F5"
          style={{ fontFamily: "var(--font-geist-mono), ui-monospace, monospace" }}
        >
          POST /send
        </text>
        <text
          x={66}
          y={94}
          textAnchor="middle"
          fontSize={10.5}
          fill="#737373"
          style={{ fontFamily: "var(--font-geist-mono), ui-monospace, monospace" }}
        >
          + /verify
        </text>

        {/* Center: Official Paperplane Logo Hub */}
        <rect
          x={166}
          y={36}
          width={88}
          height={88}
          rx={16}
          fill="#0A0A0C"
          stroke="#7950EE"
          strokeWidth={1.25}
        />
        <image
          href="/paperplane.png"
          x={191}
          y={49}
          width={38}
          height={38}
          preserveAspectRatio="xMidYMid meet"
        />
        <text
          x={210}
          y={107}
          textAnchor="middle"
          fontSize={10}
          fontWeight={500}
          fill="#B28FF7"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          AWS Credits
        </text>

        {/* Right Targets: Email SES, Mobile OTP, $0 Verify */}
        <rect
          x={298}
          y={11}
          width={154}
          height={38}
          rx={9}
          fill="#0A0A0C"
          stroke="#262626"
          strokeWidth={1.1}
        />
        <g transform="translate(310, 22)" style={{ color: "#D4D4D4" }}>
          <Mail size={15} strokeWidth={1.75} aria-hidden="true" />
        </g>
        <text
          x={334}
          y={34}
          fontSize={11.5}
          fontWeight={500}
          fill="#F5F5F5"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          Email · AWS SES
        </text>

        <rect
          x={298}
          y={61}
          width={154}
          height={38}
          rx={9}
          fill="#0A0A0C"
          stroke="#262626"
          strokeWidth={1.1}
        />
        <g transform="translate(310, 72)" style={{ color: "#D4D4D4" }}>
          <Smartphone size={15} strokeWidth={1.75} aria-hidden="true" />
        </g>
        <text
          x={334}
          y={84}
          fontSize={11.5}
          fontWeight={500}
          fill="#F5F5F5"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          WhatsApp &amp; SMS
        </text>

        <rect
          x={298}
          y={111}
          width={154}
          height={38}
          rx={9}
          fill="#0A0A0C"
          stroke="#262626"
          strokeWidth={1.1}
        />
        <g transform="translate(310, 122)" style={{ color: "#B28FF7" }}>
          <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden="true" />
        </g>
        <text
          x={334}
          y={134}
          fontSize={11.5}
          fontWeight={500}
          fill="#F5F5F5"
          style={{ fontFamily: "var(--font-sans, system-ui, sans-serif)" }}
        >
          $0 Verify Fee
        </text>
      </svg>
    </div>
  );
}

function CopyCommandButton({ cmd }: { cmd: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(cmd).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="group/cmd w-full flex items-center justify-between gap-2 h-10 px-3.5 rounded-lg border border-[#222226] bg-[#070709] hover:border-[#3A3A42] text-xs font-mono text-[#E5E5E5] transition-colors cursor-pointer"
    >
      <span className="truncate">
        <span className="text-[#737373] select-none mr-2">$</span>
        {cmd}
      </span>
      {copied ? (
        <Check className="size-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
      ) : (
        <Copy
          className="size-3.5 text-[#737373] group-hover/cmd:text-[#F5F5F5] shrink-0 transition-colors"
          aria-hidden="true"
        />
      )}
    </button>
  );
}

export function OpenSourceToolsBand() {
  return (
    <section id="ecosystem" className="relative bg-[#000000] py-12 lg:py-16">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-[#737373]">
              Open-Source Ecosystem
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#F5F5F5]">
              Deploy any app. Deliver every OTP.
            </h2>
          </div>
          <a
            href="https://github.com/Parthtiw710/Arcops_1.0"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors"
          >
            <span>Browse repositories</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </a>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#1C1C1C] border-y border-[#1C1C1C]">
          {/* 1. bestof2 */}
          <div className="py-7 lg:pr-10 flex flex-col justify-between gap-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="size-8 rounded-lg border border-[#262626] bg-[#0A0A0C] flex items-center justify-center">
                    <SiJavascript
                      className="size-4 text-[#F7DF1E]"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="text-base font-semibold tracking-tight text-[#F5F5F5]">
                    bestof2
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#737373]">
                  1 Function · Any JS App
                </span>
              </div>

              <p className="text-sm text-[#A3A3A3] leading-relaxed">
                Deploys your JS frontend to edge CDN and backend to Lambda Web Functions or Docker from one command.
              </p>
            </div>

            <BestOf2WorkflowSVG />

            <div className="space-y-3">
              <CopyCommandButton cmd="npx bestof2 deploy" />
              <div className="flex items-center justify-between gap-3">
                <a
                  href="https://www.npmjs.com/package/bestof2"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4D4D4] hover:text-[#B28FF7] transition-colors"
                >
                  <span>Explore bestof2</span>
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </a>
                <a
                  href="https://github.com/arcopscloud/bestof2"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="bestof2 on GitHub"
                  title="bestof2 on GitHub"
                  className="p-1.5 rounded-md text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-white/[0.06] transition-colors"
                >
                  <SiGithub className="size-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>

          {/* 2. Paperplane */}
          <div className="py-7 lg:pl-10 flex flex-col justify-between gap-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/paperplane.png"
                    alt="Paperplane Logo"
                    className="size-7 object-contain shrink-0"
                  />
                  <span className="text-base font-semibold tracking-tight text-[#F5F5F5]">
                    Paperplane
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#B28FF7]">
                  AWS Credits Powered
                </span>
              </div>

              <p className="text-sm text-[#A3A3A3] leading-relaxed">
                OTP sending and verification inside your AWS account—run email, WhatsApp, and SMS economically with AWS credits.
              </p>
            </div>

            <PaperplaneWorkflowSVG />

            <div className="space-y-3">
              <div className="h-10 px-3.5 rounded-lg border border-[#222226] bg-[#070709] flex items-center justify-between text-xs font-mono">
                <span className="text-[#A3A3A3]">1-Click CloudFormation</span>
                <span className="text-[#F5F5F5]">SES · Lambda · DynamoDB</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <a
                  href="https://usepaperplane.tech"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4D4D4] hover:text-[#B28FF7] transition-colors"
                >
                  <span>Explore Paperplane</span>
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </a>
                <a
                  href="https://github.com/arcopscloud/paperplane"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Paperplane on GitHub"
                  title="Paperplane on GitHub"
                  className="p-1.5 rounded-md text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-white/[0.06] transition-colors"
                >
                  <SiGithub className="size-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
