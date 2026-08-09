import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
// SVG icon set, not the webfont. @mdi/font ships ~7,000 icon classes and four font
// formats for the twelve icons this app uses, which was 3.2 MB of fonts plus most of an
// 800 KB stylesheet. @mdi/js is tree-shaken, so only the icons actually imported ship.
import { aliases, mdi } from 'vuetify/iconsets/mdi-svg'

export default createVuetify({
  components,
  directives,
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: { mdi },
  },
  defaults: {
    VBtn: { rounded: 0 },
    VCard: { rounded: 0, flat: true },
    // Plain, borderless variant is the editorial default for every text input;
    // set once here so the ~9 fields don't each repeat variant="plain".
    VTextField: { variant: 'plain', color: 'primary' },
    VSelect: { variant: 'plain', color: 'primary' },
    VTextarea: { variant: 'plain', color: 'primary' },
    VCombobox: { variant: 'plain', color: 'primary' },
    // Autocompletes search on demand, so the list is empty until the user types.
    // Replace Vuetify's bare "No data available" with a hint.
    VAutocomplete: { variant: 'plain', color: 'primary', noDataText: 'Type to search…' },
  },
  theme: {
    defaultTheme: 'apothecary',
    themes: {
      apothecary: {
        dark: false,
        colors: {
          primary:    '#1F3A2E', // forest ink
          secondary:  '#E8DFCF', // aged paper
          accent:     '#C8732A', // apothecary amber
          background: '#F4EFE6', // bone
          surface:    '#FBF7EE', // cream
          'on-surface': '#1A1714',
          error:      '#8B2A2A', // matches --crimson, so v-alert danger reads like the severity blocks
          info:       '#3A5A7A',
          success:    '#3F6B4A',
          warning:    '#C8732A',
        },
      },
    },
  },
})
