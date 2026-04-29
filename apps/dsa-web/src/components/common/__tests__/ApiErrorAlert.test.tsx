import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiErrorAlert } from '../ApiErrorAlert';

describe('ApiErrorAlert', () => {
  it('hides generic axios timeout details', () => {
    render(
      <ApiErrorAlert
        error={{
          title: '请求超时',
          message: '本地服务在限定时间内未返回结果，请稍后重试。',
          rawMessage: 'timeout of 30000ms exceeded',
          category: 'request_timeout',
        }}
      />,
    );

    expect(screen.queryByText('查看详情')).not.toBeInTheDocument();
    expect(screen.queryByText('timeout of 30000ms exceeded')).not.toBeInTheDocument();
  });

  it('shows details when the raw message adds useful context', () => {
    render(
      <ApiErrorAlert
        error={{
          title: '服务端无法访问外部依赖',
          message: '请检查代理、DNS 或出网配置。',
          rawMessage: 'proxy connect ECONNREFUSED 127.0.0.1:7890',
          category: 'upstream_network',
        }}
      />,
    );

    expect(screen.getByText('查看详情')).toBeInTheDocument();
    expect(screen.getByText('proxy connect ECONNREFUSED 127.0.0.1:7890')).toBeInTheDocument();
  });
});
