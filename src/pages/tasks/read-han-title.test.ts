import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { readTitle } from './read-title'

const TODAY = '2026-12-28' // a Monday
const read = (text: string, keep?: string[]) => readTitle(text, TODAY, { keep })

afterEach(() => i18n.changeLanguage('en'))

describe('readTitle in Chinese and Japanese', () => {
  it.each([
    // at the end
    ['开会 明天', '开会', '2026-12-29'],
    ['给导师发邮件 周五', '给导师发邮件', '2027-01-01'],
    ['跑消融实验，下周三', '跑消融实验', '2027-01-06'],
    ['查看结果 3天后', '查看结果', '2026-12-31'],
    ['查看结果　３天后', '查看结果', '2026-12-31'],
    ['写总结 月底', '写总结', '2026-12-31'],
    ['订会议室 1月15日', '订会议室', '2027-01-15'],
    ['call Ann 明天', 'call Ann', '2026-12-29'],
    ['和导师讨论 fri', '和导师讨论', '2027-01-01'],
    ['寫報告 後天', '寫報告', '2026-12-30'],
    ['準備投影片 下週三', '準備投影片', '2027-01-06'],
    ['論文を読む 明日', '論文を読む', '2026-12-29'],
    ['ゼミの準備 金曜', 'ゼミの準備', '2027-01-01'],
    ['先生に相談 来週水曜', '先生に相談', '2027-01-06'],
    ['実験結果を確認 3日後', '実験結果を確認', '2026-12-31'],
    // at the start
    ['明天 开会', '开会', '2026-12-29'],
    ['明天 和导师开会', '和导师开会', '2026-12-29'],
    ['周五，交水电费', '交水电费', '2027-01-01'],
    ['週五 組會', '組會', '2027-01-01'],
    ['明日 論文を読む', '論文を読む', '2026-12-29'],
    ['明日 はんだ付け', 'はんだ付け', '2026-12-29'],
    ['来週水曜 学会の申し込み', '学会の申し込み', '2027-01-06'],
    // with its time, which Rust reads off the start
    ['明天下午3点 组会', '下午3点 组会', '2026-12-29'],
    ['周五14:00-15:00 组会', '14:00-15:00 组会', '2027-01-01'],
    ['明日午後3時 ゼミ', '午後3時 ゼミ', '2026-12-29'],
    ['明天 下午3点 组会', '下午3点 组会', '2026-12-29'],
  ])('plans %s', (text, title, doOn) => {
    expect(read(text)).toMatchObject({ title, doOn, due: null })
  })

  it.each([
    ['交报告 周五前', '交报告', '2027-01-01'],
    ['交报告 周五之前', '交报告', '2027-01-01'],
    ['交报告，截止周五', '交报告', '2027-01-01'],
    ['交报告 截止 1月15日', '交报告', '2027-01-15'],
    ['交报告 明天前', '交报告', '2026-12-29'],
    ['改论文 due 周五', '改论文', '2027-01-01'],
    ['周五前 交报告', '交报告', '2027-01-01'],
    ['月底前 交报告', '交报告', '2026-12-31'],
    ['交報告 週五前', '交報告', '2027-01-01'],
    ['レポート提出 金曜まで', 'レポート提出', '2027-01-01'],
    ['レポート提出 1月15日までに', 'レポート提出', '2027-01-15'],
    ['レポート提出 〆切 金曜', 'レポート提出', '2027-01-01'],
    ['月末まで レポート提出', 'レポート提出', '2026-12-31'],
  ])('reads until when in %s', (text, title, due) => {
    expect(read(text)).toMatchObject({ title, due, doOn: null })
  })

  it.each([
    ['画图 2小时', '画图', '2小时'],
    ['画图 1个半小时', '画图', '1个半小时'],
    ['画图 半小时', '画图', '半小时'],
    ['畫圖 45分鐘', '畫圖', '45分鐘'],
    ['図を描く 1時間半', '図を描く', '1時間半'],
    ['図を描く 1時間30分', '図を描く', '1時間30分'],
  ])('reads how long in %s', (text, title, estimate) => {
    expect(read(text)).toMatchObject({ title, estimate, doOn: null })
  })

  it('reads both, in either order', () => {
    const both = { title: '画图', doOn: '2026-12-29', estimate: '2小时' }
    expect(read('画图 明天 2小时')).toMatchObject(both)
    expect(read('画图 2小时 明天')).toMatchObject(both)
    expect(read('明天 画图 2小时')).toMatchObject(both)
    expect(read('画图 2h 明天')).toMatchObject({ ...both, estimate: '2h' })
  })

  it('takes "30分" for minutes only in Japanese', async () => {
    expect(read('英语考试 30分').estimate).toBeNull()
    await i18n.changeLanguage('ja')
    expect(read('論文を読む 30分').estimate).toBe('30分')
  })

  it.each([
    // simplified Chinese
    '明天',
    '周五前',
    '整理周五组会记录',
    '准备明天的报告',
    '明天开会', // nothing sets it apart
    '周五组会',
    '下周三交报告',
    '看完《后天》写影评',
    '写影评 《后天》',
    '复现 明日方舟 的检测算法',
    '每 周五',
    '交周报 每周五',
    '材料准备到 周五',
    '周四 和 周五 开会',
    '明天 的安排',
    '月底 总结',
    '年末 考核',
    '样品 3号',
    '讨论 下周',
    '总结 3天前',
    '讨论 1月',
    '数据截止 2025',
    '3天后再看结果',
    '统计昨天的能耗',
    '补记录 昨天',
    '跑步大约 2小时',
    '采样间隔不到 2小时',
    '每天 2小时',
    '2小时 精通 PyTorch',
    '读三体 第三遍',
    '会议在 1月15日',
    '发烧 38度半',
    // traditional Chinese
    '整理週五組會紀錄',
    '準備明天的報告',
    '後天性免疫的文獻',
    '下週三的會議室',
    '每天 2小時',
    // Japanese
    '明日香の論文を読む',
    '論文を読む 明日香',
    '明日の準備',
    '明日 の準備',
    '金曜ゼミの資料',
    '金曜ロードショーを録画',
    '水曜どうでしょう',
    '来週の予定を立てる',
    '毎週 金曜',
    'ゼミは 金曜',
    '年末 調整',
    '月末 処理',
    '合宿 3日',
    '3日後の結果を見る',
    '1月15日付の書類',
    '今日 から始める',
    '材料 金',
    '毎日 2時間',
    '2時間ドラマの分析',
    // English
    'read 明日 paper group',
    'slides for 明天',
  ])('leaves %s alone', title => {
    expect(read(title)).toMatchObject({
      title,
      doOn: null,
      due: null,
      estimate: null,
    })
  })

  it('keeps in the title what the user put back', () => {
    expect(read('周五 组会记录', ['周五']).title).toBe('周五 组会记录')
    expect(read('开会 明天', ['明天']).title).toBe('开会 明天')
  })
})
