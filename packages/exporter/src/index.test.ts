import { describe, expect, it } from 'vitest';
import { EXPORTER_VERSION } from './index';

describe('@planmini/exporter 占位导出', () => {
  it('导出版本常量', () => {
    expect(EXPORTER_VERSION).toBe('0.1.0');
  });
});
