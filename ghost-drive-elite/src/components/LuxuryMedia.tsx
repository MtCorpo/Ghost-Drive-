import { useState } from 'react';
import { IMAGE_PATHS } from '../data/catalog';
import { ImageKey } from '../types';

interface LuxuryMediaProps {
  imageKey: ImageKey;
  alt: string;
  className?: string;
  label?: string;
  sublabel?: string;
}

function EditorialPlate({
  variant,
  label,
  sublabel,
  className,
}: {
  variant: ImageKey;
  label?: string;
  sublabel?: string;
  className?: string;
}) {
  const palette: Record<string, { bg: string; tag: string }> = {
    editorial_perfume: {
      bg: 'from-[#161412] via-[#101114] to-[#0A0B0D]',
      tag: 'Extrait de Parfum · Grasse',
    },
    editorial_jewelry: {
      bg: 'from-[#14171D] via-[#0F1116] to-[#0A0B0D]',
      tag: 'Haute Joaillerie · GIA Certified',
    },
    editorial_vintage: {
      bg: 'from-[#181512] via-[#111215] to-[#0A0B0D]',
      tag: 'Heritage Collector · Matching Numbers',
    },
    editorial_accessory: {
      bg: 'from-[#14161B] via-[#0E1014] to-[#0A0B0D]',
      tag: 'Wyposażenie Pokładowe VIP',
    },
  };

  const spec = palette[variant] ?? {
    bg: 'from-[#15181F] via-[#0E1014] to-[#0A0B0D]',
    tag: 'Ghost Drive Vault',
  };

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br ${spec.bg} flex flex-col justify-between p-5 border-b border-white/[0.06] ${className ?? ''}`}
      role="img"
      aria-label={label || spec.tag}
    >
      {/* Subtle architectural hairline geometry */}
      <svg
        className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
        viewBox="0 0 400 300"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <line x1="0" y1="72" x2="400" y2="72" stroke="#C6A86B" strokeWidth="0.5" strokeOpacity="0.4" />
        <line x1="0" y1="228" x2="400" y2="228" stroke="#C6A86B" strokeWidth="0.5" strokeOpacity="0.25" />
        <line x1="200" y1="0" x2="200" y2="300" stroke="#C6A86B" strokeWidth="0.4" strokeOpacity="0.2" />
        {variant === 'editorial_perfume' && (
          <g stroke="#C6A86B" fill="none" strokeWidth="1.1">
            <rect x="176" y="76" width="48" height="28" rx="1" />
            <rect x="158" y="108" width="84" height="114" rx="2" />
            <line x1="170" y1="148" x2="230" y2="148" strokeOpacity="0.55" />
            <line x1="178" y1="164" x2="222" y2="164" strokeOpacity="0.35" />
          </g>
        )}
        {variant === 'editorial_jewelry' && (
          <g stroke="#C6A86B" fill="none" strokeWidth="1.1">
            <polygon points="200,84 242,126 200,212 158,126" />
            <polygon points="200,104 224,128 200,188 176,128" strokeOpacity="0.55" />
            <line x1="158" y1="126" x2="242" y2="126" strokeOpacity="0.45" />
          </g>
        )}
        {variant === 'editorial_vintage' && (
          <g stroke="#C6A86B" fill="none" strokeWidth="1.1">
            <circle cx="200" cy="150" r="64" strokeOpacity="0.55" />
            <circle cx="200" cy="150" r="46" strokeOpacity="0.35" />
            <circle cx="200" cy="150" r="10" />
            <line x1="200" y1="86" x2="200" y2="140" />
            <line x1="145" y1="182" x2="191" y2="155" />
            <line x1="255" y1="182" x2="209" y2="155" />
          </g>
        )}
        {(variant === 'editorial_accessory' || !palette[variant]) && (
          <g stroke="#C6A86B" fill="none" strokeWidth="1">
            <rect x="142" y="102" width="116" height="96" strokeOpacity="0.6" />
            <circle cx="200" cy="150" r="24" strokeOpacity="0.5" />
          </g>
        )}
      </svg>

      <div className="relative z-10 flex items-center justify-between text-[11px] tracking-[0.14em] text-[#C6A86B]/90">
        <span>{spec.tag}</span>
        <span className="font-mono text-[#6F727A]">MTC</span>
      </div>

      <div className="relative z-10 space-y-1">
        {label && (
          <p className="font-serif-display text-xl text-[#F4F1EA] leading-tight line-clamp-2">
            {label}
          </p>
        )}
        {sublabel && <p className="text-xs text-[#9B9CA3] truncate">{sublabel}</p>}
      </div>
    </div>
  );
}

export function LuxuryMedia({ imageKey, alt, className = '', label, sublabel }: LuxuryMediaProps) {
  const [failed, setFailed] = useState(false);
  const src = IMAGE_PATHS[imageKey];

  if (!src || failed) {
    return <EditorialPlate variant={imageKey} label={label || alt} sublabel={sublabel} className={className} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover w-full h-full ${className}`}
      loading="lazy"
    />
  );
}
