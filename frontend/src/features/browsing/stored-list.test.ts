import { beforeEach, describe, expect, it } from 'vitest';
import { createStoredList } from './stored-list';

describe('stored ad lists', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps the newest first without duplicates, up to the limit', () => {
    const list = createStoredList('test.recent', 3);
    ['a1', 'b2', 'c3', 'a1', 'd4'].forEach(list.addFirst);
    expect(list.get()).toEqual(['d4', 'a1', 'c3']);
    expect(JSON.parse(window.localStorage.getItem('test.recent') ?? '[]')).toEqual(['d4', 'a1', 'c3']);
  });

  it('refuses a new item when the list is full', () => {
    const list = createStoredList('test.compare', 2);
    expect(list.append('a1')).toBe(true);
    expect(list.append('b2')).toBe(true);
    expect(list.append('c3')).toBe(false);
    expect(list.append('a1')).toBe(true);
    list.remove('a1');
    expect(list.get()).toEqual(['b2']);
  });

  it('ignores broken or unsafe stored data', () => {
    window.localStorage.setItem('test.bad', '{"not":"a list"}');
    expect(createStoredList('test.bad', 3).get()).toEqual([]);
    window.localStorage.setItem('test.mixed', JSON.stringify(['ok-1', '<script>', 42]));
    expect(createStoredList('test.mixed', 3).get()).toEqual(['ok-1']);
  });
});
