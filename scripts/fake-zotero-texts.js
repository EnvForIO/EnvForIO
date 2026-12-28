/**
 * The texts and highlights of the made-up Zotero (`fake-zotero.js`): what
 * its PDFs say, with the lines, cut words, page breaks, running heads and
 * reference lists that real ones have. All of it is invented.
 */

const FILLER =
  `Large structures reach the required confidence after a few hundred steps, and their share of the pseudo labels grows quickly.
The student then learns to call them background, and the teacher follows.
We train with a batch of four labelled and four unlabelled volumes on one card.
Each volume is resampled to a spacing of 1.0 mm and cropped to 96 by 96 by 96 voxels.
The learning rate starts at 0.01 and falls with a polynomial schedule, cf. Sec. 3.2.
All results are the mean of three seeds, resp. five for the smallest split.
This agrees with earlier findings (Okafor and Brandt, 2023).
In contrast, a fixed ratio of labels keeps the balance between classes.
Annotating one abdominal scan takes an expert approx. 40 minutes.
The encoder is pre-trained on natural images and frozen for the first epochs.
We report the Dice score and the average surface distance in mm.
The difference is significant at the 0.05 level (paired t-test).
As shown in Fig. 3, errors gather at the boundary between liver and stomach.
Data augmentation follows Isensee et al. (2021) without changes.
Our code builds on a public framework and will be released.
The teacher is an exponential moving average of the student, with a decay of 0.99.
Both networks see the same crop under different noise.
Uncertainty is highest where two organs touch and contrast is low.`.split('\n')

const TELLING =
  `A single confidence threshold removes nearly every pixel of small organs in the first epochs.
We lower the threshold for small classes until coverage is equal across organs.
The choice of threshold matters most for organs with a small volume, where few voxels are labelled.
No threshold was tuned for the small organs, which we leave to future work.
With one threshold for all classes, small organs such as the adrenal glands vanish from the pseudo labels.
A threshold per class recovers the pancreas but hurts the liver by 0.4 points.
Entropy weighting keeps uncertain pixels in the loss instead of dropping them.
Weighting the loss by entropy makes the hard threshold unnecessary.
Calibrated confidences make the threshold easier to set.
Small organs profit most from a boundary-aware loss.`.split('\n')

const HEADS =
  '1 Introduction|2 Related work|3 Method|4 Experiments|5 Discussion'
const PAGES = 9

/** One paragraph in lines of about 90 letters, words cut at some ends. */
function lines(text, next) {
  const out = []
  let line = ''
  for (const word of text.split(' ')) {
    if (line.length + word.length < 88) {
      line += (line ? ' ' : '') + word
      continue
    }
    if (/^[a-z]{9,}$/.test(word) && next() < 0.6) {
      out.push(`${line} ${word.slice(0, 5)}-`)
      line = word.slice(5)
    } else {
      out.push(line)
      line = word
    }
  }
  return [...out, line]
}

/** The text of a paper: `n` picks what it says, `next` is its own dice. */
export function textOf(item, n, others, next) {
  const pick = list => list[Math.floor(next() * list.length)]
  const { title, creators, date } = item.data
  const names = creators.map(c => c.lastName ?? c.name)
  const running = `${names[0] ?? 'Anonymous'}${names.length > 1 ? ' et al.' : ''}`
  // Two in five say something about what the owner's test looks for.
  // None of the real papers: they never said this.
  const says = n > 25 && n % 5 < 2 ? [n % 10, (n * 7 + 3) % 10] : []
  const pages = []
  for (let page = 1; page <= PAGES; page++) {
    const body = [running, `${page}`]
    if (page === 1) body.push(...lines(title, next), names.join(', '), '')
    const head = HEADS.split('|')[Math.floor(page / 2)]
    if (page % 2 === 0 || page === 1) body.push(head)
    for (let p = 0; p < 4; p++) {
      const sentences = Array.from({ length: 5 }, () => pick(FILLER))
      if (p === 1 && (page === 2 || page === 4) && says.length > 0)
        sentences[2] = TELLING[says[page / 2 - 1]]
      body.push(...lines(sentences.join(' '), next), '')
    }
    pages.push(body.join('\n'))
  }
  const cited = Array.from({ length: 12 }, () => pick(others).data)
  const list = cited.map(
    (c, i) =>
      `[${i + 1}] ${c.creators.map(a => a.lastName ?? a.name).join(', ')}. ${c.title}. ${c.date}.`
  )
  pages[PAGES - 1] = [running, `${PAGES}`, 'References', ...list].join('\n')
  return {
    content: pages.join('\f'),
    indexedPages: PAGES,
    totalPages: PAGES,
    date,
  }
}

/** Highlights on what the first papers say, some with a comment. */
export function highlightsOf(papers, by) {
  const comments = ['Same as in our seed 2', '', 'Compare with ours', '', '']
  return papers.flatMap(({ key, n }, i) => {
    if (n % 5 > 1) return []
    const text = TELLING[n % 10]
    return [
      {
        key: `HH${key.slice(2)}`,
        version: 1,
        library: { type: 'user', id: 42, name: 'made up' },
        meta: { createdByUser: { id: by } },
        data: {
          key: `HH${key.slice(2)}`,
          parentItem: key,
          itemType: 'annotation',
          annotationType: 'highlight',
          annotationText: text,
          annotationComment: comments[i % comments.length],
          annotationColor: '#ffd400',
          annotationPageLabel: String(1200 + 2),
          annotationPosition: JSON.stringify({ pageIndex: 1, rects: [] }),
          dateAdded: new Date(Date.UTC(2026, 10, 12 - i)).toISOString(),
        },
      },
    ]
  })
}
