import React from 'react';

export type MetricCardTone = 'default' | 'blue' | 'amber' | 'red' | 'emerald';

interface MetricCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: MetricCardTone;
  icon?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<
  MetricCardTone,
  { label: string; value: string; border: string; activeRing: string }
> = {
  default: {
    label: 'text-[#475569]',
    value: 'text-[#0F172A]',
    border: 'border-[#E2E8F0]',
    activeRing: 'ring-2 ring-[#0F172A] bg-white',
  },
  blue: {
    label: 'text-[#1D4ED8]',
    value: 'text-[#2563EB]',
    border: 'border-[#BFDBFE]',
    activeRing: 'ring-2 ring-[#2563EB] bg-white',
  },
  amber: {
    label: 'text-[#B45309]',
    value: 'text-[#B45309]',
    border: 'border-[#FDE68A]',
    activeRing: 'ring-2 ring-[#D97706] bg-white',
  },
  red: {
    label: 'text-[#B91C1C]',
    value: 'text-[#DC2626]',
    border: 'border-[#FECACA]',
    activeRing: 'ring-2 ring-[#DC2626] bg-white',
  },
  emerald: {
    label: 'text-[#047857]',
    value: 'text-[#059669]',
    border: 'border-[#A7F3D0]',
    activeRing: 'ring-2 ring-[#059669] bg-white',
  },
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  sublabel,
  tone = 'default',
  icon,
  onClick,
  active = false,
  className = '',
}) => {
  const styles = TONE_CLASSES[tone];
  const baseClasses = `bg-[#F8FAFC] border ${styles.border} rounded-xl p-3 text-left transition-colors ${
    active ? styles.activeRing : ''
  } ${
    onClick
      ? 'hover:bg-white cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]'
      : ''
  } ${className}`;

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11px] font-bold uppercase tracking-wider block ${styles.label}`}>
          {label}
        </span>
        {icon && <span className="shrink-0" aria-hidden="true">{icon}</span>}
      </div>
      <div className="flex items-baseline gap-2 mt-1 flex-wrap">
        <span className={`text-lg font-extrabold font-mono tabular-nums ${styles.value}`}>
          {value}
        </span>
        {sublabel && <span className="text-[11px] text-[#475569]">{sublabel}</span>}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={active} className={baseClasses}>
        {content}
      </button>
    );
  }

  return <div className={baseClasses}>{content}</div>;
};
