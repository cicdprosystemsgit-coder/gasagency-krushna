"use client";

import { type ReactNode, useRef, useState } from "react";

interface Landing3DTiltCardProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}

/**
 * Tactile 3D pointer-tilt wrapper respecting coarse pointers and reduced motion.
 */
export function Landing3DTiltCard({
  children,
  className = "",
  maxTilt = 5,
}: Landing3DTiltCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, hovered: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia("(hover: none)").matches) return;

    const rect = cardRef.current.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width - 0.5;
    const yPct = (e.clientY - rect.top) / rect.height - 0.5;

    setTilt({
      rx: Number((-yPct * maxTilt * 2).toFixed(2)),
      ry: Number((xPct * maxTilt * 2).toFixed(2)),
      hovered: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, hovered: false });
  };

  return (
    <div style={{ perspective: "1000px" }} className="h-full">
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          transform: tilt.hovered
            ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translate3d(0, -3px, 6px)`
            : "rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)",
        }}
        className={`tilt-3d-card h-full ${className}`}
      >
        {children}
      </div>
    </div>
  );
}

