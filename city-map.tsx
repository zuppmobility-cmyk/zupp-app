import { useEffect, useRef, useState } from "react";
import type { RideStatus } from "@shared/schema";

interface CityMapProps {
  status?: RideStatus | null;
  className?: string;
  style?: React.CSSProperties;
}

export function CityMap({ status, className = "", style }: CityMapProps) {
  const [driverPos, setDriverPos] = useState({ x: 20, y: 60 });
  const [carAngle, setCarAngle] = useState(0);
  const animRef = useRef<number>(0);
  const timeRef = useRef(0);

  const pickupPos = { x: 42, y: 52 };
  const dropoffPos = { x: 75, y: 30 };

  useEffect(() => {
    const animate = (t: number) => {
      timeRef.current = t;

      if (status === "arriving" || status === "searching") {
        const progress = ((t * 0.0003) % 1);
        const x = 20 + (pickupPos.x - 20) * progress;
        const y = 60 + (pickupPos.y - 60) * progress;
        setDriverPos({ x, y });
        setCarAngle(Math.atan2(pickupPos.y - 60, pickupPos.x - 20) * (180 / Math.PI));
      } else if (status === "in_progress") {
        const progress = ((t * 0.0002) % 1);
        const x = pickupPos.x + (dropoffPos.x - pickupPos.x) * progress;
        const y = pickupPos.y + (dropoffPos.y - pickupPos.y) * progress;
        setDriverPos({ x, y });
        setCarAngle(Math.atan2(dropoffPos.y - pickupPos.y, dropoffPos.x - pickupPos.x) * (180 / Math.PI));
      } else if (status === "matched") {
        setDriverPos({ x: 30, y: 58 });
        setCarAngle(-15);
      }

      animRef.current = requestAnimationFrame(animate);
    };

    animRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animRef.current);
  }, [status]);

  const showRoute = status && status !== "searching" && status !== "completed" && status !== "cancelled";

  return (
    <div className={`relative w-full overflow-hidden bg-muted/30 rounded-md ${className}`} style={style}>
      <svg viewBox="0 0 100 80" className="w-full h-full" style={{ minHeight: 200 }}>
        <defs>
          <pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="currentColor" strokeWidth="0.3" strokeOpacity="0.15" />
          </pattern>
          <radialGradient id="glow-green" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#22c55e" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="glow-blue" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
          </radialGradient>
          <marker id="arrowhead" markerWidth="6" markerHeight="4" refX="6" refY="2" orient="auto">
            <polygon points="0 0, 6 2, 0 4" fill="#22c55e" />
          </marker>
        </defs>

        <rect width="100" height="80" fill="url(#grid)" />

        {[10, 30, 50, 70].map(y => (
          <line key={`h${y}`} x1="0" y1={y} x2="100" y2={y} stroke="currentColor" strokeWidth="2.5" strokeOpacity="0.12" />
        ))}
        {[15, 35, 55, 75, 90].map(x => (
          <line key={`v${x}`} x1={x} y1="0" x2={x} y2="80" stroke="currentColor" strokeWidth="2.5" strokeOpacity="0.12" />
        ))}

        {[
          [0,20,100,20],[0,45,100,45],[0,65,100,65],
          [20,0,20,80],[45,0,45,80],[70,0,70,80],[88,0,88,80],
        ].map(([x1,y1,x2,y2], i) => (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="4" strokeOpacity="0.08" />
        ))}

        {[
          [5,3,13,7],[16,3,22,7],[26,3,32,7],[38,3,44,7],[46,3,52,7],[56,3,62,7],[64,3,70,7],[72,3,78,7],[80,3,86,7],
          [5,12,13,18],[16,12,22,18],[26,12,32,18],[38,12,44,18],[46,12,52,18],[56,12,62,18],[72,12,78,18],[80,12,86,18],
          [5,25,13,28],[16,25,22,28],[26,25,32,28],[38,25,44,28],[46,25,52,28],[56,25,62,28],[72,25,78,28],[80,25,86,28],
          [5,35,13,38],[16,35,22,38],[26,35,32,38],[38,35,44,38],[46,35,52,38],[56,35,62,38],[72,35,78,38],[80,35,86,38],
          [5,48,13,54],[16,48,22,54],[38,48,44,54],[46,48,52,54],[56,48,62,54],[72,48,78,54],[80,48,86,54],
          [5,58,13,62],[16,58,22,62],[38,58,44,62],[46,58,52,62],[56,58,62,62],[72,58,78,62],[80,58,86,62],
          [5,68,13,74],[16,68,22,74],[26,68,32,74],[38,68,44,74],[46,68,52,74],[56,68,62,74],[72,68,78,74],[80,68,86,74],
        ].map(([x1,y1,x2,y2], i) => (
          <rect key={`b${i}`} x={x1} y={y1} width={x2-x1} height={y2-y1} rx="0.5"
            fill="currentColor" fillOpacity="0.06" />
        ))}

        {showRoute && (
          <>
            <line
              x1={pickupPos.x} y1={pickupPos.y}
              x2={dropoffPos.x} y2={dropoffPos.y}
              stroke="#22c55e" strokeWidth="1" strokeDasharray="2,1.5"
              strokeOpacity="0.6" markerEnd="url(#arrowhead)"
            />
          </>
        )}

        {(status === "matched" || status === "arriving" || status === "in_progress") && (
          <>
            <circle cx={driverPos.x} cy={driverPos.y} r="3" fill="url(#glow-blue)" />
            <circle cx={driverPos.x} cy={driverPos.y} r="1.5" fill="#3b82f6" />
            <g transform={`translate(${driverPos.x},${driverPos.y}) rotate(${carAngle})`}>
              <rect x="-2" y="-1.2" width="4" height="2.4" rx="0.6" fill="#3b82f6" />
              <rect x="-0.8" y="-1" width="1.6" height="0.8" rx="0.2" fill="#93c5fd" />
            </g>
          </>
        )}

        {status && status !== "completed" && status !== "cancelled" && (
          <>
            <circle cx={pickupPos.x} cy={pickupPos.y} r="4" fill="url(#glow-green)" />
            <circle cx={pickupPos.x} cy={pickupPos.y} r="2" fill="#22c55e" />
            <circle cx={pickupPos.x} cy={pickupPos.y} r="1" fill="white" />
          </>
        )}

        {showRoute && (
          <>
            <circle cx={dropoffPos.x} cy={dropoffPos.y} r="4" fill="url(#glow-blue)" />
            <circle cx={dropoffPos.x} cy={dropoffPos.y} r="2" fill="#f97316" />
            <circle cx={dropoffPos.x} cy={dropoffPos.y} r="1" fill="white" />
          </>
        )}

        {!status && [
          { x: 25, y: 40, angle: 30 },
          { x: 60, y: 25, angle: -15 },
          { x: 80, y: 55, angle: 45 },
          { x: 10, y: 70, angle: 0 },
          { x: 50, y: 68, angle: 90 },
        ].map((car, i) => (
          <g key={i} transform={`translate(${car.x},${car.y}) rotate(${car.angle})`}>
            <rect x="-2" y="-1.2" width="4" height="2.4" rx="0.6"
              fill="currentColor" fillOpacity="0.3" />
            <rect x="-0.8" y="-1" width="1.6" height="0.8" rx="0.2"
              fill="currentColor" fillOpacity="0.15" />
          </g>
        ))}
      </svg>

      {!status && (
        <div className="absolute bottom-3 left-3 right-3 flex gap-2">
          <div className="flex items-center gap-1.5 bg-background/80 backdrop-blur-sm rounded-md px-2 py-1 border border-border">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="text-xs font-medium text-foreground">5 motoristas próximos</span>
          </div>
        </div>
      )}
    </div>
  );
}
