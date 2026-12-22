import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Save,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch, formatArabicDate } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';
import type { AntiNukeEventItem, AntiNukePolicyData } from '../types.ts';

interface AntiNukeShieldPanelProps {
  guildId: string;
}

const EVENT_TYPE_OPTIONS: Array<{ value: string; ar: string; en: string }> = [
  { value: 'all', ar: 'كل العمليات', en: 'All Operations' },
  { value: 'channel_delete', ar: 'حذف قناة', en: 'Channel Delete' },
  { value: 'channel_create', ar: 'إنشاء قنوات مفرط', en: 'Channel Create Burst' },
  { value: 'role_delete', ar: 'حذف رتبة', en: 'Role Delete' },
  { value: 'role_create', ar: 'إنشاء رتب مفرط', en: 'Role Create Burst' },
  { value: 'role_perm_edit', ar: 'تعديل صلاحيات خطيرة', en: 'Dangerous Role Edit' },
  { value: 'mass_ban', ar: 'حظر جماعي', en: 'Mass Ban' },
  { value: 'mass_kick', ar: 'طرد جماعي', en: 'Mass Kick' },
  { value: 'admin_abuse', ar: 'إساءة صلاحيات إدارية', en: 'Admin Abuse' },
  { value: 'spam', ar: 'سبام رسائل / تكرار', en: 'Message Spam' },
  { value: 'link_spam', ar: 'سبام روابط', en: 'Link Burst Spam' },
  { value: 'trusted_cap_exceeded', ar: 'تجاوز حد الموثوقين', en: 'Trusted Cap Exceeded' },
];

export function AntiNukeShieldPanel({ guildId }: AntiNukeShieldPanelProps) {
  const { tx, dir } = useI18n();

  const [policy, setPolicy] = useState<AntiNukePolicyData | null>(null);
  const [draft, setDraft] = useState<AntiNukePolicyData | null>(null);
  const [events, setEvents] = useState<AntiNukeEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [savingTrusted, setSavingTrusted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [eventTypeFilter, setEventTypeFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [updatingEventId, setUpdatingEventId] = useState<number | null>(null);

  const loadData = useCallback(
    async (withFilters = true) => {
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set('limit', '80');
        if (withFilters && eventTypeFilter !== 'all') params.set('event_type', eventTypeFilter);
        if (withFilters && severityFilter !== 'all') params.set('severity', severityFilter);

        const [policyRes, eventsRes] = await Promise.all([
          apiFetch<{ policy: AntiNukePolicyData }>(`/api/guilds/${guildId}/anti-nuke/policy`),
          apiFetch<{ events: AntiNukeEventItem[] }>(
            `/api/guilds/${guildId}/anti-nuke/events?${params.toString()}`,
          ),
        ]);
        setPolicy(policyRes.policy);
        setDraft(policyRes.policy);
        setEvents(eventsRes.events);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : tx('تعذر تحميل بيانات درع Anti-Nuke.', 'Failed to load Anti-Nuke data.'),
        );
      } finally {
        setLoading(false);
      }
    },
    [guildId, eventTypeFilter, severityFilter, tx],
  );

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSavingPolicy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ success: boolean; policy: AntiNukePolicyData }>(
        `/api/guilds/${guildId}/anti-nuke/policy`,
        {
          method: 'PUT',
          body: JSON.stringify({
            enabled: draft.enabled === 1,
            window_seconds: Number(draft.window_seconds),
            max_channel_deletes: Number(draft.max_channel_deletes),
            max_channel_creates: Number(draft.max_channel_creates),
            max_role_deletes: Number(draft.max_role_deletes),
            max_role_creates: Number(draft.max_role_creates),
            max_role_perm_edits: Number(draft.max_role_perm_edits),
            max_bans: Number(draft.max_bans),
            max_kicks: Number(draft.max_kicks),
            max_admin_abuse_score: Number(draft.max_admin_abuse_score),
            punish_action: draft.punish_action,
            timeout_minutes: Number(draft.timeout_minutes),
            spam_max_messages: Number(draft.spam_max_messages),
            spam_window_seconds: Number(draft.spam_window_seconds),
            spam_link_burst_max: Number(draft.spam_link_burst_max),
            spam_punish_action: draft.spam_punish_action,
            restore_deleted_channels: draft.restore_deleted_channels === 1,
            restore_deleted_roles: draft.restore_deleted_roles === 1,
            revert_dangerous_role_perms: draft.revert_dangerous_role_perms === 1,
            delete_spam_channels: draft.delete_spam_channels === 1,
            auto_lockdown_on_nuke: draft.auto_lockdown_on_nuke === 1,
            notify_owner_dm: draft.notify_owner_dm === 1,
          }),
        },
      );
      setPolicy(res.policy);
      setDraft(res.policy);
      setNotice(
        tx(
          'تم حفظ حدود وسياسات Anti-Nuke ومزامنتها مع محرك الحماية.',
          'Anti-Nuke thresholds and policies saved and synced.',
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx('فشل حفظ سياسة Anti-Nuke.', 'Failed to save Anti-Nuke policy.'),
      );
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSaveTrusted = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSavingTrusted(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        success: boolean;
        trusted_user_ids: string;
        trusted_bot_ids: string;
        trusted_hard_cap_multiplier: number;
      }>(`/api/guilds/${guildId}/anti-nuke/trusted`, {
        method: 'PUT',
        body: JSON.stringify({
          trusted_user_ids: draft.trusted_user_ids,
          trusted_bot_ids: draft.trusted_bot_ids,
          trusted_hard_cap_multiplier: Number(draft.trusted_hard_cap_multiplier),
        }),
      });
      setPolicy((prev) =>
        prev
          ? {
              ...prev,
              trusted_user_ids: res.trusted_user_ids,
              trusted_bot_ids: res.trusted_bot_ids,
              trusted_hard_cap_multiplier: res.trusted_hard_cap_multiplier,
            }
          : prev,
      );
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              trusted_user_ids: res.trusted_user_ids,
              trusted_bot_ids: res.trusted_bot_ids,
              trusted_hard_cap_multiplier: res.trusted_hard_cap_multiplier,
            }
          : prev,
      );
      setNotice(
        tx(
          `تم تحديث قائمة الموثوقين بمضاعف حد أقصى ${res.trusted_hard_cap_multiplier}× (دون استثناء مفتوح).`,
          `Trusted list updated with ${res.trusted_hard_cap_multiplier}× hard cap (no unlimited bypass).`,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx('فشل حفظ قائمة الموثوقين.', 'Failed to update trusted list.'),
      );
    } finally {
      setSavingTrusted(false);
    }
  };

  const handleUpdateEventStatus = async (
    eventId: number,
    status: 'open' | 'resolved' | 'dismissed',
  ) => {
    setUpdatingEventId(eventId);
    setError(null);
    try {
      await apiFetch(`/api/guilds/${guildId}/anti-nuke/events/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setEvents((prev) => prev.map((ev) => (ev.id === eventId ? { ...ev, status } : ev)));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx('تعذر تحديث حالة الحدث.', 'Failed to update event status.'),
      );
    } finally {
      setUpdatingEventId(null);
    }
  };

  const eventLabel = (type: string) => {
    const found = EVENT_TYPE_OPTIONS.find((opt) => opt.value === type);
    return found ? (dir === 'rtl' ? found.ar : found.en) : type;
  };

  const severityClass = (sev: string) => {
    if (sev === 'critical') return 'text-rose-400';
    if (sev === 'high') return 'text-amber-400';
    if (sev === 'medium') return 'text-[#E7BC5B]';
    return 'text-[#B9A782]';
  };

  const parseTrustedCount = (csv: string) =>
    csv
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => /^\d{15,22}$/.test(s)).length;

  const setNum = (field: keyof AntiNukePolicyData, raw: string) => {
    setDraft((prev) => (prev ? { ...prev, [field]: Number(raw || 0) } : prev));
  };

  const toggleBit = (field: keyof AntiNukePolicyData) => {
    setDraft((prev) => (prev ? { ...prev, [field]: prev[field] === 1 ? 0 : 1 } : prev));
  };

  if (loading && !draft) {
    return (
      <div className="sbr-ap-card rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-[#C7B898]">
        <Loader2 className="w-7 h-7 animate-spin text-[#E7BC5B]" />
        <span className="text-xs">
          {tx('جارٍ تحميل محرك Anti-Nuke & Anti-Abuse...', 'Loading Anti-Nuke & Anti-Abuse engine...')}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6 sbr-ap-fade-in">
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-[#1A0E10] px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="font-bold underline cursor-pointer shrink-0">
            {tx('إغلاق', 'Close')}
          </button>
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="rounded-xl border border-[#D4A13A]/45 bg-[#151109] px-4 py-3 text-xs text-[#F5EBD4] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#E7BC5B] shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="font-bold underline cursor-pointer shrink-0 text-[#E7BC5B]">
            {tx('إغلاق', 'Close')}
          </button>
        </div>
      ) : null}

      {/* Top Engine Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sbr-ap-card rounded-2xl p-5">
          <div className="text-xs font-semibold text-[#C7B898] flex items-center justify-between">
            <span>{tx('حالة درع Anti-Nuke', 'Anti-Nuke Engine')}</span>
            <Shield className="w-4 h-4 text-[#E7BC5B]" />
          </div>
          <div className="mt-3 font-display text-xl font-extrabold text-[#FAF2DE]">
            {policy?.enabled === 1 ? tx('نشط ومراقب', 'Armed') : tx('معطّل', 'Disabled')}
          </div>
          <div className="mt-1 text-xs text-[#C7B898] tabular-nums">
            {tx('نافذة الرصد:', 'Window:')} {policy?.window_seconds ?? 60}s · {tx('عقاب:', 'Action:')} {policy?.punish_action ?? 'strip_and_timeout'}
          </div>
        </div>

        <div className="sbr-ap-card rounded-2xl p-5">
          <div className="text-xs font-semibold text-[#C7B898] flex items-center justify-between">
            <span>{tx('الحوادث الجنائية المسجلة', 'Forensic Events')}</span>
            <ShieldAlert className="w-4 h-4 text-[#E7BC5B]" />
          </div>
          <div className="mt-3 font-display text-xl font-extrabold text-[#FAF2DE] tabular-nums">
            {events.length}
          </div>
          <div className="mt-1 text-xs text-[#C7B898] tabular-nums">
            {events.filter((e) => e.actor_confirmed === 1).length} {tx('فاعل مؤكد', 'confirmed')} ·{' '}
            {events.filter((e) => e.restored === 1).length} {tx('تمت استعادته', 'restored')}
          </div>
        </div>

        <div className="sbr-ap-card rounded-2xl p-5">
          <div className="text-xs font-semibold text-[#C7B898] flex items-center justify-between">
            <span>{tx('الاستعادة والتراجع التلقائي', 'Auto Restore & Revert')}</span>
            <ShieldCheck className="w-4 h-4 text-[#E7BC5B]" />
          </div>
          <div className="mt-3 font-display text-xl font-extrabold text-[#FAF2DE]">
            {policy?.restore_deleted_channels === 1 && policy?.restore_deleted_roles === 1
              ? tx('قنوات + رتب', 'Channels + Roles')
              : policy?.restore_deleted_channels === 1
                ? tx('القنوات فقط', 'Channels Only')
                : policy?.restore_deleted_roles === 1
                  ? tx('الرتب فقط', 'Roles Only')
                  : tx('تنبيه فقط', 'Alert Only')}
          </div>
          <div className="mt-1 text-xs text-[#C7B898]">
            {policy?.revert_dangerous_role_perms === 1
              ? tx('تراجع تلقائي عن الصلاحيات الخطيرة', 'Auto-revert dangerous perms')
              : tx('مراقبة الصلاحيات بدون تراجع', 'Monitor perms only')}
          </div>
        </div>

        <div className="sbr-ap-card rounded-2xl p-5">
          <div className="text-xs font-semibold text-[#C7B898] flex items-center justify-between">
            <span>{tx('نظام الموثوقين', 'Trusted System')}</span>
            <Users className="w-4 h-4 text-[#E7BC5B]" />
          </div>
          <div className="mt-3 font-display text-xl font-extrabold text-[#FAF2DE] tabular-nums">
            {policy ? parseTrustedCount(policy.trusted_user_ids) + parseTrustedCount(policy.trusted_bot_ids) : 0}
          </div>
          <div className="mt-1 text-xs text-[#E7BC5B] font-semibold">
            {tx(
              `حد أقصى مضاعف ${policy?.trusted_hard_cap_multiplier ?? 3}× (لا يوجد استثناء مفتوح)`,
              `${policy?.trusted_hard_cap_multiplier ?? 3}× hard cap (no unlimited bypass)`,
            )}
          </div>
        </div>
      </div>

      {/* Forensic Incident Log */}
      <section className="sbr-ap-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#D4A13A]/20">
          <div>
            <h2 className="font-display text-base font-extrabold text-[#FAF2DE]">
              {tx('السجل الجنائي لهجمات Anti-Nuke & Anti-Abuse', 'Anti-Nuke Forensic Incident Log')}
            </h2>
            <p className="text-xs text-[#C7B898] mt-0.5">
              {tx(
                'يعرض كل حادثة موثقة مع هوية المنفذ وحالة تأكيد Audit Log والهدف والخطورة والإجراء الفعلي وحالة الاستعادة.',
                'Shows every real incident with actor identity, Audit Log confirmation, target, risk score, action taken, and restore status.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value)}
              className="sbr-ap-input min-h-[40px] px-3 rounded-xl text-xs"
            >
              {EVENT_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {dir === 'rtl' ? opt.ar : opt.en}
                </option>
              ))}
            </select>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="sbr-ap-input min-h-[40px] px-3 rounded-xl text-xs"
            >
              <option value="all">{tx('كل المستويات', 'All Severities')}</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <button
              type="button"
              onClick={() => void loadData(true)}
              className="sbr-ap-btn-dark min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tx('تحديث', 'Refresh')}</span>
            </button>
          </div>
        </div>

        {events.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#C7B898]">
            {tx(
              'لا توجد حوادث Anti-Nuke مطابقة حالياً. يقوم المحرك بتسجيل الأحداث الحقيقية فور وصولها من Discord Gateway.',
              'No matching Anti-Nuke incidents yet. Real events are recorded as Discord Gateway delivers them.',
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#D4A13A]/15">
            {events.map((ev) => (
              <div key={ev.id} className="py-4 space-y-2.5 text-xs">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className={`font-extrabold uppercase ${severityClass(ev.severity)}`}>
                        {ev.severity} · {tx('خطورة', 'Risk')} {ev.risk_score}
                      </span>
                      <span className="text-[#D4A13A]/40">·</span>
                      <span className="font-bold text-[#FAF2DE]">{eventLabel(ev.event_type)}</span>
                      <span className="text-[#D4A13A]/40">·</span>
                      <span className="text-[#E7BC5B] font-semibold">
                        {ev.target_name}
                        {ev.target_id ? ` (${ev.target_id})` : ''}
                      </span>
                      <span className="text-[#D4A13A]/40">·</span>
                      <span className="text-[#9A8B6D] tabular-nums">{formatArabicDate(ev.created_at)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#EFE2C5]">
                      <span>
                        <strong className="text-[#C7B898]">{tx('الفاعل:', 'Actor:')}</strong>{' '}
                        {ev.actor_name}{' '}
                        {ev.actor_id ? <span className="font-mono text-[#E7BC5B]" dir="ltr">({ev.actor_id})</span> : null}
                      </span>
                      <span className={ev.actor_confirmed === 1 ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                        {ev.actor_confirmed === 1
                          ? tx('مؤكد عبر Audit Log', 'Audit Log Confirmed')
                          : tx('غير مؤكد (بدون عقاب)', 'Unconfirmed (No Punishment)')}
                      </span>
                      <span className={ev.restored === 1 ? 'text-emerald-400 font-bold' : 'text-[#9A8B6D]'}>
                        {ev.restored === 1
                          ? tx('تمت الاستعادة/التراجع', 'Restored / Reverted')
                          : tx('دون استعادة', 'Not Restored')}
                      </span>
                    </div>

                    <div className="text-[#C7B898] leading-relaxed">
                      <strong className="text-[#EFE2C5]">{tx('الإجراء المنفذ:', 'Action Taken:')}</strong>{' '}
                      {ev.action_taken}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span className="uppercase text-[11px] font-bold text-[#9A8B6D]">{ev.status}</span>
                    {ev.status === 'open' ? (
                      <>
                        <button
                          type="button"
                          disabled={updatingEventId === ev.id}
                          onClick={() => void handleUpdateEventStatus(ev.id, 'resolved')}
                          className="sbr-ap-btn-gold min-h-[36px] px-3 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {tx('تمت المعالجة', 'Resolve')}
                        </button>
                        <button
                          type="button"
                          disabled={updatingEventId === ev.id}
                          onClick={() => void handleUpdateEventStatus(ev.id, 'dismissed')}
                          className="sbr-ap-btn-dark min-h-[36px] px-3 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {tx('تجاهل', 'Dismiss')}
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Per-Guild Thresholds & Policy Editor */}
      {draft ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <form onSubmit={handleSavePolicy} className="sbr-ap-card rounded-2xl p-5 sm:p-6 space-y-5 xl:col-span-2 text-xs">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#D4A13A]/20">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#FAF2DE]">
                  {tx('حدود وسياسات الحماية لكل سيرفر', 'Per-Guild Thresholds & Policy')}
                </h2>
                <p className="text-[#C7B898] mt-0.5">
                  {tx(
                    'كل حد مستقل لهذا السيرفر ويُطبَّق فوراً على أحداث Discord الحية.',
                    'All limits are scoped per guild and applied live to Discord Gateway events.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleBit('enabled')}
                className={`min-h-[40px] px-4 rounded-xl font-extrabold cursor-pointer shrink-0 ${
                  draft.enabled === 1 ? 'sbr-ap-btn-gold' : 'sbr-ap-btn-dark'
                }`}
              >
                {draft.enabled === 1 ? tx('الدرع مفعّل', 'Armed') : tx('الدرع متوقف', 'Paused')}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {[
                { key: 'window_seconds' as const, label: tx('نافذة الرصد (ثانية)', 'Window (sec)'), min: 10, max: 600 },
                { key: 'max_channel_deletes' as const, label: tx('حد حذف القنوات', 'Max Ch Deletes'), min: 1, max: 50 },
                { key: 'max_channel_creates' as const, label: tx('حد إنشاء القنوات', 'Max Ch Creates'), min: 1, max: 50 },
                { key: 'max_role_deletes' as const, label: tx('حد حذف الرتب', 'Max Role Deletes'), min: 1, max: 50 },
                { key: 'max_role_creates' as const, label: tx('حد إنشاء الرتب', 'Max Role Creates'), min: 1, max: 50 },
                { key: 'max_role_perm_edits' as const, label: tx('حد تعديل صلاحيات الرتب', 'Max Perm Edits'), min: 1, max: 50 },
                { key: 'max_bans' as const, label: tx('حد الحظر الجماعي', 'Max Bans'), min: 1, max: 50 },
                { key: 'max_kicks' as const, label: tx('حد الطرد الجماعي', 'Max Kicks'), min: 1, max: 50 },
                { key: 'max_admin_abuse_score' as const, label: tx('حد نقاط إساءة المشرفين', 'Admin Abuse Score'), min: 2, max: 40 },
                { key: 'spam_max_messages' as const, label: tx('حد رسائل السبام', 'Spam Max Msgs'), min: 2, max: 50 },
                { key: 'spam_window_seconds' as const, label: tx('نافذة السبام (ثانية)', 'Spam Window (s)'), min: 2, max: 60 },
                { key: 'spam_link_burst_max' as const, label: tx('حد تكرار الروابط', 'Link Burst Max'), min: 1, max: 20 },
              ].map((item) => (
                <label key={item.key} className="block space-y-1.5">
                  <span className="font-bold text-[#E7BC5B]">{item.label}</span>
                  <input
                    type="number"
                    min={item.min}
                    max={item.max}
                    value={draft[item.key]}
                    onChange={(e) => setNum(item.key, e.target.value)}
                    className="sbr-ap-input w-full min-h-[42px] px-3 rounded-xl font-mono tabular-nums"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-[#D4A13A]/15">
              <label className="block space-y-1.5">
                <span className="font-bold text-[#E7BC5B]">{tx('العقوبة ضد المخرب', 'Anti-Nuke Punishment')}</span>
                <select
                  value={draft.punish_action}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev ? { ...prev, punish_action: e.target.value as AntiNukePolicyData['punish_action'] } : prev,
                    )
                  }
                  className="sbr-ap-input w-full min-h-[42px] px-3 rounded-xl"
                >
                  <option value="strip_and_timeout">{tx('سحب الرتب + تايم آوت', 'Strip Roles + Timeout')}</option>
                  <option value="strip_roles">{tx('سحب الرتب فقط', 'Strip Roles Only')}</option>
                  <option value="kick">{tx('طرد المخالف', 'Kick')}</option>
                  <option value="ban">{tx('حظر المخالف', 'Ban')}</option>
                  <option value="alert_only">{tx('تنبيه فقط', 'Alert Only')}</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="font-bold text-[#E7BC5B]">{tx('مدة التايم آوت (دقيقة)', 'Timeout (min)')}</span>
                <input
                  type="number"
                  min={1}
                  max={40320}
                  value={draft.timeout_minutes}
                  onChange={(e) => setNum('timeout_minutes', e.target.value)}
                  className="sbr-ap-input w-full min-h-[42px] px-3 rounded-xl font-mono tabular-nums"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="font-bold text-[#E7BC5B]">{tx('عقوبة السبام', 'Anti-Spam Penalty')}</span>
                <select
                  value={draft.spam_punish_action}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev
                        ? { ...prev, spam_punish_action: e.target.value as AntiNukePolicyData['spam_punish_action'] }
                        : prev,
                    )
                  }
                  className="sbr-ap-input w-full min-h-[42px] px-3 rounded-xl"
                >
                  <option value="delete_and_timeout">{tx('حذف + تايم آوت', 'Delete + Timeout')}</option>
                  <option value="delete">{tx('حذف الرسالة فقط', 'Delete Only')}</option>
                  <option value="strip_and_timeout">{tx('سحب رتب + تايم آوت', 'Strip + Timeout')}</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#D4A13A]/15">
              {[
                { key: 'restore_deleted_channels' as const, label: tx('استعادة القنوات المحذوفة تلقائياً', 'Auto-restore deleted channels') },
                { key: 'restore_deleted_roles' as const, label: tx('استعادة الرتب المحذوفة تلقائياً', 'Auto-restore deleted roles') },
                { key: 'revert_dangerous_role_perms' as const, label: tx('التراجع عن صلاحيات الرتب الخطيرة', 'Revert dangerous role perms') },
                { key: 'delete_spam_channels' as const, label: tx('حذف قنوات السبام المُنشأة جماعياً', 'Delete mass-created spam channels') },
                { key: 'auto_lockdown_on_nuke' as const, label: tx('تفعيل قفل طارئ عند هجوم Nuke مؤكد', 'Auto-lockdown on confirmed nuke') },
                { key: 'notify_owner_dm' as const, label: tx('إرسال تنبيه فوري في خاص المالك', 'DM guild owner on critical alerts') },
              ].map((sw) => (
                <button
                  key={sw.key}
                  type="button"
                  onClick={() => toggleBit(sw.key)}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[#D4A13A]/20 bg-[#120E08] flex items-center justify-between gap-3 cursor-pointer hover:border-[#D4A13A]/45 transition-colors text-start"
                >
                  <span className="font-semibold text-[#EFE2C5]">{sw.label}</span>
                  <span className={`font-extrabold shrink-0 ${draft[sw.key] === 1 ? 'text-emerald-400' : 'text-[#8F8064]'}`}>
                    {draft[sw.key] === 1 ? tx('مفعّل', 'ON') : tx('معطّل', 'OFF')}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingPolicy}
                className="sbr-ap-btn-gold min-h-[44px] px-6 rounded-xl font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {savingPolicy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{tx('حفظ حدود وسياسات Anti-Nuke', 'Save Anti-Nuke Policy')}</span>
              </button>
            </div>
          </form>

          {/* Trusted System Editor */}
          <form onSubmit={handleSaveTrusted} className="sbr-ap-card rounded-2xl p-5 sm:p-6 space-y-4 text-xs flex flex-col justify-between">
            <div className="space-y-4">
              <div className="pb-3 border-b border-[#D4A13A]/20">
                <h2 className="font-display text-base font-extrabold text-[#FAF2DE] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#E7BC5B]" />
                  <span>{tx('نظام الموثوقين (Trusted)', 'Trusted System')}</span>
                </h2>
                <p className="text-[#C7B898] mt-1 leading-relaxed">
                  {tx(
                    'هام: المالك والبوت فقط معفيان بالكامل. المستخدمون والبوتات الموثوقون يحصلون على حد أعلى مضاعف ولا يحصلون أبداً على استثناء مفتوح ضد التخريب.',
                    'Note: Only the guild owner and bot self are fully exempt. Trusted users/bots receive a hard-cap multiplier — never unlimited bypass.',
                  )}
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="font-bold text-[#E7BC5B]">
                  {tx('مضاعف الحد الأقصى للموثوقين (×)', 'Trusted Hard-Cap Multiplier (×)')}
                </span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={draft.trusted_hard_cap_multiplier}
                  onChange={(e) => setNum('trusted_hard_cap_multiplier', e.target.value)}
                  className="sbr-ap-input w-full min-h-[42px] px-3 rounded-xl font-mono tabular-nums"
                />
                <span className="block text-[11px] text-[#9A8B6D]">
                  {tx(
                    `مثلاً: إذا كان حد حذف القنوات ${draft.max_channel_deletes}، فحد الموثوق هو ${draft.max_channel_deletes * draft.trusted_hard_cap_multiplier}.`,
                    `e.g. if channel delete max is ${draft.max_channel_deletes}, trusted hard cap is ${draft.max_channel_deletes * draft.trusted_hard_cap_multiplier}.`,
                  )}
                </span>
              </label>

              <label className="block space-y-1.5">
                <span className="font-bold text-[#E7BC5B]">
                  {tx('معرّفات المشرفين الموثوقين (User IDs)', 'Trusted User IDs')}
                </span>
                <textarea
                  rows={4}
                  dir="ltr"
                  value={draft.trusted_user_ids}
                  onChange={(e) =>
                    setDraft((prev) => (prev ? { ...prev, trusted_user_ids: e.target.value } : prev))
                  }
                  placeholder="123456789012345678, 987654321098765432"
                  className="sbr-ap-input w-full p-3 rounded-xl font-mono resize-y"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="font-bold text-[#E7BC5B]">
                  {tx('معرّفات البوتات الموثوقة (Bot IDs)', 'Trusted Bot IDs')}
                </span>
                <textarea
                  rows={4}
                  dir="ltr"
                  value={draft.trusted_bot_ids}
                  onChange={(e) =>
                    setDraft((prev) => (prev ? { ...prev, trusted_bot_ids: e.target.value } : prev))
                  }
                  placeholder="111222333444555666"
                  className="sbr-ap-input w-full p-3 rounded-xl font-mono resize-y"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingTrusted}
              className="sbr-ap-btn-gold w-full min-h-[44px] px-4 rounded-xl font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {savingTrusted ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{tx('حفظ قائمة الموثوقين', 'Save Trusted List')}</span>
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
