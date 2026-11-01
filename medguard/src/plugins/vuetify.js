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
    // No ripple and no elevation: a button is drawn by the system's three kinds (medguard.css).
    VBtn: { rounded: 0, ripple: false, elevation: 0 },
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
    defaultTheme: 'medguard',
    themes: {
      // Mirrors the tokens in src/assets/medguard.css; change the two together.
      medguard: {
        dark: false,
        colors: {
          primary:         '#3B4598', // --brand
          secondary:       '#F3F4FA', // --surface-panel
          background:      '#FAFBFE', // --surface-page
          surface:         '#FFFFFF', // --surface-card
          'on-surface':    '#1A1E30', // --ink
          'on-background': '#1A1E30', // --ink
          error:           '#9E2D28', // --error: v-alert type="error" is a failed request
          info:            '#3B4598', // --brand: information is not a severity
          success:         '#247448', // --sev-ok-text
          warning:         '#97570D', // --sev-caution-text, never the brand
          mark:            '#FF4FA3', // --mark: the page's one primary action, never a finding
        },
      },
    },
  },
})
