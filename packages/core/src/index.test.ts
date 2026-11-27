import { describe, expect, it } from 'vitest';
import { CORE_VERSION } from './index';

describe('@planmini/core 占位导出', () => {
  it('导出版本常量', () => {
    expect(CORE_VERSION).toBe('0.1.0');
  });
});
