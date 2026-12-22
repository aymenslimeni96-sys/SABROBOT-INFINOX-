import { useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useI18n } from '../lib/i18n.tsx';
import type { DiscordChannelItem, DiscordRoleItem } from '../types.ts';

export function SabrobotLogo({ size = 40 }: { size?: number }) {
  const [failed, setFailed] = useState(false);

  const handleOpenOwner = () => {
    window.dispatchEvent(new CustomEvent('sabrobot:open-owner'));
  };

  if (failed) {
    return (
      <div
        onClick={handleOpenOwner}
        style={{ width: size, height: size }}
        className="rounded-xl royal-gold-gradient border border-[#D4AF37] flex items-center justify-center text-white font-display font-extrabold shrink-0 select-none cursor-pointer"
      >
        S
      </div>
    );
  }

  return (
    <img
      src="/sabrobot-emblem.jpg"
      alt="SABROBOT"
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onClick={handleOpenOwner}
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className="rounded-xl object-cover border-[1.5px] border-[#D4AF37] bg-white shrink-0 select-none cursor-pointer shadow-[0_4px_14px_-4px_rgba(212,175,55,0.45)]"
    />
  );
}

export function SabrobotBrand({
  size = 38,
  showSubtitle = false,
  compact = false,
}: {
  size?: number;
  showSubtitle?: boolean;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <SabrobotLogo size={size} />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span
            className={`font-display font-extrabold tracking-tight text-[#110D04] whitespace-nowrap ${
              compact ? 'text-base' : 'text-lg sm:text-xl'
            }`}
          >
            SABROBOT
          </span>
          <span
            className="text-base sm:text-lg leading-none select-none shrink-0"
            title="China · SABROBOT"
            aria-label="China"
          >
            🇨🇳
          </span>
        </div>
        {showSubtitle ? (
          <p className="text-xs font-extrabold text-[#9E7006] truncate">
            {t('brandTitle')}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#D4AF37]/60">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[#110D04] leading-tight">{title}</h1>
        <p className="mt-1 text-sm font-medium text-[#382B10] leading-relaxed">{description}</p>
      </div>
      {action ? <div className="shrink-0 flex flex-wrap items-center gap-3">{action}</div> : null}
    </div>
  );
}

export function LuxuryCard({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`royal-card rounded-2xl p-5 sm:p-6 ${className}`}>
      {children}
    </div>
  );
}

export function LuxuryToggle({
  checked,
  onChange,
  label,
  hint,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  const { dir } = useI18n();
  const isRtl = dir === 'rtl';

  const thumbTransform = isRtl
    ? checked
      ? '-translate-x-6'
      : '-translate-x-1'
    : checked
      ? 'translate-x-6'
      : 'translate-x-1';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="w-full min-h-[44px] flex items-center justify-between gap-4 text-start py-2 focus-visible:outline-2 focus-visible:outline-[#B8860B] rounded-xl disabled:opacity-50 cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-sm font-bold text-[#110D04]">{label}</div>
        {hint ? <div className="text-xs font-medium text-[#382B10] mt-0.5 leading-relaxed">{hint}</div> : null}
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 ${
          checked
            ? 'royal-gold-gradient border-[#8F6300]'
            : 'bg-white border-[#D4AF37]'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full shadow-sm transition-transform duration-200 ${
            checked ? 'bg-white' : 'bg-[#D4AF37]'
          } ${thumbTransform}`}
        />
      </span>
    </button>
  );
}

export function GoldButton({
  children,
  onClick,
  type = 'button',
  loading = false,
  disabled = false,
  variant = 'primary',
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  className?: string;
}) {
  const styles =
    variant === 'primary'
      ? 'royal-gold-gradient text-white border border-[#8F6300]/70'
      : variant === 'danger'
        ? 'bg-white text-[#9F1239] border-[1.5px] border-[#E8C5CC] hover:bg-[#FFF5F7]'
        : 'bg-white text-[#110D04] border-[1.5px] border-[#D4AF37] hover:bg-[#FFFBF0] hover:border-[#9E7006] shadow-[0_2px_10px_-4px_rgba(212,175,55,0.28)]';

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[#B8860B] ${styles} ${className}`}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : null}
      {children}
    </button>
  );
}

export function StatusAlert({
  type,
  message,
  onDismiss,
}: {
  type: 'success' | 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const { t } = useI18n();
  const palette =
    type === 'success'
      ? 'bg-white border-[1.5px] border-[#D4AF37] text-[#5C4104] shadow-xs'
      : type === 'error'
        ? 'bg-white border-[1.5px] border-[#E11D48]/45 text-[#881337]'
        : 'bg-white border-[1.5px] border-[#D4AF37] text-[#382B10]';

  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm ${palette}`}
    >
      <div className="flex items-start gap-2.5">
        {type === 'error' ? (
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#BE123C]" />
        ) : (
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#B8860B]" />
        )}
        <span className="leading-relaxed font-medium">{message}</span>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-bold underline underline-offset-4 shrink-0 cursor-pointer"
        >
          {t('close')}
        </button>
      ) : null}
    </div>
  );
}

export function ChannelSelect({
  label,
  value,
  onChange,
  channels,
  filterType = 'text',
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  channels: DiscordChannelItem[];
  filterType?: 'text' | 'category' | 'all';
  placeholder?: string;
}) {
  const { tx } = useI18n();
  const resolvedPlaceholder = placeholder ?? tx('— بدون تحديد —', '— 未选择 —');
  const filtered = channels.filter((ch) => {
    if (filterType === 'category') return ch.type === 4;
    if (filterType === 'text') return ch.type === 0 || ch.type === 5;
    return ch.type !== 4;
  });

  return (
    <label className="block">
      <span className="block text-xs font-bold text-[#382B10] mb-1.5">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-h-[44px] rounded-xl border-[1.5px] border-[#D4AF37] bg-white px-3.5 py-2 text-sm text-[#110D04] focus:border-[#9E7006] focus:outline-none"
      >
        <option value="">{resolvedPlaceholder}</option>
        {filtered.map((ch) => (
          <option key={ch.id} value={ch.id}>
            {filterType === 'category' ? `📁 ${ch.name}` : `# ${ch.name}`}
          </option>
        ))}
      </select>
    </label>
  );
}

export function RoleSelect({
  label,
  value,
  onChange,
  roles,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  roles: DiscordRoleItem[];
  placeholder?: string;
}) {
  const { tx } = useI18n();
  const resolvedPlaceholder = placeholder ?? tx('— بدون رتبة —', '— 无身份组 —');
  const assignable = roles.filter((r) => r.name !== '@everyone' && !r.managed);

  return (
    <label className="block">
      <span className="block text-xs font-bold text-[#382B10] mb-1.5">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-h-[44px] rounded-xl border-[1.5px] border-[#D4AF37] bg-white px-3.5 py-2 text-sm text-[#110D04] focus:border-[#9E7006] focus:outline-none"
      >
        <option value="">{resolvedPlaceholder}</option>
        {assignable.map((r) => (
          <option key={r.id} value={r.id}>
            @{r.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 w-full rounded-xl bg-white border-[1.5px] border-[#D4AF37]/45"
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="text-center py-12 px-6 border-[1.5px] border-dashed border-[#D4AF37] rounded-2xl bg-white">
      <div className="mx-auto w-11 h-11 rounded-full royal-gold-gradient flex items-center justify-center text-white font-display font-extrabold text-lg mb-3">
        S
      </div>
      <h3 className="font-display text-base font-extrabold text-[#110D04]">{title}</h3>
      <p className="mt-1 text-sm font-medium text-[#382B10] max-w-md mx-auto leading-relaxed">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}
