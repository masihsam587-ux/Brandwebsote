import type { AdminOverview } from '../../api/types';
import { formatPKR } from '../../utils/commerce';

interface AdminStatsSectionProps {
  overview: AdminOverview;
}

export function AdminStatsSection({ overview }: AdminStatsSectionProps) {
  const kpis = [
    { label: 'Completed Revenue', value: formatPKR(overview.revenue) },
    { label: 'Gross Profit', value: formatPKR(overview.grossProfit) },
    {
      label: `Net Profit (${overview.profitMarginPct}% Margin)`,
      value: formatPKR(overview.netProfit),
    },
    {
      label: 'Total Orders',
      value: `${overview.ordersCount} (${overview.pendingOrdersCount} pending)`,
    },
    {
      label: 'Seller Commissions Payable (10%)',
      value: formatPKR(overview.commissionsPayable),
      accent: true,
    },
    { label: 'Cost of Goods Sold', value: formatPKR(overview.costOfGoods) },
  ];

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-xl bg-[var(--ca-surface-subtle)] p-4">
            <span className="text-xs text-[var(--ca-text-muted)]">{kpi.label}</span>
            <p
              className={`font-mono-nums mt-1 text-xl font-bold ${
                kpi.accent ? 'text-[var(--ca-accent)]' : 'text-[var(--ca-text)]'
              }`}
            >
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Charts by Day & Month */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl bg-[var(--ca-surface-subtle)] p-5">
          <h3 className="text-sm font-semibold text-[var(--ca-text)]">
            Orders &amp; Volume by Day
          </h3>
          <div className="mt-4 flex h-40 items-end gap-3 overflow-x-auto">
            {overview.dailySeries.length === 0 ? (
              <p className="text-xs text-[var(--ca-text-muted)]">No daily activity yet.</p>
            ) : (
              overview.dailySeries.map((d) => {
                const max = Math.max(...overview.dailySeries.map((x) => x.revenue), 1);
                const pct = Math.max(12, Math.round((d.revenue / max) * 100));
                return (
                  <div
                    key={d.label}
                    className="flex min-w-[2.5rem] max-w-12 flex-1 flex-col items-center gap-1.5"
                  >
                    <span className="font-mono-nums text-[10px] text-[var(--ca-text-muted)]">
                      {d.orders}
                    </span>
                    <div className="flex h-24 w-full items-end rounded-lg bg-[var(--ca-surface-subtle)] p-1">
                      <div
                        style={{ height: `${pct}%` }}
                        className="w-full rounded bg-[var(--ca-text)]"
                        title={`${d.label}: ${formatPKR(d.revenue)}`}
                      />
                    </div>
                    <span className="font-mono-nums text-[10px] text-[var(--ca-text-muted)]">
                      {d.label}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--ca-surface-subtle)] p-5">
          <h3 className="text-sm font-semibold text-[var(--ca-text)]">
            Monthly Completed Revenue vs Net Profit
          </h3>
          <div className="mt-4 space-y-3">
            {overview.monthlySeries.length === 0 ? (
              <p className="text-xs text-[var(--ca-text-muted)]">No completed months yet.</p>
            ) : (
              overview.monthlySeries.map((m) => {
                const max = Math.max(...overview.monthlySeries.map((x) => x.revenue), 1);
                const revPct =
                  m.revenue > 0 ? Math.max(4, Math.round((m.revenue / max) * 100)) : 0;
                const profPct =
                  m.profit > 0 ? Math.max(4, Math.round((m.profit / max) * 100)) : 0;
                return (
                  <div key={m.label} className="space-y-1">
                    <div className="flex flex-wrap justify-between gap-2 text-xs">
                      <span className="font-mono-nums font-medium">{m.label}</span>
                      <span className="font-mono-nums text-[var(--ca-text-muted)]">
                        {formatPKR(m.revenue)} · Profit {formatPKR(m.profit)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-sm bg-[var(--ca-surface-solid)]">
                      <div
                        style={{ width: `${revPct}%` }}
                        className="h-full bg-[var(--ca-text)]"
                      />
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[var(--ca-surface-solid)]">
                      <div
                        style={{ width: `${profPct}%` }}
                        className="h-full bg-[var(--ca-accent)]"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </>
  );
}
