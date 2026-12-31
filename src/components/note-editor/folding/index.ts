/**
 * Folding a section by its heading: `folds.ts` what is folded and what opens
 * it, `draw.ts` how it looks, `commands.ts` keys and "Fold all".
 */
import type { Extension } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { foldKeys } from './commands'
import { foldLook } from './draw'
import { folds } from './folds'
import './folding.css'

export const folding: Extension = [folds, foldLook, keymap.of(foldKeys)]
