import logoSrc from "@assets/zupp-logo-oficial.png";

interface ZuppLogoProps {
  size?: "sm" | "md" | "lg" | "xl";
  showText?: boolean;
  className?: string;
}

const sizes = {
  sm: { img: "h-7" },
  md: { img: "h-10" },
  lg: { img: "h-14" },
  xl: { img: "h-20" },
};

export function ZuppLogo({ size = "md", showText = true, className = "" }: ZuppLogoProps) {
  const s = sizes[size];

  return (
    <div className={`flex items-center ${className}`}>
      <img
        src={logoSrc}
        alt="Zupp"
        className={`${s.img} w-auto object-contain`}
      />
      {showText && (size === "lg" || size === "xl") && (
        <span className="text-xs text-muted-foreground font-medium tracking-wider ml-2">
          Mobilidade inteligente
        </span>
      )}
    </div>
  );
}
