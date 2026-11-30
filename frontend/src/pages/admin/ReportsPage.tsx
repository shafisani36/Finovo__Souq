import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Flag, Hourglass, XCircle } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/errors';
import { bucketDaily } from '../../components/charts/buckets';
import { StackedBarChart } from '../../components/charts/StackedBarChart';
import { PageHeader } from '../../components/dashboard/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { ReportStatusBadge } from '../../components/ui/Badge';
import { LineTabs } from '../../components/ui/LineTabs';
import { MiniStat } from '../../components/ui/MiniStat';
import { Pagination } from '../../components/ui/Pagination';
import { Panel } from '../../components/ui/Panel';
import { Select } from '../../components/ui/Select';
import { EmptyState, ErrorState, SkeletonBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/toast-context';
import { useAsync } from '../../hooks/useAsync';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { adminService } from '../../services/admin.service';
import { REPORT_REASONS, type ReportStatus } from '../../types';
import { formatNumber, formatRelative } from '../../utils/format';
import { t } from '../../i18n';

type StatusTab = ReportStatus | 'all';

const STATUS_OPTIONS: { value: ReportStatus; label: string }[] = [
  { value: 'open', label: t('Open') },
  { value: 'reviewing', label: t('Reviewing') },
  { value: 'resolved', label: t('Resolved') },
  { value: 'dismissed', label: t('Dismissed') },
];

const openReasonsSubtitle = (count: number) => (count ? t('{count} open or in review, by reason', { count: formatNumber(count) }) : t('Open and in-review reports, by reason'));

const isStatusTab = (value: string): value is StatusTab => value === 'all' || STATUS_OPTIONS.some((o) => o.value === value);

/** Reported ads: totals, what people report and when, and the list to work through */
export function ReportsPage() {
  useDocumentTitle(t('Reports'));
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawStatus = searchParams.get('status') ?? 'open';
  const status: StatusTab = isStatusTab(rawStatus) ? rawStatus : 'open';
  const reason = searchParams.get('reason') ?? '';
  const page = Number(searchParams.get('page')) || 1;
  const summary = useAsync(() => adminService.reportSummary(), []);
  const reports = useAsync(() => adminService.reports({ status, reason: reason || undefined, page }), [status, reason, page]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setSearchParams(next, { replace: true });
  };

  const changeStatus = async (id: string, next: ReportStatus) => {
    setUpdatingId(id);
    try {
      const updated = await adminService.setReportStatus(id, next);
      reports.setData((prev) => (prev ? { ...prev, items: prev.items.map((r) => (r.id === id ? updated : r)) } : prev));
      summary.reload();
      toast.show({ title: t('Report updated') });
    } catch (error) {
      toast.show({ title: t('Could not update report'), message: getErrorMessage(error), tone: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  const counts = summary.data?.byStatus;
  const total = counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : undefined;
  const received30 = summary.data?.daily.reduce((sum, d) => sum + d.open + d.closed, 0) ?? 0;
  const openNow = counts ? counts.open + counts.reviewing : 0;
  const topReasonCount = summary.data?.byReason[0]?.count ?? 0;

  return (
    <>
      <PageHeader title={t('Reports')} subtitle={t('Ads reported by users. Review the ad, then hide it from Moderation if it breaks the rules.')} />
      <div className="page-stack">
        <LineTabs<StatusTab>
          label={t('Report status')}
          value={status}
          onChange={(value) => update({ status: value === 'open' ? null : value, page: null })}
          tabs={[...STATUS_OPTIONS.map((o) => ({ ...o, count: counts?.[o.value] })), { value: 'all', label: t('All'), count: total }]}
        />

        <div className="mini-stats">
          <MiniStat icon={<AlertTriangle size={20} />} tone="danger" label={t('Open')} value={counts ? formatNumber(counts.open) : '-'} hint={t('Not looked at yet')} />
          <MiniStat icon={<Hourglass size={20} />} tone="warning" label={t('Reviewing')} value={counts ? formatNumber(counts.reviewing) : '-'} hint={t('Someone is checking')} />
          <MiniStat icon={<CheckCircle2 size={20} />} tone="success" label={t('Resolved')} value={counts ? formatNumber(counts.resolved) : '-'} hint={t('Action taken')} />
          <MiniStat icon={<XCircle size={20} />} tone="neutral" label={t('Dismissed')} value={counts ? formatNumber(counts.dismissed) : '-'} hint={t('No rule broken')} />
        </div>

        <section className="report-overview">
          <Panel title={t('Reports received')} subtitle={t('Last 30 days, split by whether they are closed now')}>
            {summary.error ? (
              <ErrorState error={summary.error} onRetry={summary.reload} />
            ) : !summary.data ? (
              <SkeletonBlock height={240} />
            ) : (
              <>
                <p className="report-overview__total">
                  <strong className="tabular">{formatNumber(received30)}</strong> {t('reports in 30 days')}
                </p>
                <StackedBarChart
                  data={bucketDaily(summary.data.daily, ['closed', 'open'])}
                  label={t('Reports received per day, split into closed and still open')}
                  series={[
                    { name: t('Closed'), color: 'var(--series-2)' },
                    { name: t('Still open'), color: 'var(--series-3)', striped: true },
                  ]}
                />
              </>
            )}
          </Panel>

          <Panel title={t('What people report')} subtitle={openReasonsSubtitle(openNow)}>
            {!summary.data ? (
              <SkeletonBlock height={240} />
            ) : summary.data.byReason.length === 0 ? (
              <EmptyState icon={<CheckCircle2 size={24} />} title={t('Nothing open')} text={t('Every report has been handled.')} />
            ) : (
              <ul className="reason-bars">
                {summary.data.byReason.map((row) => (
                  <li key={row.reason}>
                    <button
                      type="button"
                      className={`reason-bars__row${reason === row.reason ? ' is-active' : ''}`}
                      onClick={() => update({ reason: reason === row.reason ? null : row.reason, page: null })}
                    >
                      <span className="reason-bars__label">
                        {t(row.reason)}
                        <strong className="tabular">{formatNumber(row.count)}</strong>
                      </span>
                      <span className="reason-bars__track" aria-hidden="true">
                        <span style={{ width: `${(row.count / topReasonCount) * 100}%` }} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>

        <Panel
          title={t('Report activity')}
          subtitle={reports.data ? t('{count} reports in this view', { count: formatNumber(reports.data.total) }) : undefined}
          flush
          actions={
            <Select
              size="sm"
              value={reason}
              onChange={(value) => update({ reason: value || null, page: null })}
              placeholder={t('All reasons')}
              options={REPORT_REASONS.map((r) => ({ value: r, label: t(r) }))}
              aria-label={t('Filter by reason')}
            />
          }
        >
          {reports.error ? (
            <ErrorState error={reports.error} onRetry={reports.reload} />
          ) : reports.isLoading || !reports.data ? (
            <div className="panel__body">
              <SkeletonBlock height={260} />
            </div>
          ) : reports.data.items.length === 0 ? (
            <EmptyState icon={<Flag size={26} />} title={t('No reports here')} text={t('Reports from users will show up in this list.')} />
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('Reason')}</th>
                      <th>{t('Ad')}</th>
                      <th>{t('Reported by')}</th>
                      <th>{t('Status')}</th>
                      <th className="table__num">{t('Received')}</th>
                      <th className="table__num">{t('Update')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.data.items.map((report) => (
                      <tr key={report.id}>
                        <td>
                          <span className="report-reason">
                            <span className="report-reason__icon" aria-hidden="true">
                              <Flag size={14} />
                            </span>
                            <span>
                              <strong>{t(report.reason)}</strong>
                              {report.details && (
                                <span className="table-item__meta report-reason__details">
                                  <bdi>{report.details}</bdi>
                                </span>
                              )}
                            </span>
                          </span>
                        </td>
                        <td>
                          <Link to={`/admin/moderation?status=all&review=${report.listingId}`} className="link">
                            <bdi>{report.listingTitle}</bdi>
                          </Link>
                        </td>
                        <td>
                          <span className="table-person">
                            <Avatar name={report.reporter.name} size="sm" />
                            <bdi>{report.reporter.name}</bdi>
                          </span>
                        </td>
                        <td>
                          <ReportStatusBadge status={report.status} />
                        </td>
                        <td className="table__num">{formatRelative(report.createdAt)}</td>
                        <td className="table__num">
                          <Select
                            size="sm"
                            value={report.status}
                            disabled={updatingId === report.id}
                            onChange={(next) => void changeStatus(report.id, next as ReportStatus)}
                            options={STATUS_OPTIONS}
                            aria-label={t('Status for report on {listingTitle}', { listingTitle: report.listingTitle })}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={reports.data.page} totalPages={reports.data.totalPages} onChange={(p) => update({ page: p > 1 ? String(p) : null })} />
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
