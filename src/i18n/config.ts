/**
 * i18next with English in it. Another language is loaded when it is chosen
 * (`start.ts`); a text it does not have yet shows in English.
 */
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '../../locales/en.json'

i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: 'en',
  fallbackLng: 'en',
  load: 'currentOnly', // "zh-Hans" is not made of a "zh"
  interpolation: {
    escapeValue: false, // React already escapes
  },
})

// The browser picks the Chinese or the Japanese shape of a sign by it, and
// theme-variables.css the fonts.
i18n.on('languageChanged', language => {
  document.documentElement.lang = language
})

export default i18n
