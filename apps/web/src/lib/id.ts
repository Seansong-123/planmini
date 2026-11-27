import { nanoid } from 'nanoid';

/** 生成领域对象 ID（types.ts 约定 nanoid(10)） */
export function newId(): string {
  return nanoid(10);
}
