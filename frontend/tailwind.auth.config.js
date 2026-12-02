import shared from './tailwind.config.js'

// Same tokens and rules; only the utility scan differs for the auth entry.
export default {
  ...shared,
  content: [
    './index.html',
    './src/views/auth/**/*.vue',
    './src/components/auth/**/*.vue',
    './src/components/icons/**/*.vue',
    './src/components/common/LocaleSwitcher.vue',
    './src/components/{CaptchaChallenge,TurnstileWidget,TencentCaptchaGate,AliyunCaptchaWidget}.vue',
    './src/ui/pearl/components/{auth,brand,feedback}/**/*.{vue,ts}',
    './src/ui/pearl/components/header/PearlAuthLayout.vue',
    './src/ui/pearl/components/PearlAppearance.vue',
    './src/ui/pearl/components/primitives/PearlTypewriter.vue',
    './src/ui/pearl/motion/*.vue',
  ],
}
