import { cn } from '@/lib/utils';

/** The organisation's logo, or the built-in mark when none is uploaded. */
export function BrandMark({ logoUrl, className, alt = '' }: { logoUrl?: string | null; className?: string; alt?: string }) {
  if (logoUrl) return <img src={logoUrl} alt={alt} className={cn('shrink-0 rounded-lg object-contain', className)} />;
  return (
    <svg viewBox="0 0 32 32" className={cn('shrink-0', className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-foreground" />
      <path d="M16 7 25 24H7Z" fill="none" className="stroke-brand" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M16 7v17" className="stroke-background" strokeWidth="2" opacity=".75" />
    </svg>
  );
}
