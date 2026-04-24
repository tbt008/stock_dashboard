import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { getSentimentLabel, type ReportLanguage } from '../../types/analysis';
import { cn } from '../../utils/cn';
import { getReportText, normalizeReportLanguage } from '../../utils/reportLanguage';

interface ScoreGaugeProps {
  score: number;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
  language?: ReportLanguage;
}

type SentimentKey = 'greed' | 'neutral' | 'fear';

/**
 * Sentiment score gauge with an animated centered ring.
 * The visual stays balanced on narrow screens while preserving the existing score animation.
 */
export const ScoreGauge: React.FC<ScoreGaugeProps> = ({
  score,
  size = 'md',
  showLabel = true,
  className = '',
  language = 'zh',
}) => {
  const [animatedScore, setAnimatedScore] = useState(0);
  const [displayScore, setDisplayScore] = useState(0);
  const animationRef = useRef<number | null>(null);
  const prevScoreRef = useRef(0);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    const startScore = prevScoreRef.current;
    const endScore = score;
    const duration = 1000;
    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const easeOut = 1 - Math.pow(1 - progress, 3);
      const currentScore = startScore + (endScore - startScore) * easeOut;

      setAnimatedScore(currentScore);
      setDisplayScore(Math.round(currentScore));

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        prevScoreRef.current = endScore;
      }
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [score]);

  const reportLanguage = normalizeReportLanguage(language);
  const text = getReportText(reportLanguage);
  const label = getSentimentLabel(score, reportLanguage);

  const sizeConfig = {
    sm: { shell: 156, ring: 92, inset: 10, fontSize: 'text-3xl', labelSize: 'text-sm' },
    md: { shell: 192, ring: 116, inset: 11, fontSize: 'text-4xl', labelSize: 'text-base' },
    lg: { shell: 228, ring: 140, inset: 12, fontSize: 'text-5xl', labelSize: 'text-lg' },
  };

  const getSentimentKey = (value: number): SentimentKey => {
    if (value >= 60) return 'greed';
    if (value >= 40) return 'neutral';
    return 'fear';
  };

  const { shell, ring, inset, fontSize, labelSize } = sizeConfig[size];
  const progress = Math.max(0, Math.min(100, animatedScore));
  const sentimentKey = getSentimentKey(animatedScore);

  const sentimentConfig = {
    greed: {
      start: '#5eead4',
      end: '#0891b2',
      glow: 'rgba(45, 212, 191, 0.34)',
      surface: 'rgba(15, 118, 110, 0.10)',
      halo: 'rgba(45, 212, 191, 0.18)',
    },
    neutral: {
      start: '#fbbf24',
      end: '#f97316',
      glow: 'rgba(249, 115, 22, 0.28)',
      surface: 'rgba(249, 115, 22, 0.10)',
      halo: 'rgba(251, 191, 36, 0.16)',
    },
    fear: {
      start: '#fb7185',
      end: '#e11d48',
      glow: 'rgba(244, 63, 94, 0.34)',
      surface: 'rgba(244, 63, 94, 0.10)',
      halo: 'rgba(251, 113, 133, 0.18)',
    },
  } as const;

  const colors = sentimentConfig[sentimentKey];
  const ringBackground = `conic-gradient(${colors.end} 0deg, ${colors.start} ${progress * 3.6}deg, ${isDark ? 'rgba(255,255,255,0.10)' : 'rgba(148,163,184,0.16)'} ${progress * 3.6}deg 360deg)`;
  const shellBackground = isDark
    ? 'linear-gradient(180deg, rgba(15, 23, 42, 0.92), rgba(17, 24, 39, 0.82))'
    : 'linear-gradient(180deg, rgba(255,255,255,0.96), rgba(241,245,249,0.94))';
  const innerBackground = isDark
    ? 'linear-gradient(180deg, rgba(15,23,42,0.96), rgba(17,24,39,0.9))'
    : 'linear-gradient(180deg, rgba(255,255,255,0.98), rgba(248,250,252,0.96))';

  return (
    <div className={cn('flex flex-col items-center', className)}>
      {showLabel && (
        <span className="label-uppercase mb-3 text-secondary-text">
          {text.fearGreedIndex}
        </span>
      )}

      <div
        className="relative flex items-center justify-center overflow-hidden rounded-[2rem] border border-border/60"
        style={{
          width: shell,
          height: shell,
          background: shellBackground,
          boxShadow: isDark
            ? 'inset 0 1px 0 rgba(255,255,255,0.06), 0 22px 44px rgba(2,6,23,0.26)'
            : 'inset 0 1px 0 rgba(255,255,255,0.88), 0 18px 36px rgba(148,163,184,0.18)',
        }}
      >
        <div
          className="pointer-events-none absolute inset-x-5 top-5 h-20 rounded-full blur-2xl"
          style={{ background: `radial-gradient(circle, ${colors.halo} 0%, transparent 72%)` }}
        />
        <div
          className="pointer-events-none absolute rounded-full blur-xl"
          style={{
            width: ring + 26,
            height: ring + 26,
            background: `radial-gradient(circle, ${colors.halo} 0%, transparent 70%)`,
          }}
        />
        <div
          className="relative flex items-center justify-center rounded-full"
          style={{
            width: ring,
            height: ring,
            background: ringBackground,
            boxShadow: `0 0 0 1px ${isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.72)'}, 0 18px 38px ${colors.glow}`,
          }}
        >
          <div
            className="absolute rounded-full border"
            style={{
              inset,
              background: innerBackground,
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(148,163,184,0.18)',
              boxShadow: `inset 0 0 0 1px ${colors.surface}`,
            }}
          />
          <div className="relative z-10 flex flex-col items-center justify-center">
            <span
              className={cn('font-bold tracking-tight', fontSize, isDark ? 'text-white' : 'text-foreground')}
              style={{ textShadow: `0 10px 24px ${colors.glow}` }}
            >
              {displayScore}
            </span>
            {showLabel && (
              <span
                className={`${labelSize} mt-1 font-semibold tracking-[0.06em]`}
                style={{ color: colors.end }}
              >
                {label}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
