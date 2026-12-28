/**
 * A made-up Zotero 10 for trying the Library without anyone's real one:
 * answers like its local interface, with 650 papers and 7 files without
 * details in 39 nested collections, and three groups: a large one, one that
 * has some of the same papers, and one that cannot be read. The known papers
 * are real, the rest is invented, also what they say (`fake-zotero-texts.js`).
 *
 *   node scripts/fake-zotero.js [port] [items]      default 23219 650
 *
 * Then build with `--features test-zotero` and start EnvForIO with
 * ENVFORIO_TEST_ZOTERO=http://127.0.0.1:23219. Never on 23119: that is Zotero.
 *
 * GET /fake?state=ready|off|old|slow|hang|other sets how it answers;
 * GET /fake?broken=no makes the third group readable;
 * GET /fake?change=1 adds, changes and removes a few papers;
 * GET /fake says how it was set and which requests came.
 */
import { createServer } from 'node:http'
import { pathToFileURL, URL } from 'node:url'
import { highlightsOf, textOf } from './fake-zotero-texts.js'

// Always the same library: a small seeded generator (mulberry32).
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// title | authors | year | venue | DOI or arXiv id
const KNOWN =
  `Attention Is All You Need|Ashish Vaswani, Noam Shazeer, Niki Parmar, Jakob Uszkoreit, Llion Jones, Aidan N. Gomez, Łukasz Kaiser, Illia Polosukhin|2017|Advances in Neural Information Processing Systems|1706.03762
Deep Residual Learning for Image Recognition|Kaiming He, Xiangyu Zhang, Shaoqing Ren, Jian Sun|2016|IEEE Conference on Computer Vision and Pattern Recognition|10.1109/CVPR.2016.90
U-Net: Convolutional Networks for Biomedical Image Segmentation|Olaf Ronneberger, Philipp Fischer, Thomas Brox|2015|MICCAI|10.1007/978-3-319-24574-4_28
Adam: A Method for Stochastic Optimization|Diederik P. Kingma, Jimmy Ba|2015|International Conference on Learning Representations|1412.6980
BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding|Jacob Devlin, Ming-Wei Chang, Kenton Lee, Kristina Toutanova|2019|NAACL|1810.04805
An Image is Worth 16x16 Words: Transformers for Image Recognition at Scale|Alexey Dosovitskiy, Lucas Beyer, Alexander Kolesnikov|2021|International Conference on Learning Representations|2010.11929
Denoising Diffusion Probabilistic Models|Jonathan Ho, Ajay Jain, Pieter Abbeel|2020|Advances in Neural Information Processing Systems|2006.11239
Highly accurate protein structure prediction with AlphaFold|John Jumper, Richard Evans, Alexander Pritzel, Tim Green, Michael Figurnov|2021|Nature|10.1038/s41586-021-03819-2
Deep learning|Yann LeCun, Yoshua Bengio, Geoffrey Hinton|2015|Nature|10.1038/nature14539
Long Short-Term Memory|Sepp Hochreiter, Jürgen Schmidhuber|1997|Neural Computation|10.1162/neco.1997.9.8.1735
Learning Transferable Visual Models From Natural Language Supervision|Alec Radford, Jong Wook Kim, Chris Hallacy|2021|International Conference on Machine Learning|2103.00020
Segment Anything|Alexander Kirillov, Eric Mintun, Nikhila Ravi|2023|IEEE International Conference on Computer Vision|2304.02643
Mean teachers are better role models: Weight-averaged consistency targets improve semi-supervised deep learning results|Antti Tarvainen, Harri Valpola|2017|Advances in Neural Information Processing Systems|1703.01780
nnU-Net: a self-configuring method for deep learning-based biomedical image segmentation|Fabian Isensee, Paul F. Jaeger, Simon A. A. Kohl, Jens Petersen, Klaus H. Maier-Hein|2021|Nature Methods|10.1038/s41592-020-01008-z
Dropout as a Bayesian Approximation: Representing Model Uncertainty in Deep Learning|Yarin Gal, Zoubin Ghahramani|2016|International Conference on Machine Learning|1506.02142
Generative Adversarial Nets|Ian J. Goodfellow, Jean Pouget-Abadie, Mehdi Mirza|2014|Advances in Neural Information Processing Systems|1406.2661
Mastering the game of Go with deep neural networks and tree search|David Silver, Aja Huang, Chris J. Maddison|2016|Nature|10.1038/nature16961
Batch Normalization: Accelerating Deep Network Training by Reducing Internal Covariate Shift|Sergey Ioffe, Christian Szegedy|2015|International Conference on Machine Learning|1502.03167
LoRA: Low-Rank Adaptation of Large Language Models|Edward J. Hu, Yelong Shen, Phillip Wallis|2022|International Conference on Learning Representations|2106.09685
Scaling Laws for Neural Language Models|Jared Kaplan, Sam McCandlish, Tom Henighan|2020|arXiv|2001.08361
A Mathematical Theory of Communication|Claude E. Shannon|1948|Bell System Technical Journal|10.1002/j.1538-7305.1948.tb01338.x
Observation of Gravitational Waves from a Binary Black Hole Merger|+200 B. P. Abbott, R. Abbott, T. D. Abbott|2016|Physical Review Letters|10.1103/PhysRevLett.116.061102
Observation of a new particle in the search for the Standard Model Higgs boson with the ATLAS detector at the LHC|+200 G. Aad, T. Abajyan, B. Abbott|2012|Physics Letters B|10.1016/j.physletb.2012.08.020
机器学习|周志华|2016|清华大学出版社|
统计学习方法|李航|2012|清华大学出版社|
深度学习研究综述|孙志军, 薛磊, 许阳明, 王正|2012|计算机应用研究|`
    .split('\n')
    .map(line => line.split('|'))

const GIVEN =
  'Mei Jonas Aisha Lukas Yuki Sofía Daniel Priya Tomás Ingrid Wei Fatima Noah Elena Hiroshi Clara Omar Anna Rui Léa'.split(
    ' '
  )
const FAMILY =
  'Zhang Müller Rossi Okafor Tanaka García Novák Patel Lindqvist Chen Haddad Dubois Kowalski Silva Nguyen Schäfer Ivanova Brown Li Andersen'.split(
    ' '
  )
const WHAT =
  'Uncertainty estimation|Pseudo labelling|Domain adaptation|Contrastive pre-training|Test-time adaptation|Prompt tuning|Active learning|Knowledge distillation|Boundary refinement|Calibration|Self-supervised learning|Few-shot learning|Consistency regularization|Federated learning|Shape priors|Data augmentation'.split(
    '|'
  )
const FOR =
  'small organ segmentation|ultrasound video|histopathology slides|retinal fundus images|cardiac MRI|chest radiographs|3D point clouds|long-tailed recognition|low-dose CT|brain tumour detection|remote sensing|cell tracking|dense prediction|clinical notes'.split(
    '|'
  )
const HOW =
  'with frozen encoders|under label noise|without source data|from sparse annotations|at scale|: a systematic review|using optimal transport|via entropy minimization|with limited memory|across hospitals'.split(
    '|'
  )
const CHINESE =
  '基于深度学习的医学图像分割方法|半监督学习中的伪标签质量评估|面向小样本场景的提示学习|多中心数据的域自适应研究|超声视频中的病灶检测'.split(
    '|'
  )
const VENUES =
  'Medical Image Analysis|IEEE Transactions on Medical Imaging|MICCAI|IEEE Conference on Computer Vision and Pattern Recognition|Nature Machine Intelligence|Pattern Recognition|International Conference on Learning Representations|NeuroImage|Radiology'.split(
    '|'
  )
// Two spaces under the one it is in. 39 in all.
const COLLECTIONS = `Thesis
  1 Introduction
  2 Background
    Segmentation
    Uncertainty
  3 Pseudo labels
    Teacher and student
    Noise
  4 Test-time adaptation
  5 Discussion
Methods
  Transformers
    Vision
    Language
  Convolutional networks
  Diffusion models
  Optimization
  Semi-supervised
  Foundation models and everything that builds on them
Datasets
  Abdominal CT
  Ultrasound
  Cardiac MRI
Statistics
  Calibration
  Bayesian methods
Reading group
  2024
  2025
  2026
Reviews I promised
  Medical Image Analysis
  MICCAI
Teaching
  Machine learning
  机器学习课程
Physics
Writing advice
To sort`.split('\n')

const LETTERS = 'ABCDEFGHIJKLMNPQRSTUVWXYZ23456789'
const keyOf = (prefix, n) => {
  let key = ''
  for (let i = 0; i < 6; i++, n = Math.floor(n / LETTERS.length))
    key = LETTERS[n % LETTERS.length] + key
  return prefix + key
}

function collections() {
  const path = []
  return COLLECTIONS.map((line, i) => {
    const depth = line.search(/\S/) / 2
    const key = keyOf('CC', i)
    path[depth] = key
    return {
      key,
      data: {
        key,
        name: line.trim(),
        parentCollection: depth === 0 ? false : path[depth - 1],
      },
    }
  })
}

const creator = name => {
  const at = name.lastIndexOf(' ')
  return at < 0
    ? { creatorType: 'author', name }
    : {
        creatorType: 'author',
        firstName: name.slice(0, at),
        lastName: name.slice(at + 1),
      }
}

function item(n, inCollections, next) {
  const pick = list => list[Math.floor(next() * list.length)]
  const person = () => `${pick(GIVEN)} ${pick(FAMILY)}`
  const people = count => Array.from({ length: count }, person)
  let [title, authors, year, venue, id] = KNOWN[n] ?? []
  if (title) {
    const many = authors.startsWith('+200 ')
    authors = authors.replace('+200 ', '').split(', ')
    if (many) authors.push(...people(197))
  } else {
    title =
      next() < 0.04
        ? `${pick(CHINESE)}（${n}）`
        : `${pick(WHAT)} for ${pick(FOR)} ${pick(HOW)}`.replace(' :', ':')
    authors = people(1 + Math.floor(next() * 7))
    year = String(2008 + Math.floor(next() * 19))
    venue = pick(VENUES)
    const kind = next()
    // 18 in 100 have no identifier at all.
    id =
      kind < 0.5
        ? `10.1016/j.fake.${year}.${100000 + n}`
        : kind < 0.82
          ? `${String(year).slice(2)}01.${10000 + n}`
          : ''
  }
  const key = keyOf('AA', n)
  const isDoi = id.startsWith('10.')
  const cited = next() < 0.6
  const family = (authors[0] ?? '').split(' ').pop()
  return {
    key,
    version: 1,
    meta: { parsedDate: year },
    links:
      next() < 0.8
        ? {
            attachment: {
              href: `http://127.0.0.1/api/users/0/items/${keyOf('PP', n)}`,
              attachmentType: 'application/pdf',
            },
          }
        : {},
    data: {
      key,
      itemType: 'journalArticle',
      title,
      creators: authors.map(creator),
      date: year,
      publicationTitle: venue,
      DOI: isDoi ? id : '',
      url: id && !isDoi ? `https://arxiv.org/abs/${id}` : '',
      citationKey:
        cited && /^[\w-]+$/.test(family) ? `${family}${year}n${n}` : '',
      abstractNote:
        next() < 0.85
          ? `We study ${title.toLowerCase()}. Labels are scarce and costly, and models trained on few of them are confident where they should not be. We show that weighting each example by how sure the model is changes which mistakes it learns from.\n\nOn four public data sets this improves the mean score by 2.1 points, most of it on small and rare structures. Code and splits are available.`
          : '',
      dateAdded: new Date(Date.UTC(2026, 11, 20) - n * 36e5 * 31).toISOString(),
      collections: next() < 0.12 ? [] : [pick(inCollections).key],
    },
  }
}

/** What Zotero holds: collections and items as its interface sends them. */
export function library(size = 650) {
  const next = random(7)
  const all = collections()
  const items = Array.from({ length: size }, (_, n) => item(n, all, next))
  items[0].data.collections = [all[0].key, all[12].key] // in two at once
  // Dropped into Zotero without details, in one collection with papers.
  const files = [
    'Bishop - Pattern Recognition.pdf',
    'Murphy 2012.pdf',
    'scan0042.pdf',
  ]
  files.push(
    'MacKay - Information Theory.pdf',
    'Lecture notes.pdf',
    'Handbook.epub'
  )
  files.push('Course page.html')
  const types = {
    pdf: 'application/pdf',
    epub: 'application/epub+zip',
    html: 'text/html',
  }
  files.forEach((title, n) =>
    items.push({
      key: keyOf('FF', n),
      data: {
        key: keyOf('FF', n),
        itemType: 'attachment',
        linkMode: 'imported_file',
        title,
        filename: title,
        contentType: types[title.split('.').pop()],
        dateAdded: new Date(Date.UTC(2026, 11, 21, n)).toISOString(),
        collections: [all.find(c => c.data.name === 'Datasets').key],
      },
    })
  )
  items.push({ key: 'NTNTNTNT', data: { itemType: 'note', note: 'loose' } })
  return { collections: all, items }
}

/** Groups. Their keys are the same as in My Library, but of other papers. */
export function groups() {
  const next = random(11)
  const folders = names =>
    names.map((name, n) => {
      const key = keyOf('CC', n)
      return { key, data: { key, name, parentCollection: false } }
    })
  const papers = (from, count, all) =>
    Array.from({ length: count }, (_, n) => {
      const made = item(from + n, all, next)
      made.key = made.data.key = keyOf('AA', n)
      return made
    })
  const large = folders(['Benchmarks', 'Backbones', 'To discuss', 'Writing'])
  const shared = folders(['Week 1', 'Week 2 to 6: uncertainty and calibration'])
  return [
    {
      id: 4410021,
      name: 'Medical Imaging and Machine Learning Laboratory (all members)',
      collections: large,
      items: papers(20000, 1200, large),
    },
    {
      id: 5120777,
      name: 'Reading club',
      collections: shared,
      // The first 12 are the known papers of My Library.
      items: [...papers(0, 12, shared), ...papers(30000, 30, shared).slice(12)],
    },
    {
      id: 6001234,
      name: 'Joint grant proposal 2027 with Heidelberg and Kyoto',
      collections: [],
      items: papers(40000, 5, folders(['x'])),
      broken: true,
    },
  ]
}

// ---------------------------------------------------------------------------
// The server

function serve(port, size) {
  let state = 'ready'
  let version = 100
  let { collections: folders, items } = library(size)
  let changes = 0
  const shared = groups()
  const asked = []

  const change = () => {
    version++
    changes++
    const next = random(1000 + changes)
    const fresh = Array.from({ length: 12 }, (_, i) => {
      const made = item(100000 * changes + i, folders, next)
      made.data.dateAdded = new Date(Date.now() + i).toISOString()
      return made
    })
    const [, ...rest] = items.slice(30)
    items = [...items.slice(0, 30), ...rest, ...fresh]
    for (const i of [40, 41, 42]) items[i].data.title += ' (revised)'
  }

  const server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname === '/fake') {
      state = url.searchParams.get('state') ?? state
      if (url.searchParams.has('change')) change()
      if (url.searchParams.get('broken') === 'no') shared[2].broken = false
      response.end(JSON.stringify({ state, version, asked }))
      return
    }
    asked.push(`${request.method} ${request.url}`)
    if (state === 'hang') return // never an answer
    if (state === 'other') return void response.end('<h1>It works!</h1>')
    const head = {
      'X-Zotero-Version': '10.0.11',
      'Zotero-API-Version': '3',
      'Last-Modified-Version': String(version),
    }
    if (state === 'off') {
      response.writeHead(403, head)
      return void response.end('Local API is not enabled')
    }
    if (state !== 'old') head['Zotero-Server-ID'] = 'fake'
    if (url.pathname.endsWith('/groups')) {
      // As in 10.0.11, this list has no version.
      delete head['Last-Modified-Version']
      response.writeHead(200, head)
      const list = shared.map(({ id, name }) => ({ id, data: { id, name } }))
      return void response.end(JSON.stringify(list))
    }
    const group = shared.find(g =>
      url.pathname.startsWith(`/api/groups/${g.id}/`)
    )
    if (group?.broken) {
      response.writeHead(500, head)
      return void response.end('An error occurred')
    }
    const now = group ? 7 : version
    head['Last-Modified-Version'] = String(now)
    const known = Number(request.headers['if-modified-since-version'] ?? 0)
    if (known >= now) {
      response.writeHead(304, head)
      return void response.end()
    }
    const reply = body => {
      response.writeHead(200, { ...head, 'Content-Type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    const all = group?.items ?? items
    const texts = all.flatMap((one, n) => {
      const key = one.links?.attachment?.href.split('/').pop()
      return key ? [{ key, n, one }] : []
    })
    if (url.pathname.endsWith('/fulltext')) {
      const key = url.pathname.split('/items/')[1]?.split('/')[0]
      if (!key) return reply(Object.fromEntries(texts.map(t => [t.key, 1])))
      const found = texts.find(t => t.key === key)
      if (!found) {
        response.writeHead(404, head)
        return void response.end('Not found')
      }
      const papers = all.filter(one => one.data.creators)
      const text = textOf(found.one, found.n, papers, random(found.n + 1))
      return void setTimeout(reply, state === 'slow' ? 400 : 20, text)
    }
    if (url.searchParams.get('itemType') === 'annotation')
      return reply(highlightsOf(texts.slice(26, 90), group ? 7 : 42))
    const { items: papers, collections } = group ?? {
      items,
      collections: folders,
    }
    const body = url.pathname.endsWith('/items/top') ? papers : collections
    setTimeout(
      () => {
        response.writeHead(200, { ...head, 'Content-Type': 'application/json' })
        response.end(JSON.stringify(body))
      },
      state === 'slow' ? 4000 : 0
    )
  })
  server.listen(port, '127.0.0.1', () =>
    console.log(`fake Zotero with ${size} papers on http://127.0.0.1:${port}`)
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.argv[2] ?? 23219)
  if (port === 23119) throw new Error('23119 belongs to the real Zotero')
  serve(port, Number(process.argv[3] ?? 650))
}
