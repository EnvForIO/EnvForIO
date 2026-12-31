/**
 * Names of what happens on a day, not of what has to be ready by then:
 * "Poster", "大会", "ポスター発表". Such a date is never late. The user types
 * them, in any language whatever the interface has.
 *
 * In English the first word decides ("Talk in Vienna"). Chinese and Japanese
 * put what is to be done behind it, "海报" and "海报提交", so there the whole
 * name has to be known; a year or a place may follow.
 */
const ENGLISH =
  /^(reviews?|decisions?|notification|presentation|talk|poster|conference)\b/i

const HAN = [
  // reviews and decisions come out
  '审稿意见|审稿结果|评审意见|评审结果|审查意见|审查结果|審查意見|審查結果|評審意見|評審結果|査読結果|査読',
  '录用通知|錄用通知|接受通知|通知|结果通知|結果通知|結果|结果|决定|決定|判定|採否|採否通知|採択通知',
  // one's own part
  '口头报告|口頭報告|大会报告|大會報告|报告|報告|演讲|演講|讲演|講演|口头发表|发表|口頭發表|發表|口頭発表|発表|プレゼン',
  '海报|海報|壁报|壁報|ポスター',
  // the conference
  '大会|大會|会议|會議|研讨会|研討會|年会|年會|学会|學會|学術大会|国際会議|開催|会期|會期|シンポジウム|ワークショップ',
].join('|')
const MORE =
  '展示|报告|報告|演讲|发表|發表|発表|セッション|公布|発表日|开幕|開幕|开始|開始|开放|開催|当天|當天|当日|初日|日|日期|日程'
const EAST = new RegExp(
  `^(?:${HAN})(?:${MORE})?(?:\\s*(?:[\\dA-Za-z(（「].*)?)$`,
  'i'
)

export const isEventName = (name: string): boolean =>
  ENGLISH.test(name) || EAST.test(name.trim())
