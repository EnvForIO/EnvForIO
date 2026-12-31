/// <reference types="vite/client" />
import { expect, it } from 'vitest'
import { isEventName } from './event-names'

it.each([
  ['Reviews', 'Poster', 'talk in Vienna', 'Conference'],
  ['海报', '海报展示', '大会', '会议', '审稿意见', '报告', '录用通知'],
  ['大会 ACL 2027', '会议（维也纳）', '审稿意见公布'],
  ['海報', '會議', '研討會', '審查意見', '發表', '口頭報告'],
  ['ポスター', 'ポスター発表', '開催', '学会', '査読結果', '発表', '開催日'],
])('knows what only happens on its day: %s, %s, …', (...names) => {
  expect(names.filter(name => !isEventName(name))).toEqual([])
})

it('leaves what has to be ready by its day a deadline', () => {
  const names = [
    'Copyright form',
    'Slides',
    '海报提交',
    '提交海报',
    '海报 打印',
    '会议注册',
    '报告幻灯片',
    '版权转让表',
    '海報上傳',
    '會議註冊',
    '著作權同意書',
    'ポスター提出',
    '発表スライド',
    '学会参加登録',
    '著作権譲渡書',
  ]
  expect(names.filter(isEventName)).toEqual([])
})

// Those the form offers, in every language there is a file of.
const files = import.meta.glob<Record<string, string>>(
  ['../../../locales/*.json', '!**/languages.json'],
  { import: 'default', eager: true }
)
it.each(Object.entries(files))('knows the offered ones in %s', (_, texts) => {
  const offered = ['reviews', 'presentation'].flatMap(
    key => texts[`submissions.paper.date.${key}`] ?? []
  )
  expect(offered.filter(name => !isEventName(name))).toEqual([])
})
