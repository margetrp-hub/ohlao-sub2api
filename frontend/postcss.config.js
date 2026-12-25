import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import fontScale from './src/ui/pearl/font-scale.cjs'
import flattenSelectorBuckets from './src/ui/pearl/flatten-selector-buckets.cjs'
export default { plugins: [tailwindcss(), autoprefixer(), fontScale(), flattenSelectorBuckets()] }
