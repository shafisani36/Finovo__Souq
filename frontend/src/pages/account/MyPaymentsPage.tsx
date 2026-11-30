import { useState } from 'react';
import { Clock3, CreditCard, FileText, RotateCcw, Sparkles, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { MiniStat } from '../../components/ui/MiniStat';
import { Pagination } from '../../components/ui/Pagination';
import { Panel } from '../../components/ui/Panel';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paymentsService } from '../../services/payments.service';
import type { Payment, PaymentStatus } from '../../types';
import { formatDate, formatPrice } from '../../utils/format';
import { t, tn } from '../../i18n';

const STATUS: Partial<Record<PaymentStatus, { label: string; tone: BadgeTone }>> = {
  paid: { label: t('Waiting for approval'), tone: 'warning' },
  approved: { label: t('Promotion approved'), tone: 'success' },
  refunded: { label: t('Refunded'), tone: 'neutral' },
  failed: { label: t('Payment failed'), tone: 'danger' },
};

const isLive = (p: Payment) => p.status === 'approved' && p.featuredUntil !== null && new Date(p.featuredUntil).getTime() > Date.now();

/** The seller's promotion payments: what they paid, what happened to each, and a printable invoice */
export function MyPaymentsPage() {
  useDocumentTitle(t('Payments'));
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page')) || 1;
  const payments = useAsync(() => paymentsService.mine(page), [page]);
  const [openingId, setOpeningId] = useState<string | null>(null);

  // The tab is opened straight away so the browser does not block it, then filled once the invoice arrives
  const openInvoice = async (payment: Payment) => {
    const tab = window.open('', '_blank');
    setOpeningId(payment.id);
    try {
      const invoice = await paymentsService.invoice(payment.id);
      const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${invoice.invoiceNumber}</title></head><body style="margin:32px">${invoice.html}</body></html>`;
      const url = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
      if (tab) tab.location.href = url;
      else window.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      tab?.close();
      toast.show({ title: t('Could not open the invoice'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setOpeningId(null);
    }
  };

  const totals = payments.data?.totals;
  const live = payments.data?.items.filter(isLive).length ?? 0;

  return (
    <>
      <PageHeader title={t('Payments')} subtitle={t('Promotions you paid for by card, with an invoice for each payment.')} />
      <div className="page-stack">
        <div className="mini-stats">
          <MiniStat icon={<Wallet size={20} />} label={t('Total paid')} value={totals ? formatPrice(totals.spent) : '-'} hint={t('Not counting refunds')} />
          <MiniStat icon={<Clock3 size={20} />} tone="warning" label={t('Waiting for approval')} value={totals ? String(totals.waiting) : '-'} hint={t('Our team checks each ad first')} />
          <MiniStat icon={<Sparkles size={20} />} tone="success" label={t('Featured now')} value={payments.data ? String(live) : '-'} />
          <MiniStat icon={<RotateCcw size={20} />} tone="neutral" label={t('Refunded')} value={totals ? formatPrice(totals.refunded) : '-'} />
        </div>

        <Panel title={t('Payment history')} subtitle={t('Newest first. Open an invoice to print it or save it as a PDF.')} flush>
          {payments.error ? (
            <ErrorState error={payments.error} onRetry={payments.reload} />
          ) : payments.isLoading || !payments.data ? (
            <div className="panel__body">
              <SkeletonBlock height={220} />
            </div>
          ) : payments.data.items.length === 0 ? (
            <EmptyState
              icon={<CreditCard size={26} />}
              title={t('No payments yet')}
              text={t('Promote a live ad from My ads to show it at the top of search. Your payments and invoices will appear here.')}
              action={
                <ButtonLink to="/account/listings?status=published" variant="primary" icon={<Sparkles size={16} />}>
                  {t('Promote an ad')}
                </ButtonLink>
              }
            />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table table--roomy">
                  <thead>
                    <tr>
                      <th>{t('Ad')}</th>
                      <th>{t('Package')}</th>
                      <th className="table__num">{t('Amount')}</th>
                      <th>{t('Status')}</th>
                      <th>{t('Date')}</th>
                      <th className="table__num">{t('Invoice')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.data.items.map((p) => {
                      const status = STATUS[p.status];
                      return (
                        <tr key={p.id}>
                          <td>
                            <span className="table-item__title">
                              {p.listingId ? (
                                <Link to={`/listings/${p.listingId}`}>
                                  <bdi>{p.listingTitle ?? t('Ad')}</bdi>
                                </Link>
                              ) : (
                                t('Removed ad')
                              )}
                            </span>
                            {p.status === 'approved' && p.featuredUntil && (
                              <span className="table-item__meta">
                                {isLive(p) ? t('Featured until') : t('Featured ended on')} {formatDate(p.featuredUntil)}
                              </span>
                            )}
                            {p.note && (
                              <span className="table-item__meta">
                                <bdi>{p.note}</bdi>
                              </span>
                            )}
                          </td>
                          <td>{tn(p.days, '{count} day', '{count} days')}</td>
                          <td className="table__num">
                            <strong className="tabular">{formatPrice(p.amount)}</strong>
                          </td>
                          <td>{status && <Badge tone={status.tone}>{status.label}</Badge>}</td>
                          <td>{formatDate(p.paidAt ?? p.createdAt)}</td>
                          <td className="table__num">
                            {p.invoiceNumber ? (
                              <Button size="sm" icon={<FileText size={14} />} isLoading={openingId === p.id} disabled={Boolean(openingId)} onClick={() => void openInvoice(p)}>
                                <span className="tabular">{p.invoiceNumber}</span>
                              </Button>
                            ) : (
                              <span className="text-muted">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination page={payments.data.page} totalPages={payments.data.totalPages} onChange={(p) => setSearchParams(p > 1 ? { page: String(p) } : {})} />
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
