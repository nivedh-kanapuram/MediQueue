import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, Check } from 'lucide-react';
import { notificationService } from '../../services';
import { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader, EmptyState, LoadingSkeleton, Pagination } from '../../components/common/UI';
import { formatDateTime } from '../../utils/formatters';

export default function NotificationsPage() {
  const toast = useToast();
  const { setUnreadCount } = useAuth();
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, unreadCount: 0 });
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: 15 };
      if (filter === 'unread') params.isRead = false;
      if (filter === 'read') params.isRead = true;
      const res = await notificationService.listMe(params);
      setItems(res.data || []);
      setMeta(res.meta || { page: 1, totalPages: 1, unreadCount: 0 });
      setUnreadCount(res.meta?.unreadCount || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, filter, setUnreadCount, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMarkRead = async (id) => {
    try {
      await notificationService.markRead(id);
      toast.success('Marked as read');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleMarkAll = async () => {
    try {
      const res = await notificationService.markAllRead();
      toast.success(`Marked ${res.modifiedCount || 0} notification(s) as read`);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="In-App Alerts"
        title="Notifications"
        description={`Real-time appointment confirmations, queue calls, and status updates. (${meta.unreadCount || 0} unread)`}
        actions={
          <button
            type="button"
            onClick={handleMarkAll}
            disabled={!meta.unreadCount}
            className="mq-btn-secondary"
          >
            <CheckCheck className="h-4 w-4" />
            Mark all read
          </button>
        }
      />

      <div className="mb-4 flex gap-2">
        {['all', 'unread', 'read'].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setFilter(tab);
              setPage(1);
            }}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold capitalize transition-colors ${
              filter === tab
                ? 'bg-forest text-white shadow-sm'
                : 'bg-white border border-sage-border text-charcoal-secondary hover:bg-mint'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="mq-card p-5">
        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No notifications"
            description="You're all caught up. Updates about appointments and queues will appear here."
          />
        ) : (
          <div className="divide-y divide-sage-border/70">
            {items.map((n) => (
              <div
                key={n.id}
                className={`flex flex-col sm:flex-row sm:items-start gap-3 py-4 first:pt-1 last:pb-1 transition-colors ${
                  !n.isRead ? 'bg-mint-soft/50 -mx-3 px-3 rounded-xl' : ''
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    !n.isRead ? 'bg-gradient-emerald text-white' : 'bg-mint text-forest'
                  }`}
                >
                  <Bell className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-charcoal">{n.title}</h3>
                    {!n.isRead && (
                      <span className="h-2 w-2 rounded-full bg-emerald-brand" />
                    )}
                    <span className="text-[11px] font-medium uppercase tracking-wider text-charcoal-muted">
                      {n.type.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-charcoal-secondary">{n.message}</p>
                  <p className="mt-1.5 text-xs text-charcoal-muted">{formatDateTime(n.createdAt)}</p>
                </div>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className="mq-btn-ghost text-xs shrink-0 self-start"
                  >
                    <Check className="h-3.5 w-3.5" /> Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />
      </div>
    </div>
  );
}
