export type AdminTab =
  | 'dashboard'
  | 'orders'
  | 'notifications'
  | 'feedback'
  | 'products'
  | 'terms';

export const INPUT_BG_SM_CLS =
  'w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs';
export const INPUT_SOLID_SM_CLS =
  'mt-1 w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-3 py-2 text-xs';
export const INPUT_BG_MD_CLS =
  'w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-sm';

export function scrollRowIntoNearest(target: HTMLElement, selector: string) {
  const row = target.closest(selector);
  window.requestAnimationFrame(() => {
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}
