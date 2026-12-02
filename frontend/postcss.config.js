import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import fontScale from './src/ui/pearl/font-scale.cjs'
export default { plugins: [tailwindcss(), autoprefixer(), fontScale()] }
