import { describe, expect, it } from 'vitest';
import { formatParsedApiError, parseApiError } from '../error';

describe('parseApiError', () => {
  it('classifies axios client timeout without a response as request timeout', () => {
    const parsed = parseApiError({
      code: 'ECONNABORTED',
      message: 'timeout of 30000ms exceeded',
    });

    expect(parsed.category).toBe('request_timeout');
    expect(parsed.title).toBe('请求超时');
    expect(parsed.message).toContain('本地服务在限定时间内未返回结果');
    expect(parsed.rawMessage).toBe('timeout of 30000ms exceeded');
  });

  it('keeps upstream timeout responses in the upstream timeout category', () => {
    const parsed = parseApiError({
      response: {
        status: 504,
        data: {
          detail: {
            message: 'upstream request timed out',
          },
        },
      },
      message: 'Request failed with status code 504',
    });

    expect(parsed.category).toBe('upstream_timeout');
    expect(parsed.title).toBe('连接上游服务超时');
  });
});

describe('formatParsedApiError', () => {
  it('joins title and message with a readable separator', () => {
    expect(formatParsedApiError({
      title: '请求超时',
      message: '请稍后重试',
      rawMessage: 'timeout of 30000ms exceeded',
      category: 'request_timeout',
    })).toBe('请求超时: 请稍后重试');
  });
});
