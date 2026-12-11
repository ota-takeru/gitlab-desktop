// The shared part of the generated icons in this folder (D7 of docs/base-ui-migration.md).
// For now it is MUI's own createSvgIcon, the one @mui/icons-material used, so the icons keep MUI's props
// (fontSize, color, sx), the SvgIcon classes the theme and MUI's components style, and their data-testid. Only the glyph
// source changed. When stage 3 has removed sx from the call sites, s4-theme rebuilds this one file without MUI.
export { createSvgIcon as createIcon } from '@mui/material/utils'
