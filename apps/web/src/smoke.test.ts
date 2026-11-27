import { describe, expect, it } from 'vitest';
import { CORE_VERSION } from '@planmini/core';
import App from './App';

describe('web 冒烟', () => {
  it('能导入 workspace 包 @planmini/core', () => {
    expect(CORE_VERSION).toBe('0.1.0');
  });

  it('App 组件存在', () => {
    expect(typeof App).toBe('function');
  });
});
