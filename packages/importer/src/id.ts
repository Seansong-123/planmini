import { nanoid } from 'nanoid';

/** 生成领域对象 ID（与 types.ts 约定一致：nanoid(10)） */
export function newId(): string {
  return nanoid(10);
}
