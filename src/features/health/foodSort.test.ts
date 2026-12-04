import { describe, expect, it } from 'vitest'
import { foodMatchesQuery, sortFoodCatalog } from './foodSort'

const items = [
  { name: '鸡腿', createdAt: 300 },
  { name: '米饭 10', createdAt: 100 },
  { name: '米饭 2', createdAt: 200 },
]

describe('sortFoodCatalog', () => {
  it('sorts names with Chinese locale and natural number order', () => {
    expect(sortFoodCatalog(items, 'name', 'asc').map((item) => item.name)).toEqual([
      '鸡腿',
      '米饭 2',
      '米饭 10',
    ])
  })

  it('sorts by original creation time in either direction', () => {
    expect(sortFoodCatalog(items, 'createdAt', 'asc').map((item) => item.name)).toEqual([
      '米饭 10',
      '米饭 2',
      '鸡腿',
    ])
    expect(sortFoodCatalog(items, 'createdAt', 'desc').map((item) => item.name)).toEqual([
      '鸡腿',
      '米饭 2',
      '米饭 10',
    ])
  })

  it('does not mutate the source list', () => {
    const source = [...items]
    sortFoodCatalog(source, 'name', 'desc')
    expect(source).toEqual(items)
  })
})

describe('foodMatchesQuery', () => {
  it('空关键词不过滤', () => {
    expect(foodMatchesQuery('米饭', ['主食'], '')).toBe(true)
  })

  it('命中名字', () => {
    expect(foodMatchesQuery('米饭', ['主食'], '米')).toBe(true)
    expect(foodMatchesQuery('鸡腿', ['高蛋白'], '鸡')).toBe(true)
  })

  it('命中标签', () => {
    expect(foodMatchesQuery('鸡胸肉', ['高蛋白', '减脂'], '减脂')).toBe(true)
    expect(foodMatchesQuery('米饭', ['主食'], '主食')).toBe(true)
  })

  it('标签大小写不敏感', () => {
    expect(foodMatchesQuery('酸奶', ['Dairy'], 'dairy')).toBe(true)
    expect(foodMatchesQuery('酸奶', ['dairy'], 'DAIRY')).toBe(true)
  })

  it('都不中返回 false', () => {
    expect(foodMatchesQuery('米饭', ['主食'], '肉')).toBe(false)
  })
})
