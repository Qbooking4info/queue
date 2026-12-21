// Care adherence, readings and the floating prompt.
//
// Deliberately NOT re-exported from components/q: ReadingTrend imports
// react-native-svg, which the hospital and ambulance apps do not carry. A
// barrel that pulled it into the q kit would break their builds for a component
// neither of them renders. Screens import from here directly.
export { AdherenceChart, AdherenceLegend } from './AdherenceChart'
export { ReadingEntry, emptyReading, type ReadingValue } from './ReadingEntry'
export { ReadingTrend } from './ReadingTrend'
export { FloatingPrompts } from './FloatingPrompts'
export { RecordTaskSheet, type RecordableTask } from './RecordTaskSheet'
