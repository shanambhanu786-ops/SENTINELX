import {Package} from 'lucide-react';
import {useState} from 'react';

interface SkuThumbnailProps {
  src?: string;
  alt: string;
  size?: 'sm' | 'md';
}

export function SkuThumbnail({src, alt, size = 'md'}: SkuThumbnailProps) {
  const [failed, setFailed] = useState(false);
  const dim = size === 'sm' ? 'w-9 h-9' : 'w-11 h-11';

  if (!src || failed) {
    return (
      <div
        className={`${dim} rounded-lg border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 flex items-center justify-center shrink-0`}
        aria-label={alt}
      >
        <Package className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dim} rounded-lg border border-slate-200 dark:border-slate-800 object-cover bg-slate-100 dark:bg-slate-800 shrink-0`}
    />
  );
}
