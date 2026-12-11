import { useState } from 'react';
import { Layers } from 'lucide-react';

interface AppLogoProps {
  src: string;
  alt: string;
  sizeClass?: string;
  roundedClass?: string;
}

export function AppLogo({
  src,
  alt,
  sizeClass = 'w-14 h-14',
  roundedClass = 'rounded-2xl',
}: AppLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`${sizeClass} ${roundedClass} flex items-center justify-center bg-gradient-to-br from-indigo-950 via-slate-900 to-purple-950 border border-indigo-400/20 shrink-0`}
        aria-label={alt}
      >
        <Layers className="w-6 h-6 text-indigo-300" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} ${roundedClass} object-cover border border-white/10 bg-slate-900 shrink-0`}
    />
  );
}
