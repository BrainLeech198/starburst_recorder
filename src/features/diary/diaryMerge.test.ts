import { describe, expect, it } from 'vitest'
import {
  diffText,
  duplicateFoodNames,
  findConflicts,
  findFinanceConflicts,
  findHealthConflicts,
  findMergeCandidates,
  pickChatSessions,
  pickFinance,
  pickHealth,
  pickIncoming,
} from './diaryMerge'
import type { HealthPart } from './diaryMerge'
import { emptyPayload } from './diaryBackup'
import type { BackupPayload } from './diaryBackup'
import type { ChatSession } from '@/features/assistant/assistantChatStore'
import type {
  DiaryDay,
  DiaryEntry,
  DiaryStamp,
  FinanceEntry,
  HealthFood,
  HealthIntake,
  HealthMeal,
  HealthProfile,
  ScheduleItem,
} from '@/core/db/schema'

const entry = (id: string, content: string, extra: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id,
  code: id.padEnd(7, '0'),
  dateKey: '2026-10-23',
  createdAt: 100,
  updatedAt: 100,
  content,
  images: [],
  tags: [],
  deletedAt: null,
  ...extra,
})

const stamp = (id: string, content: string, extra: Partial<DiaryStamp> = {}): DiaryStamp => ({
  id,
  code: id.padEnd(7, '0'),
  dateKey: '2026-10-23',
  time: '08:00',
  content,
  images: [],
  tags: [],
  createdAt: 100,
  updatedAt: 100,
  deletedAt: null,
  ...extra,
})

const photo = (id: string): DiaryEntry['images'][number] => ({
  id,
  dataUrl: `data:image/png;base64,${id}`,
  width: 10,
  height: 10,
})

const day = (dateKey: string, weather: string | null): DiaryDay => ({
  dateKey,
  weather,
  updatedAt: 100,
})

const chat = (id: string, updatedAt: number, content: string): ChatSession => ({
  id,
  title: '对话',
  messages: [{ id: `${id}-message`, role: 'user', content, at: updatedAt }],
  createdAt: updatedAt,
  updatedAt,
})

const schedule = (id: string, extra: Partial<ScheduleItem> = {}): ScheduleItem => ({
  id,
  code: id.padEnd(7, '0'),
  dateKey: '2026-10-23',
  endDate: null,
  time: '20:00',
  title: '练腿',
  note: '',
  repeat: 'none',
  weeklyDays: [],
  remind: false,
  doneAt: null,
  doneDays: [],
  createdAt: 100,
  updatedAt: 100,
  deletedAt: null,
  ...extra,
})

function conflictsOf(incoming: Partial<BackupPayload>, local: Partial<BackupPayload>) {
  const fill = (part: Partial<BackupPayload>): BackupPayload => ({
    ...emptyPayload(),
    ...part,
  })
  return findConflicts(fill(incoming), fill(local))
}

describe('findConflicts', () => {
  it('本地没有这条 → 不算冲突', () => {
    expect(conflictsOf({ entries: [entry('a', '备份内容')] }, {})).toHaveLength(0)
  })

  it('两边内容一样 → 不算冲突，导入了也不变', () => {
    expect(conflictsOf({ entries: [entry('a', '一样')] }, { entries: [entry('a', '一样')] })).toHaveLength(0)
  })

  it('内容不一样 → 一处冲突，记下两边的内容', () => {
    const found = conflictsOf({ entries: [entry('a', '备份改了')] }, { entries: [entry('a', '本地原内容')] })
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ kind: 'entry', key: 'a', localText: '本地原内容', incomingText: '备份改了' })
  })

  it('摘要会截断，但全文照原样带着，给「看全文」用', () => {
    const long = '长'.repeat(80)
    const found = conflictsOf({ entries: [entry('a', `${long}甲`)] }, { entries: [entry('a', `${long}乙`)] })
    expect(found[0].localText.endsWith('…')).toBe(true)
    expect(found[0].localBody).toBe(`${long}乙`)
    expect(found[0].incomingBody).toBe(`${long}甲`)
  })

  it('删除状态不一样也算冲突', () => {
    const found = conflictsOf(
      { entries: [entry('a', '一样', { deletedAt: 999 })] },
      { entries: [entry('a', '一样')] },
    )
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ localDeleted: false, incomingDeleted: true })
  })

  it('正文一样、图片不同也算冲突，摘要里标出张数', () => {
    const found = conflictsOf(
      { entries: [entry('a', '一样', { images: [photo('i1')] })] },
      { entries: [entry('a', '一样')] },
    )
    expect(found).toHaveLength(1)
    expect(found[0].incomingText).toBe('一样 · 🖼 1')
    expect(found[0].localText).toBe('一样 · 🖼 0')
    expect(found[0].incomingBody).toBe('一样 · 🖼 1')
  })

  it('随记的图片不同同样算冲突', () => {
    const found = conflictsOf(
      { stamps: [stamp('s1', '一样', { images: [photo('i1'), photo('i2')] })] },
      { stamps: [stamp('s1', '一样', { images: [photo('i1')] })] },
    )
    expect(found).toHaveLength(1)
    expect(found[0].kind).toBe('stamp')
    expect(found[0].incomingText).toBe('一样 · 🖼 2')
    expect(found[0].localText).toBe('一样 · 🖼 1')
  })

  it('图片 id 完全一样 → 不算冲突', () => {
    const found = conflictsOf(
      { entries: [entry('a', '一样', { images: [photo('i1')] })] },
      { entries: [entry('a', '一样', { images: [photo('i1')] })] },
    )
    expect(found).toHaveLength(0)
  })

  it('三类表各认一处', () => {
    const found = conflictsOf(
      {
        entries: [entry('e1', 'e-in')],
        stamps: [stamp('s1', 's-in')],
        days: [day('2026-10-23', '晴')],
      },
      {
        entries: [entry('e1', 'e-lo')],
        stamps: [stamp('s1', 's-lo')],
        days: [day('2026-10-23', '阴')],
      },
    )
    expect(found.map((item) => item.kind)).toEqual(['entry', 'stamp', 'day'])
  })

  it('日程标题、重复规则、打卡历史任一不同都算冲突', () => {
    const found = conflictsOf(
      {
        schedules: [
          schedule('c1', { title: '练胸' }),
          schedule('c2', { repeat: 'weekly', weeklyDays: [1, 3] }),
          schedule('c3', { doneDays: ['2026-10-23', '2026-10-25'] }),
        ],
      },
      {
        schedules: [
          schedule('c1'),
          schedule('c2', { repeat: 'weekly', weeklyDays: [1, 2, 3] }),
          schedule('c3', { doneDays: ['2026-10-23'] }),
        ],
      },
    )
    expect(found.map((item) => item.kind)).toEqual(['schedule', 'schedule', 'schedule'])
    expect(found[0].incomingText).toContain('练胸')
    expect(found[2].incomingBody).toContain('已完成 2 天')
  })

  it('打卡只是顺序不同 → 不算冲突，导入了也不覆盖', () => {
    const found = conflictsOf(
      { schedules: [schedule('c1', { doneDays: ['2026-10-25', '2026-10-23'] })] },
      { schedules: [schedule('c1', { doneDays: ['2026-10-23', '2026-10-25'] })] },
    )
    expect(found).toHaveLength(0)
  })

  it('一次性日程只补完成标记也算内容变了', () => {
    const found = conflictsOf(
      { schedules: [schedule('c1', { doneAt: 500 })] },
      { schedules: [schedule('c1')] },
    )
    expect(found).toHaveLength(1)
    expect(found[0].incomingText).toContain('已完成')
  })
})

describe('pickIncoming', () => {
  const base: BackupPayload = {
    ...emptyPayload(),
    entries: [entry('a', 'A'), entry('b', 'B')],
    stamps: [stamp('s1', 'S1'), stamp('s2', 'S2')],
    days: [day('2026-10-22', '晴'), day('2026-10-23', '阴')],
    schedules: [schedule('c1'), schedule('c2')],
  }

  it('一个都不保留 → 原样导入', () => {
    const result = pickIncoming(base, new Set())
    expect(result.entries).toEqual(base.entries)
    expect(result.stamps).toEqual(base.stamps)
    expect(result.days).toEqual(base.days)
    expect(result.schedules).toEqual(base.schedules)
  })

  it('选了几个保留本地 → 这几条从导入列表里剔掉', () => {
    const result = pickIncoming(base, new Set(['entry:b', 'stamp:s1', 'day:2026-10-22']))
    expect(result.entries.map((item) => item.id)).toEqual(['a'])
    expect(result.stamps.map((item) => item.id)).toEqual(['s2'])
    expect(result.days.map((item) => item.dateKey)).toEqual(['2026-10-23'])
  })

  it('日程选了保留本地 → 备份里那条不会盖掉打卡历史', () => {
    const result = pickIncoming(base, new Set(['schedule:c2']))
    expect(result.schedules.map((item) => item.id)).toEqual(['c1'])
    // 其它表不受影响
    expect(result.entries.map((item) => item.id)).toEqual(['a', 'b'])
  })
})

describe('diffText', () => {
  /** 拼成一行便于断言：=相同，+不同 */
  const paint = (segments: { text: string; same: boolean }[]) =>
    segments.map((segment) => `${segment.same ? '=' : '+'}${segment.text}`).join('')

  it('中间改了几个字 → 前后相同的部分标成 same', () => {
    const result = diffText('今天去公园散步', '今天去河边散步')
    expect(paint(result.local)).toBe('=今天去+公园=散步')
    expect(paint(result.incoming)).toBe('=今天去+河边=散步')
  })

  it('一边是另一边的前缀 → 短的那边整段相同，长的多出一截差异', () => {
    const result = diffText('今天', '今天很累')
    expect(paint(result.local)).toBe('=今天')
    expect(paint(result.incoming)).toBe('=今天+很累')
  })

  it('完全不同 → 没有 same 段', () => {
    const result = diffText('abc', 'xyz')
    expect(result.local.every((segment) => !segment.same)).toBe(true)
    expect(result.incoming.every((segment) => !segment.same)).toBe(true)
  })

  it('分段拼回去还是原文，一个字都不少', () => {
    const local = '今天去公园散步'
    const incoming = '今天去河边散步'
    const result = diffText(local, incoming)
    expect(result.local.map((segment) => segment.text).join('')).toBe(local)
    expect(result.incoming.map((segment) => segment.text).join('')).toBe(incoming)
  })
})

const food = (id: string, extra: Partial<HealthFood> = {}): HealthFood => ({
  id,
  code: id.padEnd(7, '0'),
  name: '鸡胸肉',
  kcal: 133,
  protein: 24,
  carbs: 0,
  fat: 5,
  servingName: null,
  servingGrams: null,
  photo: null,
  tags: [],
  createdAt: 100,
  updatedAt: 100,
  deletedAt: null,
  ...extra,
})

const meal = (id: string, extra: Partial<HealthMeal> = {}): HealthMeal => ({
  id,
  name: '鸡腿饭',
  items: [{ foodId: 'f1', grams: 150 }],
  photo: null,
  createdAt: 100,
  updatedAt: 100,
  deletedAt: null,
  ...extra,
})

const intake = (id: string, extra: Partial<HealthIntake> = {}): HealthIntake => ({
  id,
  code: id.padEnd(7, '0'),
  dateKey: '2026-10-23',
  time: '12:00',
  foodId: 'f1',
  name: '鸡胸肉',
  grams: 100,
  kcal: 133,
  protein: 24,
  carbs: 0,
  fat: 5,
  source: 'library',
  createdAt: 100,
  updatedAt: 100,
  deletedAt: null,
  ...extra,
})

const profile = (extra: Partial<HealthProfile> = {}): HealthProfile => ({
  id: 'me',
  sex: 'male',
  age: 20,
  heightCm: 176,
  weightKg: 63,
  weightAt: 100,
  activity: 'sedentary',
  tdee: 2350,
  targetKcal: 2050,
  proteinTarget: 100,
  plan: '',
  note: '',
  weighDay: null,
  weighTime: '07:00',
  idealBedtime: '23:00',
  idealWakeTime: '07:00',
  weighIns: [],
  updatedAt: 100,
  ...extra,
})

function health(part: Partial<HealthPart> = {}): HealthPart {
  return { profile: null, foods: [], meals: [], intakes: [], sleeps: [], trainings: [], ...part }
}

describe('健康块的导入冲突', () => {
  it('本地没有 / 两边完全一样 → 都不算冲突', () => {
    expect(findHealthConflicts(health({ foods: [food('f1')] }), health())).toHaveLength(0)
    expect(
      findHealthConflicts(health({ foods: [food('f1')] }), health({ foods: [food('f1')] })),
    ).toHaveLength(0)
  })

  it('同一个食物改了营养 → 食物冲突，两边的摘要都带上', () => {
    const found = findHealthConflicts(
      health({ foods: [food('f1', { kcal: 200 })] }),
      health({ foods: [food('f1')] }),
    )
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ kind: 'food', key: 'f1' })
    expect(found[0].localText).toContain('133 kcal')
    expect(found[0].incomingText).toContain('200 kcal')
  })

  it('套餐组成、摄入数值、身体档案各自成为一处冲突', () => {
    const found = findHealthConflicts(
      health({
        profile: profile({ tdee: 2200 }),
        meals: [meal('m1', { items: [{ foodId: 'f2', grams: 100 }] })],
        intakes: [intake('i1', { kcal: 150 })],
      }),
      health({
        profile: profile(),
        meals: [meal('m1')],
        intakes: [intake('i1')],
      }),
    )
    expect(found.map((item) => item.kind).sort()).toEqual(['intake', 'meal', 'profile'])
  })

  it('只换了套餐封面也算冲突，不会静默覆盖', () => {
    const found = findHealthConflicts(
      health({ meals: [meal('m1')] }),
      health({ meals: [meal('m1', { photo: 'data:image/webp;base64,AAAA' })] }),
    )
    expect(found).toHaveLength(1)
    expect(found[0].kind).toBe('meal')
    expect(found[0].localBody).toContain('cover')
  })

  it('称重历史 / 理想作息 / 称重设置不同也算档案冲突，不会静默覆盖', () => {
    const local = health({
      profile: profile({
        weighIns: [{ dateKey: '2026-10-20', weightKg: 63, createdAt: 100 }],
        idealBedtime: '23:30',
        weighDay: 6,
      }),
    })
    const incoming = health({
      profile: profile({
        weighIns: [{ dateKey: '2026-10-21', weightKg: 62.5, createdAt: 200 }],
        idealWakeTime: '06:30',
        weighTime: '08:00',
      }),
    })
    const found = findHealthConflicts(incoming, local)
    expect(found.map((item) => item.kind)).toEqual(['profile'])
    expect(found[0].localBody).toContain('weigh-ins 1')
    expect(found[0].incomingBody).toContain('62.5kg')
  })

  it('档案基础字段一样、称重历史也只是创建时间不同 → 不算冲突', () => {
    const mine = [{ dateKey: '2026-10-20', weightKg: 63, createdAt: 100 }]
    const theirs = [{ dateKey: '2026-10-20', weightKg: 63, createdAt: 200 }]
    const found = findHealthConflicts(
      health({ profile: profile({ weighIns: theirs }) }),
      health({ profile: profile({ weighIns: mine }) }),
    )
    expect(found).toHaveLength(0)
  })

  it('选了保留本地就从备份里剔掉，其余照常导入', () => {
    const incoming = health({
      profile: profile({ tdee: 2200 }),
      foods: [food('f1', { kcal: 200 }), food('f2')],
    })
    const picked = pickHealth(
      incoming,
      new Set(['food:f1', 'profile:me']),
    )
    expect(picked.profile).toBeNull()
    expect(picked.foods.map((item) => item.id)).toEqual(['f2'])
  })

  it('同名不同 id 只提示，不会自动合并', () => {
    const names = duplicateFoodNames(
      health({ foods: [food('f9')] }),
      health({ foods: [food('f1')] }),
    )
    expect(names).toEqual(['鸡胸肉'])
  })
})

const finance = (id: string, extra: Partial<FinanceEntry> = {}): FinanceEntry => ({
  id,
  code: id.padEnd(7, '0'),
  dateKey: '2026-10-23',
  time: '12:30:00',
  kind: 'expense',
  category: 'food',
  name: '午饭',
  amount: 25,
  photos: [],
  note: '',
  createdAt: 100,
  updatedAt: 100,
  deletedAt: null,
  ...extra,
})

describe('经济块的导入冲突', () => {
  it('本地没有 / 两边完全一样 → 都不算冲突', () => {
    expect(findFinanceConflicts([finance('f1')], [])).toHaveLength(0)
    expect(findFinanceConflicts([finance('f1')], [finance('f1')])).toHaveLength(0)
  })

  it('同一笔改了金额或票据 → 一处冲突，摘要里能看出差别', () => {
    const found = findFinanceConflicts(
      [finance('f1', { amount: 30, photos: ['data:image/png;base64,x'] })],
      [finance('f1')],
    )
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ kind: 'finance', key: 'f1' })
    expect(found[0].localText).toContain('-25.00')
    expect(found[0].incomingText).toContain('-30.00')
    expect(found[0].incomingBody).toContain('photo')
  })

  it('选了保留本地就从备份里剔掉，其余照常导入', () => {
    const picked = pickFinance(
      [finance('f1', { amount: 30 }), finance('f2')],
      new Set(['finance:f1']),
    )
    expect(picked.map((item) => item.id)).toEqual(['f2'])
  })
})

describe('融合导入逐条候选', () => {
  it('列出备份中的每条日记，冲突默认保留本机，新增默认导入，本机独有不出现', () => {
    const incoming = emptyPayload()
    incoming.entries = [
      entry('conflict', '备份版本'),
      entry('new', '备份新增'),
      entry('same', '两边相同'),
    ]
    incoming.chats = [chat('chat', 10, '旧的备份对话')]
    const local = emptyPayload()
    local.entries = [
      entry('conflict', '本机版本'),
      entry('same', '两边相同'),
      entry('local-only', '只在本机'),
    ]
    local.chats = [chat('chat', 20, '较新的本机对话')]

    const candidates = findMergeCandidates(incoming, local)
    const byKey = new Map(candidates.map((item) => [`${item.kind}:${item.key}`, item]))

    expect(byKey.get('entry:conflict')).toMatchObject({
      localExists: true,
      isConflict: true,
      defaultIncoming: false,
    })
    expect(byKey.get('entry:new')).toMatchObject({
      localExists: false,
      isConflict: false,
      defaultIncoming: true,
    })
    expect(byKey.get('entry:same')).toMatchObject({
      localExists: true,
      isConflict: false,
      defaultIncoming: true,
    })
    expect(byKey.has('entry:local-only')).toBe(false)
    expect(byKey.get('chat:chat')).toMatchObject({
      isConflict: true,
      defaultIncoming: false,
    })
  })

  it('用户选择跳过的备份新增项不会进入待导入数据', () => {
    const incoming = emptyPayload()
    incoming.entries = [entry('keep', '导入'), entry('skip', '跳过')]

    const picked = pickIncoming(incoming, new Set(['entry:skip']))

    expect(picked.entries.map((item) => item.id)).toEqual(['keep'])
  })

  it('用户选择保留本机的 AI 对话不会进入会话导入', () => {
    const chats = [chat('keep', 20, '本机更新'), chat('skip', 10, '备份旧版')]

    expect(pickChatSessions(chats, new Set(['chat:skip'])).map((item) => item.id)).toEqual(['keep'])
  })
})
