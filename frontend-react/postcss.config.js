import fontScale from './postcss/font-scale.cjs'
import flattenSelectorBuckets from './postcss/flatten-selector-buckets.cjs'

export default {
  plugins: [fontScale(), flattenSelectorBuckets()],
}
