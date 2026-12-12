import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { ALL_SECTIONS, buildBackup, emptyPayload, onlySections, readBackup, sectionSize } from './diaryBackup'
import { buildBackupZip, readBackupZip, readBackupZipStream } from './diaryBackupArchive'
import type { BackupPayload } from './diaryBackup'
import { emptyProfile } from '@/features/health/healthMath'

function sample(): BackupPayload {
  return {
    ...emptyPayload(),
    entries: [
      {
        id: 'e1',
        code: 'a1b2c3d',
        dateKey: '2026-10-25',
        content: '今天在公园走了三公里。',
        images: [],
        tags: [],
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ],
    stamps: [
      {
        id: 's1',
        code: 'd4e5f60',
        dateKey: '2026-10-25',
        time: '09:30',
        content: '早上去公园散步。',
        images: [],
        tags: [],
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ],
  }
}

function readableChunks(bytes: Uint8Array, chunkSize: number) {
  let offset = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.byteLength) {
        controller.close()
        return
      }
      const end = Math.min(bytes.byteLength, offset + chunkSize)
      controller.enqueue(bytes.slice(offset, end))
      offset = end
    },
  })
}

describe('备份读写的兼容口径', () => {
  it('固定快照时间后可重复生成完全相同的 ZIP 字节', () => {
    const archiveTime = new Date('2026-12-06T04:00:00.000Z')
    const collect = () => {
      const chunks = [...buildBackupZip(sample(), '云同步恢复点', ALL_SECTIONS, archiveTime).chunks]
      const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.byteLength, 0))
      let offset = 0
      for (const chunk of chunks) {
        bytes.set(chunk, offset)
        offset += chunk.byteLength
      }
      return bytes
    }
    expect(collect()).toEqual(collect())
  })

  it('导出进度覆盖 JSON 与独立图片数据并单调到达总工作量', () => {
    const payload = sample()
    payload.entries[0].images = [
      { id: 'photo-1', dataUrl: 'data:image/jpeg;base64,AQIDBAUGBwg=', width: 10, height: 8 },
    ]
    const progress: Array<{ processedBytes: number; totalBytes: number }> = []
    const archive = buildBackupZip(
      payload,
      '测试备份',
      ALL_SECTIONS,
      new Date('2026-12-06T04:00:00.000Z'),
      undefined,
      (value) => progress.push(value),
    )
    void [...archive.chunks] // 消费 ZIP 流即可触发与真实保存相同的生成进度。

    expect(progress.length).toBeGreaterThan(0)
    expect(progress.at(-1)?.processedBytes).toBe(progress.at(-1)?.totalBytes)
    for (let index = 1; index < progress.length; index += 1) {
      expect(progress[index].processedBytes).toBeGreaterThanOrEqual(progress[index - 1].processedBytes)
      expect(progress[index].totalBytes).toBe(progress[index - 1].totalBytes)
    }
  })

  it('食物标签随健康分区导出并读回', () => {
    const payload = sample()
    payload.foods = [{
      id: 'food-1',
      code: 'abc1234',
      name: '鸡胸肉',
      tags: ['肉类', '高蛋白'],
      kcal: 133,
      protein: 31,
      carbs: 0,
      fat: 2.5,
      servingName: null,
      servingGrams: null,
      photo: null,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    }]
    const read = readBackup(buildBackup(payload).content)
    expect(read.ok).toBe(true)
    expect(read.payload.foods[0].tags).toEqual(['肉类', '高蛋白'])
  })

  it('睡眠分期随健康分区导出并读回', () => {
    const payload = sample()
    payload.sleeps = [
      {
        id: 'sleep-1',
        code: 'abc1234',
        dateKey: '2026-12-02',
        bedtime: '23:10',
        wakeTime: '07:07',
        quality: 4,
        deepMinutes: 119,
        lightMinutes: 300,
        remMinutes: 58,
        wakeEvents: [{ time: '03:20', minutes: 5, estimated: true }],
        stageEvents: [
          { start: '23:10', end: '01:09', stage: 'deep' },
          { start: '01:09', end: '01:14', stage: 'awake', estimated: true },
          { start: '01:14', end: '07:07', stage: 'light' },
        ],
        naps: [],
        wakeCount: null,
        wakeMinutes: null,
        note: '',
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ]
    const read = readBackup(buildBackup(payload).content)
    expect(read.ok).toBe(true)
    expect(read.payload.sleeps[0].deepMinutes).toBe(119)
    expect(read.payload.sleeps[0].lightMinutes).toBe(300)
    expect(read.payload.sleeps[0].remMinutes).toBe(58)
    expect(read.payload.sleeps[0].stageEvents).toEqual(payload.sleeps[0].stageEvents)
    expect(read.payload.sleeps[0].wakeEvents).toEqual(payload.sleeps[0].wakeEvents)
  })

  it('自己导出的自己一定读得回来', () => {
    const file = buildBackup(sample())
    const read = readBackup(file.content)
    expect(read.ok).toBe(true)
    expect(read.payload.entries).toHaveLength(1)
    expect(read.payload.stamps).toHaveLength(1)
    expect(read.payload.entries[0].content).toBe('今天在公园走了三公里。')
    expect(read.payload.stamps[0].code).toBe('d4e5f60')
  })

  it('ZIP 备份把图片拆成文件，读回时恢复原 dataURL', async () => {
    const payload = sample()
    payload.entries[0].content = '正文里的字样 data:image/jpeg;base64,这是普通文字'
    const diaryImage = 'data:image/jpeg;base64,AQIDBA=='
    const checkInImage = 'data:image/png;base64,BQYHCA=='
    payload.entries[0].images = [{ id: 'photo-1', dataUrl: diaryImage, width: 10, height: 8 }]
    payload.schedules = [
      {
        id: 'schedule-1',
        code: 'abc1234',
        dateKey: '2026-10-25',
        endDate: null,
        time: '09:00',
        title: '散步',
        note: '',
        repeat: 'none',
        weeklyDays: [],
        remind: false,
        doneAt: null,
        doneDays: [],
        checkIns: [
          {
            code: 'abc1235',
            dateKey: '2026-10-25',
            note: '',
            photos: [{ id: 'photo-2', dataUrl: checkInImage, width: 10, height: 8 }],
            recordedAt: 1,
          },
        ],
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ]

    const archive = buildBackupZip(payload)
    expect(archive.filename.endsWith('.zip')).toBe(true)
    const chunks = [...archive.chunks]
    const size = chunks.reduce((total, chunk) => total + chunk.length, 0)
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }
    const contents = unzipSync(bytes)
    const backupJson = strFromU8(contents['backup.json'])
    expect(backupJson).not.toContain(diaryImage)
    expect(backupJson).not.toContain(checkInImage)
    expect(backupJson).toContain('$sbMedia')
    expect(Object.keys(contents).filter((path) => path.startsWith('media/'))).toHaveLength(2)

    const restored = await readBackupZip(new Blob([bytes.buffer as ArrayBuffer]))
    expect(restored.ok).toBe(true)
    expect(restored.payload.entries[0].content).toBe(payload.entries[0].content)
    expect(restored.payload.entries[0].images[0].dataUrl).toBe(diaryImage)
    expect(restored.payload.schedules[0].checkIns?.[0].photos[0].dataUrl).toBe(checkInImage)
  })

  it('云端下载流可直接校验并读取 ZIP，不必先拼成完整 Blob', async () => {
    const payload = sample()
    payload.entries[0].images = [
      { id: 'photo-1', dataUrl: 'data:image/jpeg;base64,AQIDBAUGBwg=', width: 10, height: 8 },
    ]
    const chunks = [...buildBackupZip(payload).chunks]
    const byteLength = chunks.reduce((total, chunk) => total + chunk.byteLength, 0)
    const bytes = new Uint8Array(byteLength)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }

    // 小块切分会把 ZIP 目录结束标记拆开，覆盖流式尾部校验的跨块边界。
    const restored = await readBackupZipStream(readableChunks(bytes, 17), byteLength)

    expect(restored.ok).toBe(true)
    expect(restored.payload.entries[0].content).toBe(payload.entries[0].content)
    expect(restored.payload.entries[0].images[0].dataUrl).toBe(payload.entries[0].images[0].dataUrl)
    expect((await readBackupZipStream(readableChunks(bytes, 4096), byteLength + 1)).ok).toBe(false)
  })

  it('ZIP 缺少结束目录或图片校验不符时拒绝导入', async () => {
    const payload = sample()
    payload.entries[0].images = [
      { id: 'photo-1', dataUrl: 'data:image/jpeg;base64,AQIDBA==', width: 10, height: 8 },
    ]
    const chunks = [...buildBackupZip(payload).chunks]
    const size = chunks.reduce((total, chunk) => total + chunk.length, 0)
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }
    const truncated = bytes.slice(0, bytes.length - 8)
    expect((await readBackupZip(new Blob([truncated.buffer]))).ok).toBe(false)

    const damaged = bytes.slice()
    const name = new TextEncoder().encode('media/000001.jpg')
    let nameOffset = -1
    for (let index = 0; index <= damaged.length - name.length; index += 1) {
      if (name.every((byte, position) => damaged[index + position] === byte)) {
        nameOffset = index
        break
      }
    }
    expect(nameOffset).toBeGreaterThan(0)
    const extraLength = damaged[nameOffset - 2] | (damaged[nameOffset - 1] << 8)
    damaged[nameOffset + name.length + extraLength] ^= 0x01
    expect((await readBackupZip(new Blob([damaged.buffer]))).ok).toBe(false)
  })

  it('加密分区保留可选择状态，解锁后仍走原有行校验', () => {
    const file = buildBackup(sample(), '备份', ['diary', 'finance'])
    const root = JSON.parse(file.content) as {
      sections: Record<string, unknown>
      encryptedSections?: Record<string, string>
    }
    const diary = root.sections.diary
    delete root.sections.diary
    root.encryptedSections = { diary: 'enc:v1:encrypted-payload' }

    const locked = readBackup(JSON.stringify(root))
    expect(locked.ok).toBe(true)
    expect(locked.sections).toContain('diary')
    expect(locked.payload.entries).toHaveLength(0)
    expect(locked.payload.encryptedSections?.diary).toBe('enc:v1:encrypted-payload')

    const unlocked = readBackup(JSON.stringify(root), { diary })
    expect(unlocked.ok).toBe(true)
    expect(unlocked.sections).toContain('diary')
    expect(unlocked.payload.entries).toEqual(sample().entries)
    expect(unlocked.payload.encryptedSections?.diary).toBeUndefined()
  })

  it('健康分区的腰围测量可往返，坏记录按条跳过', () => {
    const payload = sample()
    payload.measurements = [
      { dateKey: '2026-11-13', waistCm: 74, abdomenCm: null, chestCm: null, upperArmCm: null,
        thighCm: null, calfCm: null, neckCm: null, bodyFatPct: null,
        createdAt: 1, updatedAt: 2, deletedAt: null },
    ]
    const file = buildBackup(payload, '备份', ['health'])
    const read = readBackup(file.content)
    expect(read.ok).toBe(true)
    expect(read.payload.measurements).toEqual(payload.measurements)
    expect(sectionSize(read.payload, 'health')).toBe(1)

    const broken = JSON.parse(file.content) as { sections: { health: { measurements: unknown[] } } }
    broken.sections.health.measurements.push({ dateKey: '2026-02-30', waistCm: 74 })
    const recovered = readBackup(JSON.stringify(broken))
    expect(recovered.ok).toBe(true)
    expect(recovered.payload.measurements).toEqual(payload.measurements)
    expect(recovered.skipped).toBe(1)
  })

  it('自定义健康目标随健康档案备份往返，坏目标逐条跳过', () => {
    const payload = sample()
    payload.profile = {
      ...emptyProfile(),
      goals: [{
        id: 'goal-waist', type: 'waistMax', minValue: null, maxValue: null,
        targetValue: 80, targetTime: '', exerciseName: '', period: 'week', targetDays: null,
        enabled: true, createdAt: 1, updatedAt: 2,
      }],
    }
    const file = buildBackup(payload, '备份', ['health'])
    const read = readBackup(file.content)
    expect(read.ok).toBe(true)
    expect(read.payload.profile?.goals).toEqual(payload.profile.goals)

    const broken = JSON.parse(file.content) as { sections: { health: { profile: Record<string, unknown> } } }
    broken.sections.health.profile.goals = [
      ...(broken.sections.health.profile.goals as unknown[]),
      { id: 'bad', type: 'weightRange', minValue: 100, maxValue: 50 },
    ]
    const recovered = readBackup(JSON.stringify(broken))
    expect(recovered.ok).toBe(true)
    expect(recovered.payload.profile?.goals).toHaveLength(1)
  })

  it('训练模板随健康档案进入备份并恢复', () => {
    const payload = sample()
    payload.profile = {
      ...emptyProfile(),
      trainingPlan: {
        enabled: false, weeklyDays: [], time: '20:00', nudgeAfterDays: 3,
        exerciseTags: [{ id: 'tag-pushup', name: '窄距俯卧撑', kind: 'strength', muscle: 'chest' }],
        templates: [{
          id: 'template-push', name: '推日', kind: 'strength', title: '推', durationMin: null,
          exercises: [{
            id: 'ex1', tagId: 'tag-pushup', name: '窄距俯卧撑', kind: 'strength', muscle: 'chest',
            sets: [{ reps: 10, weightKg: null, durationSec: null, restSec: null, rpe: null }],
            durationMin: null, distanceKm: null, note: '',
          }],
        }],
      },
    }
    const file = buildBackup(payload, '备份', ['health'])
    const read = readBackup(file.content)
    expect(read.ok).toBe(true)
    expect(read.payload.profile?.trainingPlan?.templates).toEqual(payload.profile.trainingPlan?.templates)
    expect(read.payload.profile?.trainingPlan?.exerciseTags).toEqual(payload.profile.trainingPlan?.exerciseTags)
    expect(read.payload.profile?.trainingPlan?.templates?.[0].exercises[0].tagId).toBe('tag-pushup')

    const broken = JSON.parse(file.content) as { sections: { health: { profile: Record<string, unknown> } } }
    const plan = broken.sections.health.profile.trainingPlan as Record<string, unknown>
    plan.templates = [...(plan.templates as unknown[]), { id: '', name: 'bad', exercises: [] }]
    const recovered = readBackup(JSON.stringify(broken))
    expect(recovered.ok).toBe(true)
    expect(recovered.payload.profile?.trainingPlan?.templates).toHaveLength(1)
  })
  it('AI 对话独立成块往返：消息与动作卡片状态都不丢', () => {
    const payload = sample()
    payload.chats = [
      {
        id: 'chat1',
        title: '今天吃了什么',
        createdAt: 1,
        updatedAt: 2,
        messages: [
          {
            id: 'm1',
            role: 'user',
            content: '帮我记一下午饭',
            at: 1,
          },
          {
            id: 'm2',
            role: 'assistant',
            content: '准备好了',
            at: 2,
            actions: [
              {
                action: { kind: 'memory', text: '不吃香菜', memoryKind: 'preference' },
                status: 'done',
                recordId: 'mem1',
              },
            ],
          },
        ],
      },
    ]

    const file = buildBackup(payload)
    const read = readBackup(file.content)
    expect(read.ok).toBe(true)
    expect(read.payload.chats).toHaveLength(1)
    expect(read.payload.chats?.[0].messages[1].actions?.[0].status).toBe('done')
    expect(read.sections).toContain('assistant')

    const onlyDiary = readBackup(buildBackup(payload, '备份', ['diary']).content)
    expect(onlyDiary.payload.chats).toEqual([])
    expect(onlyDiary.sections).not.toContain('assistant')
  })

  it('旧备份没有 AI 对话时按空处理', () => {
    const read = readBackup(buildBackup(sample()).content)
    expect(read.ok).toBe(true)
    expect(read.payload.chats).toEqual([])
  })

  it('日程独立成块往返：重复规则、完成记录与打卡照片都不丢', () => {
    const payload = sample()
    payload.schedules = [
      {
        id: 'sc1',
        code: 'c0ffee1',
        dateKey: '2026-11-02',
        endDate: '2026-12-31',
        time: '20:00',
        title: '练腿',
        note: '',
        repeat: 'weekly',
        weeklyDays: [1, 3],
        remind: true,
        doneAt: null,
        doneDays: ['2026-11-02'],
        checkIns: [{
          code: 'c0ffee2',
          dateKey: '2026-11-02',
          note: '复习了 35 个单词',
          photos: [{ id: 'checkin-photo', dataUrl: 'data:image/jpeg;base64,AA', width: 8, height: 6 }],
          recordedAt: 123,
        }],
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
      {
        id: 'sc-yearly',
        code: 'c0ffee2',
        dateKey: '2026-11-02',
        endDate: null,
        time: '08:00',
        title: '纪念日',
        note: '',
        repeat: 'yearly',
        weeklyDays: [],
        yearlyDates: ['01-06', '01-01', '07-01'],
        remind: false,
        doneAt: null,
        doneDays: [],
        checkIns: [],
        createdAt: 2,
        updatedAt: 2,
        deletedAt: null,
      },
    ]

    const full = JSON.parse(buildBackup(payload).content) as {
      sections: { diary: { schedules: unknown[] }; schedule: { items: unknown[] } }
    }
    expect(full.sections.diary.schedules).toHaveLength(2)
    expect(full.sections.schedule.items).toHaveLength(2)

    const file = buildBackup(payload, '备份', ['schedule'])
    const raw = JSON.parse(file.content) as { sections: Record<string, unknown> }
    expect(raw.sections).toHaveProperty('schedule')
    expect(raw.sections).not.toHaveProperty('diary')
    const read = readBackup(file.content)
    expect(read.ok).toBe(true)
    expect(read.payload.schedules).toHaveLength(2)
    const weekly = read.payload.schedules.find((item) => item.id === 'sc1')!
    const yearly = read.payload.schedules.find((item) => item.id === 'sc-yearly')!
    expect(weekly.weeklyDays).toEqual([1, 3])
    expect(weekly.endDate).toBe('2026-12-31')
    expect(weekly.remind).toBe(true)
    expect(weekly.doneDays).toEqual(['2026-11-02'])
    expect(weekly.checkIns).toEqual([
      {
        code: 'c0ffee2',
        dateKey: '2026-11-02',
        note: '复习了 35 个单词',
        photos: [{ id: 'checkin-photo', dataUrl: 'data:image/jpeg;base64,AA', width: 8, height: 6 }],
        recordedAt: 123,
      },
    ])
    expect(yearly.yearlyDates).toEqual(['01-01', '01-06', '07-01'])
  })

  it('旧备份里归在日记块的日程仍能读回并显示为独立块', () => {
    const payload = sample()
    payload.schedules = [{
      id: 'sc-old', code: 'c0ffee1', dateKey: '2026-11-02', time: '20:00', title: '旧日程',
      endDate: null, note: '', repeat: 'none', weeklyDays: [], remind: false, doneAt: null, doneDays: [],
      createdAt: 1, updatedAt: 1, deletedAt: null,
    }]
    const raw = JSON.parse(buildBackup(payload).content) as {
      sections: { diary: Record<string, unknown>; schedule?: Record<string, unknown> }
    }
    raw.sections.diary.schedules = (raw.sections.schedule as { items: unknown[] }).items
    delete (raw.sections.diary.schedules as Record<string, unknown>[])[0].endDate
    delete raw.sections.schedule

    const read = readBackup(JSON.stringify(raw))
    expect(read.ok).toBe(true)
    expect(read.payload.schedules).toHaveLength(1)
    expect(read.payload.schedules[0].endDate).toBeNull()
    expect(read.sections).toContain('schedule')
  })

  it('训练独立成块往返：动作与组数都不丢', () => {
    const payload = sample()
    payload.trainings = [
      {
        id: 'tr1',
        code: 'e5f6a7b',
        dateKey: '2026-11-02',
        time: '19:30',
        kind: 'strength',
        title: '推日',
        exercises: [
          {
            id: 'x1',
            tagId: 'tag-battle-rope',
            name: '卧推',
            kind: 'strength',
            muscle: 'chest',
            sets: [
              { reps: 8, weightKg: 60, durationSec: null, restSec: 90, rpe: 8 },
              { reps: 10, weightKg: 50, durationSec: null, restSec: null, rpe: null, loadMode: 'assisted' },
              { reps: 10, weightKg: null, durationSec: null, restSec: null, rpe: null, loadMode: 'bodyweight' },
              { reps: 5, weightKg: 10, durationSec: null, restSec: null, rpe: null, loadMode: 'weighted' },
            ],
            durationMin: null,
            distanceKm: null,
            note: '',
          },
        ],
        durationMin: 45,
        kcalBurned: 320,
        feeling: 4,
        note: '状态不错',
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ]

    const full = JSON.parse(buildBackup(payload).content) as {
      sections: { health: { trainings: unknown[] }; training: { entries: unknown[] } }
    }
    expect(full.sections.health.trainings).toHaveLength(1)
    expect(full.sections.training.entries).toHaveLength(1)

    const file = buildBackup(payload, '备份', ['training'])
    const raw = JSON.parse(file.content) as { sections: Record<string, unknown> }
    expect(raw.sections).toHaveProperty('training')
    expect(raw.sections).not.toHaveProperty('health')
    const read = readBackup(file.content)
    expect(read.ok).toBe(true)
    expect(read.payload.trainings).toHaveLength(1)
    expect(read.payload.trainings[0].title).toBe('推日')
    expect(read.payload.trainings[0].kcalBurned).toBe(320)
    expect(read.payload.trainings[0].exercises[0].sets).toEqual(payload.trainings[0].exercises[0].sets)
    expect(read.payload.trainings[0].exercises[0].tagId).toBe('tag-battle-rope')

    const legacyRaw = JSON.parse(buildBackup(payload).content) as {
      sections: { health: Record<string, unknown>; training?: Record<string, unknown> }
    }
    delete legacyRaw.sections.training
    const legacyRead = readBackup(JSON.stringify(legacyRaw))
    expect(legacyRead.ok).toBe(true)
    expect(legacyRead.sections).toContain('training')
    expect(legacyRead.payload.trainings).toHaveLength(1)
  })

  it('日程和训练独立判断空块并独立筛选', () => {
    const payload = sample()
    expect(sectionSize(payload, 'diary')).toBe(2)
    payload.schedules = [
      {
        id: 'sc1',
        code: 'c0ffee1',
        dateKey: '2026-11-02',
        time: '20:00',
        title: '练腿',
        note: '',
        repeat: 'none',
        endDate: null,
        weeklyDays: [],
        remind: false,
        doneAt: null,
        doneDays: [],
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ]
    expect(sectionSize(payload, 'diary')).toBe(2)
    expect(sectionSize(payload, 'schedule')).toBe(1)

    payload.trainings = [
      {
        id: 'tr1',
        code: 'e5f6a7b',
        dateKey: '2026-11-02',
        time: '19:30',
        kind: 'cardio',
        title: '',
        exercises: [],
        durationMin: 30,
        kcalBurned: null,
        feeling: null,
        note: '',
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      },
    ]
    expect(sectionSize(payload, 'health')).toBe(0)
    expect(sectionSize(payload, 'training')).toBe(1)
    // 只勾日记块时，日程、健康和训练一个字都不带
    const only = onlySections(payload, ['diary'])
    expect(only.trainings).toHaveLength(0)
    expect(only.schedules).toHaveLength(0)
    const scheduleOnly = onlySections(payload, ['schedule'])
    expect(scheduleOnly.schedules).toHaveLength(1)
    expect(scheduleOnly.entries).toHaveLength(0)
    expect(scheduleOnly.trainings).toHaveLength(0)
  })

  it('图片跟着备份走：导出再读回，图还是那张图', () => {
    const payload = sample()
    const photo = { id: 'img1', dataUrl: 'data:image/png;base64,AAAA', width: 10, height: 10 }
    payload.entries[0].images = [photo]
    payload.stamps[0].images = [photo]

    const read = readBackup(buildBackup(payload).content)
    expect(read.ok).toBe(true)
    expect(read.payload.entries[0].images).toEqual([photo])
    expect(read.payload.stamps[0].images).toEqual([photo])
  })

  it('图片 id 缺失或不是 dataURL 的，剔掉图但保留正文', () => {
    const payload = sample()
    payload.entries[0].images = [
      { id: '', dataUrl: 'data:image/png;base64,AAAA', width: 10, height: 10 },
      { id: 'img2', dataUrl: 'https://example.com/a.png', width: 10, height: 10 },
    ]
    const read = readBackup(buildBackup(payload).content)
    expect(read.payload.entries).toHaveLength(1)
    expect(read.payload.entries[0].images).toEqual([])
    expect(read.skipped).toBe(0)
  })

  it('导出的文件带上两个版本号，方便以后定位', () => {
    const parsed = JSON.parse(buildBackup(sample()).content) as Record<string, unknown>
    expect(parsed.app).toBe('starburst-recorder')
    expect(parsed.version).toBe(2)
    expect(parsed.schemaVersion).toBe(4)
  })

  it('v1 那种扁平摆法照样读得出来', () => {
    const legacy = JSON.stringify({
      app: 'starburst-recorder',
      version: 1,
      entries: [{ id: 'e1', dateKey: '2026-10-25', content: '旧版的一条' }],
    })
    const read = readBackup(legacy)
    expect(read.ok).toBe(true)
    expect(read.payload.entries[0].content).toBe('旧版的一条')
  })

  it('版本号看不懂也照样读：只认字段，不认版本', () => {
    const future = JSON.stringify({
      app: 'starburst-recorder',
      version: 99,
      schemaVersion: 99,
      totallyUnknownTopLevel: { anything: true },
      sections: {
        diary: {
          entries: [{ id: 'e1', dateKey: '2026-10-25', content: '还在', brandNewField: 1 }],
        },
      },
    })
    const read = readBackup(future)
    expect(read.ok).toBe(true)
    expect(read.payload.entries[0].content).toBe('还在')
    expect('brandNewField' in (read.payload.entries[0] as object)).toBe(false)
  })

  it('写坏的日期不进库：2026-13-40 这种会静默污染统计', () => {
    const broken = JSON.stringify({
      app: 'starburst-recorder',
      version: 2,
      sections: {
        diary: {
          entries: [
            { id: 'good', dateKey: '2026-10-25', content: '好的' },
            { id: 'bad', dateKey: '2026-13-40', content: '坏日期' },
          ],
        },
      },
    })
    const read = readBackup(broken)
    expect(read.ok).toBe(true)
    expect(read.payload.entries).toHaveLength(1)
    expect(read.payload.entries[0].id).toBe('good')
    expect(read.skipped).toBeGreaterThan(0)
  })

  it('整份都认不出来时说人话，不抛异常', () => {
    expect(readBackup('not json at all').ok).toBe(false)
    expect(readBackup('[]').ok).toBe(false)
    expect(readBackup('{}').ok).toBe(false)
  })

  it('偏好设置跟着备份走：只带白名单键，脏键与脏值都丢掉', () => {
    const payload = sample()
    payload.prefs = {
      'starburst.theme': 'paper',
      'sb_assistant_memories': '[]',
      // 白名单外的键不该出现在文件里
      'starburst.debug.ball': '0',
    }
    const file = buildBackup(payload)
    const parsed = JSON.parse(file.content) as { sections: { prefs: Record<string, string> } }
    expect(parsed.sections.prefs).toEqual({
      'starburst.theme': 'paper',
      'sb_assistant_memories': '[]',
    })

    // 文件被人手改过：加一个白名单外的键、把一个值改成数字
    parsed.sections.prefs['evil.key'] = 'x'
    ;(parsed.sections.prefs as Record<string, unknown>)['sb_locale'] = 3
    const read = readBackup(JSON.stringify(parsed))
    expect(read.ok).toBe(true)
    expect(read.payload.prefs).toEqual({
      'starburst.theme': 'paper',
      'sb_assistant_memories': '[]',
    })
    expect(read.sections).toContain('prefs')
    expect(sectionSize(read.payload, 'prefs')).toBe(2)
  })

  it('只勾偏好时，别的块一个字都不带', () => {
    const payload = sample()
    payload.prefs = { 'starburst.theme': 'paper' }
    const only = onlySections(payload, ['prefs'])
    expect(only.prefs).toEqual({ 'starburst.theme': 'paper' })
    expect(only.entries).toHaveLength(0)
    expect(only.stamps).toHaveLength(0)
    expect(sectionSize(only, 'diary')).toBe(0)
  })

  it('一份只有偏好的备份也算备份，不该被判成「认不出来」', () => {
    const payload = { ...emptyPayload(), prefs: { sb_locale: 'ja' } }
    const read = readBackup(buildBackup(payload, '备份', ['prefs']).content)
    expect(read.ok).toBe(true)
    expect(read.sections).toEqual(['prefs'])
    expect(read.payload.prefs).toEqual({ sb_locale: 'ja' })
  })

  it('AI 模型设置独立分区导出并读回', () => {
    const model = JSON.stringify([{ id: 'm1', apiKey: 'sk-secret' }])
    const payload = {
      ...emptyPayload(),
      prefs: {
        'starburst.theme': 'paper',
        sb_ai_models: model,
        sb_ai_active: 'm1',
        sb_ai_reasoning_v1: 'high',
      },
    }
    const file = buildBackup(payload)
    const raw = JSON.parse(file.content) as {
      sections: { prefs: Record<string, string>; aiModels: Record<string, string> }
    }
    expect(raw.sections.prefs).toEqual({ 'starburst.theme': 'paper' })
    expect(raw.sections.aiModels).toEqual({
      sb_ai_models: model,
      sb_ai_active: 'm1',
      sb_ai_reasoning_v1: 'high',
    })

    const read = readBackup(file.content)
    expect(read.ok).toBe(true)
    expect(read.sections).toEqual(['prefs', 'aiModels'])
    expect(read.payload.prefs).toEqual({ 'starburst.theme': 'paper' })
    expect(read.payload.aiModels).toEqual(raw.sections.aiModels)
  })

  it('旧备份里放在 prefs 的 AI 模型设置仍可读为独立分区', () => {
    const model = JSON.stringify([{ id: 'm1', apiKey: 'sk-secret' }])
    const current = JSON.parse(
      buildBackup({ ...emptyPayload(), prefs: { 'starburst.theme': 'paper' } }, '备份', ['prefs']).content,
    ) as { sections: Record<string, Record<string, string>> }
    current.sections.prefs.sb_ai_models = model
    current.sections.prefs.sb_ai_active = 'm1'

    const read = readBackup(JSON.stringify(current))
    expect(read.ok).toBe(true)
    expect(read.sections).toEqual(['prefs', 'aiModels'])
    expect(read.payload.prefs).toEqual({ 'starburst.theme': 'paper' })
    expect(read.payload.aiModels).toEqual({ sb_ai_models: model, sb_ai_active: 'm1' })
    expect(read.skipped).toBe(0)
  })

  it('只选 AI 模型时不带普通偏好，反之亦然', () => {
    const payload = {
      ...emptyPayload(),
      prefs: { 'starburst.theme': 'paper', sb_ai_active: 'm1' },
    }
    expect(onlySections(payload, ['prefs'])).toMatchObject({
      prefs: { 'starburst.theme': 'paper' },
      aiModels: {},
    })
    expect(onlySections(payload, ['aiModels'])).toMatchObject({
      prefs: {},
      aiModels: { sb_ai_active: 'm1' },
    })
  })
})
