import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

interface SplashScreenProps {
  onComplete: () => void;
}

export function SplashScreen({ onComplete }: SplashScreenProps) {
  const prefersReduced = useReducedMotion();
  const [litPoint, setLitPoint] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (prefersReduced) {
      const quickTimer = window.setTimeout(onComplete, 450);
      return () => window.clearTimeout(quickTimer);
    }

    const t1 = window.setTimeout(() => setLitPoint(1), 220);
    const t2 = window.setTimeout(() => setLitPoint(2), 440);
    const t3 = window.setTimeout(() => setLitPoint(3), 660);
    const t4 = window.setTimeout(() => setLitPoint(4), 880);
    const tExit = window.setTimeout(() => setExiting(true), 2000);
    const tDone = window.setTimeout(onComplete, 2450);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.clearTimeout(tExit);
      window.clearTimeout(tDone);
    };
  }, [onComplete, prefersReduced]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#080D18] text-white"
      role="status"
      aria-label="Loading NORTHSTAR"
    >
      {/* Subtle radial gradient backdrop */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(59, 130, 246, 0.16) 0%, rgba(34, 211, 238, 0.06) 35%, rgba(8, 13, 24, 1) 75%)",
        }}
      />

      {/* Subtle animated signal lines */}
      {!prefersReduced && (
        <svg
          className="pointer-events-none absolute h-96 w-96 opacity-30"
          viewBox="0 0 300 300"
          fill="none"
          aria-hidden="true"
        >
          <motion.circle
            cx="150"
            cy="150"
            r="112"
            stroke="#22D3EE"
            strokeWidth="0.75"
            strokeDasharray="10 14"
            animate={{ rotate: 360 }}
            transition={{ duration: 14, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "150px 150px" }}
          />
          <motion.circle
            cx="150"
            cy="150"
            r="84"
            stroke="#3B82F6"
            strokeWidth="0.75"
            strokeDasharray="4 10"
            animate={{ rotate: -360 }}
            transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "150px 150px" }}
          />
        </svg>
      )}

      {/* Four-point North Star compass with sequential point illumination */}
      <div className="relative flex flex-col items-center">
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.88 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex h-28 w-28 items-center justify-center"
        >
          <svg
            width="104"
            height="104"
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <circle cx="32" cy="32" r="27" stroke="#3B82F6" strokeOpacity="0.3" strokeWidth="1.2" />

            {/* North point */}
            <path
              d="M32 6 L37.5 26.5 L32 32 L26.5 26.5 Z"
              fill={litPoint >= 1 ? "#22D3EE" : "#1E293B"}
              className="transition-colors duration-200"
            />
            {/* East point */}
            <path
              d="M58 32 L37.5 37.5 L32 32 L37.5 26.5 Z"
              fill={litPoint >= 2 ? "#3B82F6" : "#1E293B"}
              className="transition-colors duration-200"
            />
            {/* South point */}
            <path
              d="M32 58 L26.5 37.5 L32 32 L37.5 37.5 Z"
              fill={litPoint >= 3 ? "#22D3EE" : "#1E293B"}
              className="transition-colors duration-200"
            />
            {/* West point */}
            <path
              d="M6 32 L26.5 26.5 L32 32 L26.5 37.5 Z"
              fill={litPoint >= 4 ? "#3B82F6" : "#1E293B"}
              className="transition-colors duration-200"
            />
            <circle cx="32" cy="32" r="3" fill="#080D18" stroke="#67E8F9" strokeWidth="1.2" />
          </svg>
        </motion.div>

        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: prefersReduced ? 0 : 0.75, duration: 0.45 }}
          className="mt-4 text-center"
        >
          <div className="font-display text-2xl font-bold tracking-[0.26em] text-white">
            NORTHSTAR
          </div>
          <div className="mt-2 font-mono text-xs tracking-wide text-[#22D3EE]">
            Finding your signal...
          </div>
        </motion.div>

        <button
          type="button"
          onClick={onComplete}
          className="mt-8 text-[11px] font-medium text-slate-400 hover:text-white transition-colors"
        >
          Skip intro
        </button>
      </div>
    </motion.div>
  );
}
