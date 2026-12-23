# wmlandscape

`wmlandscape` is the rendering and editing engine used by OnlineWardleyMaps and the VS Code Wardley Maps extension.

## Install

```bash
npm install wmlandscape
```

## Build Locally

```bash
npm run build
```

## Publish

```bash
npm run prepublishOnly
npm publish --access public
```


## Optional typography

Use the existing theme objects unchanged, or opt in to a font override:

```js
const theme = MapStyles.withTypography(MapStyles.Presentation, {
  fontFamily: 'Aptos',
  fontSize: 18,
  fontWeight: '600',
});
```

Pass the returned theme as `mapStyleDefs`. Use its `fontFamily` on the root SVG element for standalone exports. Font families refer to local installed fonts; Arial and sans-serif are fallback choices. Font size is an integer from 8 to 36 pixels, and font weight is normal, bold or 100–900. Existing maps and theme objects remain unchanged; the API does not change component coordinates or dependencies. Font sizes and styles affect visual spacing, so review dense maps before exporting.

## Optional export styling

Apply export styling to a selected theme without changing map coordinates, dependencies or the shared theme:

```ts
const theme = MapStyles.withExportStyle(MapStyles.Presentation, {
    background: '#ffffff',
    backgroundOpacity: 0.5,
    stroke: '#334155',
    strokeWidth: 2,
});
```

All options are optional. Background accepts `#RGB`, `#RRGGBB` or `transparent`; opacity is finite from 0 to 1 (including zero). Opacity alone uses the theme's solid container background. Stroke accepts hex colours and a finite width from 0.5 to 8 SVG units; it affects normal axis, component and dependency strokes, not evolved/flow markers or explicit element paint. Omitting options preserves the original theme and SVG behavior. If the rendering bounds are extended for export, resize the single `exportBackground` rectangle to the new viewport to preserve alpha without layering another background.
