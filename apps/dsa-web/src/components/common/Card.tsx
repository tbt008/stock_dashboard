import type React from 'react';
import { cn } from '../../utils/cn';

interface CardProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  variant?: 'default' | 'bordered' | 'gradient';
  hoverable?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  children,
  className = '',
  style,
  variant = 'default',
  hoverable = false,
  padding = 'md',
}) => {
  const paddingStyles = {
    none: '',
    sm: 'p-4',
    md: 'p-5',
    lg: 'p-6',
  };

  const variantStyles = {
    default: 'border border-white/8 bg-[linear-gradient(180deg,rgba(15,28,45,0.96),rgba(10,19,31,0.99))] shadow-[0_14px_34px_rgba(0,0,0,0.24)] backdrop-blur-xl',
    bordered: 'border border-white/10 bg-[linear-gradient(180deg,rgba(16,29,46,0.94),rgba(10,19,31,0.98))] shadow-[0_14px_34px_rgba(0,0,0,0.24)] backdrop-blur-xl',
    gradient: 'border border-cyan-400/16 bg-[linear-gradient(180deg,rgba(19,36,58,0.98),rgba(10,19,31,0.99))] shadow-[0_16px_40px_rgba(0,0,0,0.26)] backdrop-blur-xl',
  };

  const hoverStyles = hoverable ? 'cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-400/18 hover:shadow-[0_18px_42px_rgba(0,0,0,0.28)]' : '';

  if (variant === 'gradient') {
    return (
        <div className={cn('rounded-[1.55rem]', variantStyles.gradient, paddingStyles[padding], hoverStyles, className)} style={style}>
        {(title || subtitle) && (
          <div className="mb-3">
            {subtitle ? <span className="label-uppercase">{subtitle}</span> : null}
            {title ? <h3 className="mt-1 text-lg font-semibold text-slate-50">{title}</h3> : null}
          </div>
        )}
        {children}
      </div>
    );
  }

  return (
    <div
      style={style}
      className={cn('rounded-[1.55rem]', variantStyles[variant], hoverStyles, paddingStyles[padding], className)}
    >
      {(title || subtitle) && (
        <div className="mb-3">
          {subtitle ? <span className="label-uppercase">{subtitle}</span> : null}
          {title ? <h3 className="mt-1 text-lg font-semibold text-slate-50">{title}</h3> : null}
        </div>
      )}
      {children}
    </div>
  );
};
