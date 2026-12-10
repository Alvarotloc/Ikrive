import { DEFAULT_USER_SETTINGS } from '@ikrive/shared';
import { screen, within } from '@testing-library/react';
import { type ReactElement, useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { paginate } from '@/lib/pagination';
import { mockApi, mockMediaQuery, renderWithProviders } from '@/test/render';
import { Pager } from './pager';

const LABEL = 'Páginas de repostajes';
const range = (length: number) => Array.from({ length }, (_, index) => index + 1);

/** A pager that owns its page, like the histories do. */
function StatefulPager({ total, initialPage = 1 }: { total: number; initialPage?: number }) {
  const [page, setPage] = useState(initialPage);
  const current = paginate(range(total), page);
  return <Pager label={LABEL} {...current} onPageChange={setPage} />;
}

function setup(ui: ReactElement) {
  mockApi({ 'GET /settings': { body: DEFAULT_USER_SETTINGS } });
  return renderWithProviders(ui);
}

const button = (name: string) =>
  within(screen.getByRole('navigation', { name: LABEL })).getByRole('button', { name });

describe('Pager', () => {
  it('renders nothing with a single page', () => {
    setup(<StatefulPager total={20} />);

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('disables first and previous on the first page', () => {
    setup(<StatefulPager total={45} />);

    expect(button('Primera')).toBeDisabled();
    expect(button('Anterior')).toBeDisabled();
    expect(button('Siguiente')).toBeEnabled();
    expect(button('Última')).toBeEnabled();
  });

  it('disables next and last on the last page', () => {
    setup(<StatefulPager total={45} initialPage={3} />);

    expect(button('Primera')).toBeEnabled();
    expect(button('Anterior')).toBeEnabled();
    expect(button('Siguiente')).toBeDisabled();
    expect(button('Última')).toBeDisabled();
  });

  it('is a labelled navigation with a live range', () => {
    setup(<StatefulPager total={3000} initialPage={2} />);

    const nav = screen.getByRole('navigation', { name: LABEL });
    const rangeText = within(nav).getByText('21–40 de 3000');
    expect(rangeText).toHaveAttribute('aria-live', 'polite');
  });

  it('asks for the page of each button', async () => {
    const onPageChange = vi.fn();
    const { user } = setup(
      <Pager
        label={LABEL}
        page={3}
        pageCount={5}
        from={41}
        to={60}
        total={100}
        onPageChange={onPageChange}
      />,
    );

    await user.click(button('Primera'));
    await user.click(button('Anterior'));
    await user.click(button('Siguiente'));
    await user.click(button('Última'));

    expect(onPageChange.mock.calls).toEqual([[1], [2], [4], [5]]);
  });

  it('moves focus to previous when last disables itself', async () => {
    const { user } = setup(<StatefulPager total={45} />);

    await user.click(button('Última'));

    expect(screen.getByText('41–45 de 45')).toBeInTheDocument();
    expect(button('Última')).toBeDisabled();
    expect(button('Anterior')).toHaveFocus();
  });

  it('moves focus to next when first disables itself', async () => {
    const { user } = setup(<StatefulPager total={45} initialPage={3} />);

    await user.click(button('Primera'));

    expect(screen.getByText('1–20 de 45')).toBeInTheDocument();
    expect(button('Primera')).toBeDisabled();
    expect(button('Siguiente')).toHaveFocus();
  });

  it('moves the focus without scrolling to the pager', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      const { user } = setup(<StatefulPager total={45} />);

      await user.click(button('Última'));
      expect(button('Anterior')).toHaveFocus();

      await user.click(button('Primera'));
      expect(button('Siguiente')).toHaveFocus();

      const moved = focus.mock.contexts.flatMap((element, index) =>
        element === button('Anterior') || element === button('Siguiente') ? [focus.mock.calls[index]] : [],
      );
      expect(moved).toEqual([[{ preventScroll: true }], [{ preventScroll: true }]]);
    } finally {
      focus.mockRestore();
    }
  });

  it('keeps the focus on the pressed button while it stays enabled', async () => {
    const { user } = setup(<StatefulPager total={100} />);

    await user.click(button('Siguiente'));

    expect(screen.getByText('21–40 de 100')).toBeInTheDocument();
    expect(button('Siguiente')).toHaveFocus();
  });

  it('scrolls the history back to its start only after a button press', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
    function WithTarget() {
      const [page, setPage] = useState(1);
      const start = useRef<HTMLHeadingElement>(null);
      return (
        <>
          <h2 ref={start}>Repostajes</h2>
          <Pager label={LABEL} {...paginate(range(45), page)} onPageChange={setPage} scrollTarget={start} />
        </>
      );
    }
    // Reduced motion: jump instead of the smooth scroll.
    mockMediaQuery(true);
    try {
      const { user } = setup(<WithTarget />);
      expect(scrollIntoView).not.toHaveBeenCalled();

      await user.click(button('Siguiente'));

      expect(screen.getByText('21–40 de 45')).toBeInTheDocument();
      expect(scrollIntoView).toHaveBeenCalledOnce();
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('heading', { name: 'Repostajes' }));
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    }
  });
});
