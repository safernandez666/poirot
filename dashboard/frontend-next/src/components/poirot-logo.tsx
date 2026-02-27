"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface PoirotLogoProps {
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  showText?: boolean;
  animate?: boolean;
}

const sizes = {
  sm: { icon: 48, text: "text-lg" },
  md: { icon: 72, text: "text-xl" },
  lg: { icon: 104, text: "text-3xl" },
  xl: { icon: 144, text: "text-4xl" },
};

export function PoirotLogo({ 
  size = "md", 
  className,
  showText = true,
  animate = true 
}: PoirotLogoProps) {
  const { icon, text } = sizes[size];
  
  const LogoIcon = (
    <svg 
      viewBox="0 0 200 200" 
      width={icon} 
      height={icon}
      className={cn("shrink-0", className)}
    >
      <defs>
        <linearGradient id={`hatGrad-${size}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#00f0ff" />
          <stop offset="100%" stopColor="#00a8cc" />
        </linearGradient>
        <linearGradient id={`mustacheGrad-${size}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#e0f7ff" />
          <stop offset="100%" stopColor="#ffffff" />
        </linearGradient>
        <filter id={`glow-${size}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="blur"/>
          <feMerge>
            <feMergeNode in="blur"/>
            <feMergeNode in="blur"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>
      
      {/* Outer ring */}
      <circle 
        cx="100" 
        cy="100" 
        r="90" 
        fill="#0a0a0f" 
        stroke="#00f0ff" 
        strokeWidth="2"
        opacity="0.6"
      />
      
      {/* Inner ring */}
      <circle 
        cx="100" 
        cy="100" 
        r="82" 
        fill="none" 
        stroke="#00f0ff" 
        strokeWidth="0.5"
        opacity="0.3"
      />
      
      {/* BOWLER HAT - More prominent and styled */}
      <g filter={`url(#glow-${size})`}>
        {/* Hat brim - thicker and more visible */}
        <ellipse 
          cx="100" 
          cy="72" 
          rx="50" 
          ry="12" 
          fill="#1a1a2e"
          stroke="#00f0ff"
          strokeWidth="2"
        />
        
        {/* Hat dome - classic bowler shape */}
        <path 
          d="M 50 72 
             C 50 72, 48 45, 60 32
             C 70 22, 85 18, 100 18
             C 115 18, 130 22, 140 32
             C 152 45, 150 72, 150 72
             L 50 72 Z" 
          fill="url(#hatGrad-${size})"
        />
        
        {/* Hat highlight */}
        <ellipse 
          cx="85" 
          cy="35" 
          rx="15" 
          ry="8" 
          fill="white" 
          opacity="0.2"
        />
      </g>
      
      {/* FACE AREA - simplified silhouette */}
      <ellipse 
        cx="100" 
        cy="108" 
        rx="38" 
        ry="42" 
        fill="#1a1a2e"
        opacity="0.8"
      />
      
      {/* VICTORIAN MUSTACHE - More distinctive */}
      <g filter={`url(#glow-${size})`}>
        {/* Mustache shape - classic handlebar */}
        <path 
          d="M 100 100
             L 95 98
             Q 85 96, 75 98
             Q 65 100, 55 96
             Q 50 94, 48 90
             Q 52 96, 62 100
             Q 72 104, 82 102
             Q 90 100, 95 101
             L 100 102
             L 105 101
             Q 110 100, 118 102
             Q 128 104, 138 100
             Q 148 96, 152 90
             Q 150 94, 145 96
             Q 135 100, 125 98
             Q 115 96, 105 98
             L 100 100 Z"
          fill="url(#mustacheGrad-${size})"
        />
        
        {/* Mustache center detail */}
        <ellipse 
          cx="100" 
          cy="101" 
          rx="4" 
          ry="2" 
          fill="#ffffff"
        />
      </g>
      
      {/* Decorative accent lines */}
      <line x1="30" y1="100" x2="45" y2="100" stroke="#00f0ff" strokeWidth="1" opacity="0.4"/>
      <line x1="155" y1="100" x2="170" y2="100" stroke="#00f0ff" strokeWidth="1" opacity="0.4"/>
      
    </svg>
  );

  if (!showText) {
    return LogoIcon;
  }

  return (
    <div className="flex items-center gap-3">
      <motion.div
        initial={animate ? { scale: 0.8, opacity: 0 } : false}
        animate={animate ? { scale: 1, opacity: 1 } : false}
        transition={{ type: "spring", stiffness: 200, damping: 15 }}
      >
        {LogoIcon}
      </motion.div>
      <motion.div 
        className="flex flex-col"
        initial={animate ? { x: -10, opacity: 0 } : false}
        animate={animate ? { x: 0, opacity: 1 } : false}
        transition={{ delay: 0.2 }}
      >
        <span className={cn("font-bold tracking-tight text-white", text)}>
          Poirot
        </span>
        <span className="text-[10px] font-semibold text-cyber-cyan uppercase tracking-widest">
          DSPM
        </span>
      </motion.div>
    </div>
  );
}

// Simple icon version
export function PoirotIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={className}>
      <defs>
        <linearGradient id="iconHat" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#00f0ff" />
          <stop offset="100%" stopColor="#00a8cc" />
        </linearGradient>
        <linearGradient id="iconMustache" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      
      <circle cx="100" cy="100" r="90" fill="#0a0a0f" stroke="#00f0ff" strokeWidth="2" opacity="0.6"/>
      
      {/* Hat */}
      <ellipse cx="100" cy="72" rx="50" ry="12" fill="#1a1a2e" stroke="#00f0ff" strokeWidth="2"/>
      <path 
        d="M 50 72 C 50 72, 48 45, 60 32 C 70 22, 85 18, 100 18 C 115 18, 130 22, 140 32 C 152 45, 150 72, 150 72 Z" 
        fill="url(#iconHat)"
      />
      
      {/* Face */}
      <ellipse cx="100" cy="108" rx="38" ry="42" fill="#1a1a2e" opacity="0.8"/>
      
      {/* Mustache */}
      <path 
        d="M 100 100 L 95 98 Q 85 96, 75 98 Q 65 100, 55 96 Q 50 94, 48 90 Q 52 96, 62 100 Q 72 104, 82 102 Q 90 100, 95 101 L 100 102 L 105 101 Q 110 100, 118 102 Q 128 104, 138 100 Q 148 96, 152 90 Q 150 94, 145 96 Q 135 100, 125 98 Q 115 96, 105 98 Z"
        fill="url(#iconMustache)"
      />
    </svg>
  );
}
