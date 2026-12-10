import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, type LucideIcon } from 'lucide-react';
import { type RefObject, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useFormat } from '@/lib/format';

type PagerButton = 'first' | 'previous' | 'next' | 'last';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export interface PagerProps {
  /** Accessible name of the navigation, specific to its history (e.g. «Páginas de repostajes»). */
  label: string;
  page: number;
  pageCount: number;
  from: number;
  to: number;
  total: number;
  onPageChange(page: number): void;
  /** Start of the history (its heading): scrolled into view after the user changes the page. */
  scrollTarget?: RefObject<HTMLElement | null>;
}

/**
 * Pages of a history: first, previous, next and last, plus the visible range («21–40 de 3000»), announced
 * when it changes. Renders nothing with a single page. After a button press the history scrolls back to
 * its start and, when the pressed button ends up disabled (first or last page), the focus moves to the
 * enabled one on the other side instead of getting lost in the page.
 */
export function Pager({ label, page, pageCount, from, to, total, onPageChange, scrollTarget }: PagerProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const previousRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  // The button the user just pressed: only its page change moves the focus and scrolls, not the initial
  // render nor a page change made by the history itself (filter, deletion).
  const pressed = useRef<PagerButton | null>(null);

  useEffect(() => {
    const button = pressed.current;
    if (!button) return;
    pressed.current = null;
    // Without `preventScroll` the browser first jumps to the button (the bottom of a long history) and
    // then the smooth scroll below brings the view back: a visible round trip on phones.
    if ((button === 'first' || button === 'previous') && page <= 1)
      nextRef.current?.focus({ preventScroll: true });
    if ((button === 'next' || button === 'last') && page >= pageCount)
      previousRef.current?.focus({ preventScroll: true });
    const start = scrollTarget?.current;
    if (start) {
      const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY).matches;
      start.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  });

  if (pageCount <= 1) return null;

  const isFirst = page <= 1;
  const isLast = page >= pageCount;
  const go = (button: PagerButton, target: number) => () => {
    pressed.current = button;
    onPageChange(target);
  };

  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
        {t('pager.range', { from: format.number(from), to: format.number(to), total: format.number(total) })}
      </p>
      <div className="flex flex-wrap gap-1">
        <PagerAction
          icon={ChevronsLeft}
          label={t('pager.first')}
          disabled={isFirst}
          onClick={go('first', 1)}
        />
        <PagerAction
          ref={previousRef}
          icon={ChevronLeft}
          label={t('pager.previous')}
          disabled={isFirst}
          onClick={go('previous', page - 1)}
        />
        <PagerAction
          ref={nextRef}
          icon={ChevronRight}
          label={t('pager.next')}
          disabled={isLast}
          onClick={go('next', page + 1)}
          iconAfter
        />
        <PagerAction
          icon={ChevronsRight}
          label={t('pager.last')}
          disabled={isLast}
          onClick={go('last', pageCount)}
          iconAfter
        />
      </div>
    </nav>
  );
}

function PagerAction({
  ref,
  icon: Icon,
  label,
  disabled,
  onClick,
  iconAfter = false,
}: {
  ref?: RefObject<HTMLButtonElement | null>;
  icon: LucideIcon;
  label: string;
  disabled: boolean;
  onClick: () => void;
  iconAfter?: boolean;
}) {
  // Icons only on phones; the name stays the same with the visible text (`aria-label` = text).
  return (
    <Button ref={ref} variant="ghost" size="sm" aria-label={label} disabled={disabled} onClick={onClick}>
      {!iconAfter && <Icon aria-hidden />}
      <span className="hidden sm:inline">{label}</span>
      {iconAfter && <Icon aria-hidden />}
    </Button>
  );
}
