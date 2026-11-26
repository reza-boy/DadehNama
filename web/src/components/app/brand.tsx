import { cn } from '@/lib/utils';

/** The organisation's uploaded logo, or the built-in داده‌نما mark (eight-point star with a bar chart). */
export function BrandMark({ logoUrl, className, alt = '' }: { logoUrl?: string | null; className?: string; alt?: string }) {
  return <img src={logoUrl || '/logo.png'} alt={alt} className={cn('shrink-0 object-contain', logoUrl && 'rounded-lg', className)} />;
}
