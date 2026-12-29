/** Arranges a large graph beside the window, which stays quick meanwhile. */
import { arrange, type ToArrange } from './arrange'

onmessage = (e: MessageEvent<ToArrange>) => postMessage(arrange(e.data))
