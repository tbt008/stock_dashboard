import type React from 'react';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Lock, ShieldCheck, TrendingUp, Workflow } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ParsedApiError } from '../api/error';
import { isParsedApiError } from '../api/error';
import { Button, Input } from '../components/common';
import { SettingsAlert } from '../components/settings';
import { useAuth } from '../hooks';

const FEATURE_ITEMS = [
  {
    title: '统一工作台',
    description: '把首页分析、盯盘、问股、持仓和设置收在同一套后台骨架里。',
    icon: Workflow,
  },
  {
    title: '稳定分析链路',
    description: '围绕报告、任务和通知流程组织入口，减少跳转和视觉噪音。',
    icon: TrendingUp,
  },
  {
    title: '安全访问入口',
    description: '管理员凭证、首次初始化和回跳逻辑都保持在当前认证流程内。',
    icon: ShieldCheck,
  },
] as const;

const LoginPage: React.FC = () => {
  const { login, passwordSet, setupState } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    document.title = '登录 - DSA';
  }, []);

  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect') ?? '';
  const redirect =
    rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '/';

  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | ParsedApiError | null>(null);

  const isFirstTime = setupState === 'no_password' || !passwordSet;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isFirstTime && password !== passwordConfirm) {
      setError('两次输入的密码不一致');
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await login(password, isFirstTime ? passwordConfirm : undefined);
      if (result.success) {
        navigate(redirect, { replace: true });
      } else {
        setError(result.error ?? '登录失败');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[var(--login-bg-main)] px-4 py-6 sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute inset-0 bg-mesh-gradient" />
      <div className="pointer-events-none absolute left-[-6rem] top-[-4rem] h-72 w-72 rounded-full bg-[var(--login-accent-glow)] blur-3xl" />
      <div className="pointer-events-none absolute bottom-[-7rem] right-[-5rem] h-96 w-96 rounded-full bg-[hsl(var(--color-purple)/0.12)] blur-3xl" />

      <div className="relative mx-auto flex min-h-[calc(100vh-3rem)] max-w-6xl items-center">
        <div className="grid w-full gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="terminal-card p-6 sm:p-8 xl:p-10"
          >
            <span className="label-uppercase">Daily Stock Analysis</span>
            <h1 className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight text-[var(--login-text-primary)] sm:text-4xl">
              让股票分析工作台回到清晰、稳定、可执行。
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-[var(--login-text-secondary)] sm:text-base">
              当前 Web 端已统一为更克制的管理台风格，核心入口聚焦在分析任务、实时盯盘、问股协作、
              持仓追踪和系统配置，不再用高噪音的视觉抢走信息层级。
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-border/70 bg-card/72 p-4 shadow-soft-card">
                <p className="text-2xl font-semibold text-foreground">5</p>
                <p className="mt-1 text-xs text-secondary-text">核心工作区</p>
              </div>
              <div className="rounded-2xl border border-border/70 bg-card/72 p-4 shadow-soft-card">
                <p className="text-2xl font-semibold text-foreground">24/7</p>
                <p className="mt-1 text-xs text-secondary-text">任务与报告入口</p>
              </div>
              <div className="rounded-2xl border border-border/70 bg-card/72 p-4 shadow-soft-card">
                <p className="text-2xl font-semibold text-foreground">Admin</p>
                <p className="mt-1 text-xs text-secondary-text">受控访问</p>
              </div>
            </div>

            <div className="mt-8 grid gap-3">
              {FEATURE_ITEMS.map(({ title, description, icon: Icon }) => (
                <div
                  key={title}
                  className="rounded-[1.35rem] border border-border/70 bg-card/72 p-4 shadow-soft-card"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[hsl(var(--primary)/0.12)] text-[var(--login-accent-text)]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{title}</p>
                      <p className="mt-1 text-sm leading-6 text-[var(--login-text-secondary)]">
                        {description}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.05, ease: 'easeOut' }}
            className="flex items-center"
          >
            <div className="terminal-card w-full p-6 sm:p-8">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--login-accent-border)] bg-[var(--login-accent-soft)] px-3 py-1 text-[11px] font-medium text-[var(--login-accent-text)]">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{isFirstTime ? '首次初始化' : '管理员入口'}</span>
              </div>

              <div className="mt-6">
                <h2 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-[var(--login-text-primary)]">
                  {isFirstTime ? (
                    <>
                      <ShieldCheck className="h-6 w-6 text-[var(--login-accent-text)]" />
                      <span>设置初始密码</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-5 w-5 text-[var(--login-accent-text)]" />
                      <span>管理员登录</span>
                    </>
                  )}
                </h2>
                <p className="mt-3 text-sm leading-6 text-[var(--login-text-secondary)]">
                  {isFirstTime
                    ? '首次启用认证时，请为当前工作台设置管理员密码。后续所有配置、任务和报告入口都将使用这套凭证保护。'
                    : '输入当前管理员密码后进入工作台，继续处理分析任务、盯盘数据和系统配置。'}
                </p>
              </div>

              {redirect !== '/' ? (
                <div className="mt-5 flex items-start gap-2 rounded-2xl border border-border/70 bg-card/72 px-4 py-3 text-sm text-[var(--login-text-secondary)]">
                  <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[var(--login-accent-text)]" />
                  <span>登录成功后会返回你刚才访问的页面。</span>
                </div>
              ) : null}

              <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                <div className="space-y-4">
                  <Input
                    id="password"
                    type="password"
                    appearance="login"
                    allowTogglePassword
                    iconType="password"
                    label={isFirstTime ? '管理员密码' : '登录密码'}
                    placeholder={isFirstTime ? '请设置 6 位以上密码' : '请输入密码'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isSubmitting}
                    autoFocus
                    autoComplete={isFirstTime ? 'new-password' : 'current-password'}
                  />

                  {isFirstTime ? (
                    <Input
                      id="passwordConfirm"
                      type="password"
                      appearance="login"
                      allowTogglePassword
                      iconType="password"
                      label="确认密码"
                      placeholder="再次确认管理员密码"
                      value={passwordConfirm}
                      onChange={(e) => setPasswordConfirm(e.target.value)}
                      disabled={isSubmitting}
                      autoComplete="new-password"
                    />
                  ) : null}
                </div>

                {error ? (
                  <SettingsAlert
                    title={isFirstTime ? '配置失败' : '验证未通过'}
                    message={isParsedApiError(error) ? error.message : error}
                    variant="error"
                    className="!border-[var(--login-error-border)] !bg-[var(--login-error-bg)] !text-[var(--login-error-text)]"
                  />
                ) : null}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="h-12 w-full rounded-xl"
                  disabled={isSubmitting}
                  isLoading={isSubmitting}
                  loadingText={isFirstTime ? '初始化中...' : '正在建立连接...'}
                >
                  {isFirstTime ? '完成设置并登录' : '授权进入工作台'}
                </Button>
              </form>

              <p className="mt-6 text-center text-xs tracking-[0.18em] text-[var(--login-text-muted)] uppercase">
                DSA Console Secure Access
              </p>
            </div>
          </motion.section>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
