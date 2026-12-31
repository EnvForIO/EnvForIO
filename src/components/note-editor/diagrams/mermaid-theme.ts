/**
 * Our colours in Mermaid's words. Every kind of diagram has names of its own
 * for what is a fill, a line or a text; those that Mermaid does not derive
 * well from the first few are set here. Fills of data are as strong as the
 * text on them allows (`fillUnder`).
 */
import { brighter, fillUnder, mix } from './colors'
import type { DiagramTheme } from './drawing'

const SLOTS = 12 // Mermaid's palettes have twelve entries, git's eight

/** `name0: value(0)`, `name1: value(1)`, … */
function slots(
  name: string,
  value: (i: number) => string,
  first = 0,
  last = SLOTS - 1
): Record<string, string> {
  const found: Record<string, string> = {}
  for (let i = first; i <= last; i++) found[`${name}${i}`] = value(i - first)
  return found
}

/** Sankey diagrams take their colours from no theme: d3's ten, in this order. */
const SANKEY =
  '4e79a7 f28e2c e15759 76b7b2 59a14f edc949 af7aa1 ff9da7 9c755f bab0ab'

/** Fills of data, as strong as the text on them allows, and pale ones. */
function fillsOf({ text, background, isDark, data, line }: DiagramTheme) {
  const solid = (i: number) => data[i % data.length] ?? line
  const under = (share: number) => (i: number) =>
    fillUnder(text, solid(i), background, share)
  return { solid, fill: under(isDark ? 0.5 : 0.45), tint: under(0.2) }
}

const HEX = /#[\da-f]{6}\b/gi

/** Mermaid gives these colours of its own, whatever the theme says. */
export function inOurColors(svg: string, theme: DiagramTheme): string {
  const { solid, fill, tint } = fillsOf(theme)
  const ours = new Map(SANKEY.split(' ').map((hex, i) => [`#${hex}`, solid(i)]))
  // What happened in a timeline stands on its period's colour, a fifth
  // brighter: pale blue turns glaring.
  theme.data.forEach((_, i) => ours.set(brighter(fill(i)), tint(i)))
  return svg.replace(HEX, hex => ours.get(hex.toLowerCase()) ?? hex)
}

export function variablesOf(
  theme: DiagramTheme,
  isMindMap = false
): Record<string, unknown> {
  const { background, text, line, box, boxText, group, border, late } = theme
  const { solid, fill, tint } = fillsOf(theme)
  const lateFill = fillUnder(text, late, background, 0.25)
  const lines = {
    lineColor: line,
    arrowheadColor: line,
    defaultLinkColor: line,
    softBorder: border,
    frameBorder: border,
  }
  return {
    darkMode: theme.isDark,
    fontFamily: theme.font,
    fontSize: '14px',
    background,
    canvasBkg: background,
    dropShadow: 'none',
    useGradient: false,
    ...lines,

    // Boxes, groups and what is said beside them.
    primaryColor: box,
    primaryTextColor: boxText,
    primaryBorderColor: mix(box, line, 0.35),
    secondaryColor: group,
    secondaryTextColor: text,
    secondaryBorderColor: border,
    tertiaryColor: group,
    tertiaryTextColor: text,
    tertiaryBorderColor: border,
    textColor: text,
    titleColor: text,
    headingTextColor: text,
    mainBkg: box,
    nodeBorder: mix(box, line, 0.35),
    nodeTextColor: boxText,
    clusterBkg: group,
    clusterBorder: border,
    nestedBkg: group,
    edgeLabelBackground: background,
    noteBkgColor: tint(3),
    noteTextColor: text,
    noteBorderColor: mix(background, solid(3), 0.6),
    errorBkgColor: lateFill,
    errorTextColor: text,
    badgeBkg: group,
    badgeTextColor: text,
    calloutBkg: box,
    calloutTextColor: boxText,
    calloutBorder: mix(box, line, 0.35),
    canvasTextColor: text,
    canvasLineColor: line,
    canvasItemBkg: box,
    canvasNodeBkg: box,
    linkInkColor: text,
    lineTextColor: background,
    linkLabelBkg: background,
    rowBkg: background,
    rowAltBkg: group,

    // Palettes.
    scaleLabelColor: text,
    seriesTextColor: text,
    cScale: Array.from({ length: SLOTS }, (_, i) => fill(i)),
    cScaleInv: Array.from({ length: SLOTS }, (_, i) => solid(i)),
    cScaleLabel: Array.from({ length: SLOTS }, () => text),
    seriesColorArray: Array.from({ length: 20 }, (_, i) => fill(i)),
    plotColorArray: Array.from({ length: 10 }, (_, i) => solid(i)),
    // Empty: not each box or group in a colour of its own. A mind map draws
    // its branches in ours only if there are any.
    borderColorArray: isMindMap ? [mix(box, line, 0.35)] : [],
    bkgColorArray: isMindMap ? [box] : [],
    git: Array.from({ length: 8 }, (_, i) => solid(i)),
    gitInv: Array.from({ length: 8 }, () => background),
    gitBranchLabel: Array.from({ length: 8 }, () => text),

    // Sequence.
    actorBkg: box,
    actorBorder: mix(box, line, 0.35),
    actorTextColor: boxText,
    actorLineColor: border,
    signalColor: line,
    signalTextColor: text,
    labelBoxBkgColor: group,
    labelBoxBorderColor: border,
    labelTextColor: text,
    loopTextColor: text,
    activationBkgColor: mix(box, line, 0.2),
    activationBorderColor: line,
    sequenceNumberColor: background,
    rectBkgColor: group,

    // Classes, states, entities.
    classText: boxText,
    stateBkg: box,
    stateLabelColor: boxText,
    compositeBackground: background,
    compositeTitleBackground: group,
    compositeTitleColor: text,
    altBackground: group,
    transitionColor: line,
    transitionLabelColor: text,
    rowOdd: background,
    rowEven: group,
    erRowOddTextColor: text,
    erRowEvenTextColor: text,

    // Gantt.
    sectionBkgColor: group,
    altSectionBkgColor: background,
    sectionBkgColor2: group,
    excludeBkgColor: group,
    gridColor: border,
    todayLineColor: late,
    vertLineColor: line,
    taskBkgColor: box,
    taskBorderColor: mix(box, line, 0.35),
    taskTextColor: boxText,
    taskTextOutsideColor: text,
    taskTextDarkColor: text,
    activeTaskBkgColor: fill(0),
    activeTaskBorderColor: solid(0),
    doneTaskBkgColor: group,
    doneTaskBorderColor: border,
    critBkgColor: lateFill,
    critBorderColor: late,
    critTextColor: text,

    // Pie.
    ...slots('pie', fill, 1, 12),
    ...slots('pieStroke', solid, 1, 12),
    pieStrokeColor: background,
    pieStrokeWidth: '2px',
    pieOuterStrokeWidth: '0px',
    pieOpacity: 1,
    pieTitleTextColor: text,
    pieSectionTextColor: text,
    pieLegendTextColor: text,

    // Mind maps, timelines, boards, treemaps.
    ...slots('mindmapSectionFill', fill, 1, 11),
    ...slots('mindmapSectionBorder', solid, 1, 11),
    timelineTintedBoxes: false,
    ...slots('timelineSlotFill', fill),
    ...slots('timelineSlotBorder', solid),
    ...slots('kanbanColumn', tint),
    ...slots('kanbanColumnLabel', () => text),
    ...slots('kanbanColumnStroke', solid),
    ...slots('cScalePeer', solid),
    ...slots('cScaleLeafLabel', () => text),
    ...slots('treemapSectionFill', tint),
    ...slots('treemapLeafFill', fill),
    ...slots('packetBlockFill', tint),
    ...slots('packetBlockStroke', solid),
    ...slots('fillType', fill, 0, 7),
    ...slots('actor', solid, 0, 5),
    faceColor: solid(3),

    // Quadrants and charts.
    quadrant1Fill: group,
    quadrant2Fill: background,
    quadrant3Fill: group,
    quadrant4Fill: background,
    quadrant1TextFill: text,
    quadrant2TextFill: text,
    quadrant3TextFill: text,
    quadrant4TextFill: text,
    quadrantPointFill: solid(0),
    quadrantPointTextFill: text,
    quadrantXAxisTextFill: text,
    quadrantYAxisTextFill: text,
    quadrantInternalBorderStrokeFill: border,
    quadrantExternalBorderStrokeFill: border,
    quadrantTitleFill: text,
    xyChart: {
      backgroundColor: background,
      titleColor: text,
      dataLabelColor: text,
      dataLabelOutsideColor: text,
      legendTextColor: text,
      xAxisTitleColor: text,
      xAxisLabelColor: text,
      xAxisTickColor: border,
      xAxisLineColor: line,
      yAxisTitleColor: text,
      yAxisLabelColor: text,
      yAxisTickColor: border,
      yAxisLineColor: line,
      plotColorPalette: theme.data.join(', '),
    },
    radar: { axisColor: line, graticuleColor: border },

    // Git.
    commitLabelColor: text,
    commitLabelBackground: group,
    tagLabelColor: boxText,
    tagLabelBackground: box,
    tagLabelBorder: mix(box, line, 0.35),
    commitLineColor: border,
    gitPaletteColors: true,
    gitNodeColors: true,
    ...slots('gitBranchLabelBkg', i => fill(i + 1), 1, 7),
  }
}
