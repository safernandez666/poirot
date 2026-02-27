"use client";

import { motion } from "framer-motion";
import { getRiskLevel } from "@/lib/utils";

interface RiskGaugeProps {
  score: number;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}

export function RiskGauge({
  score,
  size = "md",
  showLabel = true,
}: RiskGaugeProps) {
  const { label, color } = getRiskLevel(score);

  const sizes = {
    sm: { width: 120, stroke: 8, font: "text-2xl", label: "text-xs" },
    md: { width: 180, stroke: 12, font: "text-4xl", label: "text-sm" },
    lg: { width: 260, stroke: 16, font: "text-6xl", label: "text-base" },
  };

  const { width, stroke, font, label: labelSize } = sizes[size];
  const radius = (width - stroke) / 2;
  const circumference = radius * Math.PI;
  const offset = circumference - (score / 100) * circumference;

  // Calculate needle rotation
  const needleRotation = -90 + (score / 100) * 180;

  return (
    <div className="relative flex flex-col items-center">
      <div className="relative" style={{ width, height: width / 2 + 20 }}>
        <svg
          width={width}
          height={width / 2 + 20}
          viewBox={`0 0 ${width} ${width / 2 + 20}`}
          className="overflow-visible"
        >
          {/* Background arc */}
          <defs>
            <linearGradient id="gaugeGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#22c55e" />
              <stop offset="33%" stopColor="#eab308" />
              <stop offset="66%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#ef4444" />
            </linearGradient>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Background track */}
          <path
            d={`M ${stroke / 2} ${width / 2} A ${radius} ${radius} 0 0 1 ${width - stroke / 2} ${width / 2}`}
            fill="none"
            stroke="#1a1a25"
            strokeWidth={stroke}
            strokeLinecap="round"
          />

          {/* Colored arc */}
          <motion.path
            d={`M ${stroke / 2} ${width / 2} A ${radius} ${radius} 0 0 1 ${width - stroke / 2} ${width / 2}`}
            fill="none"
            stroke="url(#gaugeGradient)"
            strokeWidth={stroke}
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1, ease: "easeOut" }}
          />

          {/* Needle */}
          <motion.g
            initial={{ rotate: -90 }}
            animate={{ rotate: needleRotation }}
            transition={{ duration: 1, ease: "easeOut", delay: 0.3 }}
            style={{ originX: width / 2, originY: width / 2 }}
          >
            <line
              x1={width / 2}
              y1={width / 2}
              x2={stroke / 2 + 10}
              y2={width / 2}
              stroke={color}
              strokeWidth={3}
              strokeLinecap="round"
              filter="url(#glow)"
            />
            <circle
              cx={width / 2}
              cy={width / 2}
              r={6}
              fill={color}
              filter="url(#glow)"
            />
          </motion.g>
        </svg>

        {/* Score display */}
        <motion.div
          className="absolute bottom-0 left-1/2 -translate-x-1/2 text-center"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <span
            className={`font-bold ${font}`}
            style={{ color }}
          >
            {score}
          </span>
        </motion.div>
      </div>

      {showLabel && (
        <motion.div
          className="mt-2 text-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
        >
          <span
            className={`font-semibold ${labelSize}`}
            style={{ color }}
          >
            {label}
          </span>
          <p className="text-xs text-muted-foreground mt-1">Risk Score</p>
        </motion.div>
      )}
    </div>
  );
}
