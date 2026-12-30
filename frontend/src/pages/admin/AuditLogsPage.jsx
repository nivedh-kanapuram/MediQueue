import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Search } from 'lucide-react';
import { auditLogService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import {
  PageHeader,
  EmptyState,
  LoadingSkeleton,
  Pagination,
  StatusBadge,
} from '../../components/common/UI';
import { formatDateTime } from '../../utils/formatters';

export default function AuditLogsPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await auditLogService.list({
        search: search.trim() || undefined,
        page,
        limit: 20,
      });
      setItems(res.data || []);
      setMeta(res.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        eyebrow="Security & Compliance"
        title="Audit Logs"
        description="Immutable trail of authentication, scheduling, queue, medical record, and reporting actions. Secrets are automatically redacted."
      />

      <div className="mb-5 mq-card p-4 flex items-center gap-3">
        <Search className="h-4 w-4 text-charcoal-muted" />
        <input
          className="w-full bg-transparent text-sm focus:outline-none"
          placeholder="Search by action, resource type, or ID..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : items.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="No audit logs found" />
      ) : (
        <div className="mq-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="mq-table-th">Timestamp</th>
                  <th className="mq-table-th">Action</th>
                  <th className="mq-table-th">Actor</th>
                  <th className="mq-table-th">Resource</th>
                  <th className="mq-table-th">Request ID</th>
                </tr>
              </thead>
              <tbody>
                {items.map((log) => (
                  <tr key={log.id} className="hover:bg-mint-soft/40">
                    <td className="mq-table-td text-xs text-charcoal-muted whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="mq-table-td font-mono text-xs font-semibold text-forest">
                      {log.action}
                    </td>
                    <td className="mq-table-td">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={log.actorRole} />
                        <span className="text-xs text-charcoal-secondary">
                          {log.actorUser?.fullName || log.actorUser?.email || 'System'}
                        </span>
                      </div>
                    </td>
                    <td className="mq-table-td text-xs">
                      <span className="font-semibold text-charcoal">{log.resourceType}</span>
                      {log.resourceId && (
                        <span className="block text-charcoal-muted font-mono text-[11px]">
                          {log.resourceId}
                        </span>
                      )}
                    </td>
                    <td className="mq-table-td font-mono text-[11px] text-charcoal-muted">
                      {log.requestId ? log.requestId.slice(0, 12) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-4 pt-0">
            <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
          </div>
        </div>
      )}
    </div>
  );
}
